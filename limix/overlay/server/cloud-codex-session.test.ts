import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { CLOUD_CODEX_AUTH_BYTES, parseCloudCodexAuth } from "../electron/cloud-codex-auth.mjs";
import { acceptCloudCodexFile, cloudCodexFileExists, cloudCodexTarget } from "./cloud-codex-session.ts";
import { createCloudCodexSessionRoute } from "./routes/cloud-codex-session.ts";

const roots: string[] = [];
function directory() { const dir = mkdtempSync(join(tmpdir(), "limix-codex-session-")); roots.push(dir); return dir; }
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const tokens = { id_token: "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJmaXh0dXJlIn0.Zml4dHVyZQ", access_token: "offline-access", refresh_token: "offline-refresh", account_id: "fixture" };
const auth = parseCloudCodexAuth({ auth_mode: "chatgpt", tokens })!;
const owner = { kind: "session", scopes: ["admin"] };

it("accepts legacy and provenance-aware native ChatGPT caches and excludes unrelated credentials or routing", () => {
  expect(parseCloudCodexAuth({ tokens })).toEqual(auth);
  const oauth_provenance = { issuer: "https://auth.openai.com", client_id: "app_EMoamEEZ73f0CkXaXp7hrann" };
  const current = { ...auth, tokens: { ...tokens, oauth_provenance, login_owner_id: "fixture-owner" }, last_refresh: "2026-03-01T12:00:00.123456789Z" };
  expect(parseCloudCodexAuth(current)).toEqual(current);
  for (const invalid of [
    { ...auth, auth_mode: "chatgptAuthTokens" }, { ...auth, OPENAI_API_KEY: "fixture" }, { ...auth, path: "/tmp/fixture" },
    { ...auth, tokens: { ...tokens, refresh_token: "" } }, { ...auth, last_refresh: "yesterday" },
    { ...auth, tokens: { ...tokens, access_token: "a".repeat(CLOUD_CODEX_AUTH_BYTES) } },
    { ...auth, tokens: { ...tokens, oauth_provenance: { ...oauth_provenance, issuer: "https://other.invalid" } } },
  ]) expect(parseCloudCodexAuth(invalid)).toBeNull();
});

it("resolves only the default native instance, and preserves the Cloud owner's existing file on a retry or conflict", () => {
  const root = directory(), home = join(root, ".codex"), env = { HOME: root, USERPROFILE: root };
  expect(cloudCodexTarget({ driver: "codex" }, "codex", env)?.home).toBe(home);
  expect(cloudCodexTarget({ driver: "codex", config: { authMode: "chatgpt-plan" } }, "codex", env)).toBeNull();
  expect(cloudCodexTarget({ driver: "codex", environment: { CODEX_HOME: join(root, "other") } }, "codex", env)).toBeNull();
  expect(cloudCodexTarget({ driver: "codex" }, "codex", { ...env, CODEX_REFRESH_TOKEN_URL_OVERRIDE: "https://other.invalid" })).toBeNull();
  expect(cloudCodexFileExists(home)).toBe(false);
  expect(existsSync(home)).toBe(false);
  expect(acceptCloudCodexFile(home, auth, true)).toBe("imported");
  const path = join(home, "auth.json"), original = readFileSync(path);
  expect(acceptCloudCodexFile(home, auth, false)).toBe("exists");
  expect(acceptCloudCodexFile(home, { ...auth, tokens: { ...tokens, account_id: "other" } }, true)).toBe("conflict");
  expect(readFileSync(path)).toEqual(original);
  expect(readdirSync(home)).toEqual(["auth.json"]);
  if (process.platform !== "win32") expect(statSync(path).mode & 0o777).toBe(0o600);
});

it("preserves existing keyring policies and refuses linked directories or unprotected caches", () => {
  const root = directory(), home = join(root, ".codex"), other = directory();
  symlinkSync(other, home, process.platform === "win32" ? "junction" : "dir");
  expect(() => acceptCloudCodexFile(home, auth, true)).toThrow();
  expect(readdirSync(other)).toEqual([]);
  rmSync(home);
  mkdirSync(home);
  writeFileSync(join(home, "config.toml"), 'cli_auth_credentials_store = "keyring"');
  expect(() => cloudCodexFileExists(home)).toThrow();
  if (process.platform !== "win32") {
    rmSync(join(home, "config.toml"));
    writeFileSync(join(home, "auth.json"), "private");
    chmodSync(join(home, "auth.json"), 0o644);
    expect(() => cloudCodexFileExists(home)).toThrow();
  }
});

it("checks personal owner and method before looking for any sign-in, reports only status, and guards concurrent imports", async () => {
  const home = join(directory(), ".codex"), changed = vi.fn();
  const loginStatus = vi.fn(async () => (existsSync(join(home, "auth.json")) ? "signed-in" as const : "signed-out" as const));
  const target = vi.fn(() => ({ home, loginStatus }));
  let personal = false;
  const route = createCloudCodexSessionRoute({ personal: () => personal, owner: (ctx) => ctx === owner as never, target, changed });
  async function call(method: string, session: unknown, data: unknown = { auth }) {
    let result!: { status: number; body: unknown };
    await route({ path: "/api/cloud-send/codex-session", method, req: { headers: { "content-type": "application/json" }, resume() {} }, res: { setHeader() {} },
      auth: session, readBody: async () => data, json: (_: unknown, status: number, body: unknown) => { result = { status, body }; } } as never);
    return result;
  }
  expect((await call("POST", owner)).status).toBe(404);
  personal = true;
  for (const other of [{ kind: "loopback", scopes: ["admin"] }, { kind: "session", scopes: ["client"] }, { kind: "session", scopes: ["admin"] }]) expect((await call("POST", other)).status).toBe(403);
  expect((await call("PUT", owner)).status).toBe(405);
  expect(target).not.toHaveBeenCalled();
  expect(await call("GET", owner)).toEqual({ status: 200, body: { v: 1, state: "empty" } });
  expect((await call("POST", owner, { auth, path: home })).status).toBe(400);
  expect((await Promise.all([call("POST", owner), call("POST", owner)])).map((r) => r.body)).toEqual([{ state: "imported" }, { state: "exists" }]);
  expect(await call("GET", owner)).toEqual({ status: 200, body: { v: 1, state: "exists" } });
  expect((await call("POST", owner, { auth: { ...auth, tokens: { ...tokens, refresh_token: "different" } } })).status).toBe(409);
  loginStatus.mockResolvedValue("signed-out");
  expect((await call("POST", owner)).status).toBe(409);
});
