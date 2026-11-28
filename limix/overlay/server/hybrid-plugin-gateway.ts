import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseDocument } from "yaml";
import { z } from "zod";
import { approvedForExport, pluginId } from "./hybrid-plugin-manifest.ts";

const pin = z.object({ id: pluginId, sha256: z.string().regex(/^[a-f0-9]{64}$/), kind: z.enum(["skills", "resources"]), name: z.string().regex(/^[a-z0-9-]{1,64}$/) }).strict();
const pins = z.array(pin).min(1).max(32);
const grantSchema = z.object({ tokenHash: z.string().regex(/^[a-f0-9]{64}$/), pins });
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const revision = "2026-07-28";
const cache = { ttlMs: 0, cacheScope: "private" };
const clientId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
function grantFile(dir: string, client: string) {
  return join(dir, "plugin-gateway", clientId.parse(client) + ".json");
}
function entries(dir: string, allowed: z.infer<typeof pins>) {
  const dbFile = join(dir, "plugin-library.json");
  if (!existsSync(dbFile) || statSync(dbFile).size > 32 * 1024 * 1024) return [];
  const db = JSON.parse(readFileSync(dbFile, "utf8"));
  if (db.schemaVersion !== 2 || !Array.isArray(db.installed)) return [];
  return allowed.flatMap(pin => {
    const approved = approvedForExport(db,pin.id,pin.sha256);
    if (approved?.type !== "local") return [];
    const part = approved.components[pin.kind].find(item => item.name === pin.name);
    if (!part) return [];
    const uri = pin.kind === "skills" ? `skill://${pin.id}/${part.name}/SKILL.md` : `limix-resource://${pin.id}/${part.name}`;
    return [{ ...part, kind:pin.kind, uri }];
  });
}
export function grantPluginAccess(dir: string, client: string, input: unknown) {
  const selected = pins.parse(input);
  const available = entries(dir, selected);
  if (new Set(available.map(part => part.uri)).size !== selected.length) throw Error("Every component must belong to an approved local revision");
  const file = grantFile(dir, client);
  mkdirSync(join(dir, "plugin-gateway"), { recursive: true, mode: 0o700 });
  const token = randomBytes(32).toString("hex");
  writeFileSync(file, JSON.stringify({ pins: selected, tokenHash: digest(token) }), { mode: 0o600, flag: "wx" });
  return token;
}
export function pluginGateway(dir: string, client: string, token: string) {
  const file = grantFile(dir, client);
  const serverInfo = { name: "Limix MCP Gateway", version: "1.0.0" };
  let started = 0, requests = 0;
  return (method: string, params: Record<string,unknown>) => {
    const grant = grantSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    if (!timingSafeEqual(Buffer.from(digest(token),"hex"), Buffer.from(grant.tokenHash,"hex"))) throw Error("Access denied");
    if (Date.now() - started >= 60000) { started = Date.now(); requests = 0; }
    if (++requests > 120) throw Error("Request limit exceeded");
    const audit = join(dir,"plugin-gateway",client + ".audit.jsonl");
    if (existsSync(audit) && statSync(audit).size > 1024 * 1024) renameSync(audit, audit + ".1");
    appendFileSync(audit, JSON.stringify({ at:new Date().toISOString(), method:method.slice(0,80) })+"\n",{mode:0o600});
    const capabilities = { resources: {}, tools: {}, extensions: { "io.modelcontextprotocol/skills": {} } };
    if (method === "initialize") return { protocolVersion:"2025-11-25", capabilities:{ resources:{},tools:{} }, serverInfo };
    const meta = params._meta as Record<string,unknown> | undefined;
    const version = meta?.["io.modelcontextprotocol/protocolVersion"];
    if (version !== undefined && version !== revision) throw Error("Unsupported protocol revision");
    const modern = version === revision;
    const wrap = (result: object) => modern ? { resultType: "complete", ...cache, ...result } : result;
    if (method === "server/discover" && modern) return wrap({ supportedVersions:[revision], capabilities, _meta:{ "io.modelcontextprotocol/serverInfo":serverInfo } });
    if (method === "ping") return wrap({});
    const available = entries(dir, grant.pins);
    const description = ({uri,name,description}:{uri:string;name:string;description:string}) => ({uri,name,description,mimeType:"text/markdown"});
    const skills = available.filter(part=>part.kind === "skills").map(part=>{
      const header = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(part.content);
      if (!header) throw Error("Invalid skill");
      const doc = parseDocument(header[1]!, { schema:"core", uniqueKeys:true });
      if (doc.errors.length || doc.warnings.length) throw Error("Invalid skill");
      return { uri:part.uri, frontmatter:doc.toJS({maxAliasCount:0}), resources:[{uri:part.uri,digest:"sha256:"+digest(part.content),size:Buffer.byteLength(part.content)}] };
    });
    if (method === "skills/list" && modern) return wrap({skills});
    if (method === "skills/get" && modern) {
      const skill = skills.find(part=>part.uri === params.uri);
      if (skill) return wrap({skill});
    }
    if (method === "resources/list") return wrap({resources:available.map(description)});
    if (method === "tools/list") return wrap({tools:[{ name:"read_plugin_resource", description:"Read an explicitly shared plugin resource by URI.", inputSchema:{type:"object",additionalProperties:false,properties:{uri:{type:"string"}},required:["uri"]} }]});
    if (method === "resources/read" || (method === "tools/call" && params.name === "read_plugin_resource")) {
      const uri = method === "resources/read" ? params.uri : (params.arguments as {uri?:unknown} | null)?.uri;
      const row = available.find(part=>part.uri === uri);
      if (row) return wrap(method === "resources/read" ? {contents:[{uri:row.uri,mimeType:"text/markdown",text:row.content}]} : {content:[{type:"text",text:row.content}]});
    }
    throw Error("Unknown method or unavailable component");
  };
}

