// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { setSuggestionMode } from "./suggestion-mode";
import { useChatPrediction } from "./use-chat-prediction";
import { api } from "@/state/api";

vi.mock("@/state/api", async importOriginal => ({
  ...await importOriginal<typeof import("@/state/api")>(), api: vi.fn(),
}));
const pending = new Map<string, (value: { suggestion: string | null }) => void>();
const container = document.createElement("div");
let root = createRoot(container);
function Field({ id, empty }: { id: string; empty: boolean }) {
  const { suggestion, dismiss } = useChatPrediction("bot", "thread", id, "model", "vi", empty, "local");
  return createElement("button", { onClick: dismiss }, suggestion);
}
function show(id: string, empty = true) {
  flushSync(() => root.render(createElement(Field, {id, empty})));
}
afterEach(() => {
  flushSync(() => root.unmount());
  root = createRoot(container);
  setSuggestionMode("auto");
  pending.clear();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("drops late results from a previous turn, preserves model abstention and hides a prediction under typed text", async () => {
  vi.useFakeTimers();
  vi.mocked(api).mockImplementation((_path, init) => new Promise(resolve => {
    pending.set(JSON.parse(String(init?.body)).messageId, resolve);
  }));
  show("old");
  await vi.advanceTimersByTimeAsync(181);
  show("new");
  await vi.advanceTimersByTimeAsync(181);
  pending.get("old")!({suggestion:"stale"});
  await vi.advanceTimersByTimeAsync(3);
  expect(container.textContent).toBe("");
  show("new", false);
  pending.get("new")!({suggestion:null});
  await vi.advanceTimersByTimeAsync(3);
  show("new");
  expect(container.textContent).toBe("");
  expect(api).toHaveBeenCalledTimes(2);
});

it("local and disabled modes avoid model calls; dismiss lasts through typing in the same turn", () => {
  setSuggestionMode("local");
  show("a");
  expect(container.textContent).toBe("local");
  flushSync(() => container.querySelector("button")!.click());
  show("a", false);
  show("a");
  expect(container.textContent).toBe("");
  show("b");
  expect(container.textContent).toBe("local");
  flushSync(() => setSuggestionMode("off"));
  expect(container.textContent).toBe("");
  expect(api).not.toHaveBeenCalled();
});
