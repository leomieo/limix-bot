import type { SQLInputValue } from "node:sqlite";
import type { z } from "zod";

import { ftsPhrase, withoutSearchMarks } from "../cjk-search.ts";
import { decode, filters, KnowledgeDatabase, mayWrite, readable, scopeArgs } from "./database.ts";
import { publicMetadata, QUOTA } from "./documents.ts";
import type { knowledgeSchemas, KnowledgeScope, ListDocuments } from "./schema.ts";

export class KnowledgeRetrieval extends KnowledgeDatabase {
  list(scope: KnowledgeScope, args: ListDocuments, sources = false) {
    const params = scopeArgs(scope);
    const where = readable("d") + filters(args, params) + (sources ? " AND url IS NOT NULL" : "");
    const rows = this.db.prepare(`SELECT payload FROM documents d WHERE ${where} ORDER BY updated DESC,id LIMIT ? OFFSET ?`).all(...params, args.limit ?? 50, args.offset ?? 0);
    return { documents: rows.map(row => {
      const doc = decode(row);
      return { ...publicMetadata(doc), can_write: mayWrite(scope, doc) };
    }) };
  }
  stats(scope: KnowledgeScope) {
    const row = this.db.prepare(`SELECT count(*) AS documents,coalesce(sum(bytes),0) AS bytes,coalesce(sum(status='verified'),0) AS verified,count(url) AS sources FROM documents d WHERE ${readable("d")}`).get(...scopeArgs(scope))!;
    const usage = this.db.prepare("SELECT sum(tokens) AS tokens,sum(requests) AS requests FROM embedding_usage WHERE workspace=? AND owner=? AND bot=?")
      .get(scope.workspaceId, scope.ownerId, scope.botId)!;
    return { documents: Number(row.documents), bytes: Number(row.bytes), quota_bytes: QUOTA, verified: Number(row.verified), sources: Number(row.sources),
      embedding_requests: Number(usage.requests), embedding_tokens: usage.tokens === null ? null : Number(usage.tokens) };
  }
  search(scope: KnowledgeScope, args: z.infer<typeof knowledgeSchemas.search>) {
    const words = [...new Set(args.query.match(/[\p{L}\p{N}_-]+/gu) ?? [])].filter(word => /[\p{L}\p{N}]/u.test(word)).slice(0, 16);
    type Hit = { document_id: string; title: string; version: number; source_url: string | null; source_type: string; verification_status: string; snippet: string; start_line: number; end_line: number; };
    const results: Hit[] = [];
    if (!words.length) return { results, estimated_tokens: 0 };
    const limit = Math.min(args.limit ?? 12, 50), budget = args.token_budget ?? 1400;
    const params = scopeArgs(scope);
    const where = readable("d") + filters(args, params);
    const rows = this.db.prepare(`SELECT d.id AS document_id,json_extract(payload,'$.title') AS title,json_extract(payload,'$.version') AS version,url AS source_url,
      json_extract(payload,'$.source_type') AS source_type,status AS verification_status,p.start AS start_line,p.end AS end_line,
      snippet(passage_fts,0,'','','…',36) AS snippet FROM passage_fts JOIN passages p ON p.rowid=passage_fts.rowid JOIN documents d ON d.id=p.doc
      WHERE passage_fts MATCH ? AND ${where} ORDER BY bm25(passage_fts), d.updated DESC LIMIT ?`).all(words.map(ftsPhrase).join(" OR "), ...params, Math.min(250, 8 * limit));
    let used = 0;
    const seen = new Set<string>();
    for (const row of rows) {
      const hit = row as unknown as Hit;
      if (seen.has(hit.document_id)) continue;
      const snippet = withoutSearchMarks(hit.snippet).trim();
      const available = budget - used;
      if (available < 32) break;
      // One UTF-8 byte per token is a conservative excerpt budget across tokenizers.
      hit.snippet = Buffer.from(snippet).subarray(0, available).toString("utf8").replace(/�$/, "");
      used += Buffer.byteLength(hit.snippet);
      seen.add(hit.document_id); results.push(hit);
      if (results.length >= limit) break;
    }
    return { results, estimated_tokens: Math.ceil(used / 3) };
  }
  graph(scope: KnowledgeScope, documentId?: string, limit = 80) {
    if (documentId) this.document(scope, documentId);
    const statements: SQLInputValue[] = [...scopeArgs(scope), ...scopeArgs(scope)];
    const around = documentId ? " AND (d.id=? OR t.id=?)" : "";
    if (documentId) statements.push(documentId, documentId);
    const matches = this.db.prepare(`SELECT DISTINCT d.id AS src,t.id AS dst,json_extract(d.payload,'$.title') AS src_title,
      json_extract(t.payload,'$.title') AS dst_title FROM links l JOIN documents d ON d.id=l.doc
      JOIN documents t ON (t.id=l.target OR t.title=l.target) AND t.id!=d.id AND d.workspace=t.workspace
      WHERE ${readable("d")} AND ${readable("t")}${around} ORDER BY d.id,t.id LIMIT ?`).all(...statements, limit * 4);
    const nodes = new Map<string, string>();
    const edges: { from: string; to: string }[] = [];
    if (documentId) nodes.set(documentId, this.document(scope, documentId).title);
    for (const edge of matches) {
      const from = String(edge.src), to = String(edge.dst);
      if (nodes.size + Number(!nodes.has(from)) + Number(!nodes.has(to)) > limit) continue;
      nodes.set(from, String(edge.src_title)); nodes.set(to, String(edge.dst_title)); edges.push({ from, to });
    }
    if (!documentId && nodes.size < limit) for (const doc of this.list(scope, { limit }).documents) {
      nodes.set(doc.document_id, doc.title); if (nodes.size >= limit) break;
    }
    return { nodes: [...nodes].map(([id, title]) => ({ id, title })), edges };
  }
  backlinks(scope: KnowledgeScope, id: string) {
    const doc = this.document(scope, id);
    const rows = this.db.prepare(`SELECT DISTINCT d.payload FROM documents d JOIN links l ON d.id=l.doc
      WHERE d.id!=? AND (l.target=? OR l.target=(SELECT title FROM documents WHERE id=?)) AND ${readable("d")} ORDER BY d.updated DESC LIMIT 100`).all(doc.document_id, id, id, ...scopeArgs(scope));
    return { documents: rows.map(row => { const item = decode(row); return { ...publicMetadata(item), can_write: mayWrite(scope, item) }; }) };
  }
}
