// A local, review-only draft for the call that just ended. Keep only opaque IDs
// here: the currently authorized chat supplies all text; no new audio, storage or sends.
import { useSyncExternalStore } from "react";
import type { Message } from "@/state/store";
import { isToolStep } from "./activity-runs";
import { optimisticMessageId } from "@/state/optimistic-send";
import { stripLeakedSystemHarnessMessages } from "../../shared/system-message-guard";

export interface CallHandoff {
  id: string;
  botId: string;
  threadId: string;
  sendIds: readonly string[];
}
let snapshot: CallHandoff | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(fn => fn());
export function showCallHandoff(value: CallHandoff | null) {
  snapshot = value?.sendIds.length ? value : null;
  notify();
}
export function dismissCallHandoff(id: string) {
  if (snapshot?.id === id) showCallHandoff(null);
}
export function useCallHandoff() {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => snapshot, () => null);
}

export function callHandoffDraft(handoff: CallHandoff, messages: readonly Message[]) {
  const ids = new Set(handoff.sendIds);
  const requests = messages.filter(m => m.role === "user" && m.kind === "text" && m.sendId &&
    ids.has(m.sendId) && m.id !== optimisticMessageId(m.sendId) && m.text?.trim());
  const accepted = new Set(requests.map(m => m.id));
  const related = messages.filter(m => m.role === "bot" && (
    m.requestMessageId ? accepted.has(m.requestMessageId) : !!m.replyToId && accepted.has(m.replyToId)));
  const reported = related.filter(m => m.kind === "text" && m.text?.trim()).map(m => ({
    id: m.id, text: stripLeakedSystemHarnessMessages(m.text ?? "").trim(),
  })).filter(m => m.text);
  // A successful tool step is evidence of that step only, never completion of the instruction.
  const done = related.filter(m => isToolStep(m) && m.tool.ok === true && m.tool.itemId)
    .map(m => ({ id: m.id, label: m.tool!.label || m.tool!.name }));
  const pending = requests.filter(m => {
    const rows = related.filter(r => r.requestMessageId === m.id || (!r.requestMessageId && r.replyToId === m.id));
    return !rows.some(r => r.turnTerminal || r.turnCompletedAt) ||
      rows.some(r => r.kind === "options" && r.card?.requestId && !r.card.answered && !r.card.dismissed && !r.card.expired);
  }).map(m => ({ id: m.id, text: m.text! }));
  return {
    requests: requests.map(m => ({ id: m.id, text: m.text! })),
    done, pending, reported,
  };
}
