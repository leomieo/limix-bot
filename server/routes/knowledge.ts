import { ZodError } from "zod";
import { KnowledgeError } from "../knowledge/schema.ts";
import { type createKnowledgeHost, type KnowledgeActor } from "../knowledge/host.ts";
import type { RequestAuth } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function knowledgeFailure(error: unknown) {
  if (error instanceof ZodError) return { status: 400, body: { error: "Invalid knowledge input.", fields: error.issues.slice(0, 6).map(issue => issue.path.join(".")) } };
  if (error instanceof KnowledgeError) return { status: error.status, body: { error: error.message } };
  if (error instanceof Error && error.name === "AbortError") return { status: 409, body: { error: "Knowledge operation cancelled." } };
  return { status: 500, body: { error: "The knowledge operation could not finish." } };
}
export function knowledgeRoutes(host: ReturnType<typeof createKnowledgeHost>, actor: (auth: RequestAuth, botId: string) => KnowledgeActor): RouteHandler {
  return async ({ req, res, auth, path, method, readBody, json }) => {
    const found = /^\/api\/bots\/([\w-]+)\/knowledge\/([a-z_]+)$/.exec(path);
    if (!found) return PASS;
    const id = found[1]!, action = found[2]!;
    const identify = () => actor(auth, id);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.once("close", cancel);
    try {
      identify();
      if (action === "settings") {
        if (method === "GET") return json(res, 200, host.settings(id, identify()));
        if (method === "PUT") {
          const input = await readBody(req, 1024);
          return json(res, 200, host.configure(id, identify(), input));
        }
      } else if (method === "POST") {
        const input = await readBody(req, action === "import" ? 2_000_000 : 256_000);
        if (action === "set_readers") return json(res, 200, host.setReaders(id, identify(), input));
        return json(res, 200, await host.run(id, action, input, identify, controller.signal));
      }
      return json(res, 405, { error: "Method not allowed." });
    } catch (error) {
      const { status, body } = knowledgeFailure(error);
      if (!res.destroyed) return json(res, status, body);
    } finally { res.off("close", cancel); }
  };
}
