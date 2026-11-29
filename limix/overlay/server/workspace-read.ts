import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const WORKSPACE_READ = "limix-workspace-read";
export const WORKSPACE_READ_PATH = "/api/internal/workspace-read/mcp";

const MAX_FILE_BYTES = 128 * 1024;
const MAX_SCAN_BYTES = 1024 * 1024;
const MAX_ENTRIES = 512;
const MAX_FILES = 128;
const MAX_ITEMS = 8;
const MAX_LINE_BYTES = 216;
const MAX_ITEM_BYTES = 850;
const files = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".md", ".txt", ".py", ".rs", ".go", ".java", ".cs", ".css", ".html", ".vue", ".svelte", ".sql"]);
const ignored = new Set(["node_modules", "vendor", "dist", "build", "coverage", "target"]);
const decoder = new TextDecoder("utf-8", { fatal: true });
const readFlags = process.platform === "win32" ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

type Root = { path: string; canonical: string; dev: bigint; ino: bigint };
type Json = Record<string, unknown>;
const record = (value: unknown): value is Json => value !== null && typeof value === "object" && !Array.isArray(value);
const within = (root: string, path: string) => {
  const suffix = relative(root, path);
  return suffix !== ".." && !suffix.startsWith(".." + sep) && !isAbsolute(suffix);
};

export function sameWorkspacePath(left: string | null | undefined, right: string | null | undefined): boolean {
  return Boolean(left && right && isAbsolute(left) && isAbsolute(right) && relative(resolve(left), resolve(right)) === "");
}

export async function bindWorkspaceRead(path: string, dataDir: string): Promise<Root | undefined> {
  try {
    const canonical = await realpath(path);
    const data = await realpath(dataDir);
    if (within(data, canonical) || within(canonical, data) || canonical.startsWith("\\\\")) return;
    const stat = await lstat(path, { bigint: true });
    if (stat.isDirectory() && !stat.isSymbolicLink() && stat.ino !== 0n) return { path, canonical, dev: stat.dev, ino: stat.ino };
  } catch {}
}

export async function workspaceReadRootCurrent(root: Root): Promise<boolean> {
  try {
    const stat = await lstat(root.path, { bigint: true });
    return stat.isDirectory() && stat.dev === root.dev && stat.ino === root.ino && sameWorkspacePath(root.canonical, await realpath(root.path));
  } catch { return false; }
}

