// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bot, Message } from "@/state/store";

const fx = vi.hoisted(() => ({
  end: vi.fn(() => new Promise<void>(() => {})), firstAudio: vi.fn(), failAudio: vi.fn(), ring: vi.fn(), stopRing: vi.fn(), api: vi.fn(), dispatch: vi.fn(), push: vi.fn(), cancel: vi.fn(), stop: vi.fn(), close: vi.fn(),
  context: { onaudioprocess: null as null | ((event: { inputBuffer: { getChannelData(): Float32Array } }) => void), connect: vi.fn(), disconnect: vi.fn() },
}));
vi.mock("@/state/store", async (original) => ({
  ...await original<typeof import("@/state/store")>(),
  api: fx.api,
  useStore: () => ({ dispatch: fx.dispatch }),
  visibleMessages: (bot: Bot) => bot.messages,
}));
vi.mock("@/lib/live-pcm-voice", () => ({
  createLivePcmVoice: (_context: unknown, opts: { onFirstAudio?: () => void }, onError: () => void) => {
    fx.firstAudio.mockImplementation(() => opts.onFirstAudio?.());
    fx.failAudio.mockImplementation(onError);
    return { push: fx.push, cancel: fx.cancel, end: fx.end };
  },
}));
vi.mock("@/lib/call-ringback", () => ({ startCallRingback: fx.ring }));
vi.mock("./Avatar", () => ({ BotAvatar: () => null }));
vi.mock("./PendingApproval", () => ({ pendingApprovals: () => [] }));
import { OfflineCall, startOfflineCall } from "./OfflineCall";
import { endCall } from "@/lib/call";
import { LocalCallHandoff } from "./LocalCallHandoff";
import { showCallHandoff } from "@/lib/call-handoff";
import { keepCallScreenAwake } from "@/lib/call-screen-wake";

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

it.each(["connected", "hang-up", "unready", "no-audio"] as const)("rings and greets only a connected Limix Voice call (%s)", async (outcome) => {
  vi.clearAllMocks();
  fx.api.mockReset();
  fx.ring.mockReturnValue(fx.stopRing);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  let report!: (result: { ready: boolean }) => void;
  fx.api.mockReturnValueOnce(new Promise(resolve => { report = resolve; }));
  const mic = vi.fn(async () => ({ getTracks: () => [{ stop: fx.stop }] }));
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: mic } });
  vi.stubGlobal("AudioContext", class {
    sampleRate = 16000;
    destination = {};
    resume = async () => {};
    close = async () => {};
    createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    createScriptProcessor = () => fx.context;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const bot = { id:"ring-bot", threadId:"call-thread", name:"Pilot", messages:[] } as unknown as Bot;
  try {
    await act(async () => { startOfflineCall(bot.id, bot.threadId!, true); root.render(createElement(OfflineCall,{bot})); });
    expect(container.textContent).toContain("Calling");
    expect(fx.ring).toHaveBeenCalledOnce();
    expect(fx.push).not.toHaveBeenCalled();
    if (outcome === "hang-up") await act(async () => { endCall(bot.id); root.render(null); });
    await act(async () => report({ready:outcome !== "unready"}));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    if (outcome === "connected" || outcome === "no-audio") {
      expect(fx.push).toHaveBeenCalledOnce();
      expect(fx.stopRing).not.toHaveBeenCalled();
      await act(async () => { if (outcome === "connected") fx.firstAudio(); else fx.failAudio(); });
    }
    expect(fx.stopRing).toHaveBeenCalled();
    expect(fx.dispatch).not.toHaveBeenCalled();
    if (outcome === "connected") {
      expect(fx.push).toHaveBeenCalledOnce();
      expect(container.textContent).not.toContain("Calling");
      const speak = () => {
        for (let i = 0; i < 8; i++) fx.context.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.15) } });
        for (let i = 0; i < 9; i++) fx.context.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048) } });
      };
      fx.api.mockResolvedValueOnce({ text: "" });
      await act(async () => speak());
      expect(fx.dispatch).not.toHaveBeenCalled();
      expect(container.textContent).toContain("hear that clearly");
      fx.api.mockResolvedValueOnce({ text: "Only draft, do not publish." });
      await act(async () => speak());
      expect(fx.dispatch).toHaveBeenCalledOnce();
      const send = fx.dispatch.mock.calls[0]?.[0];
      const accepted = { id: "accepted", role: "user", kind: "text", sendId: send.sendId, text: send.text } as Message;
      await act(async () => { endCall(bot.id); root.render(createElement(LocalCallHandoff, { bot: { ...bot, messages: [accepted] } })); });
      expect(container.querySelector("textarea")?.value).toContain("Only draft, do not publish.");
      await act(async () => showCallHandoff(null));
    } else if (outcome === "no-audio") {
      expect(container.textContent).toContain("Could not connect");
      expect(fx.stop).toHaveBeenCalled();
    } else expect(fx.push).not.toHaveBeenCalled();
  } finally {
    await act(async () => { endCall(bot.id); root.unmount(); });
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});


