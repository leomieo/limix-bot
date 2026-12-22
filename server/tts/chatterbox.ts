// The server address and model id are settings, not secrets (the server is the user's own machine): shown in full.
import { readFileSync } from "node:fs";
import { LIMIX_VOICE_KEY, LIMIX_VOICE_ORIGIN } from "../../shared/limix-voice.ts";
import type { Audio, Voice } from "./elevenlabs.ts";

export const DEFAULT_MODEL = "chatterbox-turbo";
export const VIENEU_RUST_MODEL = "vieneu-rust-q8";
export const VIENEU_PCM_RATE = 48000;

/** Most Chatterbox servers speak with one built-in voice unless told otherwise. */
export const FALLBACK_VOICES: Voice[] = [
  { id: "default", label: "Default", description: "the server's built-in Chatterbox voice" },
];

export function apiRoot(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  return /\/v1$/i.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

export function vieNeuAuthorization(baseUrl: string, env = process.env): Record<string, string> {
  const keyFile = env.LIMIX_VIENEU_TOKEN_FILE?.trim();
  const pinned = env.LIMIX_VIENEU_API_ORIGIN?.trim();
  if (!keyFile || !pinned) return {};
  const target = new URL(baseUrl);
  const trusted = new URL(pinned);
  if (trusted.protocol !== "https:" || target.protocol !== "https:" || trusted.origin !== target.origin
    || trusted.username || trusted.password || target.username || target.password
    || trusted.pathname !== "/" || trusted.search || trusted.hash) return {};
  let token: string;
  try { token = readFileSync(keyFile, "utf8").trim(); }
  catch { throw new Error("VieNeu API credential cannot be read"); }
  if (!/^[A-Za-z0-9_-]{40,96}$/.test(token)) throw new Error("VieNeu API credential is invalid");
  return { Authorization: "Bearer " + token };
}

async function safeJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function message(status: number, what: string, body: any): string {
  const theirs =
    (typeof body?.error === "string" && body.error.trim()) ||
    (typeof body?.detail === "string" && body.detail.trim()) ||
    (typeof body?.message === "string" && body.message.trim()) ||
    "";
  return theirs ? `${what} failed: ${theirs}` : `${what} failed (${status})`;
}

async function request(url: string, init: RequestInit, what: string, baseUrl: string): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new Error(`${what} timed out — the Chatterbox server at ${baseUrl.trim()} did not answer`);
    }
    throw new Error(`couldn't reach the Chatterbox server at ${baseUrl.trim()} — check that it is running`);
  }
}

export async function listChatterboxVoices(baseUrl: string, model?: string): Promise<Voice[]> {
  try {
    if (model?.trim() === VIENEU_RUST_MODEL) {
      const res = await request(
        `${apiRoot(baseUrl)}/voices`,
        { headers: { accept: "application/json", ...vieNeuAuthorization(baseUrl) }, redirect: "error", signal: AbortSignal.timeout(10_000) },
        "listing voices", baseUrl,
      );
      if (!res.ok) return [];
      const body = await safeJson(res);
      if (!Array.isArray(body?.presets)) return [];
      return body.presets.slice(0, 128).flatMap((v: any) =>
        typeof v?.id === "string" && /^[a-z0-9_]{1,64}$/.test(v.id) && typeof v.name === "string"
          ? [{ id: v.id, label: v.name.slice(0, 100) }]
          : []);
    }
    try {
      const res = await request(
        `${apiRoot(baseUrl)}/models`,
        { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) },
        "listing voices",
        baseUrl,
      );
      if (res.ok) {
        const body = await safeJson(res);
        const voices = (body?.data ?? [])
          .map((m: any): Voice => ({ id: String(m?.id ?? ""), label: String(m?.id ?? "") }))
          .filter((v: Voice) => v.id);
        if (voices.length) return voices;
      }
    } catch {
    }
    // Some servers (Chatterbox-TTS-Server) list voices here instead.
    const voicesRes = await request(
      `${apiRoot(baseUrl)}/audio/voices`,
      { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) },
      "listing voices",
      baseUrl,
    );
    if (voicesRes.ok) {
      const body = await safeJson(voicesRes);
      const voices = (body?.voices ?? [])
        .map((entry: any): Voice => {
          // Chatterbox-TTS-Server returns filename strings; its docs describe { filename, display_name } objects.
          if (typeof entry === "string") return { id: entry, label: entry };
          const id = String(entry?.filename ?? entry?.id ?? "");
          return { id, label: String(entry?.display_name ?? entry?.name ?? id) };
        })
        .filter((v: Voice) => v.id);
      if (voices.length) return voices;
    }
  } catch {
  }
  return model?.trim() === VIENEU_RUST_MODEL ? [] : FALLBACK_VOICES;
}

/** wav: every browser plays it and every compatible server makes it. The server's own content-type wins. */
export async function synthesizeChatterbox(
  text: string,
  voiceId: string,
  baseUrl: string,
  model?: string,
): Promise<Audio> {
  const res = await request(
    `${apiRoot(baseUrl)}/audio/speech`,
    {
      method: "POST",
      headers: { "content-type": "application/json", accept: "audio/wav",
        ...(model?.trim() === VIENEU_RUST_MODEL ? vieNeuAuthorization(baseUrl) : {}) },
      ...(model?.trim() === VIENEU_RUST_MODEL ? { redirect: "error" } : {}),
      body: JSON.stringify({ model: model?.trim() === VIENEU_RUST_MODEL ? "tts-1-hd" : model?.trim() || DEFAULT_MODEL,
        input: text, voice: voiceId, response_format: "wav" }),
      signal: AbortSignal.timeout(60_000),
    },
    "speaking",
    baseUrl,
  );
  if (!res.ok) throw new Error(message(res.status, "speaking", await safeJson(res)));
  const header = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const mime =
    header === "audio/mpeg" || header === "audio/mp3"
      ? "audio/mpeg"
      : header === "audio/x-wav"
        ? "audio/wav"
        : header.startsWith("audio/")
          ? header
          : "audio/wav";
  return { bytes: new Uint8Array(await res.arrayBuffer()), mime };
}

export async function streamVieNeuPcm(text: string, voice: string, baseUrl: string, signal: AbortSignal, localAuthorization?: string) {
  if (localAuthorization && !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(baseUrl)
    && !(baseUrl === LIMIX_VOICE_ORIGIN && localAuthorization.startsWith("Bearer ") && LIMIX_VOICE_KEY.test(localAuthorization.slice(7)))) {
    throw new Error("Limix Voice credential does not match this gateway");
  }
  const response = await request(`${apiRoot(baseUrl)}/audio/speech`, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", accept: "audio/pcm", connection: "close", ...(localAuthorization ? { authorization: localAuthorization } : vieNeuAuthorization(baseUrl)) },
    body: JSON.stringify({ model: "tts-1-hd", input: text, voice, response_format: "pcm", stream: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
  }, "streaming speech", baseUrl);
  if (!response.ok) throw new Error(message(response.status, "speaking", await safeJson(response)));
  const type = response.headers.get("content-type") ?? "";
  const fields = type.toLowerCase().split(";").map((s) => s.trim());
  if (fields[0] !== "audio/pcm" || !fields.includes("rate=48000") || !fields.includes("bits=16")
    || !fields.includes("channels=1") || !fields.includes("encoding=signed-int") || !response.body) {
    await response.body?.cancel();
    throw new Error("Unexpected VieNeu PCM audio format");
  }
  return response.body;
}
