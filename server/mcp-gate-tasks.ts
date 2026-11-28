import { randomUUID } from "node:crypto";

type Json = Record<string, unknown>;
const record = (value: unknown): value is Json => Boolean(value && typeof value === "object" && !Array.isArray(value));
const revision = "2026-07-28";
const extension = "io.modelcontextprotocol/tasks";
const MAX_HANDLES = 256;
const statuses = new Set(["working", "input_required", "completed", "failed", "cancelled"]);

export function taskRevision(params: Json | undefined) {
  return record(params?._meta) && params._meta["io.modelcontextprotocol/protocolVersion"] === revision;
}

function supportsTasks(caps: unknown) {
  return record(caps) && record(caps.extensions) && record(caps.extensions[extension]);
}

export function clientRequestsTasks(params: Json | undefined) {
  return taskRevision(params) && record(params?._meta) && supportsTasks(params._meta["io.modelcontextprotocol/clientCapabilities"]);
}

function timing(result: Json) {
  const { ttlMs, pollIntervalMs = 0, createdAt, lastUpdatedAt, status } = result;
  if (typeof status !== "string" || !statuses.has(status) ||
      typeof createdAt !== "string" || !Number.isFinite(Date.parse(createdAt)) ||
      typeof lastUpdatedAt !== "string" || !Number.isFinite(Date.parse(lastUpdatedAt)) ||
      (ttlMs !== null && !(typeof ttlMs === "number" && Number.isSafeInteger(ttlMs) && ttlMs >= 0)) ||
      typeof pollIntervalMs !== "number" || !Number.isSafeInteger(pollIntervalMs) || pollIntervalMs < 0) return null;
  return { expires: ttlMs === null ? Infinity : Date.parse(createdAt) + ttlMs, interval: pollIntervalMs };
}

type HeldTask = { upstreamId: string; tool: string; expires: number; interval: number; nextPoll: number };

export function createGateTasks() {
  const held = new Map<string, HeldTask>();
  let supported = false;
  const sweep = (now: number) => {
    for (const [key, task] of held) if (task.expires <= now) held.delete(key);
  };
  return {
    discover(result: unknown) {
      supported = record(result) && result.resultType === "complete" && Array.isArray(result.supportedVersions)
        && result.supportedVersions.includes(revision) && supportsTasks(result.capabilities);
      if (!supported) held.clear();
    },
    canRequest(params: Json | undefined) {
      return supported && clientRequestsTasks(params);
    },
    issue(result: Json, tool: string) {
      const now = Date.now();
      sweep(now);
      const schedule = timing(result);
      const upstreamId = result.taskId;
      if (!supported || held.size >= MAX_HANDLES || !schedule || typeof upstreamId !== "string" || !upstreamId || upstreamId.length > 2048) return null;
      const handle = randomUUID();
      held.set(handle, { upstreamId, tool, ...schedule, nextPoll: now + schedule.interval });
      return handle;
    },
    resolve(handle: unknown, poll: boolean) {
      const now = Date.now();
      sweep(now);
      if (!supported || typeof handle !== "string") return null;
      const task = held.get(handle);
      if (!task || (poll && now < task.nextPoll)) return null;
      if (poll) task.nextPoll = now + task.interval;
      return task;
    },
    polled(task: HeldTask, result: Json) {
      const schedule = timing(result);
      if (!schedule || result.resultType !== "complete" || result.taskId !== task.upstreamId) return false;
      Object.assign(task, schedule, { nextPoll: Date.now() + schedule.interval });
      return true;
    },
  };
}
