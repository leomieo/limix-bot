import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import type { InstanceConfig, InstanceConfigMap } from "./contracts.ts";

const keys = { nvidia_nim: "NVIDIA_NIM_API_KEY", openrouter: "OPENROUTER_API_KEY", groq: "GROQ_API_KEY" } as const;
export const fccEndpointSchema = z.object({
  engine: z.enum(["claude", "codex"]),
  displayName: z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]+$/u),
  model: z.string().trim().max(160).regex(/^(nvidia_nim|openrouter|groq)\/[\w][\w./-]*$/),
  token: z.string().trim().min(1).max(4096).regex(/^[^\s\p{Cc}]+$/u),
}).strict();
const stored = z.object({ token: z.string().min(32), model: z.string(), keys: z.record(z.string(), z.string()), revision: z.string() });
const root = "http://127.0.0.1:18882";
const directory = join(DATA_DIR, "providers", "fcc");
const path = join(directory, "gateway.json");

export function managedFccModel(entry: InstanceConfig): string | undefined {
  if (entry.driver === "codex") {
    const endpoint = (entry.config as { endpoint?: { url?: string; model?: string } } | undefined)?.endpoint;
    return endpoint?.url === root + "/v1" ? endpoint.model : undefined;
  }
  return entry.driver === "claudeAgent" && entry.environment?.ANTHROPIC_BASE_URL === root
    ? entry.environment.ANTHROPIC_MODEL : undefined;
}

export function forgetFccKeys(instances: InstanceConfigMap) {
  if (!existsSync(path)) return;
  const models = Object.values(instances).map(managedFccModel).filter((m): m is string => !!m);
  if (!models.length) { unlinkSync(path); return; }
  const config = stored.parse(JSON.parse(readFileSync(path, "utf8")));
  const needed = new Set<string>(models.map(model => keys[model.split("/")[0] as keyof typeof keys]));
  if (Object.keys(config.keys).every(key => needed.has(key))) return;
  config.keys = Object.fromEntries(Object.entries(config.keys).filter(([key]) => needed.has(key)));
  config.model = models[0];
  config.revision = randomUUID();
  writeFileAtomic(path, JSON.stringify(config), { mode: 0o600 });
}

export async function configureFcc(input: z.infer<typeof fccEndpointSchema>) {
  if (!existsSync("/opt/limix-fcc/worker.py")) throw new Error("The managed FCC runtime is unavailable on this server.");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const before = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  const config = before ? stored.parse(JSON.parse(before)) : {
    token: randomBytes(32).toString("hex"), model: input.model, keys: {} as Record<string, string>, revision: randomUUID(),
  };
  const key = keys[input.model.split("/")[0] as keyof typeof keys];
  const changed = config.keys[key] !== input.token;
  if (changed) {
    config.keys[key] = input.token;
    config.revision = randomUUID();
    writeFileAtomic(path, JSON.stringify(config), { mode: 0o600 });
  }
  function restore() {
    if (!changed) return;
    if (before) writeFileAtomic(path, before, { mode: 0o600 });
    else unlinkSync(path);
  }
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(root + "/_limix/ready", { signal: AbortSignal.timeout(500), redirect: "error" }).catch(() => null);
    if (response?.ok && await response.text() === config.revision) {
      return { restore, fields: { displayName: input.displayName, model: input.model,
        baseUrl: input.engine === "codex" ? root + "/v1" : root, token: config.token } };
    }
    await delay(500);
  }
  restore();
  throw new Error("FCC did not start. Check the Cloud runtime and retry.");
}
