import { env } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { afterEach, expect, it, vi } from "vitest";
import worker from "../src/index";
import { BOT_PORTAL } from "../src/bot-portal";

const bridge = "fixture-voice-bridge".repeat(4);
const bindings = { ...env, LIMIX_ACCOUNT_URL: "https://account.test/api/limixbot", LIMIX_BETA_HOST_TOKEN: "fixture".repeat(12), LIMIX_VOICE_GATEWAY_SECRET: bridge };
const request = (path: string, method = "GET", headers?: HeadersInit, body?: unknown) =>
  worker.fetch(new Request(BOT_PORTAL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), bindings, createExecutionContext());
const action = (data: unknown, cookie?: string, origin = BOT_PORTAL) =>
  request("/api/account/voice-key", "POST", { origin, "content-type": "application/json", ...(cookie ? {cookie} : {}) }, data);
const auth = (token: string, key = bridge) =>
  request("/api/voice/authorize", "POST", { "content-type": "application/json", "x-limix-voice-gateway": key }, { token });

afterEach(async () => {
  vi.restoreAllMocks();
  await env.DB.prepare("DELETE FROM limix_voice_key").run();
});

it("requires a Limix session and isolates one revocable voice key per account", async () => {
  let enabled = true;
  const upstream = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const data = JSON.parse(String(init?.body));
    if (String(url) === bindings.LIMIX_ACCOUNT_URL + "/login") {
      return Response.json({ok: true, username: data.username, token: "fixture-" + data.username});
    }
    expect(String(url)).toBe(bindings.LIMIX_ACCOUNT_URL + "/validate");
    return Response.json({valid: enabled, username: data.token.slice(8)});
  });
  const login = async (username: string) => {
    const answer = await request("/login", "POST", {origin:BOT_PORTAL,"content-type":"application/json"},
      {username,password:"fixture",browser:crypto.randomUUID(),voice:true});
    expect(answer.status).toBe(200);
    const cookie = answer.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly; Secure; SameSite=Strict");
    return cookie.split(";")[0];
  };
  expect((await request("/account/voice")).status).toBe(303);
  expect(await (await request("/login/voice")).text()).toContain("quản lý khóa API");
  expect((await action({action:"status"})).status).toBe(401);
  const a = await login("voice-a");
  const b = await login("voice-b");
  expect((await action({action:"create"},a,"https://other.limixmedia.com")).status).toBe(403);
  const issued = await action({action:"create"},a);
  expect(issued.headers.get("cache-control")).toBe("no-store");
  const first = await issued.json() as {token:string;key:{suffix:string}};
  expect(first.token).toMatch(/^lv_[a-f0-9]{64}$/);
  expect((await action({action:"create"},a)).status).toBe(409);
  expect(await (await action({action:"status"},b)).json()).toEqual({enabled:true,key:null});
  expect((await action({action:"revoke",suffix:first.key.suffix},b)).status).toBe(409);
  expect((await (await action({action:"status"},a)).text()).includes(first.token)).toBe(false);
  expect((await env.DB.prepare("SELECT key_digest FROM limix_voice_key").first<{key_digest:string}>())?.key_digest).toMatch(/^[a-f0-9]{64}$/);
  expect((await auth(first.token,"not-the-gateway")).status).toBe(401);
  expect((await auth(first.token)).status).toBe(200);
  await env.DB.prepare("UPDATE limix_voice_key SET requests=30 WHERE principal='limix:voice-a'").run();
  expect((await auth(first.token)).status).toBe(429);
  await env.DB.prepare("UPDATE limix_voice_key SET window_id=0 WHERE principal='limix:voice-a'").run();
  const replaced = await (await action({action:"replace",suffix:first.key.suffix},a)).json() as typeof first;
  expect((await auth(first.token)).status).toBe(401);
  expect((await auth(replaced.token)).status).toBe(200);
  expect((await action({action:"revoke",suffix:replaced.key.suffix},a)).status).toBe(200);
  expect((await auth(replaced.token)).status).toBe(401);
  enabled = false;
  expect((await action({action:"create"},a)).status).toBe(401);
  expect(upstream).toHaveBeenCalled();
});
