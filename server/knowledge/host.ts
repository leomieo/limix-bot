import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { writeFileAtomic } from "../atomic.ts";
import type { createPluginHub } from "../plugin-hub.ts";
import { KnowledgeVault } from "./core.ts";
import { KnowledgeCollection, renderKnowledgeBatch } from "../knowledge-collection.ts";
import { knowledgePlugin } from "./plugin.ts";
import { documentReaders, KnowledgeError, type KnowledgeScope } from "./schema.ts";
import { isKnowledgeAction, readActions, toolSchemas, webActions } from "./tools.ts";
import { forgetKnowledgeVectors, semanticSearch } from "./semantic.ts";

const switches = z.strictObject({ collection: z.boolean(), archive: z.boolean(), memory: z.boolean(), shared: z.boolean(), semantic: z.boolean() });
const defaults = { collection: false, archive: false, memory: false, shared: false, semantic: false };
const change = switches.partial().extend({ enabled: z.boolean().optional() }).strict();
const settingsFile = z.record(z.string(), switches);
type PluginHub = Pick<ReturnType<typeof createPluginHub>, "builtinActive" | "configureBuiltin">;
type Settings = z.infer<typeof switches>;
type Bot = { id: string; section?: string; memoryEnabled?: boolean };
export type KnowledgeActor = { ownerId: string; canManage: boolean; canWrite: boolean; human: boolean; memoryId: string; memoryWrite: boolean };
export type ActorCheck = () => KnowledgeActor;
function partitionKey(workspace: string, owner: string, bot: string) {
  return createHash("sha256").update(JSON.stringify([workspace, owner, bot])).digest("hex");
}

