import { z } from "zod";
import type { McpServerSpec } from "../contracts.ts";
import { searchPluginResource } from "../plugin-passages.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { McpSkillChanged, discoverMcpSkills, listMcpInventory, listMcpSkillDirectory, previewMcpSkill, readMcpSkillResource } from "../mcp-skills.ts";
import type { createPluginHub } from "../plugin-hub.ts";
import { PASS, type RouteHandler } from "./table.ts";

type Hub = ReturnType<typeof createPluginHub>;
type Resolve = (name: string, botId?: string) => Promise<McpServerSpec | null>;
const server = z.string().regex(/^[\w-]{1,80}$/);
const remote = z.object({ server, uri: z.string().min(1).max(2048), revision: z.string().min(1).max(160) });
const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("discover"), server }).strict(),
  z.object({ action:z.literal("inventory"), server, kind:z.enum(["tools","resources","prompts"]) }).strict(),
  remote.extend({ action: z.literal("preview") }).strict(),
  remote.extend({ action: z.literal("stage") }).strict(),
]);
const componentKind = z.enum(["skills","resources","frameworks","guardrails","skill","resource","framework","guardrail"]).transform(kind => {
  switch (kind) {
    case "skill": return "skills" as const;
    case "resource": return "resources" as const;
    case "framework": return "frameworks" as const;
    case "guardrail": return "guardrails" as const;
    default: return kind;
  }
});
const component = z.object({
  plugin_id: z.string().max(96), sha256: z.string().max(128),
  kind: componentKind, name: z.string().min(1).max(96),
  query: z.string().trim().min(1).max(256).optional(),
  file_uri: z.string().min(1).max(2048).optional(), directory_uri: z.string().min(1).max(2048).optional(),
}).refine(value => !(value.file_uri && value.directory_uri));

export function createPluginMcpRoutes(hub: Hub, resolve: Resolve, dataDir: string): RouteHandler {
  const busy = new Set<string>();
  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (path !== "/api/limix/plugins/mcp") return PASS;
    if (!ownerOrAdmin(auth) || (auth.kind === "loopback" && auth.companionDevice)) return json(res, 403, { error: "Admin access required" });
    if (method !== "POST") return json(res, 405, { error: "POST required" });
    const parsed = request.safeParse(await readBody(req));
    if (!parsed.success) return json(res, 400, { error: "Invalid discovery request" });
    const input = parsed.data;
    if (busy.has(input.server) || busy.size >= 4) return json(res, 429, { error: "Discovery already in progress" });
    busy.add(input.server);
    try {
      const spec = await resolve(input.server);
      if (!spec) return json(res, 403, { error: "This server is unavailable for workspace plugin discovery" });
      if (input.action === "inventory") return json(res,200,await listMcpInventory(input.server,spec,input.kind,{dataDir}));
      if (input.action === "discover") {
        const result = await discoverMcpSkills(input.server, spec, { dataDir });
        if (result.capabilities.skills) hub.invalidateRemote(input.server, result.skills);
        else hub.invalidateRemoteServer(input.server);
        return json(res, 200, result);
      }
      const preview = await previewMcpSkill(input.server, spec, input.uri, input.revision, { dataDir });
      if (input.action === "preview") return json(res, 200, preview);
      return json(res, 200, hub.stageRemote(input.server, input.uri, input.revision, preview.text, preview.name, preview.description, preview.license));
    } catch (error) {
      if (error instanceof McpSkillChanged && (input.action === "stage" || input.action === "preview")) hub.invalidateRemoteSkill(input.server,input.uri,input.revision);
      return json(res, 422, { error: "Could not verify this server or skill. Discover again and review its current revision." });
    } finally { busy.delete(input.server); }
  };
}

export async function readPluginComponent(hub: Hub, resolve: Resolve, bot: {id:string;section?:string}, allowed: () => string[], body: unknown, dataDir: string, startAs: {cwd?:string}, selectOrigin: (origin:string)=>boolean) {
  const input = component.safeParse(body);
  const denied = { status: 403, body: { error: "Component unavailable for this bot and revision. Check the assigned plugin listing; do not repeat unchanged arguments." } };
  if (!input.success || (input.data.query && input.data.kind !== "resources")) {
    return { status: 400, body: { error: "Invalid plugin_read arguments. Copy plugin_id, sha256, kind (skills, resources, frameworks, guardrails) and exact name from the assigned plugin listing. Query is only for resources; file_uri and directory_uri are mutually exclusive." } };
  }
  const { plugin_id: id, sha256, kind, name } = input.data;
  const read = () => hub.readComponent(bot, allowed(), id, sha256, kind, name);
  let text = /^[a-f0-9]{64}$/.test(sha256) ? read() : null;
  if (text === null) {
    if (input.data.file_uri || input.data.directory_uri) return denied;
    const help = hub.localComponentHelp(bot, allowed(), id, sha256, kind);
    if (!help) return denied;
    if (!help.names.includes(name)) {
      const selection = { plugin_id: id, sha256: help.sha256, kind };
      return { status: 403, body: { error: "Component name unavailable in the assigned local plugin. Use " + JSON.stringify(selection) + " and choose an exact name from " + JSON.stringify(help.names) + ". Do not retry if none matches." } };
    }
    const retry = { plugin_id: id, sha256: help.sha256, kind, name, ...(input.data.query ? { query: input.data.query } : {}) };
    return { status: 403, body: { error: "Plugin revision does not match the assigned local plugin. Retry once with these exact arguments: " + JSON.stringify(retry) + ". The original request was not read." } };
  }
  const source = hub.remoteSource(id, sha256);
  const {file_uri, directory_uri} = input.data;
  if ((file_uri || directory_uri) && (!source || kind !== "skills")) return denied;
  if (source) {
    if (!hub.remoteExecutionApproved(id,sha256) || !selectOrigin(source.server)) return denied;
    try {
      const spec = await resolve(source.server,bot.id);
      const context = { dataDir, id:bot.id, ...startAs };
      if (!spec) return denied;
      const verified = await previewMcpSkill(source.server, spec, source.uri, source.revision, context);
      text = read();
      if (text === null || verified.text !== text) return denied;
      if (directory_uri || file_uri) {
        if (directory_uri) {
          const list = await listMcpSkillDirectory(source.server, spec, source.uri, source.revision, directory_uri, context);
          text = JSON.stringify(list.resources);
        } else {
          const file = await readMcpSkillResource(source.server, spec, source.uri, source.revision, file_uri!, context);
          const bytes = Buffer.from(file.blob, "base64");
          if (bytes.length > 256 * 1024 || bytes.includes(0)) return denied;
          text = new TextDecoder("utf-8", { fatal:true }).decode(bytes);
        }
        if (read() === null) return denied;
      }
      text = JSON.stringify({ type:"external_skill_reference", origin:source.server, skill:source.uri,
        resource:file_uri ?? directory_uri ?? source.uri, revision:source.revision, content:text });
    } catch (error) {
      if (error instanceof McpSkillChanged && hub.remoteSource(id,sha256)?.revision === source.revision) hub.invalidateRemoteSkill(source.server,source.uri,source.revision);
      return denied;
    }
  }
  if (input.data.query) text = JSON.stringify(searchPluginResource(JSON.stringify([sha256,kind,name]),text,input.data.query));
  return { status: 200, body: { text } };
}
