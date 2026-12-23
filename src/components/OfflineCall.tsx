import { useEffect, useRef, useState } from "react";
import { PhoneOff } from "lucide-react";
import { api, useStore, visibleMessages, type Bot } from "@/state/store";
import { currentCall, deferCallCleanup, endCall, startCall } from "@/lib/call";
import { startCallRingback } from "@/lib/call-ringback";
import { createLivePcmVoice } from "@/lib/live-pcm-voice";
import { LiveLocalVoice } from "@/lib/live-local-voice";
import { createLocalSpeechCapture, likelyPlayback, openOfflineMicrophone } from "@/lib/offline-speech";
import { t } from "@/lib/i18n";
import { showCallHandoff } from "@/lib/call-handoff";
import { callStartCopy } from "@/lib/call-start-copy";
import { BotAvatar } from "./Avatar";
import { pendingApprovals } from "./PendingApproval";

type LocalLine = ReturnType<typeof openOfflineMicrophone> & { shutdown: AbortController; threadId: string; dedicated: boolean; stopRing: () => void; stopMic: () => void; greeted: boolean; callId: string; sendIds: Set<string> };
const lines = new Map<string, LocalLine>();
let lastGreeting = -1;
function nextGreeting() {
  const { greetings } = callStartCopy();
  const offset = 1 + Math.floor(Math.random() * (greetings.length - 1));
  lastGreeting = (lastGreeting + offset) % greetings.length;
  return greetings[lastGreeting]!;
}

export function startOfflineCall(botId: string, threadId: string, dedicated = false) {
  if (currentCall() !== null) return;
  showCallHandoff(null);
  const media = openOfflineMicrophone();
  let micStopped = false;
  const line = { ...media, threadId, dedicated, shutdown: new AbortController(), greeted: false, callId: crypto.randomUUID(), sendIds: new Set<string>(),
    stopRing: dedicated ? startCallRingback(media.audio) : () => {},
    stopMic: () => {
      if (micStopped) return;
      micStopped = true;
      void media.mic.then(stream => stream.getTracks().forEach(track => track.stop()), () => {});
    },
  };
  void line.mic.catch(() => {});
  lines.set(botId, line);
  startCall(botId, () => {
    line.stopRing();
    line.shutdown.abort();
    lines.delete(botId);
    if (line.dedicated && line.sendIds.size) showCallHandoff({ id: line.callId, botId, threadId, sendIds: [...line.sendIds] });
    line.stopMic();
    void line.audio.close().catch(() => {});
  });
}

