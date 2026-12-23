import { PASS, type RouteHandler } from "./table.ts";
import { redactSecretsInText } from "../redact.ts";
import type { RequestAuth } from "../request-auth.ts";
import { ResponsibilityError, ResponsibilityLedger, responsibilityRoutines } from "../limix-responsibility-ledger.ts";
import type { Routine, RoutineRun } from "../routines.ts";

interface ResponsibilityRouteDeps {
  ledger: ResponsibilityLedger;
  /** Only a personal workspace's proven owner and exact proactiveOwner bot. */
  allowed(auth: RequestAuth, botId: string): boolean;
  canMutate(): boolean;
  threadAllowed(auth: RequestAuth, botId: string, threadId: string): boolean;
  routines(): readonly Routine[];
  runs(): readonly RoutineRun[];
  suggestions?(botId: string): readonly string[];
}
export function createResponsibilityRoutes(deps: ResponsibilityRouteDeps): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    const m = /^\/api\/bots\/([\w-]+)\/responsibilities(?:\/([\w-]+))?$/.exec(path);
    if (!m) return PASS;
    const botId = m[1]!, id = m[2];
    if (!deps.allowed(auth, botId)) return json(res, 404, { error: "Personal responsibilities are not available here" });
    if (method !== "GET" && !deps.canMutate()) return json(res, 409, { error: "Workspace is temporarily read-only" });
    try {
      const visibleRoutines = () => responsibilityRoutines(botId, deps.routines(), deps.runs());
      const allowedRoutine = (routineId: string) => visibleRoutines().some(r => r.id === routineId);
      if (method === "GET" && !id) return json(res, 200, { records: deps.ledger.list(botId), routines: visibleRoutines(), suggestions: [...new Set((deps.suggestions?.(botId) ?? []).map(x => redactSecretsInText(x).trim().slice(0, 300)).filter(Boolean))].slice(0, 3) });
      if (method === "POST" && !id) {
        const body = await readBody(req);
        if (!deps.allowed(auth, botId) || !deps.canMutate()) return json(res, 403, { error: "Permission changed" });
        return json(res, 201, { record: deps.ledger.create(botId, body, (threadId) => deps.threadAllowed(auth, botId, threadId), allowedRoutine) });
      }
      if (method === "PATCH" && id) {
        const body = await readBody(req);
        if (!deps.allowed(auth, botId) || !deps.canMutate()) return json(res, 403, { error: "Permission changed" });
        return json(res, 200, { record: deps.ledger.update(botId, id, body, allowedRoutine, (routineId) => visibleRoutines().some(r => r.id === routineId && r.enabled)) });
      }
      return json(res, 405, { error: "Method not allowed" });
    } catch (error) {
      if (error instanceof ResponsibilityError) return json(res, error.status, { error: error.message });
      return json(res, 503, { error: "Responsibility service unavailable" });
    }
  };
}
