// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Bot } from "@/state/store";
import { restoreComposerDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";

const fixture = vi.hoisted(() => ({
  dispatch: vi.fn(),
  line: null as null | ((line: { text: string; partial: boolean }) => void),
  end: null as null | ((info: { code: number }) => void),
  start: vi.fn(async () => {}), finish: vi.fn(async () => {}), stop: vi.fn(async () => {}),
}));
vi.mock("@/lib/limix-dictation", () => ({ limixDictation: {
  speechStart: fixture.start, speechFinish: fixture.finish, speechStop: fixture.stop,
  onSpeechTranscript: (cb: typeof fixture.line) => { fixture.line = cb; return () => {}; },
  onSpeechEnd: (cb: typeof fixture.end) => { fixture.end = cb; return () => {}; },
} }));
vi.mock("@/state/api", async original => {
  const real = await original<typeof import("@/state/api")>();
  return { ...real, api: (path: string, init?: any) => path === "/api/tts/limix-account" ? Promise.resolve({ ready: true, access: "customer" }) : real.api(path, init) };
});
vi.mock("@/state/store", async original => {
  const real = await original<typeof import("@/state/store")>();
  return { ...real, useStore: () => ({
    state: { ...real.initialState, bots: [bot], config: { tts: { limixVoiceRoute: "public", limixVoicePublicReady: true } },
      instances: [{ instanceId: "fake", driverKind: "claude", displayName: "Fake", capabilities: {} }] },
    dispatch: fixture.dispatch,
  }) };
});
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/use-slash-skills", () => ({ useSlashSkills: () => [] }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => false }));
vi.mock("./CallView", () => ({ CallButton: () => null }));
vi.mock("./DesktopCapabilities", async () => {
  const { initialDesktopCapabilities } = await import("@/lib/desktop");
  return { useDesktopCapabilities: () => ({ capabilities: initialDesktopCapabilities(), ready: true }) };
});
import { Composer } from "./Composer";
const bot: Bot = {
  id: "limix-dictation-bot", threadId: "limix-dictation-thread", name: "Fixture", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [],
  modelSelection: { instanceId: "fake", model: "fake" },
};
const draftId = "bot:" + bot.id + ":" + bot.threadId;
let root: Root, container: HTMLDivElement;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("AudioContext", class {});
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn() } });
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
  restoreComposerDraft(draftId, { text: "", attachments: [] });
  container = document.createElement("div"); document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(Composer, { bot })));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  restoreComposerDraft(draftId, { text: "", attachments: [] });
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});
const clickMic = async (label: string) => {
  const b = container.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]');
  expect(b).not.toBeNull();
  await act(async () => b!.click());
};
it("sends the freshly recognized complete text once via the normal composer, not stale draft state", async () => {
  await clickMic(t("composer.dictation.start"));
  await clickMic(t("composer.dictation.stop"));
  expect(fixture.finish).toHaveBeenCalledOnce();
  await act(async () => { fixture.line!({ text: "Xin chào.", partial: false }); fixture.end!({ code: 0 }); fixture.end!({ code: 0 }); });
  const sends = fixture.dispatch.mock.calls.map(([a]) => a).filter(a => a.type === "send");
  expect(sends).toEqual([expect.objectContaining({ type: "send", text: "Xin chào.", threadId: bot.threadId })]);
  expect(container.querySelector("textarea")?.value).toBe("");
});
it("leaves an incomplete transcription as a draft without dispatching", async () => {
  await clickMic(t("composer.dictation.start"));
  await act(async () => { fixture.line!({ text: "Chỉ soạn nháp.", partial: false }); fixture.end!({ code: 1 }); });
  expect(fixture.dispatch.mock.calls.some(([a]) => a.type === "send")).toBe(false);
  expect(container.querySelector("textarea")?.value).toBe("Chỉ soạn nháp.");
});
