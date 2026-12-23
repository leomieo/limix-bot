import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { ResponsibilityLedger } from "../limix-responsibility-ledger.ts";
import { createResponsibilityRoutes } from "./limix-responsibilities.ts";
import type { RouteContext } from "./table.ts";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const input = { id: "92747862-cba2-4f63-8901-4b918aaf03ab", goal: "Watch release", scope: "Read-only", criteria: ["See stable release"] };
function setup() {
  const dir = mkdtempSync(join(tmpdir(), "limix-responsibility-route-")); dirs.push(dir);
  let permit = true, frozen = false;
  const route = createResponsibilityRoutes({
    ledger: new ResponsibilityLedger(join(dir, "ledger.json")),
    allowed: (auth, id) => permit && auth.kind === "loopback" && auth.trust !== "service" && id === "main",
    canMutate: () => !frozen, threadAllowed: () => false, routines: () => [], runs: () => [],
  });
  async function call(path: string, method: string, body?: unknown, service = false, revokeAtRead = false) {
    let result: { status: number; payload: unknown } | undefined;
    await route({ path, method, auth: { kind: "loopback", scopes: ["admin", "client"], ...(service ? { trust: "service" } : {}) },
      readBody: async () => { if (revokeAtRead) permit = false; return body; }, json: (_res: unknown, status: number, payload: unknown) => { result = { status, payload }; }
    } as unknown as RouteContext);
    return result;
  }
  return { call, freeze: () => { frozen = true; } };
}
describe("responsibility routes", () => {
  it("does not expose another bot or shared shell, even if it knows route and id", async () => {
    const { call } = setup();
    expect((await call("/api/bots/other/responsibilities", "GET"))?.status).toBe(404);
    expect((await call("/api/bots/main/responsibilities", "POST", input, true))?.status).toBe(404);
    expect((await call("/api/bots/main/responsibilities", "POST", input))?.status).toBe(201);
    expect((await call("/api/bots/main/responsibilities", "GET"))?.status).toBe(200);
    expect((await call("/api/bots/main/responsibilities", "GET", undefined, true))?.status).toBe(404);
  });
  it("rechecks authorization after body read and refuses frozen mutations", async () => {
    const { call, freeze } = setup();
    expect((await call("/api/bots/main/responsibilities", "POST", { ...input, sourceThreadId: "other" }))?.status).toBe(400);
    freeze();
    expect((await call("/api/bots/main/responsibilities", "POST", input))?.status).toBe(409);
    const fresh = setup();
    expect((await fresh.call("/api/bots/main/responsibilities", "POST", input, false, true))?.status).toBe(403);
  });
});
