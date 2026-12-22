import { authorizeVoice, manageVoiceKey, voiceAccountContent, voiceAccountScript } from "./voice-keys";
import { z } from "zod";
import { readConfig } from "./config";
import { HTTPError, json, readBoundedJSON } from "./http";
import { limixUserKey } from "./limix-auth";
import { ensureWorkspace, homeBootstrapSecret, homeRequestHeaders } from "./limix-cloud-admin";
import { managedHostToken } from "./managed-host";
import { managedHomeHostname } from "./managed-grant";
import { managedAccountHostname } from "./managed-hostname";
import { routedHostnames } from "./managed-routing";
import { wakeHome } from "./cloud-power-admin";

export const BOT_PORTAL = "https://bot.limixmedia.com";
const FINISH = "/_limix/browser-login";
const credentialPattern = /^omb_pair_[A-Za-z0-9_-]{43}$/;
const loginFields = z.object({
  username: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(1024),
  browser: z.uuid(),
  manage: z.boolean().optional(),
  voice: z.boolean().optional(),
});

export function portalRequest(url: URL): boolean {
  return url.origin === BOT_PORTAL || (url.protocol === "https:" && url.hostname.endsWith(".limixmedia.com") && url.pathname === FINISH);
}

async function login(request: Request, env: Env) {
  const parsed = loginFields.safeParse(await readBoundedJSON(request));
  if (!parsed.success) throw new HTTPError(400, "invalid_request");
  const { username, password, browser, manage, voice } = parsed.data;
  const base = (env as Env & { LIMIX_ACCOUNT_URL?: string }).LIMIX_ACCOUNT_URL;
  if (!base?.startsWith("https://")) throw new HTTPError(503, "account_unavailable");
  const clientIP = request.headers.get("cf-connecting-ip");
  const response = await fetch(base.replace(/\/+$/, "") + "/login", {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
    headers: { "content-type": "application/json", ...(clientIP ? { "x-real-ip": clientIP } : {}) },
    body: JSON.stringify({ username, password, machine_id: "limix-web-" + browser, machine_name: "Limix Bot Cloud · Trình duyệt" }),
  });
  if (response.status === 429) throw new HTTPError(429, "rate_limited");
  if (response.status === 409) throw new HTTPError(409, "device_limit");
  if ([401, 403].includes(response.status)) throw new HTTPError(401, "invalid_login");
  if (!response.ok) throw new HTTPError(503, "account_unavailable");
  const user = await response.json<{ ok?: boolean; username?: string; token?: string }>();
  const key = user?.ok === true && user.token && typeof user.username === "string" && limixUserKey(user.username);
  if (!key) throw new HTTPError(503, "account_unavailable");
  const principal = "limix:" + key;
  if (voice) {
    const ticket = await managementCookie(env, { token: user.token!, machineId: "limix-web-" + browser, key, expires: Date.now() + 900_000 });
    const answer = json({ voice: true });
    answer.headers.set("Set-Cookie", "__Host-limix-devices=" + ticket + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=900");
    return answer;
  }
  const row = await ensureWorkspace(env, principal);
  if (!row) throw new HTTPError(403, "beta_required");
  if (!row.workspace_id) throw new HTTPError(409, "cloud_preparing");
  if (row.power_desired === "asleep") await wakeHome(env, row.workspace_id);

  const suffix = readConfig(env).cloudflare.companionHostSuffix;
  const canonical = managedHomeHostname(row.workspace_id, suffix);
  const hostname = managedAccountHostname(principal, suffix) ?? canonical;
  const routing = await env.DB.prepare("SELECT configured, routed FROM managed_cloud_host WHERE id = 1").first<{ configured: string | null; routed: string }>();
  const entries = new Set(routing?.configured?.replace(/^wake-v[12]:/, "").split(","));
  const records = JSON.parse(routing?.routed ?? "{}");
  if (!records[canonical] || !records[hostname] || !entries.has(canonical) || (hostname !== canonical && !entries.has(hostname + "=" + canonical))) throw new HTTPError(409, "cloud_preparing");
  if (manage === true) {
    const ticket = await managementCookie(env, { token: user.token!, machineId: "limix-web-" + browser, key, expires: Date.now() + 900_000 });
    const response = json({ manage: true });
    response.headers.set("Set-Cookie", "__Host-limix-devices=" + ticket + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=900");
    return response;
  }
  const path = "/api/cloud/pairing";
  const body = JSON.stringify({ purpose: "browser", accountLogin: true, owner: key + "@limix.invalid", label: "Limix Bot Cloud", ttlSeconds: 120 });
  const secret = await homeBootstrapSecret(managedHostToken(env), row.workspace_id);
  const home = await fetch("https://" + canonical + path, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000), body,
    headers: { "content-type": "application/json", ...await homeRequestHeaders(secret, "POST", path, body) },
  });
  if (!home.ok) throw new HTTPError(503, "cloud_unavailable");
  const grant = await home.json<{ purpose?: string; credential?: string }>();
  if (grant?.purpose !== "browser" || typeof grant.credential !== "string" || !credentialPattern.test(grant.credential)) throw new HTTPError(503, "cloud_unavailable");
  return json({ destination: "https://" + hostname + FINISH, credential: grant.credential });
}

