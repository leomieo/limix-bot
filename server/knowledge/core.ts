import { randomUUID } from "node:crypto";

import { ZodError, type ZodType } from "zod";
import { decode, mayWrite, readable, scopeArgs } from "./database.ts";
import { analyze, cleanProperties, foldedTitle, hash, normalizeBody, parseFile, scrub, sourceUrl } from "./documents.ts";
import { fileParts, filePath, readNote } from "./files.ts";
import { nativeMemory } from "./memory.ts";
import { KnowledgeRetrieval } from "./retrieval.ts";
import { KnowledgeError, knowledgeSchemas as s, type CreateDocument, type KnowledgeAction, type KnowledgeDocument, type KnowledgeScope } from "./schema.ts";

export { KnowledgeError, type KnowledgeScope, type KnowledgeDocument } from "./schema.ts";

function checkScope(scope: KnowledgeScope): void {
  if (!scope || ![scope.workspaceId, scope.ownerId, scope.botId].every(id => typeof id === "string" && id.length > 0 && id.length <= 256 && !/[\x00-\x1f]/.test(id))) {
    throw new KnowledgeError(403, "Missing knowledge access.");
  }
}
function argumentsOf<T>(schema: ZodType<T>, input: unknown): T {
  const validated = schema.safeParse(input);
  if (!validated.success) throw new KnowledgeError(400, "Invalid knowledge tool input: " + validated.error.issues.map(issue => issue.path.join(".") || "arguments").slice(0, 3).join(", "));
  return validated.data;
}

export class KnowledgeVault extends KnowledgeRetrieval {
  private readonly scans = new Map<string, { at: number; cursor: string }>();