const pathSchema = { type: "string", description: "Workspace-relative file path with forward slashes.", minLength: 1, maxLength: 160 };
const lineSchema = { type: "integer", minimum: 1, maximum: MAX_FILE_BYTES };
const objectSchema = (properties: Json, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const batchSchema = (key: string, items: Json) => objectSchema({ [key]: { type: "array", items, minItems: 1, maxItems: MAX_ITEMS } }, [key]);

const tools = [
  { name: "batch_search", description: "Find independent case-sensitive literal strings in supported workspace text files. An optional exact path skips the bounded directory scan.", inputSchema: batchSchema("queries", objectSchema({ text: { type: "string", minLength: 1, maxLength: 128 }, path: pathSchema }, ["text"])) },
  { name: "quick_outline", description: "Find simple named declarations in JavaScript and TypeScript files. Verify exact code with read_slices.", inputSchema: batchSchema("paths", pathSchema) },
  { name: "read_slices", description: "Read inclusive 1-based line ranges from supported workspace text files.", inputSchema: batchSchema("ranges", objectSchema({ path: pathSchema, start: lineSchema, end: lineSchema }, ["path", "start", "end"])) },
].map(tool => ({ ...tool, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }));

function allowedName(name: string) {
  return name.length > 0 && !name.startsWith(".") && !ignored.has(name.toLowerCase()) && !/[\\:\x00-\x1f\x7f]/u.test(name)
    && !/[. ]$/u.test(name) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(name);
}

function supportedPath(path: unknown): path is string {
  return typeof path === "string" && Buffer.byteLength(path) <= 160
    && path.split("/").every(allowedName) && files.has(extname(path).toLowerCase());
}

async function readWorkspaceFile(root: Root, path: unknown) {
  if (!supportedPath(path)) throw new Error("Expected a supported relative workspace file.");
  const target = join(root.canonical, path);
  try {
    if (!sameWorkspacePath(target, await realpath(target))) throw new Error();
    const before = await lstat(target, { bigint: true });
    if (!before.isFile() || before.nlink !== 1n || before.ino === 0n || before.size > BigInt(MAX_FILE_BYTES)
      || !sameWorkspacePath(target, await realpath(target))) throw new Error();
    const file = await open(target, readFlags);
    try {
      // Validate the opened file before reading so replacing the path cannot redirect the read.
      const opened = await file.stat({ bigint: true });
      if (!opened.isFile() || opened.nlink !== 1n || opened.dev !== before.dev || opened.ino !== before.ino
        || opened.size > BigInt(MAX_FILE_BYTES) || !await workspaceReadRootCurrent(root)
        || !sameWorkspacePath(target, await realpath(target))) throw new Error();
      const buffer = Buffer.alloc(Number(opened.size) + 1);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await file.read(buffer, length, buffer.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      const after = await lstat(target, { bigint: true });
      if (length !== Number(opened.size) || after.dev !== opened.dev || after.ino !== opened.ino
        || after.mtimeNs !== opened.mtimeNs || after.ctimeNs !== opened.ctimeNs
        || !sameWorkspacePath(target, await realpath(target))) throw new Error();
      const text = decoder.decode(buffer.subarray(0, length));
      if (text.includes("\0")) throw new Error();
      return { path, length, lines: text ? text.replace(/(?:\r\n|\n|\r)$/u, "").split(/\r\n|\n|\r/u) : [] };
    } finally { await file.close(); }
  } catch {
    throw new Error("File unavailable as bounded UTF-8 workspace text.");
  }
}

async function scanWorkspace(root: Root) {
  const paths: string[] = [];
  const pending = [""];
  let entries = 0;
  let truncated = false;
  while (pending.length && !truncated) {
    const directory = pending.shift()!;
    const target = join(root.canonical, directory);
    try {
      if (!sameWorkspacePath(target, await realpath(target))) { truncated = true; break; }
      for await (const entry of await opendir(target)) {
        if (++entries > MAX_ENTRIES) { truncated = true; break; }
        if (!allowedName(entry.name)) continue;
        const path = directory ? directory + "/" + entry.name : entry.name;
        if (entry.isDirectory() && path.split("/").length < 8) pending.push(path);
        else if (entry.isDirectory()) truncated = true;
        else if (entry.isFile() && supportedPath(path)) paths.push(path);
      }
    } catch { truncated = true; }
  }
  const contents: Awaited<ReturnType<typeof readWorkspaceFile>>[] = [];
  let bytes = 0;
  for (const path of paths.sort().slice(0, MAX_FILES)) {
    const file = await readWorkspaceFile(root, path).catch(() => null);
    if (!file) { truncated = true; continue; }
    bytes += file.length;
    if (bytes > MAX_SCAN_BYTES) { truncated = true; break; }
    contents.push(file);
  }
  return { contents, truncated: truncated || paths.length > MAX_FILES };
}

type Row = { path: string; line: number; text: string; clipped?: boolean };
function prefix(text: string, bytes: number) {
  let length = 0;
  let chars = 0;
  for (const point of text) {
    length += Buffer.byteLength(point);
    if (length > bytes) break;
    chars += point.length;
  }
  return text.slice(0, chars);
}

function boundedRows(index: number, candidates: Iterable<Row>, truncated = false) {
  const rows = [];
  let bytes = 0;
  for (const candidate of candidates) {
    const text = prefix(candidate.text, MAX_LINE_BYTES);
    const row = { ...candidate, text, ...(text !== candidate.text ? { clipped: true } : {}) };
    bytes += Buffer.byteLength(JSON.stringify(row)) + 1;
    if (rows.length === 12 || bytes > MAX_ITEM_BYTES) { truncated = true; break; }
    truncated ||= row.clipped === true;
    rows.push(row);
  }
  return { index, rows, truncated };
}

const declaration = /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function(?:\s*\*\s*|\s+)|(?:class|interface|type|enum|namespace|const|let|var)\s+)[A-Za-z_$][\w$]*/u;

function* matchingLines(contents: Awaited<ReturnType<typeof scanWorkspace>>["contents"], match: (line: string) => boolean, start = 1, end = MAX_FILE_BYTES) {
  for (const { path, lines } of contents) {
    for (let line = start; line <= Math.min(end, lines.length); line++) {
      const text = lines[line - 1]!;
      if (match(text)) yield { path, line, text };
    }
  }
}

function* searchLines(contents: Awaited<ReturnType<typeof scanWorkspace>>["contents"], query: string) {
  for (const row of matchingLines(contents, line => line.includes(query))) {
    if (prefix(row.text, MAX_LINE_BYTES).includes(query)) yield row;
    else yield { ...row, text: row.text.slice(row.text.indexOf(query)), clipped: true };
  }
}

function textResult(text: string, isError = false) {
  return { content: [{ type: "text", text }], ...(isError ? { isError } : {}) };
}

async function callWorkspace(root: Root, name: string, args: Json) {
  const key = name === "batch_search" ? "queries" : name === "quick_outline" ? "paths" : "ranges";
  const items = args[key];
  if (Object.keys(args).length !== 1 || !Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS) {
    return textResult("Expected one batch of 1–8 items.", true);
  }
  let scan: Awaited<ReturnType<typeof scanWorkspace>> | undefined;
  const results = [];
  for (const [index, item] of items.entries()) {
    try {
      if (name === "batch_search") {
        if (!record(item) || Object.keys(item).some(key => key !== "text" && key !== "path") || typeof item.text !== "string"
          || !item.text || Buffer.byteLength(item.text) > 128 || /[\r\n]/u.test(item.text)) throw new Error("Expected a nonempty single-line search literal.");
        const query = item.text;
        const selected = Object.hasOwn(item, "path") ? { contents: [await readWorkspaceFile(root, item.path)], truncated: false } : (scan ??= await scanWorkspace(root));
        results.push(boundedRows(index, searchLines(selected.contents, query), selected.truncated));
      } else if (name === "quick_outline") {
        if (typeof item !== "string" || !/\.(?:[mc]?[jt]s|[jt]sx)$/iu.test(item)) throw new Error("Expected a JavaScript or TypeScript path.");
        results.push(boundedRows(index, matchingLines([await readWorkspaceFile(root, item)], line => declaration.test(line))));
      } else {
        if (!record(item) || Object.keys(item).length !== 3 || typeof item.start !== "number" || typeof item.end !== "number"
          || !Number.isInteger(item.start) || !Number.isInteger(item.end) || item.start < 1 || item.end < item.start
          || item.end > MAX_FILE_BYTES) throw new Error("Expected a valid inclusive line range.");
        const file = await readWorkspaceFile(root, item.path);
        if (item.start > file.lines.length) throw new Error("Start line is beyond the end of the file.");
        results.push(boundedRows(index, matchingLines([file], () => true, item.start, item.end)));
      }
    } catch (error) {
      results.push({ index, rows: [], truncated: false, error: (error as Error).message });
    }
  }
  return textResult(JSON.stringify({ results }));
}

export async function workspaceReadRpc(root: Root, request: unknown, allowed: (name: string, args: Json) => boolean) {
  const valid = record(request) && request.jsonrpc === "2.0" && typeof request.method === "string";
  const id = valid && (typeof request.id === "string" || typeof request.id === "number") ? request.id : null;
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const error = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
  if (!valid) return error(-32600, "Invalid MCP request.");
  if (!Object.hasOwn(request, "id")) return;
  if (request.method === "initialize") {
    const asked = record(request.params) ? request.params.protocolVersion : undefined;
    const protocolVersion = typeof asked === "string" && ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"].includes(asked) ? asked : "2025-11-25";
    return reply({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: WORKSPACE_READ, version: "1.0.0" } });
  }
  if (request.method === "ping") return reply({});
  if (request.method === "tools/list") return reply({ tools: tools.filter(tool => allowed(tool.name, {})) });
  if (request.method !== "tools/call") return error(-32601, "Method not found.");
  const params = request.params;
  if (!record(params) || typeof params.name !== "string" || !record(params.arguments)
    || !tools.some(tool => tool.name === params.name)) return error(-32602, "Invalid workspace tool call.");
  const { name, arguments: args } = params;
  if (!allowed(name, args)) return error(-32602, "Workspace tool is outside the current access scope.");
  const result = await callWorkspace(root, name, args);
  return allowed(name, args) && await workspaceReadRootCurrent(root) && allowed(name, args)
    ? reply(result) : error(-32602, "Workspace access changed during the call.");
}