const mark = `<svg aria-hidden="true" viewBox="0 0 1024 1024"><path fill="currentColor" fill-rule="evenodd" d="M269 344H533C593 344 641 392 641 452V672C641 732 593 780 533 780H269C209 780 161 732 161 672V452C161 392 209 344 269 344ZM491 244H755C815 244 863 292 863 352V572C863 632 815 680 755 680H491C431 680 383 632 383 572V352C383 292 431 244 491 244Z"/></svg>`;

function page(title: string, content: string, script: string, login = false) {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin"><meta name="theme-color" content="#050507"><title>${login ? "Đăng nhập Limix Bot Cloud" : title}</title>
<style nonce="${nonce}">
:root{color-scheme:dark;--base:#050507;--panel:#0e0f13;--field:#17181d;--line:#292b35;--ink:#f4f5f7;--muted:#b3b7c2;--violet:#a78bfa;--cyan:#5ee3f2}
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;background:var(--base);color:var(--ink);font:15px/1.5 system-ui,sans-serif;display:flex;flex-direction:column}
a{color:inherit}header{width:min(100% - 40px,1120px);margin-inline:auto;min-height:76px;display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid var(--line)}
.brand{display:inline-flex;align-items:center;gap:10px;font-size:18px;font-weight:750;letter-spacing:-.035em;text-decoration:none}
.brand svg{width:34px;height:34px;color:var(--ink);border:1px solid var(--line);border-radius:10px}
.home{font-size:13px;color:var(--muted);text-decoration:none}.home:hover{color:var(--ink)}
main{flex:1;display:grid;place-items:center;width:min(100% - 40px,984px);margin-inline:auto;padding:40px 0 56px}
.layout{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);width:100%;border:1px solid var(--line);border-radius:24px;overflow:hidden;background:var(--panel)}
.hero{position:relative;min-height:486px;display:grid;place-items:center;isolation:isolate;border-right:1px solid var(--line);overflow:hidden;
background:radial-gradient(ellipse at 67% 37%,#194153 0%,transparent 51%),radial-gradient(ellipse at 30% 65%,#3c2966 0%,transparent 62%),#0d0d16}
.hero::before{content:"";position:absolute;inset:0;z-index:-1;background-image:linear-gradient(#b5b3ff19 1px,transparent 1px),linear-gradient(90deg,#b5b3ff19 1px,transparent 1px);background-size:34px 34px;mask-image:radial-gradient(ellipse,#000 14%,transparent 78%)}
.orbit{width:min(68%,304px);aspect-ratio:1;border:1px solid #cfd5ff2f;border-radius:50%;display:grid;place-items:center;position:relative}
.orbit::before,.orbit::after{content:"";position:absolute;border-radius:50%;border:1px solid #cfd5ff25;inset:13%}.orbit::after{inset:-13%;border-color:#cfd5ff15}
.emblem{width:51%;aspect-ratio:1;border:1px solid #ddd7ff88;border-radius:25%;display:grid;place-items:center;background:linear-gradient(145deg,#302a51,#142332);box-shadow:0 0 50px #a78bfa44,0 20px 40px #05050766;transform:rotate(-10deg)}
.emblem svg{width:77%;color:#e6ddff}.star{position:absolute;width:8px;height:8px;border-radius:50%;background:var(--cyan);box-shadow:0 0 18px var(--cyan);top:14%;right:15%}
.star:last-child{background:var(--violet);box-shadow:0 0 17px var(--violet);top:auto;right:auto;bottom:17%;left:12%;width:6px;height:6px}
.panel{padding:clamp(26px,5vw,52px);min-width:0;align-self:center}.solo{width:min(100%,460px);border:1px solid var(--line);border-radius:24px;background:var(--panel)}
h1{font-size:clamp(27px,4.5vw,39px);line-height:1.12;letter-spacing:-.05em;margin:0 0 10px;font-weight:760;text-wrap:balance}
h1 span{background:linear-gradient(100deg,#c3a9ff,var(--cyan));background-clip:text;color:transparent}
p{margin:0}.intro,#status{color:var(--muted)}form{margin-top:27px}
label{display:block;font-weight:620;margin:16px 0 7px}
input,button{font:inherit;width:100%;min-height:48px;border-radius:10px}
input{background:var(--field);color:var(--ink);border:1px solid #393b48;padding:10px 13px}
input:focus{outline:2px solid var(--violet);outline-offset:2px}
button[type=submit]{margin-top:22px;border:0;background:linear-gradient(105deg,#bea6ff,#8cdfee);color:#141026;font-weight:750;cursor:pointer}
button.secondary{margin-top:8px;background:var(--field);color:var(--ink);border:1px solid var(--line)}
.device-row{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)}.device-row button{width:auto;padding-inline:10px}.device-row small{display:block;color:var(--muted)}
button[type=submit]:hover{filter:brightness(1.12)}button:disabled{opacity:.65;cursor:wait}
button:focus-visible,a:focus-visible{outline:2px solid var(--cyan);outline-offset:4px}
.password{position:relative}.password input{padding-right:66px}
.toggle{position:absolute;right:5px;top:4px;width:auto;min-height:40px;padding:0 10px;border:0;background:transparent;color:var(--muted);cursor:pointer;font-size:13px}
#status:not(:empty){margin-top:16px}#status[data-error]{color:#fda4af}.retry{display:inline-block;margin-top:16px;color:var(--cyan)}[hidden]{display:none!important}
@media(max-width:720px){header{min-height:64px}main{padding:28px 0 36px}.layout{grid-template-columns:1fr;max-width:470px}.hero{border-right:0;border-bottom:1px solid var(--line);min-height:133px}.orbit{width:101px}.panel{padding:28px 24px}form{margin-top:21px}}
@media(max-width:370px){header,main{width:calc(100% - 26px)}.home{font-size:12px}.panel{padding-inline:18px}}
</style></head><body>
<header><a class="brand" href="https://limixmedia.com/">${mark}Limix Bot</a><a class="home" href="https://limixmedia.com/">Trang chủ Limix <span aria-hidden="true">↗</span></a></header>
<main>${login ? `<div class="layout"><div class="hero" aria-hidden="true"><div class="orbit"><i class="star"></i><div class="emblem">${mark}</div><i class="star"></i></div></div>` : ""}
<section class="panel${login ? "" : " solo"}"><h1>${title}</h1>${content}<p role="status" id="status"></p></section>${login ? "</div>" : ""}</main>
<script nonce="${nonce}">${script}</script></body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action https://*.limixmedia.com; frame-ancestors 'none'; base-uri 'none'` },
  });
}

function loginPage(voice = false) {
  return page(voice ? 'Đăng nhập <span>Limix Bot</span>' : 'Đăng nhập <span>Limix Bot Cloud</span>', `
<p class="intro">${voice ? "Đăng nhập để quản lý khóa API nghe và đọc tiếng Việt." : "Dành cho tài khoản Limix đã được duyệt tham gia Cloud beta."}</p>
<form id="login" method="post">
  <label for="user">Tài khoản Limix</label>
  <input id="user" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="254">
  <label for="password">Mật khẩu</label>
  <div class="password">
    <input type="password" id="password" autocomplete="current-password" required maxlength="1024">
    <button class="toggle" type="button" aria-controls="password" aria-label="Hiện mật khẩu">Hiện</button>
  </div>
  <button type="submit">Đăng nhập</button>
  ${voice ? "" : '<button type="submit" class="secondary" value="manage">Quản lý thiết bị</button>'}
</form>`, `
const login=document.querySelector("form"), status=document.querySelector("#status"), button=login.querySelector('[type="submit"]');
const password=document.querySelector("#password"), toggle=document.querySelector(".toggle");
toggle.onclick=()=>{
  const showing=password.type==="password";
  password.type=showing?"text":"password";
  toggle.textContent=showing?"Ẩn":"Hiện";
  toggle.setAttribute("aria-label",showing?"Ẩn mật khẩu":"Hiện mật khẩu");
};
const errors={invalid_login:"Sai thông tin đăng nhập hoặc tài khoản đã bị khóa.",beta_required:"Tài khoản này chưa được duyệt dùng Bot Cloud beta.",device_limit:"Tài khoản đã đạt giới hạn thiết bị đăng nhập.",rate_limited:"Bạn đã thử nhiều lần. Vui lòng thử lại sau.",cloud_preparing:"Máy Cloud đang được chuẩn bị. Vui lòng thử lại sau.",cloud_unavailable:"Máy Cloud chưa phản hồi. Vui lòng thử lại sau."};
login.onsubmit=async event=>{
  event.preventDefault();
  if(button.disabled)return;
  button.disabled=true;
  delete status.dataset.error;
  status.textContent="Đang đăng nhập…";
  try {
    let browser=localStorage.getItem("limix-cloud-browser");
    if(!browser){browser=crypto.randomUUID();localStorage.setItem("limix-cloud-browser",browser)}
    const res=await fetch("/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({username:document.querySelector("#user").value,password:document.querySelector("#password").value,browser,manage:event.submitter?.value==="manage",voice:${voice}})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error);
    document.querySelector("#password").value="";
    if(data.voice){location.assign("/account/voice");return}
    if(data.manage){location.assign("/devices");return}
    status.textContent="Đăng nhập thành công. Đang mở Bot Cloud của bạn…";
    const form=document.createElement("form"), field=document.createElement("input");
    form.method="post";form.action=data.destination;
    field.type="hidden";field.name="credential";field.value=data.credential;
    form.append(field);document.body.append(form);form.submit();
  }catch(error){status.dataset.error="";status.textContent=errors[error.message]||"Không thể đăng nhập. Vui lòng thử lại.";button.disabled=false}
};`, true);
}

const managementSession = z.object({
  token: z.string().regex(/^[A-Za-z0-9_.~-]{8,256}$/),
  machineId: z.string().regex(/^limix-web-[a-f0-9-]{36}$/),
  key: z.string(),
  expires: z.number(),
});
type ManagementSession = z.infer<typeof managementSession>;
const managerEncoder = new TextEncoder();
const managerContext = managerEncoder.encode("limix-device-management-v1");

async function managerKey(env: Env) {
  const digest = await crypto.subtle.digest("SHA-256", managerEncoder.encode(managedHostToken(env) + ":limix-device-management-v1"));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function managementCookie(env: Env, session: ManagementSession) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: managerContext }, await managerKey(env), managerEncoder.encode(JSON.stringify(session))));
  return btoa(String.fromCharCode(...iv, ...encrypted)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
async function managerSession(request: Request, env: Env): Promise<ManagementSession> {
  const cookie = /(?:^|;\s*)__Host-limix-devices=([A-Za-z0-9_-]{40,2048})(?=;|$)/.exec(request.headers.get("cookie") ?? "")?.[1];
  if (!cookie) throw new HTTPError(401, "unauthorized");
  try {
    const bytes = Uint8Array.from(atob(cookie.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
    const decoded = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: managerContext }, await managerKey(env), bytes.slice(12));
    const session = managementSession.parse(JSON.parse(new TextDecoder().decode(decoded)));
    if (session.expires > Date.now()) return session;
  } catch {}
  throw new HTTPError(401, "unauthorized");
}
async function validatedManagementSession(request: Request, env: Env) {
  const session = await managerSession(request, env);
  const base = (env as Env & { LIMIX_ACCOUNT_URL?: string }).LIMIX_ACCOUNT_URL;
  if (!base?.startsWith("https://")) throw new HTTPError(503, "account_unavailable");
  const validation = await fetch(base.replace(/\/+$/, "") + "/validate", {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: session.token, machine_id: session.machineId }),
  });
  if (validation.status === 429) throw new HTTPError(429, "rate_limited");
  if (validation.status >= 500) throw new HTTPError(503, "account_unavailable");
  const user = validation.ok ? await validation.json<{ valid?: boolean; username?: string }>() : null;
  if (user?.valid !== true || typeof user.username !== "string" || limixUserKey(user.username) !== session.key) {
    throw new HTTPError(401, "unauthorized");
  }
  return session;
}
async function manageDevices(request: Request, env: Env) {
  const input = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("list") }),
    z.object({ kind: z.enum(["revoke", "cancel"]), id: z.uuid() }),
  ]).safeParse(await readBoundedJSON(request));
  if (!input.success) throw new HTTPError(400, "invalid_request");
  const session = await validatedManagementSession(request, env);
  const row = await ensureWorkspace(env, "limix:" + session.key);
  if (!row?.workspace_id) throw new HTTPError(403, "beta_required");
  const hostname = managedHomeHostname(row.workspace_id, readConfig(env).cloudflare.companionHostSuffix);
  if ((await routedHostnames(env)).has(hostname) === false) throw new HTTPError(409, "cloud_preparing");
  if (row.power_desired === "asleep") await wakeHome(env, row.workspace_id);
  const path = "/api/cloud/devices", body = JSON.stringify(input.data);
  const secret = await homeBootstrapSecret(managedHostToken(env), row.workspace_id);
  const response = await fetch("https://" + hostname + path, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000), body,
    headers: { "content-type": "application/json", ...await homeRequestHeaders(secret, "POST", path, body) },
  });
  if (!response.ok) throw new HTTPError(response.status === 404 ? 404 : 503, "cloud_unavailable");
  const result = await response.json<{ sessions: { id: string; label: string; expiresAt: number }[]; pairings: { id: string; label: string; expiresAt: number }[] }>();
  return json({
    sessions: result.sessions.filter(item => z.uuid().safeParse(item.id).success).map(({ id, label, expiresAt }) => ({ id, label, expiresAt })),
    pairings: result.pairings.map(({ id, label, expiresAt }) => ({ id, label, expiresAt })),
  });
}

