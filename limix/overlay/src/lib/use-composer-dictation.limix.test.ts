// @vitest-environment happy-dom
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  config: { tts: { limixVoiceRoute: "public", limixVoicePublicReady: true } } as unknown,
  api: vi.fn(),
  listeners: {} as { line?: (line: { text: string; partial: boolean }) => void; end?: (end: { code: number; reason?: string; message?: string }) => void },
  start: vi.fn(async () => {}), stop: vi.fn(async () => {}), finish: vi.fn(async () => {}),
}));
const limix = vi.hoisted(() => ({} as Record<string, unknown>));
vi.mock("@/state/store", () => ({ useStore: () => ({ state: { config: f.config } }) }));
vi.mock("@/state/api", () => ({ api: f.api }));
vi.mock("./limix-dictation", () => {
  Object.assign(limix, { speechStart: f.start, speechStop: f.stop, speechFinish: f.finish,
    onSpeechTranscript: (cb: typeof f.listeners.line) => { f.listeners.line = cb; return () => {}; },
    onSpeechEnd: (cb: typeof f.listeners.end) => { f.listeners.end = cb; return () => {}; },
  });
  return { limixDictation: limix };
});
vi.mock("@/components/DesktopCapabilities", async () => {
  const { initialDesktopCapabilities } = await import("./desktop");
  return { useDesktopCapabilities: () => ({ capabilities: initialDesktopCapabilities(), ready: true }) };
});
import { useComposerDictation } from "./use-composer-dictation";
let root: Root, container: HTMLDivElement, dictate: ReturnType<typeof useComposerDictation>;
const onText = vi.fn(), send = vi.fn();
const Probe = ({ text = "", draftId = "d" }: { text?: string; draftId?: string }) => {
  dictate = useComposerDictation({ draftId, text, onText, onAutoSend: send });
  return null;
};
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("AudioContext", class {});
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn() } });
  vi.clearAllMocks();
  f.api.mockResolvedValue({ ready: true, access: "customer" });
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => root.render(createElement(Probe, {})));
});
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); });

it("uses the authorized VC route and auto-sends once after successful whole recording", async () => {
  expect(dictate.ready).toBe(true);
  expect(f.api).toHaveBeenCalledWith("/api/tts/limix-account", expect.anything());
  await act(async () => dictate.toggle());
  await act(async () => dictate.toggle());
  expect(f.start).toHaveBeenCalledOnce();
  expect(f.finish).toHaveBeenCalledOnce();
  await act(async () => {
    f.listeners.line!({ text: "Xin chào.", partial: false });
    f.listeners.end!({ code: 0 });
    f.listeners.end!({ code: 0 });
  });
  expect(onText).toHaveBeenCalledExactlyOnceWith("Xin chào.");
  expect(send).toHaveBeenCalledExactlyOnceWith("Xin chào.", "d");
});

it("keeps incomplete recognition as draft, never auto-sends", async () => {
  await act(async () => dictate.toggle());
  await act(async () => {
    f.listeners.line!({ text: "Chuẩn bị phát hành.", partial: false });
    f.listeners.end!({ code: 1, message: "unclear" });
  });
  expect(onText).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
  expect(dictate.speechError).toBe("unclear");
});

it("does not auto-send an existing unrelated draft or late switched-thread result", async () => {
  await act(async () => root.render(createElement(Probe, { text: "existing" })));
  await act(async () => dictate.toggle());
  await act(async () => { f.listeners.line!({ text: "Xin chào.", partial: false }); f.listeners.end!({ code: 0 }); });
  expect(send).not.toHaveBeenCalled();
  await act(async () => root.render(createElement(Probe, { draftId: "new" })));
  await act(async () => dictate.toggle());
  const late = f.listeners.line!, lateEnd = f.listeners.end!;
  await act(async () => root.render(createElement(Probe, { draftId: "different" })));
  await act(async () => { late({ text: "old", partial: false }); lateEnd({ code: 0 }); });
  expect(send).not.toHaveBeenCalled();
});
