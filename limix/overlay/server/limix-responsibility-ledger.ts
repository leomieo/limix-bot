import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Responsibility, ResponsibilityRoutine, ResponsibilityStatus, ResponsibilityStep } from "../shared/limix-responsibilities.ts";
import { writeFileAtomic } from "./atomic.ts";
import { redactSecretsInText } from "./redact.ts";
import type { Routine, RoutineRun } from "./routines.ts";

export class ResponsibilityError extends Error {
  readonly status: 400 | 404 | 409 | 503; constructor(status: 400 | 404 | 409 | 503, message: string) { super(message); this.status = status; }
}

const MAX_RECORDS = 300;
const MAX_STEPS = 12;
const ID = /^[\w-]{1,100}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUSES = new Set<ResponsibilityStatus>(["active", "waiting", "parked", "verified", "cancelled"]);
function bad(message: string): never { throw new ResponsibilityError(400, message); }
function conflict(message: string): never { throw new ResponsibilityError(409, message); }
function text(value: unknown, max: number, label: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) bad(label + " is invalid");
  return redactSecretsInText(value.trim());
}
function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(k => !allowed.includes(k))) bad("Invalid responsibility fields");
  return value as Record<string, unknown>;
}
function optionalId(v: unknown, label: string): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || !ID.test(v)) bad("Invalid " + label);
  return v;
}
function stepsFrom(v: unknown): ResponsibilityStep[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_STEPS) bad("Provide 1–12 verification criteria");
  const labels = v.map(s => text(s, 300, "Criterion"));
  if (new Set(labels).size !== labels.length) bad("Criteria must be distinct");
  return labels.map((label, index) => ({ id: String(index + 1), label }));
}
function finiteTime(x: unknown): x is number { return typeof x === "number" && Number.isFinite(x) && x >= 0; }
function validRecord(x: unknown): x is Responsibility {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const v = x as Partial<Responsibility>;
  if (typeof v.id !== "string" || !UUID.test(v.id) || typeof v.botId !== "string" || !ID.test(v.botId) ||
      typeof v.goal !== "string" || !v.goal.trim() || v.goal.length > 300 || typeof v.scope !== "string" || !v.scope.trim() || v.scope.length > 1000 ||
      !STATUSES.has(v.status!) || !Number.isSafeInteger(v.revision) || v.revision! < 1 || !finiteTime(v.createdAt) || !finiteTime(v.updatedAt) ||
      (v.sourceThreadId !== undefined && (typeof v.sourceThreadId !== "string" || !ID.test(v.sourceThreadId))) ||
      (v.routineId !== undefined && (typeof v.routineId !== "string" || !ID.test(v.routineId))) ||
      !Array.isArray(v.steps) || v.steps.length < 1 || v.steps.length > MAX_STEPS) return false;
  if (!v.steps.every((s, i) => !!s && s.id === String(i + 1) && typeof s.label === "string" && s.label.length <= 300 && !!s.label.trim() &&
      (s.evidence === undefined || (!!s.evidence && s.evidence.by === "owner" && finiteTime(s.evidence.at) && typeof s.evidence.note === "string" && !!s.evidence.note.trim() && s.evidence.note.length <= 1000)))) return false;
  if ((v.status === "verified") !== v.steps.every(s => s.evidence !== undefined) && v.status !== "cancelled") return false;
  return true;
}

