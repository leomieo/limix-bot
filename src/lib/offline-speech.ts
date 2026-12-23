import { createClip, createEndpointer, encodeWav, rms, SAMPLE_RATE } from "./fish-speech";

export function likelyPlayback(text: string, playback: string): boolean {
  const clean = (input: string) => input.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const words = clean(text);
  if (!words) return true;
  return words.length >= 6 && (" " + clean(playback) + " ").includes(" " + words + " ");
}

export function pcmAt16k(input: Float32Array, rate: number): Float32Array {
  if (rate === SAMPLE_RATE) return new Float32Array(input);
  const ratio = rate / SAMPLE_RATE;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * ratio);
    const b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += input[j] ?? 0;
    out[i] = sum / (b - a);
  }
  return out;
}

export function createLocalSpeechCapture(rate: number, frameSamples: number, callbacks: {
  began(): void;
  utterance(pcm: Uint8Array<ArrayBuffer>): void;
  capped?(): void;
}) {
  const frameMs = frameSamples * 1000 / rate;
  let end = createEndpointer(475, frameMs);
  let clip = createClip(frameMs);
  let voiced = false;
  let count = 0;
  let discardUntilQuiet = false;
  let quietMs = 0;
  const reset = () => {
    end = createEndpointer(475, frameMs);
    clip = createClip(frameMs);
    voiced = false;
    count = 0;
  };
  return {
    reset,
    feed(input: Float32Array) {
      const frame = pcmAt16k(input, rate);
      const level = rms(frame);
      // Once the cap cut a phrase, consume its tail instead of sending a partial command.
      if (discardUntilQuiet) {
        quietMs = level <= 0.015 ? quietMs + frameMs : 0;
        if (quietMs >= 475) { discardUntilQuiet = false; quietMs = 0; reset(); }
        return;
      }
      const heard = end(level);
      clip.push(frame, level, heard);
      if (heard === "speaking" && !voiced) {
        voiced = true;
        callbacks.began();
      }
      if (voiced) count++;
      if (voiced && count * frameMs >= 10_800) {
        reset();
        discardUntilQuiet = true;
        quietMs = 0;
        callbacks.capped?.();
        return;
      }
      if (heard === "done") {
        const frames = voiced ? clip.frames() : [];
        reset();
        if (frames.length) callbacks.utterance(encodeWav(frames).subarray(44, 44 + 384_000));
      }
    },
  };
}

export function openOfflineMicrophone() {
  const audio = new AudioContext();
  void audio.resume().catch(() => {});
  const mic = navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  return { audio, mic };
}
