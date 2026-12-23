import { mkdtempSync, openSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { cloudHomeChildEnvironments } from "../cloud-home-start.ts";
import { cloudHomeConfiguration } from "../cloud-home.ts";
import { CLOUD_SECRETS_FD_ENV, takeCloudSecrets } from "../cloud-secrets.ts";
import { dedicatedLocalCall } from "./phowhisper.ts";

it("passes private voice configuration to the Cloud server without inheriting its key", () => {
  const key = "F".repeat(48);
  const env = {
    OMB_CLOUD_ROLE: "home", OMB_CLOUD_MACHINE_ID: "3f9c2a4e-8b1d-4c6e-9a7f-2d5e8c1b0a93",
    OMB_CLOUD_ADMIN_URL: "https://cloud.example.test", OMB_PUBLIC_URL: "https://omb-u-1a2b3c4d5e6f.fly.dev",
    OMB_CLOUD_BOOTSTRAP_SECRET: "S".repeat(43), LIMIX_LOCAL_CALL_API_PORT: "18085",
    LIMIX_LOCAL_CALL_VOICE_ID: "truc_ly", LIMIX_LOCAL_CALL_API_KEY: key,
  };
  const home = cloudHomeConfiguration(env);
  expect(home).not.toBeNull();
  const launch = cloudHomeChildEnvironments(home!, env, "/data");
  expect(launch.server.LIMIX_LOCAL_CALL_API_PORT).toBe("18085");
  expect(launch.server.LIMIX_LOCAL_CALL_VOICE_ID).toBe("truc_ly");
  expect(launch.server).not.toHaveProperty("LIMIX_LOCAL_CALL_API_KEY");
  expect(launch.edge).not.toHaveProperty("LIMIX_LOCAL_CALL_API_KEY");
  expect(launch.secrets.LIMIX_LOCAL_CALL_API_KEY).toBe(key);
  expect(dedicatedLocalCall(launch.server)).toBeUndefined();
  const dir = mkdtempSync(join(tmpdir(), "limix-voice-bootstrap-"));
  try {
    const path = join(dir,"pipe-fixture");
    writeFileSync(path, JSON.stringify(launch.secrets), { mode: 0o600 });
    const boot = takeCloudSecrets({ [CLOUD_SECRETS_FD_ENV]: String(openSync(path,"r")) });
    const voice = dedicatedLocalCall({ ...launch.server, ...boot });
    expect(voice?.base).toBe("http://127.0.0.1:18085");
    expect(voice?.authorization).toBe("Bearer " + key);
    expect(launch.server).not.toHaveProperty("LIMIX_LOCAL_CALL_API_KEY");
  } finally {
    rmSync(dir, { recursive:true, force:true });
  }
});
