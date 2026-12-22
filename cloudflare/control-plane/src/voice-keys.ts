import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { HTTPError, json, readBoundedJSON } from "./http";

const tokenFormat = /^lv_[a-f0-9]{64}$/;
const encoder = new TextEncoder();
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("create") }),
  z.object({ action: z.enum(["replace", "revoke"]), suffix: z.string().regex(/^[a-f0-9]{12}$/) }),
]);
const secret = (env: Env) => (env as Env & { LIMIX_VOICE_GATEWAY_SECRET?: string }).LIMIX_VOICE_GATEWAY_SECRET;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
async function digest(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))));
}

export async function manageVoiceKey(request: Request, env: Env, principal: string) {
  const input = action.safeParse(await readBoundedJSON(request));
  if (!input.success) throw new HTTPError(400, "invalid_request");
  const bridge = secret(env);
  const enabled = typeof bridge === "string" && bridge.length >= 40;
  const cmd = input.data;
  if (cmd.action === "status") {
    const info = await env.DB.prepare("SELECT display_suffix AS suffix, created_at AS createdAt FROM limix_voice_key WHERE principal=? AND key_digest IS NOT NULL")
      .bind(principal).first<{ suffix: string; createdAt: number }>();
    return json({ enabled, key: info });
  }
  if (cmd.action === "revoke") {
    const result = await env.DB.prepare("UPDATE limix_voice_key SET key_digest=NULL,display_suffix=NULL,created_at=NULL WHERE principal=? AND display_suffix=?")
      .bind(principal, cmd.suffix).run();
    if (!result.meta.changes) throw new HTTPError(409, "key_changed");
    return json({ revoked: true });
  }
  if (!enabled) throw new HTTPError(503, "voice_key_unavailable");
  const token = "lv_" + hex(crypto.getRandomValues(new Uint8Array(32)));
  const keyDigest = await digest(token), suffix = token.slice(-12), now = Date.now();
  const result = cmd.action === "create"
    ? await env.DB.prepare("INSERT INTO limix_voice_key (principal,key_digest,display_suffix,created_at) VALUES (?,?,?,?) ON CONFLICT(principal) DO UPDATE SET key_digest=excluded.key_digest,display_suffix=excluded.display_suffix,created_at=excluded.created_at WHERE limix_voice_key.key_digest IS NULL")
      .bind(principal, keyDigest, suffix, now).run()
    : await env.DB.prepare("UPDATE limix_voice_key SET key_digest=?,display_suffix=?,created_at=? WHERE principal=? AND display_suffix=?")
      .bind(keyDigest, suffix, now, principal, cmd.suffix).run();
  if (!result.meta.changes) throw new HTTPError(409, "key_changed");
  return json({ token, key: { suffix, createdAt: now } });
}

export async function authorizeVoice(request: Request, env: Env) {
  const key = secret(env);
  const provided = request.headers.get("x-limix-voice-gateway") ?? "";
  const expected = encoder.encode(key ?? ""), offered = encoder.encode(provided);
  if (!key || expected.length < 40 || expected.length !== offered.length || !timingSafeEqual(expected, offered)) {
    throw new HTTPError(401, "unauthorized");
  }
  const input = z.object({ token: z.string().regex(tokenFormat) }).safeParse(await readBoundedJSON(request));
  if (!input.success) throw new HTTPError(401, "unauthorized");
  const hash = await digest(input.data.token), minute = Math.floor(Date.now() / 60000);
  const permitted = await env.DB.prepare("UPDATE limix_voice_key SET requests=CASE WHEN window_id=? THEN requests+1 ELSE 1 END, window_id=? WHERE key_digest=? AND (window_id<>? OR requests<30) RETURNING 1 AS ok")
    .bind(minute, minute, hash, minute).first<{ ok: number }>();
  if (permitted) return json({ ok: true });
  const limited = await env.DB.prepare("SELECT 1 AS found FROM limix_voice_key WHERE key_digest=?").bind(hash).first();
  throw new HTTPError(limited ? 429 : 401, limited ? "rate_limited" : "unauthorized");
}

export const voiceAccountContent = '<p class="intro">Một khóa dùng cho cả nghe và đọc tại vc.limixmedia.com. Chỉ hiển thị toàn bộ khóa khi tạo hoặc cấp lại.</p><p id="key-summary"></p><input id="key-value" aria-label="Khóa mới" readonly hidden><button class="secondary" id="copy-key" hidden>Sao chép khóa</button><button class="secondary" id="make-key" disabled>Tạo khóa</button><button class="secondary" id="revoke-key" hidden>Thu hồi khóa</button><p>Địa chỉ API: <code>https://vc.limixmedia.com</code></p><p><code>POST /v1/transcribe</code> · <code>POST /v1/audio/speech</code></p><button class="secondary" id="voice-signout">Đăng xuất</button>';
export const voiceAccountScript = [
  'const byId=id=>document.getElementById(id), status=byId("status"), value=byId("key-value"), change=byId("make-key"), revoke=byId("revoke-key"), copy=byId("copy-key");',
  'let current=null, enabled=false;',
  'function draw(){byId("key-summary").textContent=current?"Khóa đang hoạt động: …"+current.suffix:"Chưa có khóa"; change.textContent=current?"Cấp lại khóa":"Tạo khóa"; change.disabled=!enabled; revoke.hidden=!current;}',
  'async function api(action){const res=await fetch("/api/account/voice-key",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action,suffix:current?.suffix})});if(res.status===401){location.replace("/login/voice");return null}if(!res.ok)throw new Error();return res.json()}',
  'async function run(action){change.disabled=true;revoke.disabled=true;status.textContent="";try{const data=await api(action);if(!data)return;if(action==="status")enabled=data.enabled;current=data.key||null;value.value=data.token||"";value.hidden=copy.hidden=!data.token;if(!enabled)status.textContent="Dịch vụ cấp khóa chưa bật.";else if(data.token)status.textContent="Hãy sao chép khóa ngay. Khóa sẽ không hiện lại sau khi tải lại trang.";}catch{status.textContent="Không cập nhật được. Hãy tải lại trang."}finally{draw();revoke.disabled=false}}',
  'change.onclick=()=>{if(!current||confirm("Cấp lại sẽ vô hiệu hóa khóa cũ ngay. Tiếp tục?"))run(current?"replace":"create")};',
  'revoke.onclick=()=>{if(confirm("Thu hồi khóa đang hoạt động?"))run("revoke")};',
  'copy.onclick=async()=>{try{await navigator.clipboard.writeText(value.value);status.textContent="Đã sao chép."}catch{value.select();status.textContent="Hãy sao chép khóa đã chọn."}};',
  'byId("voice-signout").onclick=async()=>{try{const res=await fetch("/api/account/voice-signout",{method:"POST"});if(!res.ok)throw new Error();location.replace("/login/voice")}catch{status.textContent="Chưa đăng xuất được. Hãy thử lại."}};',
  'run("status");',
].join("\n");
