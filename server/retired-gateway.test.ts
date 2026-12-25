import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { removeRetiredGateway } from "./retired-gateway.ts";

it("removes saved preset connections without changing bot models or custom endpoints", () => {
  const directory = mkdtempSync(join(tmpdir(), "limix-retired-gateway-"));
  try {
    const configPath = join(directory, "config.json");
    const retired = { driver: "openai-compat", config: { profile: "limix-9router", url: "https://9router.limixmedia.com/v1", key: "fixture" } };
    const instances = {
      "codex-endpoint-lm": { driver: "codex", displayName: "9Router LM", config: { endpoint: { url: retired.config.url } } },
      "openai-compat-custom": { driver: "openai-compat", config: { url: retired.config.url } },
    };
    const defaultModelSelection = { instanceId: "openai-compat-preset", model: "fixture-model" };
    const bots = JSON.stringify([{ id: "bot", modelSelection: defaultModelSelection }]);
    writeFileSync(join(directory, "bots.json"), bots);
    writeFileSync(configPath, JSON.stringify({ instances: { ...instances, "openai-compat-preset": retired }, defaultModelSelection }));
    removeRetiredGateway(directory);
    removeRetiredGateway(directory);
    expect(JSON.parse(readFileSync(configPath, "utf8"))).toEqual({ instances, defaultModelSelection });
    expect(readFileSync(join(directory, "bots.json"), "utf8")).toBe(bots);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
