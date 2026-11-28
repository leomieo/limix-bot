import { createHash, createHmac, randomBytes } from "node:crypto";
import { linkSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { parseDocument } from "yaml";

import { canonicalJson } from "../shared/package-format.ts";
import { DESCRIPTION_MAX, isSkillName, SKILL_FILE_MAX_BYTES } from "../shared/skill-md.ts";
import type { McpServerSpec } from "./contracts.ts";
import { openSkillConnection, type AppServerAs } from "./mcp-app-connections.ts";

const EXTENSION = "io.modelcontextprotocol/skills";
const MAX_ENTRIES = 1000;
const MAX_PAGES = 32;
const MAX_FILES = 1024;
const MAX_RESOURCE_BYTES = 2 * 1024 * 1024;
const MAX_CACHE_BYTES = 8 * 1024 * 1024;
const ephemeralKey = randomBytes(32);
const cache = new Map<string, { bytes: Buffer; until: number }>();
let cacheBytes = 0;

type Json = Record<string, unknown>;
type Context = AppServerAs & { dataDir?: string };
type Connection = Awaited<ReturnType<typeof openSkillConnection>>;
type FileEntry = { uri: string; digest: string; size: number };

function object(value: unknown): value is Json {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function revisionKey(dataDir?: string): Buffer {
  if (!dataDir) return ephemeralKey;
  const path = join(dataDir, "mcp-skills-origin.key");
  const read = () => {
    const key = readFileSync(path);
    if (key.length !== 32) throw new Error("Invalid MCP skill origin key");
    return key;
  };
  try { return read(); }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
  const temp = path + "." + randomBytes(16).toString("hex");
  writeFileSync(temp, randomBytes(32), { mode: 0o600, flag: "wx" });
  try { linkSync(temp, path); }
  catch (err) { if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err; }
  finally { unlinkSync(temp); }
  return read();
}

function capabilities(raw: Json) {
  const extensions = object(raw.extensions) ? raw.extensions : {};
  const config = extensions[EXTENSION];
  const resources = object(raw.resources);
  const skills = resources && object(config);
  return { resources, skills, directoryRead: skills && config.directoryRead === true,
    tools: object(raw.tools), prompts: object(raw.prompts), tasks: object(extensions["io.modelcontextprotocol/tasks"]) || object(raw.tasks) };
}

function hasControl(text: string) {
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function validUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 4096 || !/^[a-z][a-z\d+.-]*:\/\//i.test(value)) return false;
  try {
    return !hasControl(value) && !/[?#\\\s]/.test(value) && value.slice(value.indexOf("://") + 3).split("/").every(part => {
      const decoded = decodeURIComponent(part);
      return decoded !== "." && decoded !== ".." && !hasControl(decoded) && !/[/\\]/.test(decoded);
    });
  } catch { return false; }
}

function entryOf(value: unknown) {
  if (!object(value) || !validUri(value.uri) || !object(value.frontmatter)) throw new Error("Invalid MCP skill entry");
  const { uri, frontmatter } = value;
  const { name, description } = frontmatter;
  if (typeof name !== "string" || !isSkillName(name) || !uri.endsWith("/" + name + "/SKILL.md")
      || typeof description !== "string" || !description.trim() || description.length > DESCRIPTION_MAX) throw new Error("Invalid MCP skill metadata");
  const root = uri.slice(0, -"SKILL.md".length);
  let files: FileEntry[] | null = null;
  if (value.resources !== "dynamic") {
    if (!Array.isArray(value.resources) || value.resources.length > MAX_FILES) throw new Error("Invalid MCP skill manifest");
    const seen = new Set<string>();
    files = value.resources.map((file: unknown) => {
      if (!object(file) || !validUri(file.uri) || !file.uri.startsWith(root) || file.uri === root || seen.has(file.uri)
          || typeof file.digest !== "string" || !/^sha256:[a-f0-9]{64}$/.test(file.digest)
          || typeof file.size !== "number" || !Number.isSafeInteger(file.size) || file.size < 0) throw new Error("Invalid MCP skill file");
      seen.add(file.uri);
      return { uri: file.uri, digest: file.digest, size: file.size };
    });
    if (!seen.has(uri)) throw new Error("MCP skill manifest is missing SKILL.md");
    files.sort((a,b) => a.uri < b.uri ? -1 : a.uri > b.uri ? 1 : 0);
  }
  return { uri, name, description, frontmatter, files, root };
}

function summarize(entry: ReturnType<typeof entryOf>, identity: string) {
  const { uri, name, description, files } = entry;
  const revision = files && createHash("sha256").update(canonicalJson([identity, uri, files])).digest("hex");
  return { uri, name, description, revision, fileCount: files?.length ?? 0 };
}

async function connected<T>(origin: string, server: McpServerSpec, as: Context, run: (c: Connection, id: string) => Promise<T>): Promise<T> {
  const identity = createHmac("sha256", revisionKey(as.dataDir)).update(canonicalJson([origin, server])).digest("hex");
  const connection = await openSkillConnection(server, AbortSignal.timeout(30_000), as);
  try { return await run(connection, identity); }
  finally { await connection.close(); }
}

async function pages(c: Connection, method: string, field: string, params: Json) {
  const all: unknown[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  let bytes = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await c.request(method, cursor === undefined ? params : { ...params, cursor });
    if (!object(response) || !Array.isArray(response[field])) throw new Error("Invalid MCP listing");
    if (all.length + response[field].length > MAX_ENTRIES) throw new Error("MCP listing exceeds the item limit");
    bytes += Buffer.byteLength(JSON.stringify(response[field]));
    if (bytes > 8 * 1024 * 1024) throw new Error("MCP listing exceeds the byte limit");
    all.push(...response[field]);
    const next = response.nextCursor;
    if (next === undefined) return all;
    if (typeof next !== "string" || !next || next.length > 4096 || seen.has(next)) throw new Error("Invalid MCP pagination cursor");
    cursor = next; seen.add(next);
  }
  throw new Error("MCP listing exceeds the page limit");
}

export async function discoverMcpSkills(origin: string, server: McpServerSpec, as: Context = {}) {
  return connected(origin, server, as, async (client, identity) => {
    const caps = capabilities(client.capabilities);
    const skills = caps.skills ? (await pages(client, "skills/list", "skills", {})).map(value => summarize(entryOf(value), identity)) : [];
    if (new Set(skills.map(skill => skill.uri)).size !== skills.length) throw new Error("Duplicate MCP skill URI");
    return { origin, capabilities: caps, skills };
  });
}

export async function listMcpInventory(origin: string, server: McpServerSpec, kind: "tools" | "resources" | "prompts", as: Context = {}) {
  return connected(origin, server, as, async (client) => {
    if (!capabilities(client.capabilities)[kind]) throw new Error("Capability unavailable on this MCP server");
    const listed = await pages(client, kind + "/list", kind, {});
    const items = listed.map(value => {
      if (!object(value) || typeof value.name !== "string" || !value.name || value.name.length > 1024) throw new Error("Invalid MCP inventory entry");
      if (kind === "resources" && (typeof value.uri !== "string" || !value.uri || value.uri.length > 4096)) throw new Error("Invalid MCP resource URI");
      return {
        name: value.name,
        ...(typeof value.description === "string" ? { description: value.description.slice(0, 4096) } : {}),
        ...(kind === "resources" && typeof value.uri === "string" ? { uri: value.uri } : {}),
      };
    });
    return { origin, kind, items };
  });
}

export class McpSkillChanged extends Error {}

async function heldEntry(c: Connection, identity: string, uri: string, revision: string) {
  if (!capabilities(c.capabilities).skills) throw new Error("MCP server does not advertise Skills");
  if (!validUri(uri) || !uri.endsWith("/SKILL.md") || !/^[a-f0-9]{64}$/.test(revision)) throw new Error("Invalid MCP skill selection");
  const response = await c.request("skills/get", { uri });
  const entry = entryOf(object(response) && response.skill);
  if (entry.uri !== uri || !entry.files || summarize(entry, identity).revision !== revision) throw new McpSkillChanged("MCP skill changed. Review its current manifest.");
  return { ...entry, files: entry.files };
}

function discard(key: string) {
  const file = cache.get(key);
  if (file) { cacheBytes -= file.bytes.length; cache.delete(key); }
}

async function readFile(c: Connection, file: FileEntry, key: string, limit: number) {
  if (file.size > limit) throw new Error("MCP skill resource exceeds the size limit");
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.bytes;
  discard(key);
  const response = await c.request("resources/read", { uri: file.uri });
  if (!object(response) || !Array.isArray(response.contents) || response.contents.length !== 1) throw new Error("Invalid MCP resource result");
  const part: unknown = response.contents[0];
  if (!object(part) || part.uri !== file.uri || (typeof part.text === "string") === (typeof part.blob === "string")) throw new Error("Invalid MCP resource content");
  const bytes = typeof part.text === "string" ? Buffer.from(part.text) : Buffer.from(part.blob as string, "base64");
  if ((typeof part.blob === "string" && bytes.toString("base64") !== part.blob) || bytes.length !== file.size
      || "sha256:" + createHash("sha256").update(bytes).digest("hex") !== file.digest) throw new McpSkillChanged("MCP skill resource failed its integrity check");
  if (typeof response.ttlMs === "number" && response.ttlMs > 0 && Number.isFinite(response.ttlMs)) {
    discard(key);
    while (cacheBytes + bytes.length > MAX_CACHE_BYTES || cache.size >= 256) discard(cache.keys().next().value!);
    cache.set(key, { bytes, until: Date.now() + Math.min(response.ttlMs, 300_000) });
    cacheBytes += bytes.length;
  }
  return bytes;
}

export async function previewMcpSkill(origin: string, server: McpServerSpec, uri: string, revision: string, as: Context = {}) {
  return connected(origin, server, as, async (c, identity) => {
    const entry = await heldEntry(c, identity, uri, revision);
    const file = entry.files.find(resource => resource.uri === uri)!;
    const key = JSON.stringify([as.id, identity, revision, uri]);
    const bytes = await readFile(c, file, key, SKILL_FILE_MAX_BYTES);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const yaml = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
    const doc = yaml && parseDocument(yaml[1]!, { schema: "core", uniqueKeys: true });
    if (!doc || doc.errors.length || doc.warnings.length || !isDeepStrictEqual(doc.toJS({ maxAliasCount: 0 }), entry.frontmatter)) {
      discard(key);
      throw new McpSkillChanged("MCP skill frontmatter differs from its manifest");
    }
    return { origin, uri, revision, text, name: entry.name, description: entry.description,
      ...(typeof entry.frontmatter.license === "string" ? { license: entry.frontmatter.license } : {}) };
  });
}

export async function readMcpSkillResource(origin: string, server: McpServerSpec, uri: string, revision: string, resource: string, as: Context = {}) {
  return connected(origin, server, as, async (c, identity) => {
    const entry = await heldEntry(c, identity, uri, revision);
    const file = entry.files.find(f => f.uri === resource);
    if (!file || resource.endsWith("/SKILL.md")) throw new Error("Select the skill itself or a listed supporting file");
    const key = JSON.stringify([as.id, identity, revision, resource]);
    const bytes = await readFile(c, file, key, MAX_RESOURCE_BYTES);
    return { origin, uri: resource, revision, blob: bytes.toString("base64") };
  });
}

export async function listMcpSkillDirectory(origin: string, server: McpServerSpec, uri: string, revision: string, directory: string, as: Context = {}) {
  return connected(origin, server, as, async (client, identity) => {
    if (!capabilities(client.capabilities).directoryRead) throw new Error("MCP server does not advertise directory reads");
    const entry = await heldEntry(client, identity, uri, revision);
    const prefix = directory + "/";
    if (!validUri(directory) || !prefix.startsWith(entry.root) || !entry.files.some(file => file.uri.startsWith(prefix))) throw new Error("Directory outside the held MCP skill");
    const listed = await pages(client, "resources/directory/read", "resources", { uri: directory });
    const children = new Set(entry.files.filter(f => f.uri.startsWith(prefix)).map(f => prefix + f.uri.slice(prefix.length).split("/")[0]));
    return { origin, uri: directory, revision, resources: listed.flatMap(r => object(r) && typeof r.uri === "string" && children.has(r.uri) ? [{ uri: r.uri }] : []) };
  });
}