export function createKnowledgeHost(dataDir: string, workspaceId: string, hub: PluginHub, findBot: (id: string) => Bot | undefined | null) {
  let vault: KnowledgeVault | undefined;
  let collector: KnowledgeCollection | undefined;
  const database = () => vault ??= new KnowledgeVault(dataDir, (scope, id) => {
    forgetKnowledgeVectors(id);
    collection().forget(partitionKey(scope.workspaceId, scope.ownerId, scope.botId), id);
  });
  const collection = () => collector ??= new KnowledgeCollection(dataDir);
  const settingsPath = join(dataDir, "knowledge-settings.json");
  let flags: Record<string, Settings> | undefined;
  const preferences = () => flags ??= existsSync(settingsPath) ? settingsFile.parse(JSON.parse(readFileSync(settingsPath, "utf8"))) : {};
  const botFor = (id: string) => {
    const bot = findBot(id);
    if (!bot) throw new KnowledgeError(404, "Unknown bot.");
    return bot;
  };
  const enabled = (bot: Bot) => hub.builtinActive(bot, knowledgePlugin);
  const settings = (id: string, actor: KnowledgeActor) => ({ ...defaults, ...preferences()[id],
    enabled: enabled(botFor(id)), canManage: actor.canManage, canWrite: actor.canWrite,
    canWriteMemory: actor.canWrite && actor.memoryWrite && botFor(id).memoryEnabled !== false, version: knowledgePlugin.version });
  function configure(id: string, actor: KnowledgeActor, input: unknown) {
    if (!actor.canManage) throw new KnowledgeError(403, "Only a workspace administrator can grant knowledge capabilities.");
    const { enabled: active, ...next } = change.parse(input);
    const bot = botFor(id);
    if (Object.keys(next).length) {
      const updated = { ...preferences(), [id]: { ...defaults, ...preferences()[id], ...next } };
      writeFileAtomic(settingsPath, JSON.stringify(updated), { mode: 0o600 });
      flags = updated;
    }
    if (active !== undefined) hub.configureBuiltin(bot, knowledgePlugin, active, actor.ownerId);
    return settings(id, actor);
  }
  function setReaders(id: string, actor: KnowledgeActor, input: unknown) {
    if (!actor.human || !actor.canManage || !actor.canWrite) throw new KnowledgeError(403, "Human workspace administrator required.");
    if (!enabled(botFor(id))) throw new KnowledgeError(403, "Knowledge access is disabled.");
    const args = documentReaders.parse(input);
    for (const target of args.bot_ids) botFor(target);
    const result = database().setDocumentReaders({ workspaceId, ownerId: actor.ownerId, botId: id, review: true, canWrite: true },
      args.document_id, args.version, args.bot_ids);
    forgetKnowledgeVectors(args.document_id);
    return result;
  }
  const auditFile = join(dataDir, "knowledge-audit.jsonl");
  function audit(botId: string, subject: string, action: string, outcome: string) {
    if (existsSync(auditFile) && statSync(auditFile).size > 1024 * 1024) renameSync(auditFile, auditFile + ".1");
    appendFileSync(auditFile, JSON.stringify({ at: new Date().toISOString(), botId, subject, action, outcome }) + "\n", { mode: 0o600 });
  }
  const rate = new Map<string, { start: number; count: number }>();
  function charge(key: string) {
    const now = Date.now();
    let bucket = rate.get(key);
    if (!bucket || now - bucket.start >= 60_000) {
      for (const [id, b] of rate) if (now - b.start >= 60_000) rate.delete(id);
      if (rate.size >= 2048) throw new KnowledgeError(429, "Knowledge service is busy.");
      bucket = { start: now, count: 0 };
      rate.set(key, bucket);
    }
    if (++bucket.count > 120) throw new KnowledgeError(429, "Knowledge request limit exceeded.");
  }
  async function run(botId: string, action: string, input: unknown, identify: ActorCheck, signal?: AbortSignal): Promise<unknown> {
    if (!isKnowledgeAction(action)) throw new KnowledgeError(404, "Unknown knowledge operation.");
    const first = identify();
    const partition = partitionKey(workspaceId, first.ownerId, botId);
    charge(partition);
    const authorize = (): KnowledgeScope => {
      signal?.throwIfAborted();
      const actor = identify();
      const flags = settings(botId, actor);
      if (actor.ownerId !== first.ownerId || !flags.enabled) throw new KnowledgeError(403, "Knowledge access is disabled.");
      if (!readActions.has(action) && !actor.canWrite) throw new KnowledgeError(403, "Knowledge write permission required.");
      if ((webActions.has(action) || ["cancel", "jobs", "render_template"].includes(action)) && !flags.collection) throw new KnowledgeError(403, "Collection is disabled.");
      if ((action === "archive" || action === "archive_web" || (action === "ingest" && (input as { archive?: boolean } | null)?.archive)) && !flags.archive) throw new KnowledgeError(403, "HTML archiving is disabled.");
      if (action === "verify_source" && (input as { verification_status?: unknown } | null)?.verification_status !== undefined && !(actor.human && actor.canManage)) throw new KnowledgeError(403, "Human source review required.");
      return { workspaceId, ownerId: actor.ownerId, botId, canWrite: actor.canWrite, readShared: flags.shared, writeShared: flags.shared && actor.human && actor.canManage,
        review: actor.human && actor.canManage, memoryId: actor.memoryId, memoryEnabled: flags.memory && botFor(botId).memoryEnabled !== false,
        memoryWrite: actor.memoryWrite && actor.canWrite };
    };
    try {
      authorize();
      const parsed = toolSchemas[action].parse(input);
      audit(botId, partition, action, "started");
      let result: unknown;
      if (action === "ingest" || action === "extract_web" || action === "archive_web") {
        const source = toolSchemas.ingest.parse(parsed);
        result = await collection().collect({ scope: partition, url: source.url, archive: action === "archive_web" || source.archive === true, refresh: source.refresh },
          { signal, authorize: () => { authorize(); }, publish: async record => {
            const saved = database().publish(authorize(), { title: record.title, body: record.markdown, source_url: record.source_url,
              source_hash: record.content_hash, source_type: "web", fetched_at: record.fetched_at, tags: record.tags, author: record.author ?? undefined });
            return { document_id: saved.document.document_id };
          } });
      } else if (action === "verify_source" && !("verification_status" in parsed)) {
        const ref = toolSchemas.verify_source.parse(parsed);
        const doc = database().document(authorize(), ref.document_id);
        if (ref.version !== doc.version) throw new KnowledgeError(409, "Document version changed.");
        result = { document_id: doc.document_id, version: doc.version, source_url: doc.source_url, source_hash: doc.source_hash,
          fetched_at: doc.fetched_at, verification_status: doc.verification_status,
          content_hash_matches: createHash("sha256").update(doc.body).digest("hex") === doc.content_hash };
      } else if (action === "archive") {
        const { document_id } = toolSchemas.archive.parse(parsed);
        database().execute(authorize(), "read", { document_id });
        const html = collection().archive(partition, document_id);
        if (!html) throw new KnowledgeError(404, "No offline snapshot for this source.");
        result = { html };
      } else if (action === "jobs") {
        result = { jobs: collection().jobs(partition) };
      } else if (action === "cancel") {
        result = { cancelled: collection().cancel(partition, toolSchemas.cancel.parse(parsed).job_id) };
      } else if (action === "render_template") {
        const batch = toolSchemas.render_template.parse(parsed);
        const rendered = await renderKnowledgeBatch(batch, signal);
        const files = rendered.map(item => ({ path: item.filename, content: item.markdown }));
        result = batch.dry_run ? { files, dry_run: true } : database().execute(authorize(), "import", { files });
      } else if (action === "search" && settings(botId, first).semantic) {
        result = await semanticSearch(database(), authorize, toolSchemas.search.parse(parsed), signal, () => settings(botId, identify()).semantic);
      } else {
        result = database().execute(authorize(), action, parsed);
      }
      authorize();
      audit(botId, partition, action, "ok");
      return result;
    } catch (error) {
      audit(botId, partition, action, "failed");
      throw error;
    }
  }
  return { settings, configure, setReaders, run, enabled, close: () => { vault?.close(); collector?.close(); } };
}
