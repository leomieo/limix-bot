import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveLocalVoice, watchLiveSpeech } from "./live-local-voice";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

function fixture() {
  const stream = { push: vi.fn(), end: vi.fn(() => new Promise<void>(() => {})), cancel: vi.fn() };
  return { stream, voice: new LiveLocalVoice(() => stream) };
}

describe("Live local voice", () => {
  it("feeds complete sentences before the rest of the response", () => {
    vi.useFakeTimers();
    const { stream, voice } = fixture();
    voice.add("Em đang");
    expect(stream.push).not.toHaveBeenCalled();
    voice.add(" kiểm tra. Kết quả");
    expect(stream.push).toHaveBeenCalledWith("Em đang kiểm tra.");
    vi.advanceTimersByTime(500);
    expect(stream.push).toHaveBeenLastCalledWith("Kết quả");
  });

  it("flushes final short input immediately without duplicating the timer", () => {
    vi.useFakeTimers();
    const { stream, voice } = fixture();
    voice.add("Vâng.");
    expect(stream.push).not.toHaveBeenCalled();
    voice.finishInput();
    expect(stream.push).toHaveBeenCalledExactlyOnceWith("Vâng.");
    vi.advanceTimersByTime(500);
    expect(stream.push).toHaveBeenCalledOnce();
    expect(stream.end).toHaveBeenCalledOnce();
  });

  it("drops buffered and late output after interruption; resumes on input", () => {
    vi.useFakeTimers();
    const { stream, voice } = fixture();
    voice.add("Em đang đọc. Phần cũ");
    voice.interrupt();
    expect(stream.cancel).toHaveBeenCalledOnce();
    voice.add("không phát.");
    vi.advanceTimersByTime(500);
    expect(stream.push).toHaveBeenCalledOnce();
    voice.heard();
    voice.add("Câu mới. ");
    expect(stream.push).toHaveBeenLastCalledWith("Câu mới.");
  });

  it("cancels already draining audio even without buffered text", () => {
    vi.useFakeTimers();
    const { stream, voice } = fixture();
    voice.add("Đang đọc");
    vi.advanceTimersByTime(500);
    voice.interrupt();
    expect(stream.cancel).toHaveBeenCalledOnce();
  });

  it("keeps the next sentence queued until earlier audio drains", async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    const first = { push: vi.fn(), cancel: vi.fn(), end: () => new Promise<void>((resolve) => { finish = resolve; }) };
    const second = { push: vi.fn(), cancel: vi.fn(), end: async () => {} };
    const voice = new LiveLocalVoice(vi.fn().mockReturnValueOnce(first).mockReturnValue(second));
    voice.add("Câu đầu");
    vi.advanceTimersByTime(500);
    voice.add("Câu sau. ");
    expect(second.push).not.toHaveBeenCalled();
    finish();
    await Promise.resolve();
    expect(second.push).toHaveBeenCalledWith("Câu sau.");
    expect(first.cancel).not.toHaveBeenCalled();
    voice.close();
  });

  it("closes on hangup and drops any unsaid text", () => {
    vi.useFakeTimers();
    const { stream, voice } = fixture();
    voice.add("Không được phát");
    voice.close();
    voice.add("Cũng không");
    vi.advanceTimersByTime(500);
    expect(stream.push).not.toHaveBeenCalled();
  });
});

it("detects sustained mic input without sending audio or reacting to short noise", () => {
  vi.useFakeTimers();
  let level = 0.06;
  let listen = true;
  const close = vi.fn(async () => {});
  const callback = vi.fn();
  vi.stubGlobal("AudioContext", function FakeContext() {
    return { state: "running", close, resume: async () => {},
      createMediaStreamSource: () => ({ connect: () => {} }),
      createAnalyser: () => ({ fftSize: 1024, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(level) }),
    };
  });
  const stop = watchLiveSpeech({} as MediaStream, () => listen, callback);
  vi.advanceTimersByTime(96);
  expect(callback).not.toHaveBeenCalled();
  level = 0.01;
  vi.advanceTimersByTime(64);
  level = 0.06;
  vi.advanceTimersByTime(160);
  expect(callback).toHaveBeenCalledOnce();
  listen = false;
  vi.advanceTimersByTime(640);
  expect(callback).toHaveBeenCalledOnce();
  stop();
  expect(close).toHaveBeenCalledOnce();
});
