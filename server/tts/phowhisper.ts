import type { IncomingMessage } from "node:http";

export const LOCAL_PCM_MAX = 12 * 16_000 * 2;

export function localSttPort(env = process.env): number | undefined {
  const value = env.LIMIX_LOCAL_STT_PORT ?? "";
  if (!/^[1-9][0-9]{0,4}$/.test(value)) return undefined;
  const port = Number(value);
  return port <= 65_535 ? port : undefined;
}

export function dedicatedLocalCall(env = process.env) {
  const port = localSttPort({ LIMIX_LOCAL_STT_PORT: env.LIMIX_LOCAL_CALL_API_PORT });
  const key = env.LIMIX_LOCAL_CALL_API_KEY?.trim();
  const voice = env.LIMIX_LOCAL_CALL_VOICE_ID?.trim();
  return port && key && /^[a-zA-Z0-9_-]{40,96}$/.test(key) && voice && /^[a-z0-9_]{1,64}$/.test(voice)
    ? { port, base: "http://127.0.0.1:" + port, authorization: "Bearer " + key, voice }
    : undefined;
}

export async function readLocalPcm(req: IncomingMessage, size: number): Promise<ArrayBuffer | null> {
  const pcm = new Uint8Array(size);
  let received = 0;
  for await (const chunk of req) {
    const bytes: Buffer = chunk;
    if (received + bytes.length > size) return null;
    pcm.set(bytes, received);
    received += bytes.length;
  }
  return received === size ? pcm.buffer : null;
}

export async function recognizeLocalPcm(port: number, pcm: ArrayBuffer, signal: AbortSignal, authorization?: string) {
  const response = await fetch("http://127.0.0.1:" + port + "/v1/transcribe", {
    method: "POST",
    headers: { "content-type": "application/octet-stream", accept: "application/json", connection: "close", ...(authorization ? { authorization } : {}) },
    body: pcm,
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  });
  if (!response.ok || !response.body || !response.headers.get("content-type")?.startsWith("application/json")) {
    await response.body?.cancel();
    return { status: response.status === 429 ? 429 : 502 } as const;
  }
  const reader = response.body.getReader();
  const output = new Uint8Array(16_384);
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      if (size + next.value.length > output.length) return { status: 502 } as const;
      output.set(next.value, size);
      size += next.value.length;
    }
    const body = JSON.parse(new TextDecoder().decode(output.subarray(0, size))) as { text?: unknown };
    return typeof body.text === "string"
      ? { status: 200, text: body.text.trim().slice(0, 2000) } as const
      : { status: 502 } as const;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