function devicesPage() {
  return page("Quản lý thiết bị", '<div id="devices"></div><a class="retry" href="/">Về trang đăng nhập</a>', `
const box=document.querySelector("#devices"), status=document.querySelector("#status");
async function update(kind="list",id){
  const response=await fetch("/api/devices",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({kind,id})});
  if(response.status===401){location.replace("/");return}
  if(!response.ok)throw new Error();
  const {sessions,pairings}=await response.json();
  box.replaceChildren();
  for(const [items,action,label] of [[sessions,"revoke","Thu hồi"],[pairings,"cancel","Hủy mã"]]){
    for(const item of items){
      const row=document.createElement("div"), info=document.createElement("span"), time=document.createElement("small"), button=document.createElement("button");
      row.className="device-row";info.textContent=item.label||"Thiết bị Cloud";
      time.textContent=item.expiresAt>250000000000000?"Cho đến khi thu hồi":new Date(item.expiresAt).toLocaleString("vi-VN");
      info.append(time);button.textContent=label;
      button.onclick=async()=>{if(!confirm(label+" thiết bị hoặc mã này?"))return;button.disabled=true;try{await update(action,item.id)}catch{button.disabled=false;fail()}};
      row.append(info,button);box.append(row);
    }
  }
  status.textContent=box.children.length?"":"Chưa có thiết bị hay mã ghép nối.";
}
function fail(){status.textContent="Không tải được thiết bị. Hãy thử lại.";status.dataset.error=""}
update().catch(fail);
`);
}

