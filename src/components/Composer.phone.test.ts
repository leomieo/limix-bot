// @vitest-environment happy-dom
// The phone composer: a round + beside one pill, in Simple and Advanced mode. The buttons Advanced shows in a row
// (attach, approval level, where the bot works, Finish together) are entries of that +, and the call button is inverse.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bot, Group } from "@/state/store";
import { restoreComposerDraft } from "@/lib/drafts";
import { setCallMode } from "@/lib/call-mode";

const fixture = vi.hoisted(() => ({
  advanced: false,
  dispatch: vi.fn(),
  call: null as Record<string, unknown> | null,
  groupCall: null as Record<string, unknown> | null,
  liveCall: null as unknown,
}));
const ENGINE = "claude-3f0c2b1e-9d1a-4c55-8a51-0a3a6f1e2b7c";
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({
    state: { ...original.initialState, bots: [bot, peer], liveCall: fixture.liveCall, instances: [{
      instanceId: ENGINE, driverKind: "claudeAgent", displayName: "Claude", capabilities: { agentsMcp: true },
    }] },
    dispatch: fixture.dispatch,
  }) };
});
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/lib/interface-mode", () => ({ useAdvancedMode: () => fixture.advanced, setAdvancedMode: vi.fn() }));
vi.mock("./CallView", () => ({ CallButton: (props: Record<string, unknown>) => {
  fixture.call = props;
  return null;
} }));
vi.mock("./GroupCallView", () => ({ GroupCallButton: (props: Record<string, unknown>) => {
  fixture.groupCall = props;
  return null;
} }));

import { Composer } from "./Composer";

const bot: Bot = {
  id: "atlas", threadId: "atlas-thread", name: "Atlas", title: "", description: "",
  color: "purple", notifications: false, unread: false, busy: false, messages: [], approvalMode: "ask",
  modelSelection: { instanceId: ENGINE, model: "fake" },
};
const peer: Bot = { ...bot, id: "juniper", threadId: "juniper-thread", name: "Juniper", color: "teal" };
const room: Group = {
  id: "room", threadId: "room-thread", name: "Launch planning", memberIds: [bot.id, peer.id],
  defaultResponder: { kind: "member", botId: bot.id }, bulletin: "", unread: false,
  createdAt: 1, setupCompletedAt: 1, messages: [],
};

let root: Root;
let container: HTMLDivElement;
const render = (props: Parameters<typeof Composer>[0]) => flushSync(() => root.render(createElement(Composer, props)));
const plus = () => container.querySelector<HTMLElement>("[data-composer-plus]")?.closest("button") ?? null;
const menu = () => document.body.querySelector<HTMLElement>('[data-sidebar-popover-menu="anchored"]');
const item = (key: string) => document.body.querySelector<HTMLButtonElement>(`[data-menu-key="${key}"]`);
const click = (element: Element | null) => {
  if (!element) throw new Error("nothing to click");
  flushSync(() => (element as HTMLElement).click());
};
function openPlus() {
  click(plus());
  expect(menu()).not.toBeNull();
}

beforeEach(() => {
  fixture.advanced = false;
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width: 767.98px"), addEventListener() {}, removeEventListener() {} }));
  fixture.liveCall = null;
  setCallMode("turns");
  fixture.call = null;
  fixture.groupCall = null;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
  for (const id of [`bot:${bot.id}:${bot.threadId}`, `group:${room.id}:${room.threadId}`]) restoreComposerDraft(id, { text: "", attachments: [] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  flushSync(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the phone composer", () => {
  it("shows only the + and the pill in Simple mode, with an inverse voice button", () => {
    render({ bot });
    expect(plus()).not.toBeNull();
    expect(fixture.call).toMatchObject({ placement: "composer", inverse: true });
    expect(fixture.call?.fill).toBeUndefined();
  });

  it("moves Advanced mode's row of buttons into the +", () => {
    fixture.advanced = true;
    render({ bot });
    expect(container.querySelector('button[aria-label="Attach a file"]')).toBeNull();
    expect(container.querySelector('[aria-label^="Ask for approval for"]')).toBeNull();
    expect(container.querySelector('[data-testid="place-chip"]')).toBeNull();
    expect(fixture.call).toMatchObject({ inverse: true });
    openPlus();
    const keys = [...menu()!.querySelectorAll("[data-menu-key]")].map((row) => row.getAttribute("data-menu-key"));
    expect(keys).toEqual(expect.arrayContaining(["attach", "teach", "place", "approval", "call:turns", "call:live"]));
    expect(item("place")?.textContent).toContain("Works on");
  });

  it("keeps Advanced mode's buttons in a row on a wider screen", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: !query.includes("max-width"), addEventListener() {}, removeEventListener() {} }));
    fixture.advanced = true;
    render({ bot });
    expect(container.querySelector('button[aria-label="Attach a file"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="place-chip"]')).not.toBeNull();
    expect(fixture.call?.inverse).toBe(false);
  });
});

