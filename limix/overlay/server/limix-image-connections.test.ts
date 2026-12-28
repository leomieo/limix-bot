import { describe, expect, it } from "vitest";
import { savedImageConnections } from "./limix-image-connections.ts";

describe("saved image connections", () => {
  it("keeps every saved key paired with its own explicit URL", () => {
    const entries = savedImageConnections({
      one: { driver: "openai-compat", displayName: "One", config: { url: "https://one.example/v1", key: "one-key" } },
      two: { driver: "openai-compat", config: { url: "https://two.example/v1", apiKeyEnv: "TWO" }, environment: { TWO: "two-key", OPENAI_COMPAT_API_KEY: "wrong-key" } },
      noKey: { driver: "openai-compat", config: { url: "https://other.example/v1", apiKeyEnv: "OTHER" }, environment: { OPENAI_COMPAT_API_KEY: "wrong-key" } },
      noUrl: { driver: "openai-compat", config: { key: "private" } },
      disabled: { driver: "openai-compat", enabled: false, config: { url: "https://one.example/v1", key: "private" } },
      cli: { driver: "codex", config: { url: "https://one.example/v1", key: "private" } },
      badUrl: { driver: "openai-compat", config: { url: "https://user:password@one.example/v1", key: "private" } },
    });
    expect(entries).toEqual([
      { id: "one", name: "One", url: "https://one.example/v1", key: "one-key" },
      { id: "two", name: "two", url: "https://two.example/v1", key: "two-key" },
    ]);
  });
});


it("imports an explicitly configured Codex Endpoint, never an ordinary Codex session", () => {
  const entries = savedImageConnections({
    router: {driver:"codex", displayName:"9Router LM",config:{endpoint:{url:"https://router.example/v1",models:["cx/gpt-6.3-astra"]}},environment:{OPENMAUSBOT_CODEX_API_KEY:"router-fixture"}},
    local: {driver:"codex",config:{},environment:{OPENMAUSBOT_CODEX_API_KEY:"not-an-endpoint"}},
    wrong: {driver:"codex",config:{endpoint:{url:"https://other.example/v1"}},environment:{OPENAI_COMPAT_API_KEY:"not-its-key"}},
    disabled: {driver:"codex",enabled:false,config:{endpoint:{url:"https://router.example/v1"}},environment:{OPENMAUSBOT_CODEX_API_KEY:"disabled-key"}},
  });
  expect(entries).toEqual([{id:"router",name:"9Router LM",url:"https://router.example/v1",key:"router-fixture"}]);
});
