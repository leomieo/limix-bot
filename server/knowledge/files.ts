import { closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "../atomic.ts";
import { hash } from "./documents.ts";
import { KnowledgeError, type KnowledgeDocument } from "./schema.ts";

export function secureDir(parent: string, name: string): string {
  const path = join(parent, name);
  try { mkdirSync(path, { mode: 0o700 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  const info = lstatSync(path);
  if (!info.isDirectory() || info.isSymbolicLink() || realpathSync(path) !== path) throw new KnowledgeError(400, "Unsafe vault directory.");
  return path;
}

export function safeFile(path: string): boolean {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (info && (!info.isFile() || info.nlink !== 1 || info.isSymbolicLink())) throw new KnowledgeError(400, "Unsafe vault file.");
  return !!info;
}

export function fileParts(doc: KnowledgeDocument): string[] {
  const root = hash(doc.workspace_id).slice(0, 32);
  const leaf = `${doc.document_id}.${doc.format}`;
  return doc.visibility === "shared" ? [root, "shared", leaf] : [root, "private", hash(doc.owner_id).slice(0, 32), hash(doc.bot_id).slice(0, 32), leaf];
}

export function filePath(root: string, parts: string[]): string {
  let dir = root;
  if (realpathSync(root) !== root) throw new KnowledgeError(400, "Unsafe vault directory.");
  for (const part of parts) {
    if (!/^[a-z0-9-]+(?:\.(?:md|base|canvas))?$/.test(part)) throw new KnowledgeError(400, "Unsafe vault file path.");
  }
  for (const part of parts.slice(0, -1)) dir = secureDir(dir, part);
  return join(dir, parts.at(-1)!);
}

export function readNote(path: string): string | null {
  if (!safeFile(path)) return null;
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.nlink !== 1 || info.size > 150_000) throw new KnowledgeError(413, "Unsafe or oversized vault file.");
    return readFileSync(fd, "utf8");
  } finally { closeSync(fd); }
}

export function projectNote(root: string, path: string, content: string | null): void {
  const absolute = filePath(root, path.split("/"));
  const exists = safeFile(absolute);
  if (content !== null) writeFileAtomic(absolute, content, { mode: 0o600 });
  else if (exists) unlinkSync(absolute);
}