describe("phone next-message suggestions", () => {
  const withSuggestion: Bot = { ...bot, messages: [
    { id: "request", role: "user", kind: "text", text: "Draft a proposal", at: 1 },
    { id: "answer", role: "bot", kind: "text", text: "Proposal: update the notes.", at: 2 },
  ] };
  const expected = "Write a shorter version that keeps the main points.";
  const field = () => container.querySelector("textarea")!;
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    flushSync(() => field().dispatchEvent(event));
    return event.defaultPrevented;
  };
  const insert = (value: string, inputType = "insertText", composing = false) => {
    const input = field();
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, value);
    flushSync(() => input.dispatchEvent(new InputEvent("input", { data: value, inputType, isComposing: composing, bubbles: true })));
  };
  it("accepts a physical space into the draft without sending, and leaves later spaces alone", () => {
    render({ bot: withSuggestion });
    expect(field().placeholder).toBe(expected);
    expect(field().getAttribute("aria-keyshortcuts")).toContain("Space");
    expect(press(" ")).toBe(true);
    expect(field().value).toBe(expected);
    expect(press(" ")).toBe(false);
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });
  it("accepts an ordinary virtual-keyboard space even without keydown", () => {
    render({ bot: withSuggestion });
    expect(field().placeholder).toBe(expected);
    insert(" ");
    expect(field().value).toBe(expected);
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });
  it.each([{ inputType: "insertFromPaste", composing: false }, { inputType: "insertCompositionText", composing: true }, { inputType: "insertReplacementText", composing: false }])
    ("does not accept $inputType", ({ inputType, composing }) => {
      render({ bot: withSuggestion });
      insert(" ", inputType, composing);
      expect(field().value).toBe(" ");
      expect(fixture.dispatch).not.toHaveBeenCalled();
    });
  it("leaves IME and modified space keys alone, and offers a tap alternative", () => {
    render({ bot: withSuggestion });
    expect(press(" ", { isComposing: true })).toBe(false);
    expect(press(" ", { shiftKey: true })).toBe(false);
    expect(field().value).toBe("");
    click(container.querySelector("[data-accept-chat-suggestion]"));
    expect(field().value).toBe(expected);
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });
  it("does not intercept a space when suggestions are absent", () => {
    render({ bot });
    expect(press(" ")).toBe(false);
    insert(" ");
    expect(field().value).toBe(" ");
  });
  it("does not accept an old suggestion after the draft is changed", () => {
    render({ bot: withSuggestion });
    expect(field().placeholder).toBe(expected);
    insert("Custom draft");
    expect(press(" ")).toBe(false);
    expect(container.querySelector("[data-accept-chat-suggestion]")).toBeNull();
    insert("Custom draft ");
    expect(field().value).toBe("Custom draft ");
    expect(fixture.dispatch).not.toHaveBeenCalled();
  });
  it("leaves a different thread untouched", () => {
    render({ bot: withSuggestion });
    expect(field().placeholder).toBe(expected);
    render({ bot: { ...bot, threadId: "different-thread" } });
    expect(press(" ")).toBe(false);
    insert(" ");
    expect(field().value).toBe(" ");
  });
  it("retains Tab-only acceptance on desktop", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: !query.includes("max-width"), addEventListener() {}, removeEventListener() {} }));
    render({ bot: withSuggestion });
    expect(field().placeholder).toBe(expected);
    expect(press(" ")).toBe(false);
    expect(press("Tab")).toBe(true);
    expect(field().value).toBe(expected);
  });
});
