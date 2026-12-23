import { describe, expect, it } from "vitest";
import type { Message } from "@/state/store";
import { callHandoffDraft } from "./call-handoff";
const msg = (id: string, fields: Partial<Message>): Message => ({ id, at: 1, role: "bot", kind: "text", ...fields });
const call = { id: "call-a", botId: "bot", threadId: "thread", sendIds: ["a", "b", "missing"] };
describe("local call handoff", () => {
  it("keeps accepted call sends only, distinguishes evidence from claims and preserves the qualifier", () => {
    const draft = callHandoffDraft(call, [
      msg("a1", { role: "user", text: "Push branch, but sync the original only tomorrow.", sendId: "a" }),
      msg("b1", { role: "user", text: "Check private voice", sendId: "b" }),
      msg("typed", { role: "user", text: "production", sendId: "typed" }),
      msg("optimistic-missing", { role: "user", text: "not accepted", sendId: "missing" }),
      msg("claimed", { requestMessageId: "a1", text: "Cloud updated", turnTerminal: true }),
      msg("tool", { requestMessageId: "a1", kind: "activity", tool: { name: "push", itemId: "1", ok: true } }),
      msg("other", { requestMessageId: "typed", kind: "activity", tool: { name: "production", itemId: "2", ok: true } }),
      msg("failed", { requestMessageId: "b1", kind: "activity", tool: { name: "probe", itemId: "3", ok: false } }),
      msg("wrong", { requestMessageId: "typed", replyToId: "a1", text: "unrelated" }),
    ]);
    expect(draft.requests.map(m => m.text)).toEqual(["Push branch, but sync the original only tomorrow.", "Check private voice"]);
    expect(draft.done.map(m => m.label)).toEqual(["push"]);
    expect(draft.reported).toEqual([{ id: "claimed", text: "Cloud updated" }]);
    expect(draft.pending.map(m => m.id)).toEqual(["b1"]);
    expect(JSON.stringify(draft)).not.toContain("production");
    expect(JSON.stringify(draft)).not.toContain("unrelated");
  });
  it("does not show an empty or rejected call", () => {
    expect(callHandoffDraft(call, [msg("optimistic-a", { role: "user", sendId: "a", text: "not accepted" })]).requests).toEqual([]);
  });
});
