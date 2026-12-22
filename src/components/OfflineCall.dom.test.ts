// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bot, Message } from "@/state/store";

const fx = vi.hoisted(() => ({
  api: vi.fn(), dispatch: vi.fn(), push: vi.fn(), cancel: vi.fn(), stop: vi.fn(), close: vi.fn(),
  context: { onaudioprocess: null as null | ((event: { inputBuffer: { getChannelData(): Float32Array } }) => void), connect: vi.fn(), disconnect: vi.fn() },
}));
vi.mock("@/state/store", async (original) => ({
  ...await original<typeof import("@/state/store")>(),
  api: fx.api,
  useStore: () => ({ dispatch: fx.dispatch }),
  visibleMessages: (bot: Bot) => bot.messages,
}));
vi.mock("@/lib/live-pcm-voice", () => ({
  createLivePcmVoice: () => ({ push: fx.push, cancel: fx.cancel, end: () => new Promise<void>(() => {}) }),
}));
vi.mock("./Avatar", () => ({ BotAvatar: () => null }));
vi.mock("./PendingApproval", () => ({ pendingApprovals: () => [] }));
import { OfflineCall, startOfflineCall } from "./OfflineCall";
import { endCall } from "@/lib/call";

it("runs a continuous local voice call, speaks only its own reply, suppresses echo and shuts down", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const mic = vi.fn(async () => ({ getTracks: () => [{ stop: fx.stop }] }));
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: mic } });
  class AudioMock {
    sampleRate = 16000;
    destination = {};
    resume = async () => {};
    close = async () => fx.close();
    createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    createScriptProcessor = () => fx.context;
  }
  vi.stubGlobal("AudioContext", AudioMock);
  fx.api.mockResolvedValueOnce({ text: "check the weather" }).mockResolvedValueOnce({ text: "the weather is sunny" });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const bot = { id: "bot", threadId: "thread", name: "Pilot", voice: "truc_ly", messages: [] } as unknown as Bot;
  const speak = () => {
    for (let i = 0; i < 8; i++) fx.context.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.15) } });
    for (let i = 0; i < 9; i++) fx.context.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048) } });
  };
  try {
    await act(async () => { startOfflineCall(bot.id, bot.threadId!); root.render(createElement(OfflineCall, { bot })); });
    await act(async () => speak());
    expect(mic).toHaveBeenCalledOnce();
    expect(fx.api).toHaveBeenCalledExactlyOnceWith("/api/tts/transcribe-local", expect.objectContaining({ method: "POST" }));
    expect(fx.dispatch).toHaveBeenCalledOnce();
    const turn = fx.dispatch.mock.calls[0]?.[0];
    expect(turn).toMatchObject({ type: "send", threadId: "thread", text: "check the weather" });
    const user = { id: "me", role: "user", kind: "text", sendId: turn.sendId } as Message;
    const other = { id: "other", role: "bot", kind: "text", text: "unrelated reply", requestMessageId: "different" } as Message;
    const reply = { id: "reply", role: "bot", kind: "text", text: "The weather is sunny. ", requestMessageId: "me" } as Message;
    await act(async () => root.render(createElement(OfflineCall, { bot: { ...bot, busy: false, messages: [user, reply, other] } })));
    expect(fx.push).toHaveBeenCalledExactlyOnceWith("The weather is sunny.");
    await act(async () => speak());
    expect(fx.cancel).toHaveBeenCalledOnce();
    expect(fx.dispatch).toHaveBeenCalledOnce();
    const signal = fx.api.mock.calls[0]?.[1]?.signal;
    await act(async () => { endCall(bot.id); root.unmount(); });
    expect(signal.aborted).toBe(true);
    expect(fx.stop).toHaveBeenCalledOnce();
    expect(fx.close).toHaveBeenCalledOnce();
    expect(fx.context.onaudioprocess).toBeNull();
  } finally {
    endCall(bot.id);
    container.remove();
    vi.unstubAllGlobals();
  }
});
