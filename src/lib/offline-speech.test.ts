import { describe, expect, it, vi } from "vitest";
import { createLocalSpeechCapture, likelyPlayback, pcmAt16k } from "./offline-speech";

describe("local microphone capture", () => {
  it("ignores silence, interrupts on sustained speech and emits one bounded utterance", () => {
    const began = vi.fn();
    const utterance = vi.fn();
    const input = createLocalSpeechCapture(16000, 1024, { began, utterance });
    const quiet = new Float32Array(1024);
    const voiced = new Float32Array(1024).fill(0.1);
    for (let i = 0; i < 20; i++) input.feed(quiet);
    expect(began).not.toHaveBeenCalled();
    for (let i = 0; i < 10; i++) input.feed(voiced);
    expect(began).toHaveBeenCalledOnce();
    for (let i = 0; i < 12; i++) input.feed(quiet);
    expect(utterance).toHaveBeenCalledOnce();
    expect(utterance.mock.calls[0]?.[0].byteLength).toBeLessThanOrEqual(384_000);
    for (let i = 0; i < 12; i++) input.feed(quiet);
    expect(utterance).toHaveBeenCalledOnce();
  });

  it("bounds a long utterance and drops interrupted capture on reset", () => {
    const utterance = vi.fn();
    const input = createLocalSpeechCapture(48000, 2048, { began: () => {}, utterance });
    const voiced = new Float32Array(2048).fill(0.1);
    for (let i = 0; i < 310; i++) input.feed(voiced);
    expect(utterance).toHaveBeenCalledOnce();
    const bins = utterance.mock.calls[0]?.[0] as Uint8Array;
    expect(bins.length).toBeLessThanOrEqual(384_000);
    expect(bins.length % 2).toBe(0);
    input.reset();
    for (let i = 0; i < 25; i++) input.feed(new Float32Array(2048));
    expect(utterance).toHaveBeenCalledOnce();
  });

  it("uses little mono windows and blocks fragments of the current playback", () => {
    expect([...pcmAt16k(new Float32Array([1, 0, -1, 0, 1, -1]), 48000)]).toEqual([0, 0]);
    expect(likelyPlayback("Kiểm tra bản cập nhật", "Em sẽ kiểm tra bản cập nhật, anh nhé.")).toBe(true);
    expect(likelyPlayback("Khoan, dừng đọc", "Em sẽ kiểm tra bản cập nhật.")).toBe(false);
  });
});
