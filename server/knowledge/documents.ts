import { createHash } from "node:crypto";
import { parseDocument } from "yaml";

import { redactSecretsInText } from "../redact.ts";
import { KnowledgeError, type CreateDocument, type KnowledgeDocument } from "./schema.ts";

export const MAX_BODY = 131_072;
export const QUOTA = 32 * 1024 * 1024;
export const MAX_DOCUMENTS = 2048;
export const hash = (value: string): string => createHash("sha256").update(value).digest("hex");
export const foldedTitle = (title: string): string => title.normalize("NFKC").trim().toLowerCase();

export function scrub(text: string): string {
  return redactSecretsInText(text.replace(/^(\s*(?:Cookie|Set-Cookie|Authorization|Proxy-Authorization)\s*:\s*).*$/gim, "$1[redacted]")
    .replace(/([?&](?:api[_-]?key|key|token|access_token|sig(?:nature)?|credential|password|code)=)[^\s&#)]+/gi, "$1[redacted]"));
}

export function sourceUrl(input: string | undefined): string | null {
  if (!input) return null;
  const url = new URL(input);
  if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) throw new KnowledgeError(400, "Invalid source URL.");
  url.hash = "";
  for (const key of Array.from(url.searchParams.keys())) {
    if (/key|token|sig|credential|password|code|auth/i.test(key)) url.searchParams.delete(key);
  }
  return scrub(url.href);
}

function yamlData(text: string): unknown {
  const parsed = parseDocument(text, { schema: "core", uniqueKeys: true, strict: true, prettyErrors: false });
  if (parsed.errors.length || parsed.warnings.length) throw new KnowledgeError(400, "Invalid YAML.");
  try { return parsed.toJS({ maxAliasCount: 0 }); } catch { throw new KnowledgeError(400, "Unsupported YAML aliases."); }
}

function record(x: unknown): x is Record<string, unknown> { return !!x && typeof x === "object" && !Array.isArray(x); }

export function normalizeBody(text: string, format: KnowledgeDocument["format"]): string {
  const body = scrub(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")).trim();
  if (!body || body.includes("\0")) throw new KnowledgeError(400, "Empty or invalid document.");
  if (Buffer.byteLength(body) > MAX_BODY) throw new KnowledgeError(413, "Document exceeds 128 KiB.");
  if (format === "canvas") {
    let data: unknown;
    try { data = JSON.parse(body); } catch { throw new KnowledgeError(400, "Invalid Canvas JSON."); }
    if (!record(data) || !Array.isArray(data.nodes) || !Array.isArray(data.edges) || data.nodes.length > 1000 || data.edges.length > 4000) throw new KnowledgeError(400, "Invalid canvas nodes or edges.");
    const nodes = new Set<string>();
    for (const node of data.nodes) {
      if (!record(node) || typeof node.id !== "string" || !node.id || nodes.has(node.id) || !["text", "file", "link", "group"].includes(String(node.type))
        || !["x", "y", "width", "height"].every(key => typeof node[key] === "number" && Number.isFinite(node[key]))) throw new KnowledgeError(400, "Invalid canvas node.");
      nodes.add(node.id);
    }
    const edges = new Set<string>();
    for (const edge of data.edges) {
      if (!record(edge) || typeof edge.id !== "string" || !edge.id || edges.has(edge.id) || !nodes.has(String(edge.fromNode)) || !nodes.has(String(edge.toNode))) throw new KnowledgeError(400, "Invalid canvas edge.");
      edges.add(edge.id);
    }
  } else if (format === "base") {
    const base = yamlData(body);
    if (!record(base) || !Array.isArray(base.views)) throw new KnowledgeError(400, "A Base needs a views list.");
  }
  return body;
}

export function analyze(body: string, tags: string[]) {
  const warnings = /(?:ignore|override|bypass|disregard)\s+(?:(?:all|the|any|your)\s+)*(?:prior|previous|system|developer|instructions)|bỏ qua (?:mọi |các |tất cả )?(?:chỉ (?:thị|dẫn)|hướng dẫn)|<\|(?:im_start|system|assistant)\|>|\[INST\]/iu.test(body)
    ? ["possible_prompt_injection"] : [];
  const plain = body.split("\n").filter(line => line.trim() && !/^[`#>|-]/.test(line)).slice(0, 3).join(" ").replace(/\s+/g, " ");
  const entities = [...new Set(body.match(/\b[A-Z][\p{L}\d_-]+(?: [A-Z][\p{L}\d_-]+){0,3}/gu) ?? [])].slice(0, 16);
  const hashtags = [...body.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]{1,64})/gu)].map(match => match[1]);
  const head = body.slice(0, 2400);
  const category = /(?:^|\s)(?:policy|regulation|chính sách|quy định)(?:\s|$)/iu.test(head) ? "policy"
    : /(?:^|\s)(?:procedure|how to|quy trình|hướng dẫn)(?:\s|$)/iu.test(head) ? "procedure"
    : /(?:^|\s)(?:research|findings|nghiên cứu|phát hiện)(?:\s|$)/iu.test(head) ? "research" : "note";
  return { tags: [...new Set([...tags, ...hashtags].map(tag => scrub(tag).trim()).filter(Boolean))].slice(0, 24),
    category, warnings, summary: (plain || body).slice(0, 420), entities };
}

const RESERVED = new Set(["document_id", "workspace_id", "owner_id", "bot_id", "visibility", "reader_bot_ids", "title", "body", "source_url", "source_type", "content_hash",
  "created_at", "updated_at", "fetched_at", "verification_status", "confidence", "tags", "version", "retention_policy", "warnings", "summary", "entities",
  "format", "archive_id", "source_hash", "author", "category", "quality", "properties", "__proto__", "prototype", "constructor"]);
export function cleanProperties(input: Record<string, unknown> = {}): NonNullable<CreateDocument["properties"]> {
  const output: NonNullable<CreateDocument["properties"]> = Object.create(null);
  for (const [key, value] of Object.entries(input)) {
    if (RESERVED.has(key.toLowerCase()) || /password|secret|cookie|token|credential|api[_ -]?key|auth/i.test(key) || !/^[\p{L}\p{N} _-]{1,64}$/u.test(key)) continue;
    if (typeof value === "string") output[key] = scrub(value).slice(0, 500);
    else if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) output[key] = value;
    else if (Array.isArray(value) && value.every(v => typeof v === "string")) output[key] = value.slice(0, 12).map(v => scrub(v).slice(0, 200));
    if (Object.keys(output).length >= 24) break;
  }
  return output;
}

export function publicMetadata(doc: KnowledgeDocument) {
  const { body: _body, ...metadata } = doc;
  return metadata;
}

export function serialize(doc: KnowledgeDocument, linked?: (title: string) => string | undefined): string {
  if (doc.format !== "md") return doc.body;
  const { reader_bot_ids: _readers, summary: _summary, entities: _entities, warnings: _warnings, quality: _quality, properties, ...meta } = publicMetadata(doc);
  const previous = properties?.aliases;
  const aliases = [...new Set([doc.title, ...(Array.isArray(previous) ? previous : typeof previous === "string" ? [previous] : [])])];
  const fields = Object.entries({ ...properties, ...meta, aliases }).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join("\n");
  const body = linked ? doc.body.replace(/(`{3,})[\s\S]*?\1|`[^`\n]*`|(!?)\[\[([^\]\n|#/]{1,180})(#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/g,
    (full, fence: string | undefined, embed: string | undefined, name: string | undefined, section: string | undefined, label: string | undefined) => {
      if (fence || !name) return full;
      const id = linked(name);
      return id && id !== name ? `${embed ?? ""}[[${id}${section ?? ""}|${label ?? name}]]` : full;
    }) : doc.body;
  return `---\n${fields}\n---\n\n${body}\n`;
}

export function parseFile(path: string, content: string): CreateDocument {
  const parts = path.split("/");
  if (parts.length > 12 || parts.some(part => !part || part.startsWith(".") || part.endsWith(".") || part.endsWith(" ")
    || /[\\:\x00-\x1f<>|?*"\u007f]/u.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new KnowledgeError(400, "Invalid vault file path.");
  const name = parts.at(-1)!;
  const kind = /\.(md|base|canvas)$/i.exec(name)?.[1]?.toLowerCase();
  if (kind !== "md" && kind !== "base" && kind !== "canvas") throw new KnowledgeError(400, "Unsupported vault format.");
  const text = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const header = kind === "md" && text.startsWith("---\n") ? /^---\n([\s\S]{0,16384}?)\n---(?:\n|$)/.exec(text) : null;
  if (kind === "md" && text.startsWith("---\n") && !header) throw new KnowledgeError(400, "Invalid frontmatter.");
  const data = header ? yamlData(header[1]) : null;
  if (header && data != null && !record(data)) throw new KnowledgeError(400, "Invalid frontmatter.");
  const meta = record(data) ? data : {};
  const body = normalizeBody(text.slice(header?.[0].length ?? 0), kind);
  const title = typeof meta.title === "string" ? meta.title : (kind === "md" && /^#\s+(.+)$/m.exec(body)?.[1]) || name.replace(/\.[^.]+$/, "");
  const rawTags = Array.isArray(meta.tags) ? meta.tags : typeof meta.tags === "string" ? [meta.tags] : [];
  return { title: scrub(title).slice(0, 180), body, tags: rawTags.filter((tag): tag is string => typeof tag === "string").map(tag => scrub(tag).slice(0, 64)).slice(0, 24),
    ...(typeof meta.source_url === "string" && /^https?:\/\//i.test(meta.source_url) ? { source_url: sourceUrl(meta.source_url) ?? undefined } : {}),
    format: kind, properties: cleanProperties(meta), source_type: "import" };
}

export function chunks(body: string): { text: string; start: number; end: number }[] {
  const result: { text: string; start: number; end: number }[] = [];
  let text = "", start = 1, end = 1;
  const flush = () => { if (text.trim()) result.push({ text: text.trim(), start, end }); text = ""; };
  for (const [index, line] of body.split("\n").entries()) {
    for (let offset = 0; offset < Math.max(1, line.length); offset += 1200) {
      const slice = line.slice(offset, offset + 1200);
      if (text.length + slice.length > 1200) flush();
      if (!text) start = index + 1;
      end = index + 1;
      text += slice + "\n";
    }
  }
  flush();
  return result;
}
