// The voice routes: whether a voice is ready, the provider's voices (searched, or one pasted by ID or link), adding an
// ElevenLabs Voice Library voice to My Voices, speaking a line, and hearing speech. Scopes are keyed by path in server/request-auth.ts.
import { once } from "node:events";
import { ownerOrAdmin, type RequestAuth } from "../request-auth.ts";
import type { VoiceAccountAccess } from "../tts/limix-voice-account.ts";
import { limixCallService, LOCAL_PCM_MAX, localSttPort, readLocalPcm, recognizeLocalPcm } from "../tts/phowhisper.ts";
import { streamVieNeuPcm, VIENEU_PCM_RATE, VIENEU_RUST_MODEL } from "../tts/chatterbox.ts";
import type { AppConfig } from "../config.ts";
import { redactSecretsInText } from "../redact.ts";
import * as fish from "../tts/fish.ts";
import { voiceFailure } from "../tts/errors.ts";
import * as tts from "../tts/index.ts";
import { toUtterances, VOICE_FIRST_BLOCK_MAX_CHARS } from "../tts/speech-text.ts";
import { userError, userErrorFields } from "../user-errors.ts";
import { PASS, type RouteHandler } from "./table.ts";

/** About six minutes of 16 kHz mono 16-bit PCM. */
export const TRANSCRIBE_MAX_BYTES = 12 * 1024 * 1024;

export interface TtsRouteDeps {
  config(): AppConfig;
  voiceAccess?(): Promise<VoiceAccountAccess>;
}

