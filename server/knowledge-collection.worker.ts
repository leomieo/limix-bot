import { parentPort, workerData } from "node:worker_threads";
import { parse, type DefaultTreeAdapterMap } from "parse5";
import { Defuddle } from "defuddle/node";
import { createEngine, standardFilters } from "knap";
import { redactSecretsInText } from "../shared/redact.ts";

const blocks = new Set("article main section header h1 h2 h3 h4 h5 h6 p ul ol li dl dt dd blockquote pre code em strong b i s sup sub br hr figure figcaption table thead tbody tr td th caption".split(" "));
const omitted = new Set("script style template svg math iframe frame object embed form input textarea button select nav aside footer noscript meta link base title head canvas video audio source picture img".split(" "));
const policy = "default-src 'none'; base-uri 'none'; form-action 'none'";
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const cleanText = (s: string) => redactSecretsInText(s)
  .replace(/\b(?:set-cookie|cookie|authorization)\s*:[^\n\r]+/gi, "[redacted header]")
  .replace(/\b(api[_-]?key|password|passwd|access[_-]?token|refresh[_-]?token|session[_-]?id|cookie)["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;<>"']+)/gi, "$1=[redacted]");

export interface PreparedPage { html: string; title: string; author: string; description: string; links: string[] }
export interface ExtractedPage { markdown: string; title: string; author: string; description: string; extractor: "defuddle" | "text" }
export interface TemplateBatch { template: string; rows: { filename: string; variables: Record<string, string | number | boolean> }[] }
type Node = DefaultTreeAdapterMap["node"];

function prepare(html: string, source?: string): PreparedPage {
  const doc = parse(html);
  let count = 0;
  const links = new Set<string>();
  let title = "", author = "", description = "";
  function walk(node: Node, depth: number): string {
    if (++count > 40_000 || depth > 120) throw new Error("Page structure exceeds limit");
    if ("value" in node) return escapeHtml(cleanText(node.value));
    if (!("childNodes" in node)) return "";
    if (!("tagName" in node)) return node.childNodes.map(n => walk(n, depth + 1)).join("");
    const tag = node.tagName;
    const attr = (name: string) => node.attrs.find(a => a.name === name)?.value ?? "";
    if (tag === "head") {
      for (const item of node.childNodes) {
        if (!("tagName" in item)) continue;
        if (item.tagName === "title") title = cleanText(item.childNodes.map(n => "value" in n ? n.value : "").join("")).trim().slice(0, 200);
        if (item.tagName === "meta") {
          const name = item.attrs.find(a => a.name === "name")?.value.toLowerCase();
          const value = cleanText(item.attrs.find(a => a.name === "content")?.value ?? "").trim().slice(0, 512);
          if (name === "author") author = value;
          if (name === "description") description = value;
        }
      }
      return "";
    }
    if (omitted.has(tag) || node.namespaceURI !== "http://www.w3.org/1999/xhtml" || node.attrs.some(a => a.name === "hidden")
        || attr("aria-hidden") === "true" || /(?:^|[\s_-])(?:ads?|advertisement|cookie-banner|sponsored)(?:$|[\s_-])/i.test(attr("class") + " " + attr("id"))) return "";
    if (tag === "a" && source && attr("href") && links.size < 24) {
      let target: URL | undefined;
      try { target = new URL(attr("href"), source); } catch {}
      if (target && target.protocol === "https:" && !target.username && !target.password && !target.search && !target.port
          && target.hostname.includes(".") && target.href.length <= 500 && cleanText(target.href) === target.href) {
        target.hash = "";
        links.add(target.href);
      }
    }
    const inner = node.childNodes.map(n => walk(n, depth + 1)).join("");
    if (!blocks.has(tag)) return inner;
    return "<" + tag + ">" + inner + (tag === "br" || tag === "hr" ? "" : "</" + tag + ">");
  }
  const body = walk(doc, 0);
  return { title, author, description, links: [...links], html: '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy + '"><title>' + escapeHtml(title) + "</title></head><body>" + body + "</body></html>" };
}

async function extract(page: PreparedPage, source: string): Promise<ExtractedPage> {
  try {
    const extracted = await Defuddle(page.html, source, { markdown: true, useAsync: false, removeImages: true,
      fetch: async () => { throw new Error("Network disabled in extraction"); } });
    if (extracted.content?.trim()) return { title: page.title || cleanText(extracted.title ?? ""), author: page.author || cleanText(extracted.author ?? ""),
      description: page.description || cleanText(extracted.description ?? ""), markdown: cleanText(extracted.content).slice(0, 128_000), extractor: "defuddle" };
  } catch { /* A local DOM extraction failure falls back to visible text. */ }
  const tree = parse(page.html);
  const lines: string[] = [];
  function visit(node: Node): void {
    if ("value" in node) { lines.push(node.value); return; }
    if (!("childNodes" in node) || "tagName" in node && node.tagName === "head") return;
    node.childNodes.forEach(visit);
    if ("tagName" in node && ["p", "li", "br", "article", "h1", "h2", "h3"].includes(node.tagName)) lines.push("\n");
  }
  visit(tree);
  const markdown = cleanText(lines.join("")).trim().slice(0, 128_000);
  if (!markdown) throw new Error("No readable content");
  return { title: page.title, author: page.author, description: page.description, markdown, extractor: "text" };
}

async function render({ template, rows }: TemplateBatch) {
  if (!template || template.length > 8192 || !Array.isArray(rows) || !rows.length || rows.length > 32) throw new Error("Invalid template batch");
  const filters = Object.fromEntries(["trim", "upper", "lower", "capitalize", "list", "yaml_property", "safe_name"].filter(k => Object.hasOwn(standardFilters, k)).map(k => [k, standardFilters[k]!]));
  const engine = createEngine({ filters, allowRegex: false, limits: { maxTemplateLength: 8192, maxValueLength: 8192, maxOutputLength: 32_000, maxOperations: 3000, maxDepth: 12 } });
  if (engine.validate(template).length) throw new Error("Invalid template or unsupported filter");
  const files = new Set<string>();
  const outputs = [];
  for (const { filename, variables } of rows) {
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,88}\.md$/iu.test(filename) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(filename)
        || filename.includes("..") || files.has(filename.normalize("NFC").toLowerCase())) throw new Error("Invalid or duplicate Markdown filename");
    files.add(filename.normalize("NFC").toLowerCase());
    if (!variables || Array.isArray(variables) || Object.keys(variables).length > 64) throw new Error("Invalid template data");
    const data = Object.create(null);
    for (const [key, value] of Object.entries(variables)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) || key in Object.prototype || key === "prototype"
          || !["string", "number", "boolean"].includes(typeof value) || String(value).length > 8192) throw new Error("Invalid template variable");
      data[key] = value;
    }
    outputs.push({ filename, markdown: cleanText(await engine.renderOrThrow(template, { variables: data })) });
  }
  return outputs;
}

try {
  let result: unknown;
  switch (workerData.action) {
    case "prepare": result = prepare(workerData.html, workerData.source); break;
    case "extract": result = await extract(workerData.page, workerData.source); break;
    case "template": result = await render(workerData.batch); break;
    default: throw new Error("Unknown collection operation");
  }
  parentPort!.postMessage({ ok: true, result });
} catch { parentPort!.postMessage({ ok: false }); }
