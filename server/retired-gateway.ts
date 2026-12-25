import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { writeFileAtomic } from "./atomic.ts";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function retiredNineRouter(id: string, value: unknown): boolean {
  const entry = record(value);
  const config = record(entry.config);
  return id.startsWith("openai-compat-") && entry.driver === "openai-compat" &&
    config.profile === "limix-9router" && config.url === "https://9router.limixmedia.com/v1";
}

function retired(id: string, value: unknown, gatewayToken: unknown): boolean {
  const entry = record(value);
  const codex = entry.driver === "codex" && id.startsWith("codex-endpoint-");
  if (!codex && !(entry.driver === "claudeAgent" && id.startsWith("claude-"))) return false;
  const environment = record(entry.environment);
  const endpoint = record(record(entry.config).endpoint);
  const url = codex ? endpoint.url : environment.ANTHROPIC_BASE_URL;
  const suffix = codex ? "/v1" : "";
  const preset = entry.displayName === (codex ? "FCC · Codex" : "FCC · Claude Code");
  if (url === "http://127.0.0.1:8082" + suffix) return preset;
  const token = codex ? environment.OPENMAUSBOT_CODEX_API_KEY : environment.ANTHROPIC_AUTH_TOKEN;
  return url === "http://127.0.0.1:18882" + suffix && (preset || (typeof gatewayToken === "string" && token === gatewayToken));
}

export function removeRetiredGateway(directory: string): void {
  const gateway = join(directory, "providers", "fcc", "gateway.json");
  const config = join(directory, "config.json");
  try {
    if (existsSync(config)) {
      const disk = record(JSON.parse(readFileSync(config, "utf8")));
      const entries = record(disk.instances);
      const token = existsSync(gateway) ? record(JSON.parse(readFileSync(gateway, "utf8"))).token : undefined;
      const retained = Object.entries(entries).filter(([id, entry]) => !retiredNineRouter(id, entry) && !retired(id, entry, token));
      if (retained.length !== Object.keys(entries).length) {
        disk.instances = Object.fromEntries(retained);
        writeFileAtomic(config, JSON.stringify(disk, null, 2), { mode: 0o600 });
      }
    }
    rmSync(gateway, { force: true });
  } catch {
    console.warn("[config] Could not finish retired gateway cleanup. Will retry at startup.");
  }
}
