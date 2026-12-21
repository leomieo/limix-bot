import { z } from "zod";
import { holdsCredential } from "../../shared/redact.ts";
import type { KnowledgeVault } from "./core.ts";
import { knowledgeSchemas, type KnowledgeScope } from "./schema.ts";

const doc = z.object({ document_id: z.string(), title: z.string(), version: z.number(), source_url: z.string().nullable(),
  source_type: z.string(), verification_status: z.string() });
const hit = doc.extend({ snippet: z.string(), start_line: z.number(), end_line: z.number() });
type Hit = z.infer<typeof hit>;
const cache = new Map<string, { id: string; vector: number[] }>();
export function forgetKnowledgeVectors(id: string) {
  for (const [key, entry] of cache) if (entry.id === id) cache.delete(key);
}
function provider() {
  const kind = process.env.LIMIX_KNOWLEDGE_EMBED_PROVIDER, model = process.env.LIMIX_KNOWLEDGE_EMBED_MODEL;
  const endpoint = process.env.LIMIX_KNOWLEDGE_EMBED_URL;
  if ((kind !== "ollama" && kind !== "openai") || !model || !endpoint) return null;
  const url = new URL(endpoint);
  if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" ||
      (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) return null;
  return { kind, model, endpoint: url.href, key: process.env.LIMIX_KNOWLEDGE_EMBED_KEY };
}
async function embed(p: NonNullable<ReturnType<typeof provider>>, input: string[], signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(p.endpoint, { method: "POST", redirect: "error", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { "content-type": "application/json", ...(p.key ? { authorization: "Bearer " + p.key } : {}) },
    body: JSON.stringify({ model: p.model, input }) });
  if (!response.ok || !response.body) { await response.body?.cancel(); throw Error("Embedding provider unavailable"); }
  const reader = response.body.getReader();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.byteLength;
    if (bytes > 4_194_304) { await reader.cancel(); throw Error("Embedding response exceeds quota"); }
    chunks.push(part.value);
  }
  const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const vector = z.array(z.number().finite()).min(1).max(4096);
  const rows = p.kind === "ollama" ? z.array(vector).length(input.length).parse(payload.embeddings) :
    z.array(z.object({ index: z.number().int(), embedding: vector })).length(input.length).parse(payload.data)
      .sort((a, b) => a.index - b.index).map((row, i) => { if (row.index !== i) throw Error("Invalid vector order"); return row.embedding; });
  const width = rows[0]!.length;
  const vectors = rows.map(values => {
    const norm = Math.hypot(...values);
    if (values.length !== width || !Number.isFinite(norm) || norm === 0) throw Error("Invalid vector");
    return values.map(value => value / norm);
  });
  const usage = p.kind === "ollama" ? payload.prompt_eval_count : payload.usage?.total_tokens;
  return { vectors, tokens: Number.isSafeInteger(usage) && usage >= 0 ? Number(usage) : null };
}

export async function semanticSearch(vault: KnowledgeVault, authorize: () => KnowledgeScope, input: z.infer<typeof knowledgeSchemas.search>,
  signal: AbortSignal | undefined, enabled: () => boolean) {
  const lexical = () => vault.execute(authorize(), "search", input);
  const scope = authorize();
  let candidates: Array<{ row: Hit; key: string; score: number }> = [];
  let model: string | undefined;
  try {
    const p = provider();
    if (!p || !enabled() || holdsCredential(input.query)) return lexical();
    model = p.model;
    const visible = vault.execute(scope, "list", { tags: input.tags, verified_only: input.verified_only, limit: 32 });
    const metadata = z.object({ documents: z.array(doc) }).parse(visible).documents;
    const prefix = JSON.stringify([scope.workspaceId, scope.botId, scope.ownerId, scope.readShared, p.endpoint, p.kind, p.model]);
    for (const row of metadata) {
      const result = vault.execute(scope, "read", { document_id: row.document_id });
      const { body, reader_bot_ids } = z.object({ document: z.object({ body: z.string(), reader_bot_ids: z.array(z.string()).optional() }) }).parse(result).document;
      if (reader_bot_ids?.length) continue;
      const snippet = body.slice(0, 600);
      if (!holdsCredential(row.title + "\n" + snippet)) candidates.push({ row: { ...row, snippet, start_line: 1, end_line: snippet.split("\n").length },
        key: prefix + "/" + row.document_id + "/" + row.version, score: 0 });
    }
    if (!candidates.length) return lexical();
    const missing = candidates.filter(item => !cache.has(item.key));
    authorize();
    if (!enabled()) return lexical();
    const { vectors: [query, ...vectors], tokens } = await embed(p, [input.query, ...missing.map(({ row }) => row.title + "\n" + row.snippet)], signal);
    authorize();
    vault.recordEmbeddingUsage(scope, p.model, tokens);
    if (!enabled()) return lexical();
    const current = z.object({ documents: z.array(doc) }).parse(vault.execute(authorize(), "list", {
      tags: input.tags, verified_only: input.verified_only, limit: 32 })).documents;
    candidates = candidates.filter(item => current.some(row => row.document_id === item.row.document_id && row.version === item.row.version));
    missing.forEach((item, i) => {
      if (!candidates.includes(item)) return;
      while (cache.size >= 512) cache.delete(cache.keys().next().value!);
      cache.set(item.key, { id: item.row.document_id, vector: vectors[i]! });
    });
    for (const item of candidates) {
      const vector = cache.get(item.key)?.vector;
      item.score = vector && vector.length === query!.length ? vector.reduce((sum, v, i) => sum + v * query![i]!, 0) : 0;
    }
  } catch {
    signal?.throwIfAborted();
    return lexical();
  }
  const base = lexical();
  const ranked = z.object({ results: z.array(hit) }).parse(base).results.map((row, i) => ({ row, score: 1 / (60 + i) }));
  candidates.filter(item => item.score > 0.2).sort((a, b) => b.score - a.score).forEach((item, i) => {
    const existing = ranked.find(entry => entry.row.document_id === item.row.document_id);
    if (existing) existing.score += 1 / (60 + i);
    else ranked.push({ row: item.row, score: 1 / (60 + i) });
  });
  let remaining = input.token_budget ?? 1200;
  const results: Hit[] = [];
  for (const { row } of ranked.sort((a, b) => b.score - a.score)) {
    if (remaining <= 0 || results.length >= (input.limit ?? 8)) break;
    const snippet = Buffer.from(row.snippet).subarray(0, remaining).toString("utf8").replace(/\uFFFD$/, "");
    if (!snippet) continue;
    results.push({ ...row, snippet, end_line: Math.min(row.end_line, row.start_line + snippet.split("\n").length - 1) });
    remaining -= Buffer.byteLength(snippet);
  }
  return { ...base, results, estimated_tokens: Math.ceil(results.reduce((n, row) => n + Buffer.byteLength(row.snippet), 0) / 3), retrieval: "hybrid", embedding_model: model };
}
