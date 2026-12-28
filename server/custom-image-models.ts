import { customImageUrl, imageProviderKey, type ImageCredentials } from "./image-generation.ts";
import { looksLikeApiKey } from "../shared/image-generation.ts";

export type CustomImageCatalog =
  | { source: "custom"; models: Array<{ id: string; name: string; group: "more" }> }
  | { source: "unavailable"; models: []; reason: "not_configured" | "unsupported" | "rejected" | "unreachable" | "invalid" };

export async function loadCustomImageModels(cfg: ImageCredentials, fetchImpl: typeof fetch = fetch): Promise<CustomImageCatalog> {
  const url = customImageUrl(cfg);
  if (!url || cfg.imageGen?.customApi === "responses") return { source:"unavailable", models:[], reason:"not_configured" };
  const key = imageProviderKey(cfg, "custom");
  try {
    const response = await fetchImpl(`${url}/models/image`, {
      headers: { accept: "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => undefined);
      const reason = response.status === 404 || response.status === 405 ? "unsupported"
        : response.status === 401 || response.status === 403 ? "rejected" : "unreachable";
      return { source:"unavailable", models:[], reason };
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const {done,value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 512*1024) return { source:"unavailable", models:[], reason:"invalid" };
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(()=>undefined); reader.releaseLock(); }
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    const record = body && typeof body === "object" ? body as { data?: unknown; models?: unknown } : {};
    const rows = Array.isArray(record.data) ? record.data : Array.isArray(record.models) ? record.models : Array.isArray(body) ? body : null;
    if (!rows) return { source:"unavailable", models:[], reason:"invalid" };
    const found = new Map<string, { id:string; name:string; group:"more" }>();
    for (const row of rows) {
      if (found.size >= 200) break;
      const id = row && typeof row === "object" ? (row as {id?:unknown}).id : undefined;
      if (typeof id !== "string" || !id || id.length > 200 || /[\x00-\x20\x7f]/.test(id) || id === key || looksLikeApiKey(id)) continue;
      found.set(id,{id,name:id,group:"more"});
    }
    return {source:"custom",models:[...found.values()]};
  } catch { return { source:"unavailable", models:[], reason:"unreachable" }; }
}
