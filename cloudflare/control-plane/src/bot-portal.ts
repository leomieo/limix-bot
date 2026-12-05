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
});

export function portalRequest(url: URL): boolean {
  return url.origin === BOT_PORTAL || (url.protocol === "https:" && url.hostname.endsWith(".limixmedia.com") && url.pathname === FINISH);
}

async function login(request: Request, env: Env) {
  const parsed = loginFields.safeParse(await readBoundedJSON(request));
  if (!parsed.success) throw new HTTPError(400, "invalid_request");
  const { username, password, browser } = parsed.data;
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
  const path = "/api/cloud/pairing";
  const body = JSON.stringify({ purpose: "browser", owner: key + "@limix.invalid", label: "Limix Bot Cloud", ttlSeconds: 120 });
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

function page(title: string, content: string, script: string) {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin"><title>${title}</title>
<style nonce="${nonce}">*{box-sizing:border-box}body{background:#f2f6fa;color:#172732;font:16px/1.5 system-ui,sans-serif;margin:0;min-height:100svh;display:grid;place-items:center;padding:20px}main{background:white;border:1px solid #dce4eb;border-radius:18px;padding:32px;width:min(100%,410px)}h1{font-size:25px;line-height:1.25;margin:0 0 16px}label{display:block;margin:14px 0 4px}input,button{font:inherit;width:100%;padding:10px 12px;border-radius:8px}input{border:1px solid #96a5af}button{margin-top:20px;background:#135667;color:white;border:0;cursor:pointer}button:disabled{opacity:.65}p{margin:12px 0 0}a{color:#135667}</style></head><body><main><h1>${title}</h1>${content}<p role="status" id="status"></p></main><script nonce="${nonce}">${script}</script></body></html>`, {
    headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action https://*.limixmedia.com; frame-ancestors 'none'; base-uri 'none'` },
  });
}

function loginPage() {
  return page("Đăng nhập Limix Bot Cloud", `<form id="login" method="post"><label for="user">Tài khoản Limix</label><input id="user" autocomplete="username" required maxlength="254"><label for="password">Mật khẩu</label><input type="password" id="password" autocomplete="current-password" required maxlength="1024"><button>Đăng nhập</button></form>`, `
const login=document.querySelector("form"), status=document.querySelector("#status"), button=login.querySelector("button");
const errors={invalid_login:"Sai thông tin đăng nhập hoặc tài khoản đã bị khóa.",beta_required:"Tài khoản này chưa được duyệt dùng Bot Cloud beta.",device_limit:"Tài khoản đã đạt giới hạn thiết bị đăng nhập.",rate_limited:"Bạn đã thử nhiều lần. Vui lòng thử lại sau.",cloud_preparing:"Máy Cloud đang được chuẩn bị. Vui lòng thử lại sau.",cloud_unavailable:"Máy Cloud chưa phản hồi. Vui lòng thử lại sau."};
login.onsubmit=async event=>{
  event.preventDefault();
  if(button.disabled)return;
  button.disabled=true;
  status.textContent="Đang đăng nhập…";
  try {
    let browser=localStorage.getItem("limix-cloud-browser");
    if(!browser){browser=crypto.randomUUID();localStorage.setItem("limix-cloud-browser",browser)}
    const res=await fetch("/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({username:document.querySelector("#user").value,password:document.querySelector("#password").value,browser})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error);
    document.querySelector("#password").value="";
    status.textContent="Đăng nhập thành công. Đang mở Bot Cloud của bạn…";
    const form=document.createElement("form"), field=document.createElement("input");
    form.method="post";form.action=data.destination;
    field.type="hidden";field.name="credential";field.value=data.credential;
    form.append(field);document.body.append(form);form.submit();
  }catch(error){status.textContent=errors[error.message]||"Không thể đăng nhập. Vui lòng thử lại.";button.disabled=false}
};`);
}

export async function portalRoute(request: Request, env: Env) {
  const url = new URL(request.url);
  if (url.origin === BOT_PORTAL && url.pathname === "/" && request.method === "GET") return loginPage();
  if (request.method !== "POST" || request.headers.get("origin") !== BOT_PORTAL) throw new HTTPError(403, "forbidden");
  if (url.origin === BOT_PORTAL && url.pathname === "/login") return login(request, env);
  if (url.origin === BOT_PORTAL || url.pathname !== FINISH) throw new HTTPError(404, "not_found");
  if (!(await routedHostnames(env)).has(url.hostname)) throw new HTTPError(404, "not_found");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") throw new HTTPError(415, "unsupported_media_type");
  const credential = (await request.formData()).get("credential");
  if (typeof credential !== "string" || !credentialPattern.test(credential)) throw new HTTPError(400, "invalid_request");
  return page("Đang mở Bot Cloud…", '<a hidden href="https://bot.limixmedia.com">Đăng nhập lại</a>', `
(async()=>{
  try {
    const result=await fetch("/api/auth/pair",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({code:${JSON.stringify(credential)},label:"Limix Bot Cloud",browser:true,cookie:true,attemptId:crypto.randomUUID()})});
    if(!result.ok)throw new Error();
    location.replace("/");
  }catch{document.querySelector("#status").textContent="Phiên đăng nhập đã hết hạn hoặc máy Cloud chưa phản hồi.";document.querySelector("a").hidden=false}
})();`);
}
