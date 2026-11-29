import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/state/api";
import { useSuggestionMode } from "./suggestion-mode";

type Prediction = { key: string; text: string | null | undefined };

export function useChatPrediction(botId: string | undefined, threadId: string, messageId: string | undefined,
  model: string, language: string, eligible: boolean, local: string | undefined) {
  const mode = useSuggestionMode();
  const key = JSON.stringify([botId, threadId, messageId, model, language, mode]);
  const [prediction, setPrediction] = useState<Prediction>();
  const [dismissed, dismiss] = useState("");
  const active = useRef<AbortController | null>(null);
  const useModel = mode === "auto" && Boolean(botId && threadId && messageId);
  const completed = prediction?.key === key;

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, [key]);

  useEffect(() => {
    if (!useModel || !botId || !eligible || completed || dismissed === key || active.current) return;
    const timer = setTimeout(() => {
      const controller = new AbortController();
      active.current = controller;
      const path = `/api/bots/${encodeURIComponent(botId)}/tasks/${encodeURIComponent(threadId)}/next-message-suggestion`;
      void api<{ suggestion: string | null }>(path, {
        method: "POST", body: JSON.stringify({ messageId, language }),
        background: true, signal: controller.signal, timeoutMs: 15000,
      }).then(result => {
        if (!controller.signal.aborted) setPrediction({ key, text: result.suggestion });
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) setPrediction({ key, text: error instanceof ApiError && [401, 403, 404, 409].includes(error.status) ? null : undefined });
      }).finally(() => {
        if (active.current === controller) active.current = null;
      });
    }, 180);
    return () => clearTimeout(timer);
  }, [useModel, eligible, completed, dismissed, key, botId, threadId, messageId, language]);

  let suggestion: string | null | undefined;
  if (eligible && mode !== "off" && dismissed !== key) {
    if (!useModel) suggestion = local;
    else if (completed) suggestion = prediction.text === undefined ? local : prediction.text;
  }
  return { suggestion, dismiss: () => dismiss(key) };
}
