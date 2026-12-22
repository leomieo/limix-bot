import { timingSafeEqual } from "node:crypto";
import { HTTPError, json, readBoundedJSON } from "./http";
import { limixSession } from "./limix-auth";

export const VOICE_HOME_ACCESS = "/api/cloud/voice/home-access";
export const VOICE_OWNER_ACCESS = "/api/cloud/owner/voice-access";

export async function cloudVoiceOwner(request: Request, env: Env) {
  const session = await limixSession(request, env);
  if (!session) throw new HTTPError(401, "unauthorized");
  if (session.user.id !== "limix:leox") throw new HTTPError(403, "forbidden");
  if (request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT b.principal, COALESCE(v.access_class,'customer') AS access_class FROM managed_cloud_beta b LEFT JOIN limix_voice_access v ON v.principal=b.principal ORDER BY b.principal LIMIT 1000").all<{ principal: string; access_class: string }>();
    return json({ accounts: results });
  }
  if (request.method !== "POST") throw new HTTPError(405, "method_not_allowed");
  const input = await readBoundedJSON(request) as {principal?:unknown; access_class?:unknown};
  if (!input || typeof input.principal !== "string" || !/^limix:[a-z0-9._-]{1,64}$/.test(input.principal)
      || (input.access_class !== "internal" && input.access_class !== "customer")) throw new HTTPError(400, "invalid_request");
  if (!await env.DB.prepare("SELECT principal FROM managed_cloud_beta WHERE principal=?").bind(input.principal).first()) throw new HTTPError(404, "not_enrolled");
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO limix_voice_access(principal,access_class,updated_at,updated_by) VALUES(?,?,?,?) ON CONFLICT(principal) DO UPDATE SET access_class=excluded.access_class,updated_at=excluded.updated_at,updated_by=excluded.updated_by").bind(input.principal,input.access_class,now,session.user.id),
    env.DB.prepare("INSERT INTO limix_voice_access_audit(principal,access_class,updated_at,updated_by) VALUES(?,?,?,?)").bind(input.principal,input.access_class,now,session.user.id),
  ]);
  return json({ ok: true });
}

export async function cloudVoiceHome(request: Request, env: Env, sign: (workspace: string, timestamp: string, nonce: string, body: string) => Promise<string>) {
  if (request.method !== "POST") throw new HTTPError(405, "method_not_allowed");
  const raw = await request.text();
  const id = request.headers.get("x-omb-cloud-machine") ?? "";
  const timestamp = request.headers.get("x-omb-cloud-timestamp") ?? "";
  const nonce = request.headers.get("x-omb-cloud-nonce") ?? "";
  const signature = request.headers.get("x-omb-cloud-signature") ?? "";
  if (raw !== '{"v":1}' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ||
      !/^[0-9]{10}$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 60 ||
      !/^[A-Za-z0-9_-]{24,64}$/.test(nonce) || !/^v1=[A-Za-z0-9_-]{43}$/.test(signature)) throw new HTTPError(401, "unauthorized");
  const encoder = new TextEncoder();
  const expected = encoder.encode("v1=" + await sign(id,timestamp,nonce,raw));
  const supplied = encoder.encode(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected,supplied)) throw new HTTPError(401,"unauthorized");
  const row = await env.DB.prepare("SELECT v.access_class FROM managed_cloud_beta b LEFT JOIN limix_voice_access v ON v.principal=b.principal WHERE b.workspace_id=?").bind(id).first<{access_class:string|null}>();
  if (!row) throw new HTTPError(403,"not_enrolled");
  return json({ access: row.access_class === "internal" ? "internal" : "customer" });
}
