// A manual recording, not a chat turn. The app sends bounded raw PCM chunks to
// the same authenticated Limix Voice route as calls, never the user's API key.
import { api, ApiError } from "@/state/api";
import { activeLocale } from "./i18n";
import { pcmAt16k } from "./offline-speech";
import type { SpeechBridge } from "./fish-speech";

const RATE = 16_000;
const MAX_SAMPLES = 60 * RATE;
const CHUNK_MAX = 10 * RATE;
const LEAD_SAMPLES = Math.round(.4 * RATE);
const QUIET_SAMPLES = Math.round(.9 * RATE);
const speechCopy = () => activeLocale().startsWith("vi") ? {
  unclear: "Có đoạn chưa nhận rõ. Anh kiểm tra văn bản hoặc ghi lại nhé.",
  failed: "Không chuyển được giọng nói. Anh thử lại nhé.",
  mic: "Không mở được mic. Anh kiểm tra quyền micro nhé.",
} : {
  unclear: "Part of the recording was unclear. Check the draft or record again.",
  failed: "Couldn't transcribe the recording. Please try again.",
  mic: "Couldn't access the microphone. Check microphone permission.",
};

function pcmBytes(frames: Float32Array[]): Uint8Array<ArrayBuffer> {
  const samples = frames.reduce((n, frame) => n + frame.length, 0);
  const out = new DataView(new ArrayBuffer(Math.max(1600, samples) * 2));
  let offset = 0;
  for (const frame of frames) for (const sample of frame) {
    const value = Math.max(-1, Math.min(1, sample));
    out.setInt16(offset, value < 0 ? value * 32768 : value * 32767, true);
    offset += 2;
  }
  return new Uint8Array(out.buffer);
}

/** Prefer pauses, but split continuous speech before the route's 12-second cap.
 * Chunks share no samples. The output is an editable draft, never an automatic send. */
export class DictationChunks {
  private frames: Float32Array[] = [];
  private size = 0;
  private quiet = 0;
  private speech = false;
  samples = 0;
  forcedBoundary = false;
  constructor(private emit: (pcm: Uint8Array<ArrayBuffer>) => void) {}
  add(input: Float32Array) {
    if (this.samples >= MAX_SAMPLES) return true;
    const frame = input.slice(0, Math.min(input.length, MAX_SAMPLES - this.samples));
    if (!frame.length) return this.samples >= MAX_SAMPLES;
    this.samples += frame.length;
    let energy = 0;
    for (const x of frame) energy += x * x;
    const loud = Math.sqrt(energy / frame.length) > .012;
    this.frames.push(frame);
    this.size += frame.length;
    if (loud) { this.speech = true; this.quiet = 0; }
    else if (this.speech) this.quiet += frame.length;
    if (!this.speech) {
      while (this.frames.length > 1 && this.size - this.frames[0]!.length >= LEAD_SAMPLES) {
        this.size -= this.frames.shift()!.length;
      }
    } else if (this.quiet >= QUIET_SAMPLES || this.size >= CHUNK_MAX) {
      if (this.quiet < QUIET_SAMPLES) this.forcedBoundary = true;
      this.finishChunk();
    }
    return this.samples >= MAX_SAMPLES;
  }
  finishChunk() {
    if (this.speech && this.size) this.emit(pcmBytes(this.frames));
    this.frames = [];
    this.size = 0;
    this.quiet = 0;
    this.speech = false;
  }
}

type Line = Parameters<Parameters<SpeechBridge["onSpeechTranscript"]>[0]>[0];
type End = Parameters<Parameters<SpeechBridge["onSpeechEnd"]>[0]>[0];
type Recording = {
  abort: AbortController; chunks: DictationChunks; queue: Promise<void>;
  texts: string[]; unclear: boolean; failed: boolean; closing: boolean; completion?: Promise<void>;
  stream?: MediaStream; audio?: AudioContext; source?: MediaStreamAudioSourceNode;
  processor?: ScriptProcessorNode; timer?: ReturnType<typeof setTimeout>;
};

