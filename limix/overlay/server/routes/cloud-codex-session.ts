import { CLOUD_CODEX_AUTH_BYTES, parseCloudCodexAuth } from "../../electron/cloud-codex-auth.mjs";
import { acceptCloudCodexFile, cloudCodexFileExists, type CloudCodexTarget } from "../cloud-codex-session.ts";
import type { RequestAuth } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createCloudCodexSessionRoute(deps: {
  personal(): boolean;
  owner(auth: RequestAuth): boolean;
  target(): CloudCodexTarget | null;
  changed(): void;
}): RouteHandler {
  return async ({ path, auth, method, req, res, json, readBody }) => {
    if (path !== "/api/cloud-send/codex-session") return PASS;
    res.setHeader("cache-control", "no-store");
    const refuse = (status: number, error: string) => { req.resume(); return json(res, status, { error }); };
    if (!deps.personal()) return refuse(404, "not found");
    if (auth.kind !== "session" || !auth.scopes.includes("admin") || !deps.owner(auth)) return refuse(403, "My Cloud owner required.");
    if (method !== "POST" && method !== "GET") return refuse(405, "method not allowed");
    const target = deps.target();
    if (!target) return refuse(409, "The default Codex account cannot accept this session.");
    let supplied = null;
    if (method === "POST") {
      if (req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json") return refuse(415, "JSON required.");
      const body = await readBody(req, CLOUD_CODEX_AUTH_BYTES + 16).catch(() => null);
      supplied = body && typeof body === "object" && Object.keys(body).length === 1 ? parseCloudCodexAuth(body.auth) : null;
      if (!supplied) return refuse(400, "Invalid Codex session file.");
    }
    try {
      const exists = cloudCodexFileExists(target.home);
      const status = await target.loginStatus();
      if (status === "unknown") return refuse(409, "Codex could not check its current sign-in.");
      if (method === "GET") return json(res, 200, { v: 1, state: exists || status === "signed-in" ? "exists" : "empty" });
      if (!deps.personal() || !deps.owner(auth) || deps.target()?.home !== target.home) return refuse(403, "My Cloud owner required.");
      const state = acceptCloudCodexFile(target.home, supplied!, !exists && status === "signed-out");
      if (state === "conflict" || (state === "exists" && status === "signed-out" && exists)) return refuse(409, "The Cloud Codex sign-in could not be matched.");
      deps.changed();
      return json(res, 200, { state });
    } catch { return refuse(409, "Codex could not safely use this session file."); }
  };
}
