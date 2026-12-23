import { useEffect, useRef, useState } from "react";
import { PhoneOff } from "lucide-react";
import { api, useStore, visibleMessages, type Bot } from "@/state/store";
import { currentCall, deferCallCleanup, endCall, startCall } from "@/lib/call";
import { startCallRingback } from "@/lib/call-ringback";
import { createLivePcmVoice } from "@/lib/live-pcm-voice";
import { LiveLocalVoice } from "@/lib/live-local-voice";
import { createLocalSpeechCapture, likelyPlayback, openOfflineMicrophone } from "@/lib/offline-speech";
import { t } from "@/lib/i18n";
import { keepCallScreenAwake } from "@/lib/call-screen-wake";
import { optimisticMessageId } from "@/state/optimistic-send";
import { stripLeakedSystemHarnessMessages } from "../../shared/system-message-guard";
import { redactSecretsInText } from "../../shared/redact";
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
  const [screenHeld, setScreenHeld] = useState(false);
  const [resumeNeeded, setResumeNeeded] = useState(false);
  const line = lines.get(bot.id);
  const [phase, setPhase] = useState<"connecting" | "listening" | "sending" | "working" | "speaking">(line?.dedicated ? "connecting" : "listening");
  const latest = useRef(bot);
  latest.current = bot;
  const mounted = useRef(false);
  const active = useRef<LiveLocalVoice | null>(null);
  const recentPlayback = useRef("");
  const turn = useRef<{ sendId: string; expires: ReturnType<typeof setTimeout>; seen: Set<string> } | null>(null);
  const recognizing = useRef(false);

  useEffect(() => {
    if (!line || bot.threadId !== line.threadId) { endCall(bot.id); return; }
    const { audio, mic, shutdown } = line;
    setResumeNeeded(false);
    const releaseWakeLock = line.dedicated ? keepCallScreenAwake(setScreenHeld) : () => {};
    let disposed = false;
    mounted.current = true;
    let processor: ScriptProcessorNode | undefined;
    let source: MediaStreamAudioSourceNode | undefined;
    let resetCapture: (() => void) | undefined;
    let mediaStream: MediaStream | undefined;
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
      else { setNote(t("call.live.localVoiceError")); if (audio.state && audio.state !== "running") setResumeNeeded(true); setPhase("listening"); }
    }));
    active.current = play;
    const attempt = new AbortController();
    const stop = () => {
      clearTimeout(connectTimer);
      releaseWakeLock();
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
      mediaStream = stream;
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
              setNote(callStartCopy().waiting);
            }, 120_000);
            turn.current = { sendId, expires, seen: new Set<string>() };
            play.heard();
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
      resetCapture = capture.reset;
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
    const visibility = () => {
      resetCapture?.();
      if (document.visibilityState !== "visible" || !canContinue()) return;
      if (mediaStream?.getTracks().some(track => track.readyState === "ended")) {
        setNote(callStartCopy().micInterrupted);
        setResumeNeeded(false);
        return;
      }
      if (audio.state !== "running") {
        setResumeNeeded(true);
        void audio.resume().then(() => { if (canContinue()) setResumeNeeded(audio.state !== "running"); }).catch(() => {});
      } else setResumeNeeded(false);
    };
    const contextChanged = () => { if (canContinue() && document.visibilityState === "visible") setResumeNeeded(audio.state !== "running"); };
    document.addEventListener("visibilitychange", visibility);
    audio.addEventListener?.("statechange", contextChanged);
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") endCall(bot.id); };
    window.addEventListener("keydown", key);
    return () => {
      disposed = true;
      mounted.current = false;
      stop();
      active.current = null;
      shutdown.signal.removeEventListener("abort", stop);
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", visibility);
      audio.removeEventListener?.("statechange", contextChanged);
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
    const pending = turn.current;
    const sent = messages.find(m => m.role === "user" && m.sendId === pending.sendId &&
      m.id !== optimisticMessageId(pending.sendId));
    if (!sent) return;
    // An accepted request remains tied to this call until the matching turn
    // ends, however long its tools take.
    clearTimeout(pending.expires);
    const replies = messages.filter(m => m.role === "bot" && m.kind === "text"
      && (m.requestMessageId === sent.id || (!m.requestMessageId && m.replyToId === sent.id)) && m.text?.trim());
    const voice = active.current;
    if (!voice) return;
    // Retain the exact pending request and do not mark any response as spoken
    // while the OS has suspended the audio context (e.g. a locked iPhone).
    if (line.audio.state && line.audio.state !== "running") {
      setResumeNeeded(true);
      return;
    }
    let spoke = false;
    for (const reply of replies) {
      if (pending.seen.has(reply.id)) continue;
      // Authoritative stored rows, never unredacted runtime deltas or tool output.
      pending.seen.add(reply.id);
      const words = redactSecretsInText(stripLeakedSystemHarnessMessages(reply.text ?? "")).trim();
      if (!words) continue;
      setCaption(words);
      setNote("");
      recentPlayback.current = (recentPlayback.current + " " + words).slice(-6000);
      for (const part of words.match(/.{1,280}/gs) ?? []) voice.add(part);
      voice.finishInput();
      spoke = true;
    }
    if (spoke) setPhase(bot.busy ? "working" : "speaking");
    if (replies.some(m => m.turnTerminal || m.turnCompletedAt) || (!bot.busy && replies.length > 0)) {
      turn.current = null;
      if (!spoke) setPhase("listening");
    }
  }, [bot, line, resumeNeeded]);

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
      {screenHeld && <p className="text-xs text-ink-secondary">{callStartCopy().screenHeld}</p>}
      {resumeNeeded && line && <button type="button" className="rounded-md bg-raised px-4 py-2 text-sm"
        onClick={() => { void line.audio.resume().then(() => { if (!line.shutdown.signal.aborted) setResumeNeeded(line.audio.state !== "running"); }).catch(() => {}); }}>
        {callStartCopy().resumeAudio}
      </button>}
      <button onClick={() => endCall(bot.id)} className="flex items-center gap-2 rounded-full bg-danger px-5 py-2.5 text-sm text-white">
        <PhoneOff size={16} /> {t("call.live.hangUp")}
      </button>
    </>
  );
}
