import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ResponsibilityLedger, responsibilityRoutines } from "./limix-responsibility-ledger.ts";
import { responsibilityContext } from "./limix-responsibility-context.ts";
import type { Routine, RoutineRun } from "./routines.ts";

const temp: string[] = [];
const ID = "92747862-cba2-4f63-8901-4b918aaf03ab";
const ID2 = "92747862-cba2-4f63-8901-4b918aaf03ac";
const allowed = () => true;
const denied = () => false;
function file() { const dir = mkdtempSync(join(tmpdir(), "limix-responsibility-test-")); temp.push(dir); return join(dir, "ledger.json"); }
afterEach(() => { for (const dir of temp.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const sample = { id: ID, goal: "Migrate synthetic services", scope: "Read-only verification; never delete instance", criteria: ["Copy verified", "Valid login verified", "Retirement authorized and performed"], sourceThreadId: "thread-a" };

describe("personal responsibility ledger", () => {
  it("keeps distinct outcomes across process restart and never promotes an invalid-login check", () => {
    const p = file(), first = new ResponsibilityLedger(p, () => 10);
    const created = first.create("main", sample, allowed, allowed);
    expect(first.create("main", sample, allowed, allowed)).toEqual(created);
    const copied = first.update("main", ID, { revision: 1, action: "verify", stepId: "1", note: "Synthetic verified file manifest" }, allowed);
    expect(copied.status).toBe("active");
    const restarted = new ResponsibilityLedger(p, () => 20);
    const row = restarted.list("main")[0]!;
    expect(row.steps.map(s => !!s.evidence)).toEqual([true, false, false]);
    expect(responsibilityContext([row])).toContain('"verification":"pending"');
    expect(responsibilityContext([row])).toContain('check the durable job or artifact after a restart');
    const stale = () => restarted.update("main", ID, { revision: 1, action: "verify", stepId: "2", note: "Unrelated stale event" }, allowed);
    expect(stale).toThrow("changed");
    expect(restarted.update("main", ID, { revision: row.revision, action: "verify", stepId: "2", note: "Synthetic valid account obtained session" }, allowed).status).toBe("active");
    expect(restarted.list("main")[0]!.steps[2]!.evidence).toBeUndefined();
  });
  it("scopes owner bot, validates thread and routine, and deduplicates create", () => {
    const store = new ResponsibilityLedger(file());
    expect(() => store.create("main", sample, denied, allowed)).toThrow("Conversation");
    expect(() => store.create("main", { ...sample, routineId: "unknown" }, allowed, denied)).toThrow("Automation");
    store.create("main", { ...sample, routineId: "watch" }, allowed, allowed);
    expect(store.list("other")).toEqual([]);
    expect(() => store.update("other", ID, { revision: 1, action: "state", status: "cancelled" }, allowed)).toThrow("No such");
    expect(() => store.create("main", { ...sample, id: ID2, routineId: "watch" }, allowed, allowed)).toThrow("already belongs");
  });
  it("requires evidence for each criterion, parks/cancels without executing anything, and resets on revise", () => {
    const store = new ResponsibilityLedger(file());
    store.create("main", sample, allowed, allowed);
    const parked = store.update("main", ID, { revision: 1, action: "state", status: "parked" }, allowed);
    expect(() => store.update("main", ID, { revision: parked.revision, action: "verify", stepId: "1", note: "evidence" }, allowed)).toThrow("Resume");
    const resumed = store.update("main", ID, { revision: parked.revision, action: "state", status: "active" }, allowed);
    expect(() => store.update("main", ID, { revision: resumed.revision, action: "verify", stepId: "1", note: "" }, allowed)).toThrow("invalid");
    let row = resumed;
    for (const step of row.steps) row = store.update("main", ID, { revision: row.revision, action: "verify", stepId: step.id, note: "Owner observed " + step.label }, allowed);
    expect(row.status).toBe("verified");
    expect(responsibilityContext([row])).not.toContain(row.goal);
    row = store.update("main", ID, { revision: row.revision, action: "revise", goal: "New goal", scope: "No outside writes", criteria: ["New result"] }, allowed);
    expect(row.status).toBe("active");
    expect(row.steps[0]!.evidence).toBeUndefined();
    row = store.update("main", ID, { revision: row.revision, action: "state", status: "cancelled" }, allowed);
    expect(() => store.update("main", ID, { revision: row.revision, action: "state", status: "active" }, allowed)).toThrow("closed");
  });
  it("fails closed on damaged data without writing a replacement", () => {
    const p = file(); writeFileSync(p, "{bad");
    const store = new ResponsibilityLedger(p);
    expect(() => store.list("main")).toThrow("need recovery");
    expect(() => store.create("main", sample, allowed, allowed)).toThrow("need recovery");
    expect(readFileSync(p, "utf8")).toBe("{bad");
  });
  it("does not persist or send recognized credentials in records/context", () => {
    const p = file(); const store = new ResponsibilityLedger(p);
    const token = "sk-" + "a".repeat(48);
    const row = store.create("main", { ...sample, scope: "Do not use " + token }, allowed, allowed);
    expect(readFileSync(p, "utf8")).not.toContain(token);
    expect(responsibilityContext([row])).not.toContain(token);
  });
});

describe("existing automation view", () => {
  it("projects only main bot non-brief routines; run completion is not goal verification", () => {
    const row = { id: "watch", botId: "main", name: "Check release", enabled: true, target: "bot", schedule: { type: "interval" }, nextRunAt: 500 } as Routine;
    const runs = [{ id: "failed", routineId: "watch", botId: "main", scheduledFor: 20, status: "failed" },
      { id: "ok", routineId: "watch", botId: "main", scheduledFor: 40, status: "completed", report: { state: "quiet" } },
      { id: "other", routineId: "watch", botId: "other", scheduledFor: 50, status: "completed" }] as RoutineRun[];
    const out = responsibilityRoutines("main", [row, { ...row, id: "brief", deliver: "brief" }, { ...row, id: "other", botId: "other" }], runs);
    expect(out).toEqual([{ id: "watch", name: "Check release", enabled: true, scheduleType: "interval", nextRunAt: 500, lastRun: { id: "ok", status: "completed", at: 40, report: "quiet" } }]);
  });
});
