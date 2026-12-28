import type { z } from "zod";
import type { sharedComputerOperation } from "./shared-computers.ts";

type Operation = z.infer<typeof sharedComputerOperation>;
type BaseOperation = Pick<Operation, "computer_id" | "folder_id" | "path" | "action" | "encoding">;
type Execute = (operation: BaseOperation, active: () => boolean) => Promise<unknown>;
const MAX_LINES = 400, MAX_CHARS = 64_000, MAX_FILES = 100, MAX_DIRS = 100, MAX_BYTES = 16 * 1024 * 1024;
const SKIP = new Set([".git", "node_modules", ".venv", "__pycache__", "dist", "build", "target"]);
const output = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const object = (value: unknown): Record<string, unknown> | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

function payload(result: unknown) {
  const reply = object(result);
  const first = object(Array.isArray(reply?.content) ? reply.content[0] : undefined);
  if (reply?.isError || typeof first?.text !== "string") throw new Error("Shared file operation was refused or unavailable.");
  const value = object(JSON.parse(first.text));
  if (!value) throw new Error("Invalid shared file result.");
  return value;
}

function readText(data: Record<string, unknown>) {
  if (data.encoding !== "base64" || typeof data.content !== "string") throw new Error("No text content returned by the shared folder.");
  const bytes = Buffer.from(data.content, "base64");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (text.includes("\0")) throw new Error("Text operation supports UTF-8 files only.");
  return { lines: text.split(/\r\n|\n|\r/), bytes: bytes.length };
}

const validEntry = (name: unknown): name is string => typeof name === "string" && name !== "." && name !== ".." && name.length > 0 && !/[\\/:\0]/.test(name);
const joinRelative = (base: string, part: string) => base ? base.replace(/\/$/, "") + "/" + part : part;

export const isSharedTextQuery = (o: Operation) => o.action === "search_text" ||
  (o.action === "read_file" && (o.start_line !== undefined || o.end_line !== undefined));

/** Read and list operations still go through the caller's exact granted folder and the existing per-call access checks.
 * New query fields and actions never reach older desktop clients. Results are bounded before entering the model context. */
export async function sharedTextQuery(operation: Operation, execute: Execute, active: () => boolean) {
  if (!operation.folder_id) throw new Error("Choose a shared folder first.");
  const base = { computer_id: operation.computer_id, folder_id: operation.folder_id };
  const path = operation.path ?? "";
  const read = async (relative: string, keepGoing: () => boolean = active) => payload(await execute({ ...base, action: "read_file", path: relative, encoding: "base64" }, keepGoing));
  if (operation.action === "read_file") {
    if (operation.encoding === "base64") throw new Error("Line ranges require UTF-8 text.");
    const start = operation.start_line ?? 1;
    const end = Math.min(operation.end_line ?? start + 199, start + MAX_LINES - 1);
    if (!Number.isSafeInteger(start) || start < 1 || end < start) throw new Error("Invalid line range.");
    const data = await read(path);
    const { lines, bytes } = readText(data);
    const rows = [];
    let chars = 0, clippedLines = 0;
    for (let i = start - 1; i < Math.min(end, lines.length); i++) {
      const row = `L${i + 1}: ${lines[i]!.slice(0, 4000)}`;
      if (chars + row.length > MAX_CHARS) break;
      rows.push(row); chars += row.length; if (lines[i]!.length > 4000) clippedLines++;
    }
    return output({ content: rows.join("\n"), encoding: "utf8", bytes, sha256: data.sha256, start_line: start,
      end_line: start + rows.length - 1, total_lines: lines.length, clipped_lines: clippedLines, truncated: clippedLines > 0 || start + rows.length - 1 < lines.length,
      ...(data.from ? { from: data.from } : {}), ...(data.note ? { note: data.note } : {}) });
  }
  const pattern = operation.pattern;
  if (typeof pattern !== "string" || !pattern || pattern.length > 512) throw new Error("Give a literal search pattern (1-512 characters).");
  const needle = operation.case_sensitive ? pattern : pattern.toLowerCase();
  const maxMatches = Math.min(operation.max_matches ?? 50, 100);
  const deadline = Date.now() + 25_000;
  const keepGoing = () => active() && Date.now() < deadline;
  const matches: { path: string; line: number; excerpt: string }[] = [];
  let files = 0, dirs = 0, skipped = 0, bytes = 0, resultChars = 0, truncated = false;
  const bounded = () => keepGoing() && files < MAX_FILES && dirs < MAX_DIRS && matches.length < maxMatches && bytes < MAX_BYTES && resultChars < MAX_CHARS;
  const searchFile = async (relative: string, strict = false) => {
    files++;
    try {
      const decoded = readText(await read(relative, keepGoing));
      bytes += decoded.bytes;
      for (let i = 0; i < decoded.lines.length; i++) {
        if (!keepGoing() || matches.length >= maxMatches) { truncated = true; break; }
        const line = decoded.lines[i]!;
        const index = (operation.case_sensitive ? line : line.toLowerCase()).indexOf(needle);
        if (index >= 0) {
          const match = {path: relative, line: i + 1, excerpt: line.slice(Math.max(0, index - 80), Math.max(0, index - 80) + 220)};
          const len = JSON.stringify(match).length;
          if (resultChars + len > MAX_CHARS) { truncated = true; break; }
          matches.push(match); resultChars += len;
        }
      }
    } catch (error) { if (strict) throw error; skipped++; }
  };
  if (operation.search_scope !== "folder") await searchFile(path, true);
  else {
    const pending = [path];
    while (pending.length && bounded()) {
      const relative = pending.shift()!;
      dirs++;
      let list;
      try { list = payload(await execute({ ...base, action: "list_files", path: relative }, keepGoing)); }
      catch (error) { if (dirs === 1) throw error; skipped++; continue; }
      if (!Array.isArray(list.entries)) throw new Error("Missing shared folder listing.");
      if (list.truncated) truncated = true;
      for (const value of list.entries) {
        if (!bounded()) { truncated = true; break; }
        const entry = object(value);
        if (!validEntry(entry?.name) || SKIP.has(entry.name.toLowerCase())) continue;
        const child = joinRelative(relative, entry.name);
        if (child.length > 2048) { skipped++; truncated = true; continue; }
        if (entry.type === "directory") pending.push(child);
        else if (entry.type === "file") await searchFile(child);
      }
    }
    if (pending.length || !bounded()) truncated = true;
  }
  return output({ matches, scanned_files: files, skipped, truncated: truncated || !keepGoing(),
    note: "Literal search within the selected shared folder only. Linked, protected, unreadable and binary files are not searched." });
}
