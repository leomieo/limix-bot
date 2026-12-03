import { randomUUID } from "node:crypto";
import { closeSync, constants, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readSync, realpathSync, unlinkSync, writeFileSync, type Stats } from "node:fs";
import { dirname, join, relative } from "node:path";
import { CLOUD_CODEX_AUTH_BYTES, parseCloudCodexAuth, type CloudCodexAuth } from "../electron/cloud-codex-auth.mjs";
import type { InstanceConfig } from "./contracts.ts";
import { codexHome } from "./drivers/codex-identity.ts";
import { codexLoginStatus } from "./drivers/codex-login.ts";
import { augmentedPath } from "./env-path.ts";
import { parseToml } from "./toml-lite.ts";

type LoginStatus = Awaited<ReturnType<typeof codexLoginStatus>>;
export interface CloudCodexTarget { home: string; loginStatus(): Promise<LoginStatus> }
export function cloudCodexTarget(entry: InstanceConfig | undefined, cli: string | null | undefined, env = process.env): CloudCodexTarget | null {
  if (!entry || !cli || entry.driver !== "codex" || entry.enabled === false || entry.access === "custom") return null;
  const config = entry.config as { authMode?: unknown; managed?: unknown; endpoint?: unknown } | undefined;
  if (config?.authMode || config?.managed || config?.endpoint) return null;
  const effective: NodeJS.ProcessEnv = { ...env, ...entry.environment, PATH: augmentedPath() };
  const home = codexHome(effective);
  if (!home || home !== codexHome(env) || ["CODEX_API_KEY", "CODEX_ACCESS_TOKEN", "CODEX_REFRESH_TOKEN_URL_OVERRIDE", "CODEX_REVOKE_TOKEN_URL_OVERRIDE", "CODEX_APP_SERVER_LOGIN_CLIENT_ID", "OPENAI_BASE_URL"].some((key) => effective[key])) return null;
  delete effective.OPENAI_API_KEY;
  return { home, loginStatus: () => codexLoginStatus(cli, effective) };
}

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException)?.code;
const ownUid = (s: Stats) => !process.geteuid || s.uid === process.geteuid();
function directory(path: string): void {
  const s = lstatSync(path);
  if (!s.isDirectory() || !ownUid(s) || (process.platform !== "win32" && (s.mode & 0o022) !== 0) || relative(realpathSync.native(path), path) !== "") throw new Error("unsafe directory");
}

/** Linux procfs keeps all child operations anchored to the opened directory even if its name is replaced. */
function atHome<T>(home: string, create: boolean, missing: T, run: (dir: string) => T): T {
  directory(dirname(home));
  if (create) { try { mkdirSync(home, { mode: 0o700 }); } catch (error) { if (codeOf(error) !== "EEXIST") throw error; } }
  try { directory(home); } catch (error) { if (codeOf(error) === "ENOENT" && !create) return missing; throw error; }
  if (process.platform !== "linux") return run(home);
  const fd = openSync(home, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_DIRECTORY);
  try {
    const s = fstatSync(fd);
    if (!ownUid(s) || (s.mode & 0o022) !== 0) throw new Error("unsafe directory");
    return run(`/proc/self/fd/${fd}`);
  } finally { closeSync(fd); }
}

function smallFile(path: string, limit: number, privateFile: boolean): string | null {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return null;
  if (!safeFile(entry, limit, privateFile)) throw new Error("unsafe file");
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  try {
    const s = fstatSync(fd);
    if (!safeFile(s, limit, privateFile) || s.ino !== entry.ino || s.dev !== entry.dev) throw new Error("unsafe file");
    const bytes = Buffer.alloc(s.size + 1);
    const length = readSync(fd, bytes, 0, bytes.length, 0);
    if (length !== s.size) throw new Error("file changed");
    return bytes.toString("utf8", 0, length);
  } finally { closeSync(fd); }
}

function safeFile(s: Stats, limit: number, privateFile: boolean): boolean {
  return s.isFile() && s.nlink === 1 && ownUid(s) && s.size <= limit && (process.platform === "win32" || (s.mode & (privateFile ? 0o077 : 0o022)) === 0);
}

function acceptsFileLogin(dir: string): void {
  const config = smallFile(join(dir, "config.toml"), 128 * 1024, false);
  if (config === null) return;
  const settings = parseToml(config);
  if ((settings.cli_auth_credentials_store != null && settings.cli_auth_credentials_store !== "file")
    || settings.chatgpt_base_url != null || settings.forced_login_method === "api" || settings.model_provider != null) throw new Error("different credential provider");
}

export function cloudCodexFileExists(home: string): boolean {
  return atHome(home, false, false, (dir) => {
    acceptsFileLogin(dir);
    const s = lstatSync(join(dir, "auth.json"), { throwIfNoEntry: false });
    if (s && !safeFile(s, CLOUD_CODEX_AUTH_BYTES, true)) throw new Error("unsafe file");
    return Boolean(s);
  });
}

export function acceptCloudCodexFile(home: string, auth: CloudCodexAuth, allowNew: boolean): "imported" | "exists" | "conflict" {
  return atHome(home, allowNew, "conflict", (dir) => {
    acceptsFileLogin(dir);
    const target = join(dir, "auth.json");
    const encoded = JSON.stringify(auth);
    const existing = () => {
      const old = smallFile(target, CLOUD_CODEX_AUTH_BYTES, true);
      return old !== null && JSON.stringify(parseCloudCodexAuth(JSON.parse(old))) === encoded ? "exists" : "conflict";
    };
    if (!allowNew || lstatSync(target, { throwIfNoEntry: false })) return existing();
    const temporary = join(dir, `.auth.json.${randomUUID()}.tmp`);
    const fd = openSync(temporary, "wx", 0o600);
    try {
      writeFileSync(fd, encoded);
      fsyncSync(fd);
      try { linkSync(temporary, target); } catch (error) {
        if (codeOf(error) === "EEXIST") return existing();
        throw error;
      }
      return "imported";
    } finally {
      closeSync(fd);
      unlinkSync(temporary);
    }
  });
}
