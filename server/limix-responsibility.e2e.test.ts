import { afterAll, beforeAll, expect, it } from "vitest";
import { launchRestartableServer, type RestartableServer } from "./testing/restartable-server.ts";
import { randomUUID } from "node:crypto";
import type { Responsibility, ResponsibilityView } from "../shared/limix-responsibilities.ts";

let server: RestartableServer;
let botId: string, threadId: string;
const id = randomUUID();
async function request<T = unknown>(path: string, method = "GET", body?: unknown, expected = 200) {
  const res = await fetch(server.url + path, { method, headers: { "content-type": "application/json", origin: server.url }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const value = await res.json();
  expect(res.status, method + " " + path + ": " + JSON.stringify(value)).toBe(expected);
  return value as T;
}
const base = () => "/api/bots/" + botId + "/responsibilities";
beforeAll(async () => {
  server = await launchRestartableServer();
  const data = await request<{ bots: Array<{ id: string; mainThreadId?: string; threadId: string; defaultBot?: { person?: string } }> }>("/api/bots");
  const main = data.bots.find((b: { defaultBot?: { person?: string } }) => b.defaultBot && !b.defaultBot.person);
  expect(main).toBeTruthy(); botId = main!.id; threadId = main!.mainThreadId ?? main!.threadId;
}, 120_000);
afterAll(async () => { await server?.close(); });
it("tracks an owner's responsibility and an existing automation on the real server, preserving partial verification through restart", async () => {
  const automation = await request<{ routine: { id: string } }>("/api/routines", "POST", { name: "Synthetic check", prompt: "Read only a fake result, report only if changed.", botId, schedule: { type: "once", at: Date.now() + 3600000 }, enabled: true, runOn: "maus" }, 201);
  const created = await request<{ record: Responsibility }>(base(), "POST", { id, goal: "Synthetic retirement", scope: "Check evidence; never delete", criteria: ["Copy verified", "Valid login", "Deletion authorized"], sourceThreadId: threadId, routineId: automation.routine.id }, 201);
  expect(created.record).toMatchObject({ status: "active", revision: 1, routineId: automation.routine.id });
  const verify = await request<{ record: Responsibility }>(base() + "/" + id, "PATCH", { revision: 1, action: "verify", stepId: "1", note: "Synthetic manifest verified" });
  expect(verify.record.status).toBe("active");
  await request(base() + "/" + id, "PATCH", { revision: 1, action: "verify", stepId: "2", note: "Stale worker" }, 409);
  await server.stop(); await server.start();
  const view = await request(base()) as ResponsibilityView;
  expect(view.records).toHaveLength(1);
  expect(view.records[0]!.steps.map(s => !!s.evidence)).toEqual([true,false,false]);
  expect(view.routines.find(r => r.id === automation.routine.id)).toMatchObject({ enabled: true, scheduleType: "once" });
  await request(base() + "/" + id, "PATCH", { revision: 2, action: "state", status: "parked" }, 409);
  await request("/api/routines/" + automation.routine.id, "PATCH", { enabled: false });
  const after = await request(base()) as ResponsibilityView;
  expect(after.routines.find(r => r.id === automation.routine.id)?.enabled).toBe(false);
  expect(after.records[0]!.status).toBe("active");
  await request("/api/bots/missing/responsibilities", "GET", undefined, 404);
}, 120_000);