export function OfflineCall({ bot }: { bot: Bot }) {
  const { dispatch } = useStore();
  const [caption, setCaption] = useState("");
  const [note, setNote] = useState("");
  const line = lines.get(bot.id);
  const [phase, setPhase] = useState<"connecting" | "listening" | "sending" | "working" | "speaking">(line?.dedicated ? "connecting" : "listening");
  const latest = useRef(bot);
  latest.current = bot;
  const mounted = useRef(false);
  const active = useRef<LiveLocalVoice | null>(null);
  const recentPlayback = useRef("");
  const turn = useRef<{ sendId: string; expires: ReturnType<typeof setTimeout> } | null>(null);
  const recognizing = useRef(false);

  useEffect(() => {
    if (!line || bot.threadId !== line.threadId) { endCall(bot.id); return; }
    const { audio, mic, shutdown } = line;
    let disposed = false;
    mounted.current = true;
    let processor: ScriptProcessorNode | undefined;
    let source: MediaStreamAudioSourceNode | undefined;
    const canContinue = () => !disposed && !shutdown.signal.aborted
      && currentCall() === bot.id && latest.current.threadId === line.threadId;
    let connectTimer: ReturnType<typeof setTimeout> | undefined;
    let connected = false;
    const connectedNow = () => {
      if (!canContinue() || attempt.signal.aborted || connected) return;
      clearTimeout(connectTimer);
      line.stopRing();
      connected = true;
      line.greeted = line.dedicated;
      setPhase("listening");
    };
    const play = new LiveLocalVoice(() => createLivePcmVoice(audio, {
      voiceId: bot.voice, localCall: line.dedicated, onFirstAudio: connectedNow,
    }, () => {
      if (!canContinue()) return;
      if (!connected) connectionFailed("call.offline.connectFailed");
      else { setNote(t("call.live.localVoiceError")); setPhase("listening"); }
    }));
    active.current = play;
    const attempt = new AbortController();
    const stop = () => {
      clearTimeout(connectTimer);
      attempt.abort();
      play.close();
      clearTimeout(turn.current?.expires);
      if (processor) { processor.onaudioprocess = null; processor.disconnect(); }
      source?.disconnect();
    };
    shutdown.signal.addEventListener("abort", stop, { once: true });
    const connectionFailed = (key: "call.turns.micFailed" | "call.offline.connectFailed") => {
      if (!canContinue() || attempt.signal.aborted) return;
      setNote(key === "call.offline.connectFailed" ? callStartCopy().failed : t(key));
      setPhase("listening");
      stop();
      line.stopRing();
      line.stopMic();
    };
    if (line.dedicated && !line.greeted) connectTimer = setTimeout(() => connectionFailed("call.offline.connectFailed"), 12_000);
    const ready = !line.dedicated || line.greeted ? Promise.resolve() :
      api<{ ready?: boolean }>("/api/tts/limix-account", { timeoutMs: 5000, signal: attempt.signal }).then(reply => {
        if (reply.ready !== true) throw new Error("Voice route is not ready");
      }).catch(() => connectionFailed("call.offline.connectFailed"));
    Promise.all([mic, ready]).then(async ([stream]) => {
      if (!canContinue() || attempt.signal.aborted) return;
      await audio.resume();
      if (!canContinue() || attempt.signal.aborted) return;
      source = audio.createMediaStreamSource(stream);
      processor = audio.createScriptProcessor(2048, 1, 1);
      const capture = createLocalSpeechCapture(audio.sampleRate, 2048, {
        began() {
          if (play.active) {
            play.interrupt();
            setPhase("listening");
          }
        },
        capped() { if (canContinue()) { setNote(callStartCopy().capped); setPhase("listening"); } },
        async utterance(pcm) {
          if (!canContinue() || recognizing.current || turn.current || latest.current.busy ||
              pendingApprovals(visibleMessages(latest.current)).length > 0) return;
          recognizing.current = true;
          setPhase("sending");
          try {
            const { text } = await api<{ text?: string }>(line.dedicated ? "/api/tts/local-call/transcribe" : "/api/tts/transcribe-local", {
              method: "POST", headers: { "content-type": "application/octet-stream" },
              body: pcm, signal: shutdown.signal, timeoutMs: 14_000,
            });
            if (!canContinue()) return;
            const said = text?.trim();
            if (!said) { setNote(callStartCopy().unclear); setPhase("listening"); return; }
            if (likelyPlayback(said, recentPlayback.current) || latest.current.busy ||
                pendingApprovals(visibleMessages(latest.current)).length > 0) {
              setPhase("listening");
              return;
            }
            setCaption(said);
            setNote("");
            const sendId = crypto.randomUUID();
            line.sendIds.add(sendId);
            const expires = setTimeout(() => {
              if (!canContinue() || turn.current?.sendId !== sendId) return;
              turn.current = null;
              setPhase("listening");
            }, 120_000);
            turn.current = { sendId, expires };
            setPhase("working");
            dispatch({
              type: "send", sendId, botId: bot.id, threadId: line.threadId, text: said,
              onError: () => {
                line.sendIds.delete(sendId);
                if (canContinue() && turn.current?.sendId === sendId) {
                  clearTimeout(turn.current.expires);
                  turn.current = null;
                  setNote(t("call.offline.failed"));
                  setPhase("listening");
                }
              },
            });
          } catch {
            if (canContinue()) { setNote(t("call.offline.failed")); setPhase("listening"); }
          } finally {
            recognizing.current = false;
          }
        },
      });
      processor.onaudioprocess = (e) => {
        if (!canContinue() || !connected) return;
        if (turn.current || recognizing.current || latest.current.busy) { capture.reset(); return; }
        capture.feed(e.inputBuffer.getChannelData(0));
      };
      source.connect(processor);
      processor.connect(audio.destination);
      if (line.dedicated && !line.greeted) {
        const greeting = nextGreeting();
        recentPlayback.current = greeting;
        setCaption(greeting);
        play.heard();
        play.add(greeting + " ");
        play.finishInput();
      } else connectedNow();
    }).catch(() => connectionFailed("call.turns.micFailed"));
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") endCall(bot.id); };
    window.addEventListener("keydown", key);
    return () => {
      disposed = true;
      mounted.current = false;
      stop();
      active.current = null;
      shutdown.signal.removeEventListener("abort", stop);
      window.removeEventListener("keydown", key);
      deferCallCleanup(bot.id, () => mounted.current);
    };
  }, [bot.id, bot.threadId, bot.voice, dispatch, line]);

  useEffect(() => {
    if (!line || line.shutdown.signal.aborted || !turn.current || bot.threadId !== line.threadId) return;
    const messages = visibleMessages(bot);
    if (pendingApprovals(messages).length || messages.some((m) => m.kind === "options" && m.card?.requestId && !m.card.answered && !m.card.dismissed)) {
      setNote(t("call.offline.approval"));
      return;
    }
    const sent = messages.find((m) => m.role === "user" && m.sendId === turn.current?.sendId);
    if (!sent || bot.busy) return;
    const reply = [...messages].reverse().find((m) => m.role === "bot" && m.kind === "text"
      && (m.requestMessageId === sent.id || m.replyToId === sent.id) && m.text?.trim());
    if (!reply?.text) return;
    clearTimeout(turn.current.expires);
    turn.current = null;
    setCaption(reply.text);
    setNote("");
    const voice = active.current;
    if (!voice) return;
    recentPlayback.current = reply.text;
    voice.heard();
    for (const part of reply.text.match(/.{1,280}/gs) ?? []) voice.add(part);
    voice.finishInput();
    setPhase("speaking");
  }, [bot, line]);

  return (
    <>
      <BotAvatar bot={bot} state={phase === "listening" ? "listening" : "working"} size={180} animated />
      <div className="text-center">
        <div className="text-lg font-semibold">{bot.name}</div>
        <div className="text-sm text-ink-secondary">{t("call.offline.label")}</div>
      </div>
      <div aria-live="polite" className="max-h-[25vh] max-w-[520px] overflow-auto px-6 text-center text-sm">
        {note || caption || (phase === "connecting" ? callStartCopy().connecting : t("call.turns.saySomething"))}
      </div>
      <button onClick={() => endCall(bot.id)} className="flex items-center gap-2 rounded-full bg-danger px-5 py-2.5 text-sm text-white">
        <PhoneOff size={16} /> {t("call.live.hangUp")}
      </button>
    </>
  );
}
