import { randomBytes } from "node:crypto";
import { cloudRequestSignature, type CloudHomeConfig } from "../cloud-home.ts";

export type VoiceAccountAccess = "internal" | "customer" | "unknown";
const PATH = "/api/cloud/voice/home-access";
export function createVoiceAccountReader(home: CloudHomeConfig, fetcher = fetch, now = Date.now) {
  let cached: { value: VoiceAccountAccess; expires: number } | undefined;
  let pending: Promise<VoiceAccountAccess> | undefined;
  return async function read(): Promise<VoiceAccountAccess> {
    if (cached && cached.expires > now()) return cached.value;
    if (pending) return pending;
    pending = (async () => {
      let value: VoiceAccountAccess = "unknown";
      try {
        const body = '{"v":1}', timestamp = String(Math.floor(now() / 1000));
        const nonce = randomBytes(18).toString("base64url");
        const result = await fetcher(home.adminOrigin + PATH, {
          method: "POST", body, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(3000),
          headers: { "content-type": "application/json", "x-omb-cloud-machine": home.machineId,
            "x-omb-cloud-timestamp": timestamp, "x-omb-cloud-nonce": nonce,
            "x-omb-cloud-signature": "v1=" + cloudRequestSignature(home.bootstrapSecret, timestamp, nonce, "POST", PATH, body) },
        });
        if (result.ok) {
          const data = await result.json() as { access?: string };
          if (data.access === "internal" || data.access === "customer") value = data.access;
        } else await result.body?.cancel();
      } catch {}
      cached = { value, expires: now() + (value === "unknown" ? 5000 : 30000) };
      return value;
    })();
    try { return await pending; } finally { pending = undefined; }
  };
}