export function createLimixDictation(transcribe = async (pcm: Uint8Array<ArrayBuffer>, signal: AbortSignal) =>
  api<{ text?: string }>("/api/tts/local-call/transcribe", {
    method: "POST", headers: { "content-type": "application/octet-stream" }, body: pcm, signal, timeoutMs: 14_000,
  })) {
  const lines = new Set<(line: Line) => void>();
  const ends = new Set<(end: End) => void>();
  let current: Recording | undefined;
  const active = (rec: Recording) => current === rec && !rec.abort.signal.aborted;
  const release = (rec: Recording) => {
    clearTimeout(rec.timer);
    if (rec.processor) { rec.processor.onaudioprocess = null; try { rec.processor.disconnect(); } catch {} rec.processor = undefined; }
    try { rec.source?.disconnect(); } catch {}
    rec.source = undefined;
    rec.stream?.getTracks().forEach(t => t.stop());
    rec.stream = undefined;
    if (rec.audio) void rec.audio.close().catch(() => {});
    rec.audio = undefined;
  };
  const end = (rec: Recording, message?: string) => {
    if (!active(rec)) return;
    current = undefined;
    const text = rec.texts.join(" ").trim();
    if (text) for (const fn of lines) fn({ text, partial: false });
    for (const fn of ends) fn(message ? { code: 1, reason: "transcribe-failed", message } : { code: 0, reason: "completed" });
  };
  const finish = (rec: Recording): Promise<void> => {
    if (rec.completion) return rec.completion;
    if (!active(rec)) return Promise.resolve();
    rec.closing = true;
    release(rec);
    rec.chunks.finishChunk();
    rec.completion = rec.queue.then(() => {
      if (!active(rec)) return;
      const copy = speechCopy();
      end(rec, rec.failed ? copy.failed : rec.unclear || rec.chunks.forcedBoundary || !rec.texts.length ? copy.unclear : undefined);
    });
    return rec.completion;
  };
  const enqueue = (rec: Recording, pcm: Uint8Array<ArrayBuffer>) => {
    rec.queue = rec.queue.then(async () => {
      if (!active(rec) || rec.failed) return;
      try {
        let result: { text?: string };
        try { result = await transcribe(pcm, rec.abort.signal); }
        catch (error) {
          if (!(error instanceof ApiError) || error.status !== 429 || !active(rec)) throw error;
          await new Promise(resolve => setTimeout(resolve, 500));
          if (!active(rec)) return;
          result = await transcribe(pcm, rec.abort.signal);
        }
        if (!active(rec)) return;
        if (typeof result.text === "string" && result.text.trim()) rec.texts.push(result.text.trim());
        else rec.unclear = true;
      } catch {
        if (active(rec)) rec.failed = true;
      }
    });
  };
  const stop = async () => {
    const rec = current;
    current = undefined;
    if (rec) { rec.abort.abort(); release(rec); }
  };
  const bridge: SpeechBridge = {
    async speechStart() {
      void stop();
      const rec: Recording = {
        abort: new AbortController(), queue: Promise.resolve(), texts: [], unclear: false, failed: false, closing: false,
        chunks: new DictationChunks(pcm => enqueue(rec, pcm)),
      };
      current = rec;
      try {
        try { rec.audio = new AudioContext({ sampleRate: RATE }); }
        catch { rec.audio = new AudioContext(); }
        void rec.audio.resume().catch(() => {});
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (!active(rec) || rec.closing || !rec.audio) { stream.getTracks().forEach(t => t.stop()); return; }
        rec.stream = stream;
        rec.source = rec.audio.createMediaStreamSource(stream);
        rec.processor = rec.audio.createScriptProcessor(2048, 1, 1);
        rec.processor.onaudioprocess = event => {
          if (!active(rec) || rec.closing || !rec.audio) return;
          if (rec.chunks.add(pcmAt16k(event.inputBuffer.getChannelData(0), rec.audio.sampleRate))) { rec.unclear = true; void finish(rec); }
        };
        rec.source.connect(rec.processor);
        rec.processor.connect(rec.audio.destination);
        rec.timer = setTimeout(() => { rec.unclear = true; void finish(rec); }, 60_000);
      } catch {
        if (!active(rec)) return;
        release(rec);
        end(rec, speechCopy().mic);
      }
    },
    speechStop: stop,
    async speechFinish() { if (current) await finish(current); },
    onSpeechTranscript(cb) { lines.add(cb); return () => { lines.delete(cb); }; },
    onSpeechEnd(cb) { ends.add(cb); return () => { ends.delete(cb); }; },
  };
  return bridge;
}
export const limixDictation = createLimixDictation();