  private persist<T>(scope: KnowledgeScope, work: () => T): T {
    const result = this.transaction(work);
    this.flush(scope);
    return result;
  }
  private owned(scope: KnowledgeScope, id: string, version: number): KnowledgeDocument {
    const doc = this.document(scope, id);
    if (!mayWrite(scope, doc)) throw new KnowledgeError(403, "Write access required.");
    if (doc.version !== version) throw new KnowledgeError(409, "Document version changed. Read it again.");
    const path = fileParts(doc);
    if (!this.db.prepare("SELECT 1 FROM projection WHERE path=?").get(path.join("/"))) {
      const contents = readNote(filePath(this.root, path));
      const row = this.db.prepare("SELECT disk_hash FROM documents WHERE id=?").get(id)!;
      if (contents === null || hash(contents) !== row.disk_hash) throw new KnowledgeError(409, "Document changed on disk. Index it before editing.");
    }
    return doc;
  }
  private create(scope: KnowledgeScope, input: CreateDocument, action: string, importedId?: string) {
    if (scope.canWrite === false) throw new KnowledgeError(403, "Write access required.");
    const visibility = input.visibility ?? "private";
    if (visibility === "shared" && !scope.writeShared) throw new KnowledgeError(403, "Shared write access required.");
    const format = input.format ?? "md", body = normalizeBody(input.body, format), digest = hash(body);
    const url = sourceUrl(input.source_url);
    const now = new Date().toISOString();
    const existing = this.db.prepare(`SELECT payload FROM documents WHERE workspace=? AND (visibility='shared' OR (owner=? AND bot=?)) AND visibility=? AND format=? AND hash=? AND url IS ? AND title=? ORDER BY updated DESC LIMIT 1`)
      .get(scope.workspaceId, scope.ownerId, scope.botId, visibility, format, digest, url, foldedTitle(scrub(input.title)));
    if (existing && action !== "publish") return { document: { ...decode(existing), can_write: true }, duplicate: true };
    const doc: KnowledgeDocument = { document_id: importedId ?? randomUUID(), workspace_id: scope.workspaceId, owner_id: scope.ownerId, bot_id: scope.botId, visibility,
      title: scrub(input.title), body, format, source_type: input.source_type ?? "note", source_url: url, source_hash: input.source_hash ?? null,
      archive_id: input.archive_id ?? null, fetched_at: input.fetched_at ?? null, author: input.author ? scrub(input.author) : null,
      content_hash: digest, created_at: now, updated_at: now, verification_status: "unverified", confidence: null, version: 1, retention_policy: "manual", properties: cleanProperties(input.properties),
      quality: { has_source: !!url, has_substance: body.length >= 120, needs_review: true },
      ...analyze(body, input.tags ?? []) };
    this.save(scope, doc, action);
    return { document: { ...doc, can_write: true }, duplicate: false };
  }
  private revise(scope: KnowledgeScope, doc: KnowledgeDocument, changes: Partial<KnowledgeDocument>, action: string) {
    const next: KnowledgeDocument = { ...doc, verification_status: "unverified", confidence: null, ...changes, ...(action !== "readers" && action !== "review" && doc.reader_bot_ids?.length ? { reader_bot_ids: [] } : {}), updated_at: new Date().toISOString(), version: doc.version + 1 };
    next.quality = { has_source: !!next.source_url, has_substance: next.body.length >= 120, needs_review: next.verification_status !== "verified" };
    this.save(scope, next, action);
    return { document: { ...next, can_write: true } };
  }
  publish(scope: KnowledgeScope, record: CreateDocument) {
    checkScope(scope);
    if (scope.canWrite === false) throw new KnowledgeError(403, "Write access required.");
    const input = argumentsOf(s.create, record);
    if (!input.source_url || !input.source_hash || !input.fetched_at || input.source_type !== "web") throw new KnowledgeError(400, "Missing collection provenance.");
    if (input.visibility === "shared" && !scope.writeShared) throw new KnowledgeError(403, "Shared write access required.");
    this.flush(scope);
    return this.persist(scope, () => {
      const url = sourceUrl(input.source_url), body = normalizeBody(input.body, "md"), digest = hash(body);
      const rows = this.db.prepare(`SELECT payload,(SELECT action FROM versions WHERE doc=d.id ORDER BY version DESC LIMIT 1) AS action FROM documents d
        WHERE workspace=? AND owner=? AND bot=? AND visibility=? AND url=? AND json_extract(payload,'$.source_type')='web' ORDER BY updated DESC,id LIMIT 100`)
        .all(scope.workspaceId, scope.ownerId, scope.botId, input.visibility ?? "private", url);
      for (const row of rows) {
        const doc = decode(row);
        if (doc.source_hash === input.source_hash && doc.content_hash === digest) return { document: { ...doc, can_write: true }, duplicate: true };
      }
      const current = rows[0];
      if (current && current.action === "publish") {
        const doc = decode(current);
        this.owned(scope, doc.document_id, doc.version);
        return { ...this.revise(scope, doc, { title: scrub(input.title), body, content_hash: digest, source_hash: input.source_hash,
          archive_id: input.archive_id ?? null, fetched_at: input.fetched_at, author: input.author ? scrub(input.author) : null,
          ...analyze(body, input.tags ?? []) }, "publish"), duplicate: false };
      }
      return this.create(scope, input, "publish");
    });
  }
  private index(scope: KnowledgeScope, incremental: boolean) {
    if (scope.canWrite === false) return { indexed: 0, deleted: 0, skipped: 0 };
    const key = JSON.stringify([scope.workspaceId, scope.ownerId, scope.botId, !!scope.writeShared]);
    const scan = this.scans.get(key);
    if (incremental && scan && Date.now() - scan.at < 15_000) return { indexed: 0, deleted: 0, skipped: 0 };
    const cursor = incremental && scan ? scan.cursor : "";
    const rows = this.db.prepare(`SELECT id,path,disk_hash,payload FROM documents d WHERE ${readable("d")} AND id>? ORDER BY id LIMIT ?`).all(...scopeArgs(scope), cursor, incremental ? 12 : 2048);
    let indexed = 0, deleted = 0, skipped = 0;
    for (const row of rows) {
      const doc = decode(row);
      if (!mayWrite(scope, doc)) continue;
      let content: string | null, parsed: CreateDocument | undefined;
      try {
        content = readNote(filePath(this.root, String(row.path).split("/")));
        if (content !== null && hash(content) !== row.disk_hash) parsed = parseFile(String(row.path), content);
      } catch (error) {
        if (!(error instanceof KnowledgeError)) throw error;
        skipped++; continue;
      }
      const onDisk = content === null ? null : hash(content);
      if (onDisk === row.disk_hash) continue;
      // An editor can change the bytes while a server is indexing. Only the live SQL revision may be replaced.
      this.persist(scope, () => {
        const current = this.document(scope, doc.document_id);
        if (current.version !== doc.version || this.db.prepare("SELECT 1 FROM projection WHERE path=?").get(row.path)) return;
        if (content === null) { this.remove(scope, doc); deleted++; return; }
        if (!parsed) return;
        const title = doc.format === "md" ? parsed.title : doc.title;
        this.revise(scope, doc, { body: parsed.body, title, content_hash: hash(parsed.body), properties: parsed.properties,
          ...analyze(parsed.body, doc.format === "md" ? parsed.tags ?? [] : doc.tags) }, "external_edit");
        indexed++;
      });
    }
    if (this.scans.size >= 256) this.scans.delete(this.scans.keys().next().value!);
    this.scans.set(key, { at: Date.now(), cursor: rows.length === 12 && incremental ? String(rows.at(-1)!.id) : "" });
    return { indexed, deleted, skipped };
  }
  private importFiles(scope: KnowledgeScope, files: { path: string; content: string }[], dryRun: boolean) {
    if (files.reduce((n, f) => n + Buffer.byteLength(f.content), 0) > 2 * 1024 * 1024) throw new KnowledgeError(413, "Import exceeds 2 MiB.");
    const names = new Set<string>(), ids = new Map<string, string>();
    const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
    const notes = files.map(file => {
      const name = foldedTitle(file.path);
      if (names.has(name)) throw new KnowledgeError(400, "Duplicate import path.");
      names.add(name);
      const key = name.split("/").at(-1)!.replace(/\.[^.]+$/, "");
      return { key, input: argumentsOf(s.create, parseFile(file.path, file.content)) };
    });
    const mappedId = (key: string) => {
      if (!uuid.test(key)) return key;
      const existing = this.db.prepare("SELECT id FROM documents WHERE id=? AND workspace=? AND owner=? AND bot=? AND visibility='private'").get(key, scope.workspaceId, scope.ownerId, scope.botId);
      if (existing) return key;
      const h = hash(JSON.stringify([scope.workspaceId, scope.ownerId, scope.botId, key]));
      return [h.slice(0, 8), h.slice(8, 12), "8" + h.slice(13, 16), "a" + h.slice(17, 20), h.slice(20, 32)].join("-");
    };
    const resolve = (key: string) => ids.get(key.toLowerCase()) ?? mappedId(key.toLowerCase());
    let imported = 0, duplicates = 0;
    const run = () => {
      for (const { key } of notes) if (uuid.test(key)) ids.set(key, mappedId(key));
      for (const { key, input } of notes) {
        input.body = input.body.replace(/(\[\[(?:[^\]\n|#/]+\/)*)([a-f\d-]{36})(?=\]\]|[#|])/gi, (_full, prefix: string, link: string) => prefix + resolve(link));
        if (input.format === "canvas") {
          const canvas = JSON.parse(input.body) as { nodes: { type: string; file?: string }[] };
          let changed = false;
          for (const node of canvas.nodes) if (node.type === "file" && node.file) {
            const normalized = node.file.replace(/^(?:.*\/)?([a-f\d-]{36})\.(md|base|canvas)$/i, (_all, id: string, ext: string) => `private/${resolve(id)}.${ext}`);
            if (node.file !== normalized) { node.file = normalized; changed = true; }
          }
          if (changed) input.body = JSON.stringify(canvas, null, 2);
        }
        const chosen = ids.get(key);
        // A bundle cannot replace a live document by naming its UUID; changed imports become separate review candidates.
        const fresh = chosen && !this.db.prepare("SELECT 1 FROM documents WHERE id=?").get(chosen) ? chosen : undefined;
        const created = this.create(scope, input, "import", fresh);
        if (created.duplicate) duplicates++; else imported++;
      }
    };
    if (dryRun) {
      this.db.exec("SAVEPOINT import_preview");
      try { run(); } finally { this.db.exec("ROLLBACK TO import_preview; RELEASE import_preview"); }
    } else this.persist(scope, run);
    return { imported, duplicates, dry_run: dryRun };
  }
  setDocumentReaders(scope: KnowledgeScope, id: string, version: number, botIds: string[]) {
    if (!scope.review) throw new KnowledgeError(403, "Human workspace administrator required.");
    return this.persist(scope, () => {
      const doc = this.owned(scope, id, version);
      if (doc.visibility !== "private") throw new KnowledgeError(400, "Only private documents support selected bots.");
      const reader_bot_ids = [...new Set(botIds)].filter(bot => bot !== scope.botId).sort();
      if (JSON.stringify(reader_bot_ids) === JSON.stringify(doc.reader_bot_ids ?? [])) return { document: { ...doc, can_write: true } };
      return this.revise(scope, doc, { reader_bot_ids, verification_status: doc.verification_status, confidence: doc.confidence }, "readers");
    });
  }
  execute(scope: KnowledgeScope, action: KnowledgeAction, input: unknown = {}): Record<string, unknown> {
    checkScope(scope);
    this.flush(scope);
    if (["list", "search", "list_sources", "get_stats", "graph"].includes(action)) this.index(scope, true);
    switch (action) {
      case "list": case "list_sources": return this.list(scope, argumentsOf(s.list, input), action === "list_sources");
      case "search": return this.search(scope, argumentsOf(s.search, input));
      case "get_stats": argumentsOf(s.get_stats, input); return this.stats(scope);
      case "read": {
        const a = argumentsOf(s.read, input);
        const current = this.document(scope, a.document_id);
        if (!a.version || current.version === a.version) return { document: { ...current, can_write: mayWrite(scope, current) } };
        if (current.visibility === "private" && current.bot_id !== scope.botId) throw new KnowledgeError(404, "Version not found.");
        const row = this.db.prepare("SELECT payload FROM versions WHERE doc=? AND version=?").get(a.document_id, a.version);
        if (!row) throw new KnowledgeError(404, "Version not found.");
        return { document: { ...decode(row), can_write: false } };
      }
      case "create": {
        const a = argumentsOf(s.create, input);
        if (a.source_type === "web" || a.source_hash || a.archive_id || a.fetched_at) throw new KnowledgeError(400, "Collected source metadata is server-assigned.");
        return this.persist(scope, () => this.create(scope, a, "create"));
      }
      case "update": {
        const a = argumentsOf(s.update, input);
        return this.persist(scope, () => {
          const doc = this.owned(scope, a.document_id, a.version);
          const body = a.body === undefined ? doc.body : normalizeBody(a.body, doc.format);
          const title = a.title === undefined ? doc.title : scrub(a.title);
          const intelligence = analyze(body, a.tags ?? doc.tags);
          const properties = cleanProperties(a.properties ?? doc.properties);
          if (body === doc.body && title === doc.title && JSON.stringify(intelligence.tags) === JSON.stringify(doc.tags) && JSON.stringify(properties) === JSON.stringify(doc.properties ?? {})) return { document: { ...doc, can_write: true } };
          return this.revise(scope, doc, { body, title, properties, content_hash: hash(body), ...intelligence }, "update");
        });
      }
      case "verify_source": {
        if (!scope.review) throw new KnowledgeError(403, "Review access required.");
        const a = argumentsOf(s.verify_source, input);
        return this.persist(scope, () => { const doc = this.owned(scope, a.document_id, a.version);
          if (doc.verification_status === a.verification_status) return { document: { ...doc, can_write: true } };
          return this.revise(scope, doc, { verification_status: a.verification_status, confidence: a.verification_status === "unverified" ? null : Number(a.verification_status === "verified") }, "review");
        });
      }
      case "delete": {
        const a = argumentsOf(s.delete, input);
        return this.persist(scope, () => { const doc = this.owned(scope, a.document_id, a.version); this.remove(scope, doc); return { deleted: true, document_id: doc.document_id, archive_id: doc.archive_id }; });
      }
      case "history": {
        const { document_id } = argumentsOf(s.history, input);
        const current = this.document(scope, document_id);
        if (current.visibility === "private" && current.bot_id !== scope.botId) return { history: [] };
        const history = this.db.prepare("SELECT version,action,json_extract(payload,'$.updated_at') AS updated_at,json_extract(payload,'$.content_hash') AS content_hash FROM versions WHERE doc=? ORDER BY version DESC").all(document_id);
        return { history };
      }
      case "link": {
        const a = argumentsOf(s.link, input);
        return this.persist(scope, () => {
          const doc = this.owned(scope, a.document_id, a.version), target = this.document(scope, a.target_id);
          if (doc.format !== "md" || doc.document_id === target.document_id) throw new KnowledgeError(400, "Choose two different documents and a Markdown source.");
          if (doc.visibility === "shared" && target.visibility !== "shared") throw new KnowledgeError(403, "A shared link needs a shared target.");
          const marker = `[[${target.document_id}|${target.title.replace(/[\[\]|\r\n]/g, " ")}]]`;
          if (doc.body.includes(marker)) return { document: { ...doc, can_write: true } };
          const body = normalizeBody(doc.body + "\n\n" + marker, "md");
          return this.revise(scope, doc, { body, content_hash: hash(body), ...analyze(body, doc.tags) }, "link");
        });
      }
      case "backlinks": return this.backlinks(scope, argumentsOf(s.backlinks, input).document_id);
      case "graph": { const a = argumentsOf(s.graph, input); return this.graph(scope, a.document_id, a.limit); }
      case "index": argumentsOf(s.index, input); return this.index(scope, false);
      case "import": {
        const a = argumentsOf(s.import, input);
        return this.importFiles(scope, a.files, !!a.dry_run);
      }
      case "export": {
        const a = argumentsOf(s.export, input);
        const docs = a.document_id ? [this.document(scope, a.document_id)] : this.list(scope, { limit: a.limit ?? 32, offset: a.offset }).documents.map(meta => this.document(scope, meta.document_id));
        const files = []; let bytes = 0;
        for (const doc of docs) {
          const content = this.render(scope, doc); bytes += Buffer.byteLength(content);
          if (bytes > 2 * 1024 * 1024) break;
          files.push({ path: `${doc.visibility}/${doc.document_id}.${doc.format}`, content });
        }
        return { files, next_offset: !a.document_id && files.length && (files.length < docs.length || docs.length === (a.limit ?? 32)) ? (a.offset ?? 0) + files.length : null };
      }
      case "memory_store": case "memory_recall": case "memory_consolidate":
        try { return nativeMemory(scope, action, input); } catch (error) { if (error instanceof ZodError) throw new KnowledgeError(400, "Invalid memory tool input."); throw error; }
      default: throw new KnowledgeError(400, "Unknown knowledge tool.");
    }
  }
}