export async function portalRoute(request: Request, env: Env) {
  const url = new URL(request.url);
  if (url.origin === BOT_PORTAL && url.pathname === "/" && request.method === "GET") return loginPage();
  if (url.origin === BOT_PORTAL && url.pathname === "/login/voice" && request.method === "GET") return loginPage(true);
  if (url.origin === BOT_PORTAL && url.pathname === "/account/voice" && request.method === "GET") {
    try { await managerSession(request, env); }
    catch { return Response.redirect(BOT_PORTAL + "/login/voice", 303); }
    return page("Quản lý tài khoản · API giọng nói", voiceAccountContent, voiceAccountScript);
  }
  if (url.origin === BOT_PORTAL && url.pathname === "/api/voice/authorize" && request.method === "POST" && !request.headers.has("origin")) return authorizeVoice(request, env);
  if (url.origin === BOT_PORTAL && url.pathname === "/api/account/voice-signout" && request.method === "POST" && request.headers.get("origin") === BOT_PORTAL) {
    const answer = json({ signedOut: true });
    answer.headers.set("Set-Cookie", "__Host-limix-devices=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0");
    return answer;
  }
  if (url.origin === BOT_PORTAL && url.pathname === "/api/account/voice-key" && request.method === "POST" && request.headers.get("origin") === BOT_PORTAL) {
    const session = await validatedManagementSession(request, env);
    return manageVoiceKey(request, env, "limix:" + session.key);
  }

  if (url.origin === BOT_PORTAL && url.pathname === "/devices" && request.method === "GET") return devicesPage();
  if (request.method !== "POST" || request.headers.get("origin") !== BOT_PORTAL) throw new HTTPError(403, "forbidden");
  if (url.origin === BOT_PORTAL && url.pathname === "/api/devices") return manageDevices(request, env);
  if (url.origin === BOT_PORTAL && url.pathname === "/login") return login(request, env);
  if (url.origin === BOT_PORTAL || url.pathname !== FINISH) throw new HTTPError(404, "not_found");
  if (!(await routedHostnames(env)).has(url.hostname)) throw new HTTPError(404, "not_found");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") throw new HTTPError(415, "unsupported_media_type");
  const credential = (await request.formData()).get("credential");
  if (typeof credential !== "string" || !credentialPattern.test(credential)) throw new HTTPError(400, "invalid_request");
  return page("Đang mở Bot Cloud…", '<a id="restart-login" class="retry" hidden href="https://bot.limixmedia.com/">Đăng nhập lại</a>', `
(async()=>{
  const status=document.querySelector("#status");
  const restart=document.querySelector("#restart-login");
  const body=JSON.stringify({code:${JSON.stringify(credential)},label:"Limix Bot Cloud",browser:true,cookie:true,attemptId:crypto.randomUUID()});
  let response;
  for(const delay of [0,600,1500]){
    if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
    try{
      response=await fetch("/api/auth/pair",{method:"POST",headers:{"content-type":"application/json"},body,signal:AbortSignal.timeout(12000)});
      if(response.status<500)break;
    }catch{response=undefined}
  }
  if(response?.ok){location.replace("/");return}
  document.querySelector("h1").textContent="Chưa mở được Bot Cloud";
  status.dataset.error="";
  switch(response?.status){
    case 401: status.textContent="Phiên chuyển tiếp đã hết hạn hoặc đã được sử dụng. Hãy đăng nhập lại.";break;
    case 403: status.textContent="Cloud từ chối phiên đăng nhập này. Hãy đăng nhập lại từ trang Bot Cloud.";break;
    case 429: status.textContent="Có quá nhiều lượt đăng nhập. Hãy đợi một lát rồi thử lại.";break;
    default: status.textContent="Máy Cloud chưa phản hồi. Vui lòng thử đăng nhập lại.";break;
  }
  restart.hidden=false;
})();`);
}
