// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createLimixDictation, DictationChunks } from "./limix-dictation";

afterEach(() => vi.unstubAllGlobals());

it("makes ordered bounded PCM chunks and marks a forced cut", () => {
  const clips: Uint8Array[] = [];
  const capture = new DictationChunks(pcm => clips.push(pcm));
  for (let i = 0; i < 180; i++) capture.add(new Float32Array(1600).fill(.2));
  capture.finishChunk();
  expect(clips.length).toBe(2);
  expect(clips.every(clip => clip.byteLength <= 384000 && !(clip.byteLength % 2))).toBe(true);
  expect(capture.forcedBoundary).toBe(true);
  expect(new DataView(clips[0]!.buffer).getInt16(0, true)).toBeGreaterThan(0);
});

function mic() {
  const processor = { onaudioprocess: null as null | ((event: { inputBuffer: { getChannelData(): Float32Array } }) => void), connect: vi.fn(), disconnect: vi.fn() };
  const stop = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop }] })) } });
  vi.stubGlobal("AudioContext", class {
    sampleRate = 16000;
    destination = {};
    resume = async () => {};
    close = async () => {};
    createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    createScriptProcessor = () => processor;
  });
  const frame = (amplitude: number) => processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(1600).fill(amplitude) } });
  const sentence = () => { for (let i = 0; i < 6; i++) frame(.2); for (let i = 0; i < 12; i++) frame(0); };
  return { frame, sentence, stop };
}

it("captures manual dictation through one ordered queue and emits one complete transcript", async () => {
  const fixture = mic();
  const recognize = vi.fn().mockResolvedValueOnce({ text: "Xin chào." }).mockResolvedValueOnce({ text: "Chưa cập nhật." });
  const d = createLimixDictation(recognize);
  const line = vi.fn(), end = vi.fn();
  d.onSpeechTranscript(line); d.onSpeechEnd(end);
  await d.speechStart();
  fixture.sentence(); fixture.sentence();
  expect(line).not.toHaveBeenCalled();
  await d.speechFinish();
  expect(recognize).toHaveBeenCalledTimes(2);
  expect(line).toHaveBeenCalledExactlyOnceWith({ text: "Xin chào. Chưa cập nhật.", partial: false });
  expect(end).toHaveBeenCalledExactlyOnceWith({ code: 0, reason: "completed" });
  expect(fixture.stop).toHaveBeenCalledOnce();
});

it("reports an unclear chunk as incomplete rather than a successful auto-send", async () => {
  const fixture = mic();
  const d = createLimixDictation(vi.fn().mockResolvedValueOnce({ text: "Chuẩn bị bản phát hành." }).mockResolvedValueOnce({ text: "" }));
  const line = vi.fn(), end = vi.fn();
  d.onSpeechTranscript(line); d.onSpeechEnd(end);
  await d.speechStart(); fixture.sentence(); fixture.sentence();
  await d.speechFinish();
  expect(line).toHaveBeenCalledOnce();
  expect(end).toHaveBeenCalledWith(expect.objectContaining({ code: 1 }));
});

it("cancel aborts a pending upload and ignores the late matching text", async () => {
  const fixture = mic();
  let resolve!: (value: { text: string }) => void;
  const recognize = vi.fn((_pcm: Uint8Array, _signal: AbortSignal) => new Promise<{ text: string }>(r => { resolve = r; }));
  const d = createLimixDictation(recognize);
  const line = vi.fn(), end = vi.fn();
  d.onSpeechTranscript(line); d.onSpeechEnd(end);
  await d.speechStart(); fixture.sentence();
  await Promise.resolve();
  expect(recognize).toHaveBeenCalledOnce();
  const finish = d.speechFinish();
  await d.speechStop();
  expect(recognize.mock.calls[0]?.[1]?.aborted).toBe(true);
  resolve({ text: "late" });
  await finish;
  expect(line).not.toHaveBeenCalled();
  expect(end).not.toHaveBeenCalled();
});

it("uses microphone echo/noise controls and does not report a forced recording cap as complete", async () => {
  const fixture = mic();
  const transcribe = vi.fn(async () => ({ text: "Một đoạn đã nghe." }));
  const d = createLimixDictation(transcribe);
  const end = vi.fn();
  d.onSpeechEnd(end);
  await d.speechStart();
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  for (let i = 0; i < 600; i++) fixture.frame(.2);
  await d.speechFinish();
  expect(end).toHaveBeenCalledWith(expect.objectContaining({ code: 1 }));
  expect(fixture.stop).toHaveBeenCalledOnce();
});
