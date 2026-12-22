import { randomUUID } from "node:crypto";
import { isNewerVersion } from "./update-check.ts";
import type { RouteHandler } from "./routes/table.ts";
import { PASS } from "./routes/table.ts";

export const MANAGED_UPDATE_PATH = "/api/updates/managed";
export const MANAGED_UPDATE_STATUS_PATH = "/api/cloud/managed-update/status";
const version = /^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const idleMs = 24 * 60 * 60_000;
const checkMs = 2 * 60_000;
const downloadMs = 10 * 60_000;
type Phase = "checking" | "downloading" | "ready" | "queued" | "updating" | "current" | "error" | "rolled-back";
type Ticket = {
  id: string; phase: Phase; expires: number; target?: string; notes?: string;
};

/** Runs inside one home and accepts no update source, image name, target workspace or shell command. */
export function createManagedUpdate(current: string, now = Date.now) {
  let ticket: Ticket | null = null;
  let heartbeat: number | null = null;
  let lastCheck = -Infinity;
  let scannedAt = 0;
  let discovery: { target: string; notes?: string } | null = null;
  const active = () => {
    if (ticket && ticket.expires <= now()) {
      if (ticket.phase === "checking" || ticket.phase === "downloading") {
        ticket.phase = "error";
        ticket.expires = now() + idleMs;
      } else ticket = null;
    }
    return ticket;
  };
  const isLive = () => heartbeat !== null && now() - heartbeat < 3 * 60_000;
  function view() {
    const item = active();
    const available = discovery && (!item || item.phase === "current");
    const detail = available ? discovery : item;
    return {
      current, hostReady: isLive(), phase: available ? "available" : item?.phase ?? "idle",
      ...(scannedAt ? { scannedAt } : {}),
      ...(item && ["queued", "updating"].includes(item.phase) ? { backupTicket: item.id } : {}),
      ...(detail?.target ? { latest: detail.target, releaseUrl: "https://github.com/leomieo/limix-bot/releases/tag/v" + detail.target } : {}),
      ...(detail?.notes ? { notes: detail.notes } : {}),
    };
  }
  function requestCheck() {
    if (!isLive()) return false;
    const item = active();
    if (item && ["checking", "downloading", "ready", "queued", "updating"].includes(item.phase)) return true;
    if (now() - lastCheck < 30_000) return true;
    lastCheck = now();
    ticket = { id: randomUUID(), phase: "checking", expires: now() + checkMs };
    return true;
  }
  function requestInstall(target: unknown) {
    const item = active();
    if (!isLive() || !item || !item.target || item.target !== target) return false;
    if (item.phase === "queued" || item.phase === "updating") return true;
    if (item.phase !== "ready") return false;
    item.phase = "queued";
    item.expires = now() + idleMs;
    return true;
  }
  function hostIntent() {
    heartbeat = now();
    const item = active();
    const mode = !item ? "idle"
      : ["checking", "downloading"].includes(item.phase) ? "check"
      : item.phase === "queued" ? "install"
      : ["ready", "updating"].includes(item.phase) ? "hold"
      : "idle";
    return { mode, current, scan: scannedAt, ...(mode !== "idle" && item ? { id: item.id, target: item.target } : {}) };
  }
  function hostReport(value: unknown) {
    if (!value || typeof value !== "object") return false;
    const { id, phase, target, notes, checkedAt } = value as Record<string, unknown>;
    const item = active();
    if (phase === "scan") {
      if (typeof checkedAt !== "number" || !Number.isSafeInteger(checkedAt) || checkedAt <= scannedAt ||
          typeof target !== "string" || !version.test(target)) return false;
      scannedAt = checkedAt;
      discovery = isNewerVersion(target, current) ? { target, notes: typeof notes === "string" ? notes.slice(0, 1100) : undefined } : null;
      return true;
    }
    // Rollback restarts the old process and clears the in-memory ticket. Only the signed host may report that outcome.
    if (phase === "rolled-back" && (!item || item.id === id) && typeof target === "string" &&
      version.test(target) && isNewerVersion(target, current)) {
      ticket = { id: typeof id === "string" ? id : randomUUID(), phase, target, expires: now() + idleMs };
      return true;
    }
    if (!item || typeof id !== "string" || id !== item.id || !["checking", "downloading"].includes(item.phase)) return false;
    if (phase === "current" || phase === "error" || phase === "downloading") {
      if (phase === "downloading" && item.phase === "checking") item.expires = now() + downloadMs;
      item.phase = phase;
      if (phase === "current") discovery = null;
      if (phase !== "downloading") item.expires = now() + idleMs;
      else if (typeof target === "string" && version.test(target) && isNewerVersion(target, current)) {
        item.target = target;
        item.notes = typeof notes === "string" ? notes.slice(0, 1100) : undefined;
      }
    } else if (phase === "ready" && typeof target === "string" && version.test(target) && isNewerVersion(target, current)) {
      item.phase = "ready";
      item.target = target;
      item.notes = typeof notes === "string" ? notes.slice(0, 1100) : undefined;
      item.expires = now() + idleMs;
    } else return false;
    heartbeat = now();
    return true;
  }
  function mayPrepare(id: unknown, target: unknown) {
    const item = active();
    return Boolean(item && item.phase === "queued" && item.id === id && item.target === target);
  }
  function markUpdating() {
    if (ticket?.phase === "queued") {
      ticket.phase = "updating";
      ticket.expires = now() + 10 * 60_000;
    }
  }
  /** A failed pre-stop operation can be retried after the host reports it. */
  function hostFailed(id: unknown) {
    if (!ticket || ticket.id !== id || !["queued", "updating"].includes(ticket.phase)) return false;
    ticket.phase = "error";
    return true;
  }
  return { view, requestCheck, requestInstall, hostIntent, hostReport, mayPrepare, markUpdating, hostFailed };
}
export type ManagedUpdate = ReturnType<typeof createManagedUpdate>;

export function createManagedUpdateRoutes(update: ManagedUpdate | null): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== MANAGED_UPDATE_PATH || !update) return PASS;
    res.setHeader("cache-control", "no-store");
    if (auth.kind !== "session" || !auth.scopes.includes("admin")) return json(res, 403, { error: "owner_required" });
    if (method === "GET") return json(res, 200, update.view());
    if (method !== "POST") return json(res, 405, { error: "method_not_allowed" });
    if (!/^application\/json\b/i.test(String(req.headers["content-type"] ?? ""))) return json(res, 415, { error: "json_required" });
    const body = await readBody(req, 1024);
    const ok = body?.action === "check" ? update.requestCheck()
      : body?.action === "install" ? update.requestInstall(body.version) : false;
    return json(res, ok ? 202 : 409, update.view());
  };
}
