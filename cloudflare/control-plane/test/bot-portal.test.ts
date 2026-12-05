import { env } from "cloudflare:workers";
import { createExecutionContext } from "cloudflare:test";
import { afterEach, expect, it, vi } from "vitest";
import worker from "../src/index";
import { BOT_PORTAL } from "../src/bot-portal";
import { managedAccountHostname } from "../src/managed-hostname";

const bindings = { ...env, LIMIX_ACCOUNT_URL: "https://account.test/api/limixbot", LIMIX_BETA_HOST_TOKEN: "fixture".repeat(12), COMPANION_HOST_SUFFIX: "limixmedia.com" as Env["COMPANION_HOST_SUFFIX"] };
const request = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), bindings, createExecutionContext());
const browser = crypto.randomUUID();
const login = (origin = BOT_PORTAL) => request(BOT_PORTAL + "/login", { method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ username: "email@example.test", password: "fixture-password", browser, next: "https://unrelated.test" }) });
const finish = "https://aelimix.limixmedia.com/_limix/browser-login";
const credential = "omb_pair_" + "x".repeat(43);
const submit = (origin: string, code: string) => request(finish, { method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ credential: code }).toString() });

afterEach(async () => {
  vi.restoreAllMocks();
  await env.DB.batch(["managed_cloud_beta", "managed_cloud_host"].map(table => env.DB.prepare("DELETE FROM " + table)));
});

it("only accepts login submissions from the beta portal", async () => {
  const calls = vi.spyOn(globalThis, "fetch");
  const page = await request(BOT_PORTAL);
  expect(await page.text()).toContain("Đăng nhập Limix Bot Cloud");
  expect(managedAccountHostname("limix:bot", "limixmedia.com")).toBeNull();
  expect((await login("https://other.limixmedia.com")).status).toBe(403);
  expect((await submit("https://other.limixmedia.com", credential)).status).toBe(403);
  expect(calls).not.toHaveBeenCalled();
});

it("requires valid Limix credentials and current approval, including after withdrawal", async () => {
  const calls = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockImplementation(async () => Response.json({ ok: true, token: "fixture", username: "aelimix" }));
  expect((await login()).status).toBe(401);
  expect((await login()).status).toBe(403);
  await env.DB.prepare("INSERT INTO managed_cloud_beta(principal) VALUES ('limix:aelimix')").run();
  expect(await (await login()).json()).toEqual({ error: "cloud_preparing" });
  await env.DB.prepare("DELETE FROM managed_cloud_beta").run();
  expect((await login()).status).toBe(403);
  expect(calls.mock.calls.every(([url]) => String(url).endsWith("/login"))).toBe(true);
});

it("hands off to the verified account hostname only when it routes to the same workspace", async () => {
  const id = crypto.randomUUID();
  const canonical = "lc-" + id.replaceAll("-", "") + ".limixmedia.com";
  const named = new URL(finish).hostname;
  await env.DB.prepare("INSERT INTO managed_cloud_beta(principal,workspace_id,requested_at) VALUES (?,?,?)").bind("limix:aelimix", id, new Date().toISOString()).run();
  await env.DB.prepare("INSERT INTO managed_cloud_host(id,tunnel_id,routed,configured) VALUES (1,'test',?,?)").bind(JSON.stringify({ [canonical]: "1", [named]: "2" }), "wake-v2:" + canonical + "," + named + "=other").run();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input) === bindings.LIMIX_ACCOUNT_URL + "/login") return Response.json({ ok: true, token: "account-secret", username: "aelimix" });
    expect(String(input)).toBe("https://" + canonical + "/api/cloud/pairing");
    expect(JSON.parse(String(init?.body))).toMatchObject({ purpose: "browser", owner: "aelimix@limix.invalid" });
    expect(new Headers(init?.headers).get("x-omb-cloud-signature")).toMatch(/^v1=/);
    return Response.json({ purpose: "browser", credential });
  });
  expect((await login()).status).toBe(409);
  await env.DB.prepare("UPDATE managed_cloud_host SET configured=?").bind("wake-v2:" + canonical + "," + named + "=" + canonical).run();
  expect(await (await login()).json()).toEqual({ destination: finish, credential });
  expect((await submit(BOT_PORTAL, "<invalid>")).status).toBe(400);
  const landing = await submit(BOT_PORTAL, credential);
  expect(landing.status).toBe(200);
  expect(landing.headers.get("cache-control")).toBe("no-store");
  expect(await landing.text()).toContain('fetch("/api/auth/pair"');
});
