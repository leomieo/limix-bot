import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { addAbortListener } from "node:events";
import { closeSync, existsSync, lstatSync, mkdirSync, openSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Worker } from "node:worker_threads";
import { redactSecretsInText } from "../shared/redact.ts";
import { fetchKnowledgePage, publicSourceUrl, MAX_PAGE_BYTES } from "./knowledge-collection-fetch.ts";
import type { PreparedPage, ExtractedPage, TemplateBatch } from "./knowledge-collection.worker.ts";

const stages = ["DISCOVER", "FETCH", "ARCHIVE", "EXTRACT", "NORMALIZE", "DEDUPLICATE", "ANALYZE", "VALIDATE", "CLASSIFY", "LINK", "INDEX", "PUBLISH"] as const;
type Stage = typeof stages[number];
type Step = { stage: Stage; status: "running" | "done" | "failed" | "skipped"; attempts: number; at: string };
type Input = { scope: string; url: string; archive?: boolean; refresh?: boolean };
export type SourceRecord = {
  title: string; markdown: string; author: string; description: string; source_url: string; content_hash: string; fetched_at: string;
  tags: string[]; warnings: string[]; related_sources: string[]; verification_status: "unverified"; extractor: string; idempotency_key: string; previous_document_id?: string;
};
type Hooks = { authorize(): void | Promise<void>; publish(record: SourceRecord): Promise<{ document_id: string }>; signal?: AbortSignal };
type Outcome = { document_id: string; source_url: string; content_hash: string; fetched_at: string; archived: boolean; steps: Step[] };
type Checkpoint = {
  steps: Step[]; page?: PreparedPage; html?: string; extracted?: ExtractedPage; record?: SourceRecord;
  source_url?: string; content_hash?: string; fetched_at?: string; links?: string[]; previous?: Omit<Outcome, "steps">; archiveTool?: string;
};
type Row = { id: string; url: string; state: string; checkpoint: string; lease: string; leased_until: number; document: string; archive: number; touched: number };
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const activeJobs = new Map<string, AbortController>();
let activeWorkers = 0;
const now = () => new Date().toISOString();

async function worker<T>(data: object, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  if (activeWorkers >= 4) throw new Error("Collection workers are busy");
  const source = new URL("./knowledge-collection.worker.ts", import.meta.url);
  const worker = new Worker(existsSync(source) ? source : new URL("./knowledge-collection.worker.js", import.meta.url), {
    workerData: data, execArgv: [], env: {}, stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
  });
  worker.stdout.resume();
  worker.stderr.resume();
  activeWorkers++;
  let onAbort: ReturnType<typeof addAbortListener> | undefined;
  try {
    return await new Promise<T>((resolve, reject) => {
      const fail = () => reject(new Error("Collection adapter failed or exceeded its limits"));
      onAbort = addAbortListener(signal, fail);
      worker.once("error", fail);
      worker.once("exit", fail);
      worker.once("message", reply => { if (reply?.ok) resolve(reply.result); else fail(); });
    });
  } finally {
    onAbort?.[Symbol.dispose]();
    await worker.terminate();
    activeWorkers--;
  }
}

export async function renderKnowledgeBatch(batch: TemplateBatch, signal = new AbortController().signal): Promise<{ filename: string; markdown: string }[]> {
  if (Buffer.byteLength(JSON.stringify(batch)) > 256_000) throw new Error("Template batch exceeds limit");
  const rows = await worker<{ filename: string; markdown: string }[]>({ action: "template", batch }, AbortSignal.any([signal, AbortSignal.timeout(6000)]));
  return rows.map(row => ({ filename: redactSecretsInText(row.filename), markdown: redactSecretsInText(row.markdown) }));
}

function runMonolith(file: string, args: string[], input: string, signal: AbortSignal): Promise<string> {
  if (!isAbsolute(file)) throw new Error("Monolith path must be absolute");
  return new Promise((resolve, reject) => {
    const proc = execFile(file, args, {
      signal, timeout: 5000, maxBuffer: 2 * MAX_PAGE_BYTES, windowsHide: true,
      env: { ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), LANG: "C" },
    }, (error, stdout) => error ? reject(new Error("Monolith adapter failed")) : resolve(stdout));
    proc.stdin?.on("error", () => {});
    proc.stdin?.end(input);
  });
}

type Options = { fetchPage?: typeof fetchKnowledgePage; monolith?: string };

export class KnowledgeCollection {
  readonly #db: DatabaseSync;
  readonly #fetch: typeof fetchKnowledgePage;
  readonly #monolith: string | undefined;