export function createTtsRoutes(deps: TtsRouteDeps): RouteHandler {
  let localTranscriptions = 0;
  let dedicatedSpeakers = 0;
  const accessFor = async (auth: RequestAuth) => !ownerOrAdmin(auth) ? "guest" : deps.voiceAccess ? deps.voiceAccess() : "local";
  const selectVoice = (cfg: AppConfig, access: VoiceAccountAccess | "local" | "guest") => {
    if (access === "guest") return undefined;
    const chosen = cfg.tts?.limixVoiceRoute ?? "auto";
    if (access === "internal" && chosen === "auto") {
      return limixCallService(cfg.tts?.limixVoiceKey, process.env, "private");
    }
    if (access !== "internal" && access !== "local") {
      if (chosen === "private") return undefined;
      return limixCallService(cfg.tts?.limixVoiceKey, process.env, "public");
    }
    return limixCallService(cfg.tts?.limixVoiceKey, process.env, chosen);
  };
  return async ({ req, res, url, path, method, json, readBody, auth }) => {
    if (!path.startsWith("/api/tts/")) return PASS;
    const cfg = deps.config();
    if (method === "GET" && path === "/api/tts/limix-account") {
      const access = await accessFor(auth);
      res.setHeader("cache-control", "no-store");
      return json(res, 200, { access, ready: Boolean(selectVoice(cfg, access)) });
    }
    if (method === "POST" && path === "/api/tts/prepare") {
      const body = await readBody(req);
      // Replies speak while they are still being written, from text no stored message has scrubbed yet: held secrets
      // are known only here, so they are masked here. The first block is short so the first sound comes soon.
      const text = redactSecretsInText(String(body.text ?? ""));
      return json(res, 200, {
        ready: tts.voiceReady(cfg, typeof body.voiceId === "string" ? body.voiceId : undefined),
        utterances: toUtterances(text, { firstBlockMaxChars: VOICE_FIRST_BLOCK_MAX_CHARS }),
      });
    }
    if (method === "GET" && path === "/api/tts/voices") {
      try {
        const search = {
          query: url.searchParams.get("q")?.slice(0, 200),
          current: url.searchParams.get("current") ?? undefined,
        };
        return json(res, 200, { voices: await tts.listVoices(cfg, undefined, search) });
      } catch (e) {
        return json(res, 200, { voices: [], error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (method === "POST" && path === "/api/tts/voices/add") {
      const body = await readBody(req);
      const id = (value: unknown) => (typeof value === "string" && /^[A-Za-z0-9]{1,128}$/.test(value) ? value : "");
      const publicOwnerId = id(body.publicOwnerId);
      const voiceId = id(body.voiceId);
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
      if (!publicOwnerId || !voiceId || !name) return json(res, 400, { error: "publicOwnerId, voiceId and name required" });
      try {
        return json(res, 200, { voiceId: await tts.addSharedVoice(cfg, publicOwnerId, voiceId, name) });
      } catch (e) {
        return json(res, 502, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (method === "POST" && path === "/api/tts/speak") {
      const body = await readBody(req);
      const rawText = String(body.text ?? "").trim();
      if (!rawText) return json(res, 400, { error: "text required" });
      // A hard ceiling, so an arbitrary local request cannot turn the hosted voice account into an unbounded billable job.
      if (rawText.length > 500) return json(res, 413, userError("serverError.voice.utteranceTooLong"));
      const text = redactSecretsInText(rawText);
      const voice = typeof body.voiceId === "string" ? body.voiceId : undefined;
      const pcm = body.format === "pcm";
      const dedicated = body.localCall === true;
      const local = dedicated ? selectVoice(cfg, await accessFor(auth)) : undefined;
      if (dedicated && (!pcm || !local)) return json(res, 409, { error: "Local call voice is not configured" });
      if (dedicated && dedicatedSpeakers >= 2) return json(res, 429, { error: "Local call voice is busy" });
      const rustBase = local?.base ?? cfg.tts?.baseUrl?.trim();
      if (pcm && !local && (tts.voiceProvider(cfg) !== "chatterbox" || cfg.tts?.model?.trim() !== VIENEU_RUST_MODEL || !rustBase)) {
        return json(res, 409, { error: "PCM streaming requires the configured VieNeu Rust voice server" });
      }
      const controller = new AbortController();
      const cancel = () => { if (!res.writableEnded) controller.abort(); };
      res.on("close", cancel);
      if (dedicated) dedicatedSpeakers++;
      try {
        if (pcm && rustBase) {
          const selected = local?.voice ?? (voice || cfg.tts?.voice);
          if (!selected) return json(res, 409, { error: "Select a VieNeu voice first" });
          const stream = await streamVieNeuPcm(text, selected, rustBase, controller.signal, local?.authorization);
          const reader = stream.getReader();
          let bytes = 0;
          try {
            res.writeHead(200, { "content-type": `audio/pcm; rate=${VIENEU_PCM_RATE}; bits=16; channels=1`,
              "cache-control": "no-store", "x-accel-buffering": "no" });
            for (;;) {
              const frame = await reader.read();
              if (frame.done) break;
              bytes += frame.value.byteLength;
              if (bytes > 60 * VIENEU_PCM_RATE * 2) throw new Error("Voice stream exceeded its limit");
              if (!res.write(frame.value)) await once(res, "drain", { signal: controller.signal });
            }
            res.end();
          } finally {
            await reader.cancel().catch(() => undefined);
            reader.releaseLock();
          }
          return;
        }
        const audio = await tts.speak(cfg, text, voice, undefined, controller.signal);
        if (controller.signal.aborted) return;
        res.writeHead(200, {
          "content-type": audio.mime,
          "content-length": String(audio.bytes.byteLength),
          "cache-control": "no-store",
        });
        res.end(Buffer.from(audio.bytes));
        return;
      } catch (e) {
        if (controller.signal.aborted) return;
        if (res.headersSent) { res.destroy(); return; }
        if (dedicated) return json(res, 502, { error: "Limix Voice is unavailable" });
        const failure = voiceFailure(e);
        if (failure) return json(res, failure.status, failure.body);
        return json(res, 502, { error: e instanceof Error ? e.message : String(e) });
      } finally {
        if (dedicated) dedicatedSpeakers--;
        res.off("close", cancel);
      }
    }
    if (method === "POST" && (path === "/api/tts/transcribe-local" || path === "/api/tts/local-call/transcribe")) {
      const dedicated = path === "/api/tts/local-call/transcribe";
      const local = dedicated ? selectVoice(cfg, await accessFor(auth)) : undefined;
      const port = dedicated ? (local?.port ?? local?.base) : localSttPort();
      if (!port || (!dedicated && (tts.voiceProvider(cfg) !== "chatterbox" || cfg.tts?.model?.trim() !== VIENEU_RUST_MODEL))) {
        req.resume();
        return json(res, 409, { error: "Local voice is not enabled" });
      }
      const size = Number(req.headers["content-length"]);
      if (req.headers["content-type"] !== "application/octet-stream" ||
          !Number.isInteger(size) || size < 3200 || size > LOCAL_PCM_MAX || size % 2) {
        req.resume();
        return json(res, 400, { error: "Expected up to 12 seconds of mono PCM16" });
      }
      if (localTranscriptions >= 2) {
        req.resume();
        return json(res, 429, { error: "Local speech recognition is busy" });
      }
      const controller = new AbortController();
      const cancel = () => controller.abort();
      res.once("close", cancel);
      localTranscriptions++;
      req.setTimeout(8_000, () => req.destroy());
      try {
        const pcm = await readLocalPcm(req, size);
        if (controller.signal.aborted) return;
        if (!pcm) return json(res, 400, { error: "Incomplete microphone audio" });
        const result = await recognizeLocalPcm(port, pcm, controller.signal, local?.authorization);
        if (controller.signal.aborted) return;
        res.setHeader("cache-control", "no-store");
        if (result.status === 200) return json(res, 200, { text: result.text });
        return json(res, result.status, { error: "Local speech recognition is unavailable" });
      } catch {
        if (!controller.signal.aborted) return json(res, 502, { error: "Local speech recognition is unavailable" });
      } finally {
        res.off("close", cancel);
        localTranscriptions--;
      }
      return;
    }
    if (method === "POST" && path === "/api/tts/transcribe") {
      const rawType = req.headers["content-type"];
      const mime = (Array.isArray(rawType) ? rawType[0] : rawType)?.split(";")[0]?.trim().toLowerCase();
      if (mime !== "audio/wav") {
        req.resume();
        return json(res, 400, { error: "content-type must be audio/wav" });
      }
      const key = cfg.tts?.fishKey;
      if (!key) {
        req.resume();
        return json(res, 409, userError("serverError.voice.fishKeyRequired"));
      }
      const declared = Number(req.headers["content-length"] ?? 0);
      if (declared > TRANSCRIBE_MAX_BYTES) {
        req.resume();
        return json(res, 413, { error: `audio exceeds ${TRANSCRIBE_MAX_BYTES} bytes` });
      }
      const audio = await new Promise<Buffer | null>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let received = 0;
        // Answering before the upload is read to its end resets the connection on Windows instead of delivering the 413.
        req.on("data", (chunk: Buffer) => {
          received += chunk.byteLength;
          if (received <= TRANSCRIBE_MAX_BYTES) chunks.push(chunk);
        });
        req.on("end", () => resolve(received > TRANSCRIBE_MAX_BYTES ? null : Buffer.concat(chunks)));
        req.on("error", reject);
      });
      if (!audio) return json(res, 413, { error: `audio exceeds ${TRANSCRIBE_MAX_BYTES} bytes` });
      try {
        return json(res, 200, { text: await fish.transcribe(audio, mime, key) });
      } catch (e) {
        return json(res, 502, { error: e instanceof Error ? e.message : String(e), ...userErrorFields(e) });
      }
    }
    return PASS;
  };
}