it("shows only the ended call's accepted messages and lets the user dismiss the private draft", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const bot = { id: "b", threadId: "t", messages: [
    { id: "u", role: "user", kind: "text", text: "Only prepare a draft.", sendId: "s" },
    { id: "typed", role: "user", kind: "text", text: "Deploy production.", sendId: "other" },
    { id: "reply", role: "bot", kind: "text", text: "Waiting until tomorrow.", requestMessageId: "u" },
  ] } as unknown as Bot;
  try {
    await act(async () => { showCallHandoff({ id: "c", botId: "b", threadId: "t", sendIds: ["s"] }); root.render(createElement(LocalCallHandoff, { bot })); });
    const value = container.querySelector("textarea")?.value;
    expect(value).toContain("Only prepare a draft.");
    expect(value).toContain("Waiting until tomorrow.");
    expect(value).not.toContain("Deploy production.");
    await act(async () => root.render(createElement(LocalCallHandoff, { bot: { ...bot, threadId: "different" } })));
    expect(container.querySelector("textarea")).toBeNull();
    await act(async () => root.render(createElement(LocalCallHandoff, { bot })));
    await act(async () => container.querySelector("button")?.click());
    expect(container.querySelector("textarea")).toBeNull();
  } finally {
    await act(async () => { showCallHandoff(null); root.unmount(); });
    container.remove();
    vi.unstubAllGlobals();
  }
});

it("reads matching progress while busy and does not lose the final reply after two minutes", async () => {
  vi.clearAllMocks();
  fx.api.mockReset();
  fx.end.mockImplementation(async () => {});
  fx.api.mockResolvedValue({ text: "Find five articles." });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop: fx.stop }] }) } });
  let context!: { state: string };
  vi.stubGlobal("AudioContext", class {
    sampleRate = 16000;
    state = "running";
    constructor() { context = this; }
    destination = {};
    resume = async () => { this.state = "running"; };
    close = async () => fx.close();
    createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    createScriptProcessor = () => fx.context;
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const bot = { id: "long-bot", threadId: "thread", name: "Pilot", messages: [] } as unknown as Bot;
  try {
    await act(async () => { startOfflineCall(bot.id, bot.threadId!); root.render(createElement(OfflineCall, { bot })); });
    await act(async () => {
      for (let i = 0; i < 8; i++) fx.context.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.15) } });
      for (let i = 0; i < 9; i++) fx.context.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048) } });
    });
    const sendId = fx.dispatch.mock.calls[0]?.[0]?.sendId;
    expect(sendId).toBeTruthy();
    const user = { id: "user", role: "user", kind: "text", sendId } as Message;
    const progress = { id: "progress", role: "bot", kind: "text", text: "I will look for articles.", requestMessageId: "user" } as Message;
    const unrelated = { id: "unrelated", role: "bot", kind: "text", text: "Do not read this.", requestMessageId: "different" } as Message;
    const busyBot = { ...bot, busy: true, messages: [user, progress, unrelated] };
    await act(async () => root.render(createElement(OfflineCall, { bot: busyBot })));
    expect(fx.push).toHaveBeenCalledExactlyOnceWith("I will look for articles.");
    await act(async () => vi.advanceTimersByTimeAsync(180_000));
    const final = { id: "final", role: "bot", kind: "text", text: "Here are the five articles.", requestMessageId: "user", turnTerminal: true } as Message;
    const completed = { ...busyBot, busy: false, messages: [...busyBot.messages, final] };
    context.state = "suspended";
    await act(async () => root.render(createElement(OfflineCall, { bot: completed })));
    expect(fx.push).toHaveBeenCalledTimes(1);
    const resume = [...container.querySelectorAll("button")].find(b => b.textContent === "Resume audio");
    expect(resume).toBeTruthy();
    await act(async () => resume?.click());
    expect(fx.push.mock.calls.map(([text]) => text)).toEqual(["I will look for articles.", "Here are the five articles."]);
    await act(async () => root.render(createElement(OfflineCall, { bot: { ...completed } })));
    expect(fx.push).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => { endCall(bot.id); root.unmount(); });
    container.remove();
    fx.end.mockImplementation(() => new Promise<void>(() => {}));
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("reacquires screen wake lock only when visible, releases on hangup and ignores late grants", async () => {
  let visible = true;
  const doc = Object.assign(new EventTarget(), {}) as unknown as Document;
  Object.defineProperty(doc, "visibilityState", { get: () => visible ? "visible" : "hidden" });
  const grants: Array<(value: WakeLockSentinel) => void> = [];
  const nav = { wakeLock: { request: vi.fn(() => new Promise<WakeLockSentinel>(r => grants.push(r))) } } as unknown as Navigator;
  const onChange = vi.fn();
  const sentinel = () => {
    const e = new EventTarget() as unknown as WakeLockSentinel;
    Object.defineProperty(e, "released", { value: false });
    Object.defineProperty(e, "release", { value: vi.fn(async () => {}) });
    return e;
  };
  const stop = keepCallScreenAwake(onChange, doc, nav);
  const first = sentinel();
  grants[0]!(first);
  await Promise.resolve();
  expect(onChange).toHaveBeenLastCalledWith(true);
  visible = false; doc.dispatchEvent(new Event("visibilitychange"));
  expect(first.release).toHaveBeenCalledOnce();
  visible = true; doc.dispatchEvent(new Event("visibilitychange"));
  expect(grants).toHaveLength(2);
  stop();
  const late = sentinel();
  grants[1]!(late);
  await Promise.resolve(); await Promise.resolve();
  expect(late.release).toHaveBeenCalledOnce();
  expect(nav.wakeLock.request).toHaveBeenCalledTimes(2);
});