/** Workspace data-dir lease already ensures a single writing server. Never repair a corrupt file to an empty ledger. */
export class ResponsibilityLedger {
  private readonly file: string; private readonly now: () => number; constructor(file: string, now: () => number = Date.now) { this.file = file; this.now = now; }
  private read(): Responsibility[] {
    let raw: string;
    try { raw = readFileSync(this.file, "utf8"); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw new ResponsibilityError(503, "Responsibility records cannot be read"); }
    try {
      const data = JSON.parse(raw) as { version?: unknown; records?: unknown };
      if (data.version !== 1 || !Array.isArray(data.records) || data.records.length > MAX_RECORDS || !data.records.every(validRecord) ||
          new Set(data.records.map(x => x.id)).size !== data.records.length) throw new Error("invalid");
      return data.records;
    } catch { throw new ResponsibilityError(503, "Responsibility records need recovery; no changes were made"); }
  }
  private save(records: Responsibility[]): void {
    try { mkdirSync(dirname(this.file), { recursive: true }); writeFileAtomic(this.file, JSON.stringify({ version: 1, records }, null, 2) + "\n", { mode: 0o600 }); }
    catch { throw new ResponsibilityError(503, "Could not save responsibility records"); }
  }
  list(botId: string): Responsibility[] {
    return this.read().filter(r => r.botId === botId).sort((a,b) => b.updatedAt - a.updatedAt);
  }
  create(botId: string, body: unknown, allowedThread: (id: string) => boolean, allowedRoutine: (id: string) => boolean): Responsibility {
    const b = object(body, ["id", "goal", "scope", "criteria", "sourceThreadId", "routineId"]);
    if (typeof b.id !== "string" || !UUID.test(b.id)) bad("A valid request ID is required");
    const goal = text(b.goal, 300, "Goal"); const scope = text(b.scope, 1000, "Scope");
    const steps = stepsFrom(b.criteria);
    const sourceThreadId = optionalId(b.sourceThreadId, "conversation");
    const routineId = optionalId(b.routineId, "routine");
    if (sourceThreadId && !allowedThread(sourceThreadId)) bad("Conversation is not available");
    if (routineId && !allowedRoutine(routineId)) bad("Automation is not available");
    const all = this.read();
    const prior = all.find(r => r.id === b.id);
    if (prior) {
      if (prior.botId !== botId) throw new ResponsibilityError(404, "No such responsibility");
      // An exact retry returns its existing record. A different request cannot overwrite it.
      if (prior.goal !== goal || prior.scope !== scope || prior.sourceThreadId !== sourceThreadId || prior.routineId !== routineId ||
          JSON.stringify(prior.steps.map(s => s.label)) !== JSON.stringify(steps.map(s => s.label))) conflict("Request ID was already used");
      return prior;
    }
    if (all.length >= MAX_RECORDS) conflict("Responsibility record limit reached");
    if (routineId && all.some(r => r.botId === botId && r.routineId === routineId && r.status !== "cancelled")) conflict("This automation already belongs to a responsibility");
    const at = this.now();
    const row: Responsibility = { id: b.id, botId, goal, scope, ...(sourceThreadId ? { sourceThreadId } : {}), ...(routineId ? { routineId } : {}), steps, status: "active", revision: 1, createdAt: at, updatedAt: at };
    this.save([...all, row]); return row;
  }
  update(botId: string, id: string, body: unknown, allowedRoutine: (id: string) => boolean, routineEnabled: (id: string) => boolean = () => false): Responsibility {
    const b = object(body, ["revision", "action", "stepId", "note", "status", "goal", "scope", "criteria", "routineId"]);
    const all = this.read(), original = all.find(r => r.id === id && r.botId === botId);
    if (!original) throw new ResponsibilityError(404, "No such responsibility");
    if (b.revision !== original.revision) conflict("Responsibility changed; refresh and try again");
    if (original.status === "cancelled") conflict("Cancelled responsibility is closed");
    const row = structuredClone(original);
    switch (b.action) {
      case "verify": {
        if (row.status === "parked") conflict("Resume this record first");
        const step = row.steps.find(s => s.id === b.stepId); if (!step) bad("Invalid criterion");
        const note = text(b.note, 1000, "Verification evidence");
        // Human assertion, not proof of an external side effect.
        if (step.evidence?.note === note) return original;
        step.evidence = { note, at: this.now(), by: "owner" };
        row.status = row.steps.every(s => !!s.evidence) ? "verified" : "active";
        break;
      }
      case "reopen": {
        const step = row.steps.find(s => s.id === b.stepId); if (!step?.evidence) bad("Criterion has no verification");
        delete step.evidence; row.status = "active"; break;
      }
      case "state": {
        if (b.status !== "active" && b.status !== "waiting" && b.status !== "parked" && b.status !== "cancelled") bad("Invalid state");
        if ((b.status === "parked" || b.status === "cancelled") && row.routineId && routineEnabled(row.routineId)) conflict("Pause the linked automation's future runs first");
        if (row.status === "verified" && b.status !== "cancelled") conflict("Reopen a criterion first");
        if (row.status === b.status) return original;
        row.status = b.status; break;
      }
      case "revise": {
        row.goal = text(b.goal, 300, "Goal"); row.scope = text(b.scope, 1000, "Scope");
        // A changed definition requires fresh evidence, never applies an old success to new criteria.
        row.steps = stepsFrom(b.criteria); row.status = "active"; break;
      }
      case "link": {
        const routineId = optionalId(b.routineId, "routine");
        if (routineId && !allowedRoutine(routineId)) bad("Automation is not available");
        if (routineId && all.some(r => r.id !== id && r.botId === botId && r.routineId === routineId && r.status !== "cancelled")) conflict("This automation already belongs to a responsibility");
        if (row.routineId === routineId) return original;
        if (routineId) row.routineId = routineId; else delete row.routineId;
        break;
      }
      default: bad("Unknown responsibility action");
    }
    row.revision++; row.updatedAt = this.now();
    this.save(all.map(r => r.id === id ? row : r)); return row;
  }
}

/** Projection is read-only. No scheduler writes, model calls, or notifications. Never treat an occurrence as verified goal completion. */
export function responsibilityRoutines(botId: string, routines: readonly Routine[], runs: readonly RoutineRun[]): ResponsibilityRoutine[] {
  const last = new Map<string, RoutineRun>();
  for (const run of runs) if (run.botId === botId && (!last.has(run.routineId) || run.scheduledFor > last.get(run.routineId)!.scheduledFor)) last.set(run.routineId, run);
  return routines.filter(r => r.botId === botId && r.target === "bot" && r.deliver !== "brief").map(r => {
    const run = last.get(r.id);
    return { id: r.id, name: redactSecretsInText(r.name), enabled: r.enabled, scheduleType: r.schedule.type, nextRunAt: r.nextRunAt,
      ...(r.checkedAt === undefined ? {} : { checkedAt: r.checkedAt }),
      ...(run ? { lastRun: { id: run.id, status: run.status, at: run.finishedAt ?? run.startedAt ?? run.scheduledFor, ...(run.report ? { report: run.report.state } : {}) } } : {}) };
  });
}
