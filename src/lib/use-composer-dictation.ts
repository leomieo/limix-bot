import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useDesktopCapabilities } from "@/components/DesktopCapabilities";
import { withOpenSettings } from "@/components/OpenSystemSettings";
import { useStore } from "@/state/store";
import { t } from "./i18n";
import { fishSpeech } from "./fish-speech";
import { api } from "@/state/api";
import { limixDictation } from "./limix-dictation";
import { listensHere, speechBridge } from "./speech";

export function useComposerDictation({ draftId, text, onText, onAutoSend }: {
  draftId: string;
  text: string;
  onText: (text: string) => void;
  onAutoSend?: (text: string, draftId: string) => void;
}) {
  const { capabilities } = useDesktopCapabilities();
  const config = useStore().state.config;
  const voice = config?.tts;
  const configured = Boolean(voice?.dedicatedLocalCall || voice?.limixVoicePrivateReady || voice?.limixVoicePublicReady);
  const routeKey = configured ? JSON.stringify([voice?.limixVoiceRoute, voice?.limixVoicePrivateReady, voice?.limixVoicePublicReady]) : "";
  const [account, setAccount] = useState<{ key: string; ready: boolean } | null>(null);
  useEffect(() => {
    if (!routeKey) return;
    const abort = new AbortController();
    api<{ ready?: boolean }>("/api/tts/limix-account", { signal: abort.signal, timeoutMs: 5000 })
      .then(result => { if (!abort.signal.aborted) setAccount({ key: routeKey, ready: result.ready === true }); })
      .catch(() => { if (!abort.signal.aborted) setAccount({ key: routeKey, ready: false }); });
    return () => abort.abort();
  }, [routeKey]);
  const vcReady = configured && account?.key === routeKey && account.ready &&
    typeof AudioContext !== "undefined" && Boolean(globalThis.navigator?.mediaDevices?.getUserMedia);
  const chosen = configured ? (vcReady ? limixDictation : undefined) : speechBridge();
  const ready = configured ? vcReady : listensHere(capabilities, config);
  const [recording, setRecording] = useState(false);
  const [speechError, setSpeechError] = useState<ReactNode>(null);
  const autoSend = useRef(onAutoSend);
  autoSend.current = onAutoSend;
  const draft = useRef({ id: draftId, text });
  draft.current = { id: draftId, text };
  const session = useRef<{ draftId: string; base: string; bridge: ReturnType<typeof speechBridge> }>({ draftId: "", base: "", bridge: undefined });
  const cancel = useRef<(() => void) | null>(null);
  // Fish Audio hears the clip only at its end, so stopping the mic must finish it.
  const finish = useRef<(() => void) | null>(null);
  const stop = useCallback(() => {
    cancel.current?.();
    setRecording(false);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const bridge = session.current.bridge;
    if (!bridge || session.current.draftId !== draftId) {
      setRecording(false);
      return;
    }
    setSpeechError(null);
    const base = session.current.base;
    let lastText = base;
    let active = true;
    const cancelSession = () => {
      if (!active) return;
      active = false;
      void bridge.speechStop();
      setRecording(false);
    };
    cancel.current = cancelSession;
    finish.current = bridge === fishSpeech || bridge === limixDictation ? () => void bridge.speechFinish?.() : null;
    const offTranscript = bridge.onSpeechTranscript((line) => {
      if (!active || draft.current.id !== draftId) return;
      if (draft.current.text !== lastText) {
        cancelSession();
        return;
      }
      if (typeof line.text !== "string" || !line.text.trim()) return;
      lastText = base ? `${base}${/\s$/.test(base) ? "" : " "}${line.text}` : line.text;
      draft.current.text = lastText;
      onText(lastText);
    });
    const offEnd = bridge.onSpeechEnd(({ code, reason, message }) => {
      if (!active || draft.current.id !== draftId) return;
      active = false;
      setRecording(false);
      // Only the Limix recorder automatically sends an accepted whole recording. A nonempty pre-existing draft,
      // failed chunk, or edit is not permission to submit unrelated or incomplete content.
      if (code === 0 && bridge === limixDictation && !base.trim() && lastText.trim() && draft.current.text === lastText) {
        autoSend.current?.(lastText, draftId);
      }
      if (code === 2) {
        setSpeechError(t("composer.dictation.macOnly"));
      } else if (code === 1) {
        // A refused permission comes with a way to the pane that grants it.
        setSpeechError(message ?? (reason === "speech-not-authorized" ? withOpenSettings(t("composer.dictation.permission"), "speech")
          : t(reason === "dictation-disabled" ? "composer.dictation.disabled" : "composer.dictation.failed")));
      }
    });
    void bridge.speechStart().catch(() => {
      if (!active) return;
      cancelSession();
      setSpeechError(t("composer.dictation.failed"));
    });
    return () => {
      if (cancel.current === cancelSession) cancel.current = null;
      finish.current = null;
      offTranscript();
      offEnd();
      if (active) {
        active = false;
        void bridge.speechStop();
      }
    };
  }, [recording, draftId, onText]);

  const toggle = () => {
    if (!ready || !chosen) {
      setSpeechError(t("composer.dictation.unavailable"));
    } else if (recording) {
      if (finish.current) finish.current();
      else stop();
    } else {
      session.current = { draftId, base: text, bridge: chosen };
      setRecording(true);
    }
  };
  return { recording, ready, speechError, toggle, stop, limix: recording ? session.current.bridge === limixDictation : configured && vcReady };
}