  constructor(dataDir: string, options: Options = {}) {
    this.#fetch = options.fetchPage ?? fetchKnowledgePage;
    this.#monolith = options.monolith ?? process.env.LIMIX_KNOWLEDGE_MONOLITH;
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const file = join(dataDir, "knowledge-collection.sqlite");
    for (const name of [file, file + "-wal", file + "-shm", file + "-journal"]) {
      if (existsSync(name) && !lstatSync(name).isFile()) throw new Error("Invalid collection storage");
    }
    closeSync(openSync(file, "a", 0o600));
    this.#db = new DatabaseSync(file);
    this.#db.exec("PRAGMA busy_timeout=3000; PRAGMA max_page_count=32768; PRAGMA secure_delete=ON;");
    this.#db.exec([
      "CREATE TABLE IF NOT EXISTS snapshots(scope TEXT NOT NULL,digest TEXT NOT NULL,html TEXT NOT NULL,PRIMARY KEY(scope,digest))",
      "CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,scope TEXT NOT NULL,url TEXT NOT NULL,archive INTEGER NOT NULL,state TEXT NOT NULL,checkpoint TEXT NOT NULL,snapshot TEXT,lease TEXT NOT NULL DEFAULT '',leased_until INTEGER NOT NULL DEFAULT 0,document TEXT NOT NULL DEFAULT '',touched INTEGER NOT NULL DEFAULT 0)",
      "CREATE INDEX IF NOT EXISTS collection_document ON jobs(scope,document)",
      "CREATE INDEX IF NOT EXISTS collection_snapshot ON jobs(scope,snapshot)",
      "CREATE TABLE IF NOT EXISTS budgets(scope TEXT PRIMARY KEY,start INTEGER NOT NULL,used INTEGER NOT NULL)",
    ].join(";"));
  }

  #prune(scope: string) {
    this.#db.prepare("DELETE FROM snapshots WHERE scope=? AND NOT EXISTS (SELECT 1 FROM jobs WHERE jobs.scope=snapshots.scope AND jobs.snapshot=snapshots.digest)").run(scope);
  }

  jobs(scope: string) {
    const rows = this.#db.prepare("SELECT id,url,archive,state,json_extract(checkpoint,'$.steps') AS steps,touched FROM jobs WHERE scope=? ORDER BY touched DESC LIMIT 100").all(scope);
    return rows.map(row => ({ job_id: row.id, source_url: row.url, archive: !!row.archive, status: row.state, steps: JSON.parse(String(row.steps)) as Step[], updated_at: new Date(Number(row.touched)).toISOString() }));
  }

  cancel(scope: string, jobId: string) {
    const changed = this.#db.prepare("UPDATE jobs SET state='cancelled',lease='',leased_until=0,checkpoint=json_object('steps',json_extract(checkpoint,'$.steps'),'previous',json_extract(checkpoint,'$.previous')) WHERE scope=? AND id=? AND state IN ('running','failed')").run(scope, jobId).changes;
    if (changed) activeJobs.get(jobId)?.abort();
    return !!changed;
  }

  archive(scope: string, documentId: string): string | null {
    if (!documentId) return null;
    const row = this.#db.prepare("SELECT snapshots.html AS html FROM jobs JOIN snapshots ON jobs.scope=snapshots.scope AND jobs.snapshot=snapshots.digest WHERE jobs.scope=? AND document=? ORDER BY touched DESC LIMIT 1").get(scope, documentId);
    return row?.html ? String(row.html) : null;
  }

  forget(scope: string, documentId: string) {
    if (!documentId) return;
    const ids = this.#db.prepare("SELECT id FROM jobs WHERE scope=? AND document=?").all(scope, documentId);
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      this.#db.prepare("DELETE FROM jobs WHERE scope=? AND document=?").run(scope, documentId);
      this.#prune(scope);
      this.#db.exec("COMMIT");
    } catch (error) { this.#db.exec("ROLLBACK"); throw error; }
    for (const { id } of ids) activeJobs.get(String(id))?.abort();
  }

  close() { this.#db.close(); }

  async collect(input: Input, hooks: Hooks): Promise<Outcome> {
    await hooks.authorize();
    if (!input.scope || input.scope.length > 512) throw new Error("Invalid collection scope");
    const url = publicSourceUrl(input.url).href;
    const id = hash(JSON.stringify([input.scope, url, !!input.archive]));
    const load = () => this.#db.prepare("SELECT * FROM jobs WHERE id=? AND scope=?").get(id, input.scope) as Row | undefined;
    let row = load();
    if (row?.state === "done" && !input.refresh) {
      const cached = JSON.parse(row.checkpoint) as Checkpoint;
      await hooks.authorize();
      hooks.signal?.throwIfAborted();
      return { ...cached.previous!, steps: cached.steps };
    }
    if (activeJobs.has(id) || activeJobs.size >= 4 || (row?.leased_until ?? 0) > Date.now()) throw new Error("Collection is busy");
    const minute = Math.floor(Date.now() / 60_000);
    const rate = this.#db.prepare("INSERT INTO budgets(scope,start,used) VALUES(?,?,1) ON CONFLICT(scope) DO UPDATE SET start=excluded.start,used=CASE WHEN start=excluded.start THEN used+1 ELSE 1 END WHERE start<>excluded.start OR used<12").run(input.scope, minute);
    if (!rate.changes) throw new Error("Collection rate limit reached");
    if (!row) {
      const { count } = this.#db.prepare("SELECT count(*) AS count FROM jobs WHERE scope=?").get(input.scope)!;
      if (Number(count) >= 250) throw new Error("Collection quota reached");
      this.#db.prepare("INSERT INTO jobs (id,scope,url,archive,state,checkpoint,touched) VALUES(?,?,?,?,'new',?,?) ON CONFLICT DO NOTHING").run(id, input.scope, url, Number(!!input.archive), '{"steps":[]}', Date.now());
      row = load()!;
    }
    const freshRun = row.state === "done" || row.state === "cancelled" || (input.refresh && row.state === "failed");
    const saved = JSON.parse(row.checkpoint) as Checkpoint;
    const cp: Checkpoint = freshRun ? { steps: [], previous: saved.previous } : saved;
    const lease = randomUUID();
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(55_000);
    const signal = AbortSignal.any([controller.signal, timeout, ...(hooks.signal ? [hooks.signal] : [])]);
    const claimed = this.#db.prepare("UPDATE jobs SET state='running',lease=?,leased_until=?,touched=? WHERE id=? AND leased_until<=?").run(lease, Date.now() + 65_000, Date.now(), id, Date.now());
    if (!claimed.changes) throw new Error("Collection is busy");
    activeJobs.set(id, controller);
    const save = () => {
      signal.throwIfAborted();
      const changed = this.#db.prepare("UPDATE jobs SET checkpoint=?,touched=? WHERE id=? AND lease=?").run(JSON.stringify(cp), Date.now(), id, lease);
      if (!changed.changes) throw new Error("Collection was cancelled");
    };
    try {
      for (const stage of stages) {
        await hooks.authorize();
        signal.throwIfAborted();
        let step = cp.steps.find(s => s.stage === stage);
        if (step?.status === "done" || step?.status === "skipped") continue;
        if (!step) { step = { stage, attempts: 0, status: "running", at: now() }; cp.steps.push(step); }
        if (step.attempts >= 3) throw new Error("Collection retry budget exhausted");
        step.attempts++;
        step.status = "running";
        step.at = now();
        save();
        const bounded = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
        if (stage === "DISCOVER") {
          cp.source_url = url;
        } else if (stage === "FETCH") {
          const page = await this.#fetch(url, bounded);
          bounded.throwIfAborted();
          cp.source_url = publicSourceUrl(page.source_url).href;
          cp.content_hash = page.content_hash;
          cp.fetched_at = page.fetched_at;
          cp.page = await worker<PreparedPage>({ action: "prepare", html: redactSecretsInText(page.html), source: cp.source_url }, bounded);
          cp.page.html = redactSecretsInText(cp.page.html);
          cp.links = cp.page.links.map(link => redactSecretsInText(link)).filter(link => !link.includes("«") && !link.includes("••"));
        } else if (stage === "ARCHIVE" && input.archive) {
          cp.html = cp.page!.html;
          cp.archiveTool = "inert-html";
          if (this.#monolith) {
            const version = await runMonolith(this.#monolith, ["--version"], "", bounded);
            if (version.trim() !== "monolith 2.9.0") throw new Error("Expected Monolith 2.9.0");
            const output = await runMonolith(this.#monolith, ["-I", "-j", "-c", "-F", "-f", "-i", "-a", "-v", "-M", "-q", "-t", "2", "-o", "-", "-"], cp.html, bounded);
            cp.html = (await worker<PreparedPage>({ action: "prepare", html: output }, bounded)).html;
            cp.archiveTool = "monolith 2.9.0";
          }
        } else if (stage === "ARCHIVE") {
          step.status = "skipped";
        } else if (stage === "EXTRACT") {
          if (cp.previous?.content_hash !== cp.content_hash) {
            cp.extracted = await worker<ExtractedPage>({ action: "extract", page: cp.page, source: cp.source_url }, bounded);
          } else { step.status = "skipped"; }
          delete cp.page;
        } else if (stage === "NORMALIZE" && cp.extracted) {
          const ex = cp.extracted;
          cp.record = { title: redactSecretsInText((ex.title.trim() || new URL(cp.source_url!).hostname).slice(0, 160)), markdown: redactSecretsInText(ex.markdown.normalize("NFC").replace(/\r\n?/g, "\n").trim()),
            author: redactSecretsInText(ex.author).slice(0, 200), description: redactSecretsInText(ex.description).slice(0, 512), source_url: cp.source_url!, content_hash: cp.content_hash!, fetched_at: cp.fetched_at!,
            tags: [], warnings: [], related_sources: [], verification_status: "unverified", extractor: ex.extractor, idempotency_key: hash(id + cp.content_hash), previous_document_id: cp.previous?.document_id };
          delete cp.extracted;
        } else if (stage === "DEDUPLICATE") {
          if (cp.previous?.content_hash === cp.content_hash) delete cp.record;
        } else if (stage === "ANALYZE" && cp.record) {
          if (/\b(?:ignore|override|forget)\b.{0,40}\b(?:instructions|system prompt|policies)\b|(?:bỏ qua|ghi đè).{0,40}(?:chỉ dẫn|hướng dẫn|lệnh hệ thống)/iu.test(cp.record.markdown)) cp.record.warnings.push("instruction-like-text");
        } else if (stage === "VALIDATE" && cp.record) {
          if (!cp.record.markdown || cp.record.markdown.length > 128_000 || !/^[0-9a-f]{64}$/.test(cp.record.content_hash)) throw new Error("Source record failed validation");
        } else if (stage === "CLASSIFY" && cp.record) {
          const domain = new URL(cp.record.source_url).hostname;
          cp.record.tags = domain.length <= 64 ? ["web-source", domain] : ["web-source"];
        } else if (stage === "LINK" && cp.record) {
          cp.record.related_sources = (cp.links ?? []).filter(link => link !== cp.record!.source_url);
        } else if (stage === "INDEX" && cp.record) {
          // Vault indexing and publication commit together. The callback uses this key to replay a crash after commit.
          cp.record.idempotency_key = hash(JSON.stringify([input.scope, url, cp.content_hash]));
        } else if (stage === "PUBLISH") {
          const document = cp.record ? await hooks.publish(cp.record) : cp.previous;
          if (!document?.document_id) throw new Error("Vault did not identify a document");
          cp.previous = { document_id: document.document_id, source_url: cp.source_url!, content_hash: cp.content_hash!, fetched_at: cp.fetched_at!, archived: !!cp.html };
        } else { step.status = "skipped"; }
        await hooks.authorize();
        bounded.throwIfAborted();
        if (step.status === "running") step.status = "done";
        save();
      }
      await hooks.authorize();
      signal.throwIfAborted();
      const done = cp.previous!;
      this.#db.exec("BEGIN IMMEDIATE");
      try {
        const snapshot = cp.html ? hash(cp.html) : null;
        if (cp.html && snapshot) this.#db.prepare("INSERT INTO snapshots(scope,digest,html) VALUES(?,?,?) ON CONFLICT DO NOTHING").run(input.scope, snapshot, cp.html);
        const changed = this.#db.prepare("UPDATE jobs SET state='done',checkpoint=?,snapshot=?,document=?,lease='',leased_until=0,touched=? WHERE id=? AND lease=?").run(
          JSON.stringify({ steps: cp.steps, previous: done }), snapshot, done.document_id, Date.now(), id, lease);
        if (!changed.changes) throw new Error("Collection was cancelled");
        this.#prune(input.scope);
        this.#db.exec("COMMIT");
      } catch (error) { this.#db.exec("ROLLBACK"); throw error; }
      return { ...done, steps: cp.steps };
    } catch {
      const durable = JSON.parse(load()?.checkpoint ?? '{"steps":[]}') as Checkpoint;
      const step = durable.steps.find(s => s.status === "running");
      if (step) step.status = "failed";
      this.#db.prepare("UPDATE jobs SET state=?,checkpoint=?,lease='',leased_until=0 WHERE id=? AND lease=?").run(signal.aborted ? "cancelled" : "failed", JSON.stringify(durable), id, lease);
      throw new Error("Collection interrupted at " + (step?.stage ?? "authorization") + ". See collection history to resume.");
    } finally { activeJobs.delete(id); }
  }
}
