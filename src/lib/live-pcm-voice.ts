import type { LiveVoiceStream } from "./live-local-voice";

const RATE = 48_000;
const MIN_PACKET = 3840;
const MAX_PACKET = 24_000;

export function decodePcm16(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const input = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const result = new Float32Array(Math.floor(bytes.byteLength / 2));
  for (let i = 0; i < result.length; i++) result[i] = input.getInt16(i * 2, true) / 32768;
  return result;
}

export function createLivePcmVoice(
  context: AudioContext,
  opts: { voiceId?: string; localCall?: boolean; onFirstAudio?: () => void },
  onError: () => void,
): LiveVoiceStream {
  const controller = new AbortController();
  const nodes = new Set<AudioBufferSourceNode>();
  let next = 0;
  let chain = Promise.resolve();
  let closed = false;
  let started = false;

  function cancel() {
    controller.abort();
    for (const node of nodes) {
      try { node.stop(); } catch {}
    }
    nodes.clear();
  }

  async function schedule(bytes: Uint8Array) {
    while (!controller.signal.aborted && next > context.currentTime + 1.25) {
      if (context.state !== "running") throw new Error("Local audio is suspended");
      await new Promise<void>((resolve) => setTimeout(resolve, 25));
    }
    if (controller.signal.aborted || !bytes.length) return;
    if (context.state !== "running") throw new Error("Local audio is suspended");
    const frames = decodePcm16(bytes);
    const audio = context.createBuffer(1, frames.length, RATE);
    audio.copyToChannel(frames, 0);
    const node = context.createBufferSource();
    node.buffer = audio;
    node.connect(context.destination);
    node.onended = () => { nodes.delete(node); node.disconnect(); };
    nodes.add(node);
    next = Math.max(next, context.currentTime + 0.025);
    if (!started) {
      started = true;
      opts.onFirstAudio?.();
    }
    node.start(next);
    next += audio.duration;
  }

  async function render(text: string) {
    if (controller.signal.aborted) return;
    const response = await fetch("/api/tts/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, voiceId: opts.voiceId, format: "pcm", ...(opts.localCall ? { localCall: true } : {}) }),
      signal: controller.signal,
    });
    const type = response.headers.get("content-type")?.split(";").map((s) => s.trim());
    if (!response.ok || type?.[0] !== "audio/pcm" || !type.includes("rate=48000") ||
      !type.includes("bits=16") || !type.includes("channels=1") || !response.body) {
      await response.body?.cancel();
      throw new Error("Local speech stream was unavailable");
    }
    const reader = response.body.getReader();
    let pending = new Uint8Array(0);
    let received = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        received += part.value.length;
        const merged = new Uint8Array(pending.length + part.value.length);
        merged.set(pending);
        merged.set(part.value, pending.length);
        let offset = 0;
        while (merged.length - offset >= MIN_PACKET) {
          const length = Math.min(MAX_PACKET, merged.length - offset) & ~1;
          await schedule(merged.subarray(offset, offset + length));
          offset += length;
        }
        pending = merged.slice(offset);
      }
      if (!received && !controller.signal.aborted) throw new Error("Empty PCM stream");
      if (pending.length & 1) throw new Error("Incomplete PCM sample");
      await schedule(pending);
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  return {
    push: (text) => {
      if (closed || controller.signal.aborted) return;
      chain = chain.then(() => render(text)).catch(() => {
        if (!controller.signal.aborted) onError();
        cancel();
      });
    },
    end: async () => {
      closed = true;
      await chain;
      while (nodes.size && !controller.signal.aborted) {
        if (context.state !== "running") { onError(); cancel(); break; }
        await new Promise<void>((resolve) => setTimeout(resolve, 25));
      }
    },
    cancel,
  };
}
