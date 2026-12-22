import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { vieNeuAuthorization } from "./chatterbox.ts";

it("attaches the service credential only at the explicitly configured HTTPS origin", () => {
  const dir = mkdtempSync(join(tmpdir(), "limix-vieneu-auth-"));
  try {
    const path = join(dir, "key");
    const token = "A".repeat(43);
    writeFileSync(path, token);
    const env = { LIMIX_VIENEU_TOKEN_FILE: path, LIMIX_VIENEU_API_ORIGIN: "https://voice.example.test" };
    expect(vieNeuAuthorization("https://voice.example.test/v1", env)).toEqual({Authorization:"Bearer " + token});
    for (const url of ["http://voice.example.test/v1", "https://voice.example.test:8443/v1",
      "https://voice.example.test.attacker.test/v1", "https://api.example.test",
      "https://someone:pass@voice.example.test/v1"]) expect(vieNeuAuthorization(url, env)).toEqual({});
    expect(vieNeuAuthorization("https://voice.example.test", {...env,LIMIX_VIENEU_API_ORIGIN:"https://voice.example.test/v1"})).toEqual({});
    expect(vieNeuAuthorization("https://voice.example.test", {})).toEqual({});
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
