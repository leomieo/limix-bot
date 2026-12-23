import { afterEach, expect, it, vi } from "vitest";
import { createLivePcmVoice, decodePcm16 } from "./live-pcm-voice";

afterEach(() => vi.unstubAllGlobals());

it("decodes signed little-endian PCM at the declared amplitude", () => {
  expect([...decodePcm16(Uint8Array.from([0, 128, 0, 64, 0, 0, 77]))]).toEqual([-1, 0.5, 0]);
});

it("starts the first chunk before EOF and stops the output on interrupt", async () => {
  const source = { buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null };
  const context = {
    state: "running", currentTime: 0, destination: {},
    createBuffer: vi.fn(() => ({ copyToChannel: vi.fn(), duration: 0.04 })),
    createBufferSource: vi.fn(() => source),
  } as unknown as AudioContext;
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { upstream = c; } });
  const request = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(body, {
    headers: { "content-type": "audio/pcm; rate=48000; bits=16; channels=1" },
  })));
  vi.stubGlobal("fetch", request);
  const error = vi.fn();
  const first = vi.fn();
  const voice = createLivePcmVoice(context, { voiceId: "truc_ly", onFirstAudio: first }, error);
  voice.push("Chào anh");
  expect(first).not.toHaveBeenCalled();
  upstream.enqueue(new Uint8Array(3841));
  await vi.waitFor(() => expect(source.start).toHaveBeenCalledTimes(1));
  expect(first).toHaveBeenCalledOnce();
  expect(first.mock.invocationCallOrder[0]).toBeLessThan(source.start.mock.invocationCallOrder[0]!);
  expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toMatchObject({format:"pcm",voiceId:"truc_ly"});
  voice.cancel();
  expect(source.stop).toHaveBeenCalledTimes(1);
  upstream.close();
  await voice.end();
  expect(error).not.toHaveBeenCalled();
});


it("reports empty successful PCM without falsely connecting", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(), {
    headers: { "content-type": "audio/pcm; rate=48000; bits=16; channels=1" },
  })));
  const context = { state: "running", currentTime: 0 } as AudioContext;
  const first = vi.fn(), error = vi.fn();
  const voice = createLivePcmVoice(context, { onFirstAudio: first }, error);
  voice.push("Chào anh");
  await voice.end();
  expect(first).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledOnce();
});
