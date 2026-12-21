import { closeSync, mkdirSync, openSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { cjkSearchText, ensureSearchIndex } from "../cjk-search.ts";
import { chunks, foldedTitle, hash, MAX_DOCUMENTS, QUOTA, serialize } from "./documents.ts";
import { fileParts, projectNote, safeFile, secureDir } from "./files.ts";
import { KnowledgeError, type KnowledgeDocument, type KnowledgeScope, type ListDocuments } from "./schema.ts";

export const readable = (alias: string) => `${alias}.workspace=? AND ((${alias}.owner=? AND ${alias}.bot=? AND ${alias}.visibility='private') OR (?=1 AND ${alias}.visibility='shared') OR (?=1 AND ${alias}.visibility='private' AND ${alias}.owner=? AND EXISTS (SELECT 1 FROM json_each(${alias}.payload,'$.reader_bot_ids') AS audience WHERE audience.value=?)))`;
export const scopeArgs = (scope: KnowledgeScope): SQLInputValue[] => [scope.workspaceId, scope.ownerId, scope.botId, Number(!!(scope.readShared || scope.writeShared)), Number(!!scope.readShared), scope.ownerId, scope.botId];
export function mayWrite(scope: KnowledgeScope, doc: KnowledgeDocument): boolean {
  return scope.canWrite !== false && doc.workspace_id === scope.workspaceId && (doc.visibility === "shared" ? !!scope.writeShared : doc.bot_id === scope.botId && doc.owner_id === scope.ownerId);
}
export function filters(filter: ListDocuments, params: SQLInputValue[]): string {
  let sql = filter.verified_only ? " AND d.status='verified'" : "";
  for (const tag of filter.tags ?? []) {
    sql += " AND EXISTS (SELECT 1 FROM json_each(d.payload,'$.tags') t WHERE t.value=?)"; params.push(tag);
  }
  return sql;
}
export function decode(row: Record<string, unknown>): KnowledgeDocument { return JSON.parse(String(row.payload)) as KnowledgeDocument; }

export class KnowledgeDatabase {
  readonly db: DatabaseSync;
  readonly root: string;
  private readonly onDelete?: (scope: KnowledgeScope, id: string) => void;
  constructor(dataDir: string, onDelete?: (scope: KnowledgeScope, id: string) => void) {
    this.onDelete = onDelete;
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const base = realpathSync(dataDir);
    this.root = secureDir(base, "knowledge");
    const state = secureDir(base, "knowledge-state");
    const file = join(state, "vault.sqlite");
    for (const suffix of ["", "-wal", "-shm", "-journal"]) safeFile(file + suffix);
    closeSync(openSync(file, "a", 0o600));
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA max_page_count=196608;
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY, workspace TEXT NOT NULL, owner TEXT NOT NULL, bot TEXT NOT NULL, visibility TEXT NOT NULL,
        bytes INTEGER NOT NULL, hash TEXT NOT NULL, url TEXT, title TEXT NOT NULL, format TEXT NOT NULL, status TEXT NOT NULL,
        updated TEXT NOT NULL, path TEXT NOT NULL, disk_hash TEXT NOT NULL, payload TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS docs_scope ON documents(workspace,visibility,owner,bot,updated);
      CREATE INDEX IF NOT EXISTS docs_hash ON documents(workspace,owner,bot,visibility,hash);
      CREATE TABLE IF NOT EXISTS passages (doc TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, start INTEGER NOT NULL, end INTEGER NOT NULL, text TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS passage_doc ON passages(doc);
      CREATE TABLE IF NOT EXISTS versions (doc TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, version INTEGER NOT NULL, action TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(doc,version));
      CREATE TABLE IF NOT EXISTS links (doc TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, target TEXT NOT NULL, PRIMARY KEY(doc,target));
      CREATE INDEX IF NOT EXISTS link_target ON links(target);
      CREATE TABLE IF NOT EXISTS projection (path TEXT PRIMARY KEY, workspace TEXT NOT NULL, owner TEXT NOT NULL, bot TEXT NOT NULL, visibility TEXT NOT NULL, content TEXT);
      CREATE TABLE IF NOT EXISTS deletions (document TEXT PRIMARY KEY, workspace TEXT NOT NULL, owner TEXT NOT NULL, bot TEXT NOT NULL, visibility TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS embedding_usage (workspace TEXT NOT NULL, owner TEXT NOT NULL, bot TEXT NOT NULL, model TEXT NOT NULL, requests INTEGER NOT NULL,
        tokens INTEGER, PRIMARY KEY(workspace,owner,bot,model));
      CREATE TABLE IF NOT EXISTS audit (sequence INTEGER PRIMARY KEY, workspace TEXT NOT NULL, owner TEXT NOT NULL, bot TEXT NOT NULL, action TEXT NOT NULL, document TEXT NOT NULL, at TEXT NOT NULL);`);
    ensureSearchIndex(this.db, { table: "passages", fts: "passage_fts", view: "passage_search", triggerPrefix: "passages_fts" });
  }
  close(): void { this.db.close(); }
  recordEmbeddingUsage(scope: KnowledgeScope, model: string, tokens: number | null): void {
    if (!model || model.length > 200 || (tokens !== null && (!Number.isSafeInteger(tokens) || tokens < 0))) throw new KnowledgeError(400, "Invalid embedding usage.");
    this.db.prepare(`INSERT INTO embedding_usage(workspace,owner,bot,model,requests,tokens) VALUES(?,?,?,?,1,?) ON CONFLICT(workspace,owner,bot,model)
      DO UPDATE SET requests=requests+1,tokens=CASE WHEN tokens IS NULL AND excluded.tokens IS NULL THEN NULL ELSE coalesce(tokens,0)+coalesce(excluded.tokens,0) END`)
      .run(scope.workspaceId, scope.ownerId, scope.botId, model, tokens);
  }
  transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const result = work(); this.db.exec("COMMIT"); return result; }
    catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
  flush(scope: KnowledgeScope): void {
    const where = "workspace=? AND ((visibility='private' AND owner=? AND bot=?) OR (visibility='shared' AND ?=1))";
    const args = [scope.workspaceId, scope.ownerId, scope.botId, Number(!!scope.writeShared)];
    if (!this.db.prepare(`SELECT 1 FROM projection WHERE ${where} UNION ALL SELECT 1 FROM deletions WHERE ${where} LIMIT 1`).get(...args, ...args)) return;
    this.transaction(() => {
      for (const row of this.db.prepare(`SELECT path,content FROM projection WHERE ${where}`).all(...args)) {
        projectNote(this.root, String(row.path), row.content === null ? null : String(row.content));
        this.db.prepare("DELETE FROM projection WHERE path=?").run(row.path);
      }
      for (const row of this.db.prepare(`SELECT * FROM deletions WHERE ${where}`).all(...args)) {
        this.onDelete?.({ workspaceId: String(row.workspace), ownerId: String(row.owner), botId: String(row.bot) }, String(row.document));
        this.db.prepare("DELETE FROM deletions WHERE document=?").run(row.document);
      }
    });
  }
  document(scope: KnowledgeScope, id: string): KnowledgeDocument {
    const row = this.db.prepare(`SELECT payload FROM documents d WHERE id=? AND ${readable("d")}`).get(id, ...scopeArgs(scope));
    if (!row) throw new KnowledgeError(404, "Document not found.");
    return decode(row);
  }
  audit(scope: KnowledgeScope, action: string, id: string): void {
    this.db.prepare("INSERT INTO audit(workspace,owner,bot,action,document,at) VALUES(?,?,?,?,?,?)").run(scope.workspaceId, scope.ownerId, scope.botId, action, id, new Date().toISOString());
    this.db.exec("DELETE FROM audit WHERE sequence < (SELECT max(sequence)-20000 FROM audit)");
  }
  render(scope: KnowledgeScope, doc: KnowledgeDocument): string {
    const cache = new Map<string, string | undefined>();
    return serialize(doc, name => {
      const title = foldedTitle(name);
      if (!cache.has(title)) {
        const rows = this.db.prepare(`SELECT id FROM documents d WHERE title=? AND ${readable("d")} AND (?!='shared' OR visibility='shared') LIMIT 2`)
          .all(title, ...scopeArgs(scope), doc.visibility);
        cache.set(title, rows.length === 1 ? String(rows[0].id) : undefined);
      }
      return cache.get(title);
    });
  }
  save(scope: KnowledgeScope, doc: KnowledgeDocument, action: string): void {
    const payload = JSON.stringify(doc), bytes = Buffer.byteLength(doc.body);
    const usage = this.db.prepare("SELECT count(*) AS count,coalesce(sum(bytes),0) AS bytes FROM documents WHERE workspace=? AND id!=?").get(doc.workspace_id, doc.document_id)!;
    if (Number(usage.count) >= MAX_DOCUMENTS || Number(usage.bytes) + bytes > QUOTA) throw new KnowledgeError(413, "Vault quota reached.");
    const path = fileParts(doc).join("/");
    const content = this.render(scope, doc);
    this.db.prepare(`INSERT INTO documents(id,workspace,owner,bot,visibility,bytes,hash,url,title,format,status,updated,path,disk_hash,payload)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET bytes=excluded.bytes,hash=excluded.hash,title=excluded.title,
      status=excluded.status,updated=excluded.updated,disk_hash=excluded.disk_hash,payload=excluded.payload`)
      .run(doc.document_id, doc.workspace_id, doc.owner_id, doc.bot_id, doc.visibility, bytes, doc.content_hash, doc.source_url, foldedTitle(doc.title), doc.format,
        doc.verification_status, doc.updated_at, path, hash(content), payload);
    this.db.prepare("INSERT INTO versions(doc,version,action,payload) VALUES(?,?,?,?)").run(doc.document_id, doc.version, action, payload);
    this.db.prepare("DELETE FROM versions WHERE doc=? AND version <= ?").run(doc.document_id, doc.version - 12);
    this.db.prepare("DELETE FROM passages WHERE doc=?").run(doc.document_id);
    const insert = this.db.prepare("INSERT INTO passages(doc,start,end,text,search_text) VALUES(?,?,?,?,?)");
    for (const chunk of chunks(doc.body)) {
      const indexed = chunk.start === 1 ? doc.title + "\n" + chunk.text : chunk.text;
      insert.run(doc.document_id, chunk.start, chunk.end, indexed, cjkSearchText(indexed));
    }
    this.db.prepare("DELETE FROM links WHERE doc=?").run(doc.document_id);
    const link = this.db.prepare("INSERT OR IGNORE INTO links(doc,target) VALUES(?,?)");
    const tokens = [...doc.body.matchAll(/!?\[\[([^\]\n|#]{1,180})(?:#[^\]\n|]*)?(?:\|[^\]\n]*)?\]\]/g)].slice(0, 256);
    for (const token of tokens) link.run(doc.document_id, foldedTitle(token[1].split("/").at(-1)!.replace(/\.md$/i, "")));
    this.project(doc, content);
    this.audit(scope, action, doc.document_id);
  }
  remove(scope: KnowledgeScope, doc: KnowledgeDocument): void {
    this.db.prepare("DELETE FROM documents WHERE id=?").run(doc.document_id);
    this.project(doc, null);
    this.db.prepare("INSERT INTO deletions(document,workspace,owner,bot,visibility) VALUES(?,?,?,?,?)")
      .run(doc.document_id, doc.workspace_id, doc.owner_id, doc.bot_id, doc.visibility);
    this.audit(scope, "delete", doc.document_id);
  }
  private project(doc: KnowledgeDocument, content: string | null) {
    this.db.prepare("INSERT INTO projection(path,workspace,owner,bot,visibility,content) VALUES(?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET content=excluded.content")
      .run(fileParts(doc).join("/"), doc.workspace_id, doc.owner_id, doc.bot_id, doc.visibility, content);
  }
}
