import { lstatSync } from "node:fs";
import { join } from "node:path";

import { factIdentity, notebookIdentities, parseMemoryEntries } from "../memory-entries.ts";
import { recordMemoryChange } from "../memory-journal.ts";
import { readMemoryDoc, resolveMemoryPath } from "../memory-store.ts";
import { planTidy } from "../memory-tidy.ts";
import { memoryDate, searchMemoryFiles, updateMemory, workspaceDir } from "../workspace.ts";
import { analyze, scrub } from "./documents.ts";
import { KnowledgeError, knowledgeSchemas, type KnowledgeScope } from "./schema.ts";

export function nativeMemory(scope: KnowledgeScope, action: "memory_store" | "memory_recall" | "memory_consolidate", input: unknown) {
  const bot = scope.memoryId ?? scope.botId;
  if (!scope.memoryEnabled || !/^[\w-]{1,128}$/.test(bot) || (action === "memory_store" && (!scope.memoryWrite || scope.canWrite === false))) throw new KnowledgeError(403, "Memory access is disabled for this caller.");
  const dir = workspaceDir(bot);
  for (const path of [dir, join(dir, "memory"), join(dir, "memory", "log")]) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw new KnowledgeError(403, "Unsafe memory path.");
  }
  if (action === "memory_recall") {
    const args = knowledgeSchemas.memory_recall.parse(input);
    return { results: searchMemoryFiles(bot, args.query, Math.min(args.limit ?? 10, 20)).map(row => ({ path: row.file, snippet: scrub(row.snippet), at: row.at })) };
  }
  const original = readMemoryDoc(bot, "MEMORY.md");
  if (action === "memory_store") {
    const text = scrub(knowledgeSchemas.memory_store.parse(input).text);
    if (analyze(text, []).warnings.length) throw new KnowledgeError(400, "Untrusted instructions cannot become a memory.");
    resolveMemoryPath(bot, "memory/archive.md");
    if (notebookIdentities(original.text).has(factIdentity(text))) return { stored: false, duplicate: true };
    const save = updateMemory(bot, { action: "append", text }, { source: "Knowledge" });
    if (!save.ok) throw new KnowledgeError(400, save.error);
    recordMemoryChange(bot, { actor: "person", via: "knowledge", path: "MEMORY.md", before: original.exists ? original.text : null, after: readMemoryDoc(bot, "MEMORY.md").text });
    return { stored: true, duplicate: false };
  }
  knowledgeSchemas.memory_consolidate.parse(input);
  const { duplicates, expired } = planTidy(original.text, memoryDate());
  const facts = new Map<string, string>();
  const possible_conflicts: { first: string; second: string }[] = [];
  for (const entry of parseMemoryEntries(original.text).filter(entry => !entry.struck)) {
    const pair = /^([^:=\n]{2,80})\s*[:=]\s*(.+)$/.exec(entry.body);
    if (!pair) continue;
    const key = pair[1].trim().toLowerCase(), previous = facts.get(key);
    if (previous && previous !== entry.body && possible_conflicts.length < 20) possible_conflicts.push({ first: scrub(previous), second: scrub(entry.body) });
    facts.set(key, entry.body);
  }
  return { duplicates: duplicates.length, expired: expired.length, possible_conflicts, dry_run: true };
}
