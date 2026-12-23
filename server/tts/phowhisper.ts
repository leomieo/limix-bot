import type { IncomingMessage } from "node:http";
import { isIPv4 } from "node:net";
import { BOOT_CLOUD_SECRETS } from "../cloud-secrets-boot.ts";
import { LIMIX_VOICE_KEY, LIMIX_VOICE_ORIGIN, type LimixVoiceRoute } from "../../shared/limix-voice.ts";

export const LOCAL_PCM_MAX = 12 * 16_000 * 2;

export function localSttPort(env = process.env): number | undefined {
  const value = env.LIMIX_LOCAL_STT_PORT ?? "";
  if (!/^[1-9][0-9]{0,4}$/.test(value)) return undefined;
  const port = Number(value);
  return port <= 65_535 ? port : undefined;
}

const bootVoiceKey = BOOT_CLOUD_SECRETS.LIMIX_LOCAL_CALL_API_KEY ?? process.env.LIMIX_LOCAL_CALL_API_KEY;

export function pinnedPrivateVoiceOrigin(env = process.env): string | undefined {
  const pinned = env.LIMIX_LOCAL_CALL_API_ORIGIN?.trim();
  if (!pinned) return undefined;
  try {
    const target = new URL(pinned);
    if (target.protocol !== "https:" || target.username || target.password || target.pathname !== "/" ||
        target.search || target.hash || !isIPv4(target.hostname) || ![target.origin, target.origin + "/"].includes(pinned)) return undefined;
    const [a, b] = target.hostname.split(".").map(Number);
    if (!(a === 10 || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168))) return undefined;
    return target.origin;
  } catch { return undefined; }
}

export function dedicatedLocalCall(env = process.env) {
  const port = localSttPort({ LIMIX_LOCAL_STT_PORT: env.LIMIX_LOCAL_CALL_API_PORT });
  const key = (env === process.env ? bootVoiceKey ?? env.LIMIX_LOCAL_CALL_API_KEY : env.LIMIX_LOCAL_CALL_API_KEY)?.trim();
  const voice = env.LIMIX_LOCAL_CALL_VOICE_ID?.trim();
  const base = env.LIMIX_LOCAL_CALL_API_ORIGIN?.trim() ? pinnedPrivateVoiceOrigin(env) : port ? "http://127.0.0.1:" + port : undefined;
  return base && key && !LIMIX_VOICE_KEY.test(key) && /^[a-zA-Z0-9_-]{40,96}$/.test(key) && voice && /^[a-z0-9_]{1,64}$/.test(voice)
    ? { port: base.startsWith("http:") ? port : undefined, base, authorization: "Bearer " + key, voice }
    : undefined;
}

export function limixCallService(publicKey?: string, env = process.env, route: LimixVoiceRoute = "auto") {
  const key = publicKey?.trim();
  if (route === "private") return dedicatedLocalCall(env);
  if (route === "public" || key) return key && LIMIX_VOICE_KEY.test(key)
    ? { base: LIMIX_VOICE_ORIGIN, port: undefined, authorization: "Bearer " + key, voice: "truc_ly" }
    : undefined;
  return dedicatedLocalCall(env);
}

export async function verifyLimixVoiceKey(key: string) {
  if (!LIMIX_VOICE_KEY.test(key)) return false;
  const result = await fetch(LIMIX_VOICE_ORIGIN + "/v1/voices", {
    headers: { authorization: "Bearer " + key }, redirect: "error", signal: AbortSignal.timeout(7_000),
  });
  await result.body?.cancel().catch(() => {});
  if (result.status === 401 || result.status === 403) return false;
  if (!result.ok) throw new Error("Limix Voice is not available");
  return true;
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

export function isPinnedVoiceAuthorization(base: string, authorization?: string): boolean {
  if (!authorization?.startsWith("Bearer ")) return false;
  const key = authorization.slice(7);
  if (LIMIX_VOICE_KEY.test(key)) return base === LIMIX_VOICE_ORIGIN;
  return /^[A-Za-z0-9_-]{40,96}$/.test(key) &&
    (/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base) || base === pinnedPrivateVoiceOrigin());
}

export async function recognizeLocalPcm(target: number | string, pcm: ArrayBuffer, signal: AbortSignal, authorization?: string) {
  if (typeof target !== "number" && !isPinnedVoiceAuthorization(target, authorization)) {
    throw new Error("Invalid Limix Voice target");
  }
  const base = typeof target === "number" ? "http://127.0.0.1:" + target : target;
  const response = await fetch(base + "/v1/transcribe", {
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