async function main() {
  const [command, directory, client, input] = process.argv.slice(2);
  if (!directory || !client) throw Error("Usage: hybrid-plugin-gateway.ts grant|serve|revoke DATA_DIR CLIENT [PINS.json]");
  const dir = resolve(directory);
  if (command === "grant" && input) {
    process.stdout.write(grantPluginAccess(dir, client, JSON.parse(readFileSync(input,"utf8"))) + "\n");
    return;
  }
  if (command === "revoke") { unlinkSync(grantFile(dir,client)); return; }
  if (command !== "serve" || !process.env.LIMIX_PLUGIN_GATEWAY_TOKEN) throw Error("A client token is required to serve");
  const rpc = pluginGateway(dir,client,process.env.LIMIX_PLUGIN_GATEWAY_TOKEN);
  const send = async (response: unknown) => {
    if (!process.stdout.write(JSON.stringify(response) + "\n")) await once(process.stdout, "drain");
  };
  let buffer = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    buffer += chunk;
    let pos;
    while ((pos = buffer.indexOf("\n")) >= 0) {
      if (pos > 65536) throw Error("Request exceeds 64 KiB");
      const line = buffer.slice(0,pos); buffer = buffer.slice(pos+1);
      let id: string | number | null = null;
      try {
        const msg = JSON.parse(line);
        if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") throw Error("Invalid request");
        if (msg.id === undefined) continue;
        if (typeof msg.id !== "string" && typeof msg.id !== "number") throw Error("Invalid request");
        id = msg.id;
        await send({jsonrpc:"2.0",id,result:rpc(msg.method,msg.params ?? {})});
      } catch {
        await send({jsonrpc:"2.0",id,error:{code:-32602,message:"Invalid request or access denied"}});
      }
    }
    if (buffer.length > 65536) throw Error("Request exceeds 64 KiB");
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(() => { process.stderr.write("Limix MCP Gateway could not complete the request. Check client, grant and workspace.\n"); process.exitCode = 1; });
}
