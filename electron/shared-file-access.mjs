import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

/** Reads stay under the 4 MB body that carries a result to the server (base64 of 2 MiB is 2.8 MB); writes stay small. */
const READ_LIMIT = 2 * 1024 * 1024;
const WRITE_LIMIT = 256 * 1024;
/** The server reads a result body of at most 4,000,000 bytes. */
const RESULT_LIMIT = 3_900_000;
const PROTECTED = "Desktop credentials and sharing settings cannot be accessed through a shared folder";
const GIT_INTERNALS = "Files inside .git cannot be changed through a shared folder: git runs commands from its configuration and hooks";
const HOME_SETTINGS = "The home folder's hidden files, Library and AppData cannot be changed through a shared folder: shells, git and apps run what they hold";

/** Compared the way a case-folding, Unicode-normalizing filesystem compares it. */
const gitComponent = part => part.normalize("NFC").toLowerCase() === ".git";
export const insideGitInternals = (root, relative) => root.split(path.sep).some(gitComponent) || relative.split("/").some(gitComponent);
/** Security: the home folder is lent with editing, so a write through it never reaches its own hidden files and folders,
 * Library (macOS) or AppData (Windows), where shell start-up files, git's configuration and apps' settings live. */
export const insideHomeSettings = relative => {
  const first = relative.split("/").find(part => part && part !== ".");
  return Boolean(first) && (first.startsWith(".") || ["library", "appdata"].includes(first.normalize("NFC").toLowerCase()));
};
const hash = data => createHash("sha256").update(data).digest("hex");

function editedText(current, oldText, newText) {
  const before = current.toString("utf8");
  if (!Buffer.from(before, "utf8").equals(current)) throw new Error("edit_file changes text files only: read it and write it whole with write_file");
  const crlf = before.includes("\r\n") && !before.replaceAll("\r\n", "").includes("\n");
  const lf = before.includes("\n") && !before.includes("\r");
  if (crlf || lf) {
    const normalize = value => value.replace(/\r\n|\n/g, crlf ? "\r\n" : "\n");
    oldText = normalize(oldText); newText = normalize(newText);
  }
  const at = before.indexOf(oldText);
  if (at < 0) throw new Error("old_text was not found in the file: read it again and copy the passage exactly");
  if (before.indexOf(oldText, at + 1) >= 0) throw new Error("old_text occurs more than once: include more of the surrounding text");
  return Buffer.from(before.slice(0, at) + newText + before.slice(at + oldText.length), "utf8");
}
const absent = error => error.code === "ENOENT" || error.code === "ENOTDIR";
const identify = async candidate => { const info = await fs.stat(candidate, { bigint: true }); return `${info.dev}:${info.ino}`; };

/** {dev, ino}, never path text; a root a fresh install has not created yet is skipped. */
export async function protectedIdentities(roots) {
  const identities = new Set();
  for (const root of roots ?? []) {
    if (typeof root !== "string" || !root) continue;
    try { identities.add(await identify(await fs.realpath(root))); }
    catch (error) { if (!absent(error)) throw error; }
  }
  return identities;
}

/** A write may create a file that does not exist yet, so walk from the nearest existing ancestor. */
export async function assertOutsideProtected(identities, target) {
  if (!identities.size) return;
  let current = path.resolve(target);
  for (;;) {
    try { current = await fs.realpath(current); break; }
    catch (error) {
      if (!absent(error)) throw error;
      const parent = path.dirname(current);
      if (parent === current) return;
      current = parent;
    }
  }
  for (;;) {
    let identity;
    try { identity = await identify(current); }
    catch (error) { if (!absent(error)) throw error; }
    if (identity !== undefined && identities.has(identity)) throw new Error(PROTECTED);
    const parent = path.dirname(current);
    if (parent === current) return;
    current = parent;
  }
}

const text = value => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] });

export async function sharedPath(folder, relative = "") {
  if (typeof relative !== "string" || relative.length > 2048 || /[\\:\0]/.test(relative) || path.isAbsolute(relative) || relative.split("/").some(part => part === "..")) throw new Error("Use a relative path inside the shared folder");
  const root = await fs.realpath(folder.path);
  if (root !== folder.path) throw new Error("Shared folder moved. Choose it again in Settings.");
  let target = root;
  const parts = relative.split("/").filter(part => part && part !== ".");
  for (const [index, part] of parts.entries()) {
    target = path.join(target, part);
    let stat = null;
    try { stat = await fs.lstat(target); }
    catch (error) {
      if (error.code === "ENOTDIR") throw new Error(`${parts.slice(0, index).join("/")} is a file, not a folder`);
      if (error.code !== "ENOENT") throw error;
    }
    if (stat?.isSymbolicLink()) throw new Error("Symbolic links cannot be followed in shared folders");
    // Windows answers ENOENT, not ENOTDIR, past a file, so a file with more of the path after it is refused here.
    if (stat && !stat.isDirectory() && index < parts.length - 1) throw new Error(`${parts.slice(0, index + 1).join("/")} is a file, not a folder`);
  }
  return target;
}

/** One level at a time, so a folder swapped for a link between two levels is refused, not followed. */
async function makeMissingFolders(folder, relative) {
  const parts = relative.split("/").filter(part => part && part !== ".").slice(0, -1);
  let current = await fs.realpath(folder.path);
  for (const part of parts) {
    current = path.join(current, part);
    try { await fs.mkdir(current); } catch (error) { if (error.code !== "EEXIST") throw error; }
    if ((await fs.lstat(current)).isSymbolicLink()) throw new Error("Symbolic links cannot be followed in shared folders");
  }
}

export async function executeSharedFileOperation(grant, operation, signal) {
  signal.throwIfAborted();
  if (!["list_files", "read_file", "write_file", "edit_file", "append_file", "delete_file"].includes(operation.action)) throw new Error("Unsupported shared-computer operation");
  const folder = grant.folders.find(entry => entry.id === operation.folder_id);
  if (!folder) throw new Error("This folder has not been shared with this server");
  const target = await sharedPath(folder, operation.path);
  const protectedRoots = await protectedIdentities(grant.protectedPaths);
  await assertOutsideProtected(protectedRoots, target);
  signal.throwIfAborted();
  if (operation.action === "list_files") {
    const entries = await fs.readdir(target, { withFileTypes: true });
    const shown = await Promise.all(entries.slice(0, 200).map(async entry => {
      if (entry.isSymbolicLink()) return { name: entry.name, type: "blocked-link" };
      let identity;
      try { identity = await identify(path.join(target, entry.name)); } catch {}
      if (identity !== undefined && protectedRoots.has(identity)) return { name: entry.name, type: "protected" };
      return { name: entry.name, type: entry.isDirectory() ? "directory" : "file" };
    }));
    return text({ entries: shown, truncated: entries.length > 200 });
  }
  const write = operation.action === "write_file", edit = operation.action === "edit_file", append = operation.action === "append_file";
  const remove = operation.action === "delete_file", changes = write || edit || append || remove;
  if (changes && folder.write !== true) throw new Error("This folder is read-only");
  if (changes && insideGitInternals(folder.path, operation.path ?? "")) throw new Error(GIT_INTERNALS);
  if (changes && folder.home === true && insideHomeSettings(operation.path ?? "")) throw new Error(HOME_SETTINGS);
  let data;
  if (write) {
    if (typeof operation.content !== "string") throw new Error("Give file content to write");
    data = Buffer.from(operation.content, operation.encoding === "base64" ? "base64" : "utf8");
    if (data.length > WRITE_LIMIT) throw new Error("A file written here is limited to 256 KiB");
    if (!operation.expected_sha256) await makeMissingFolders(folder, operation.path ?? "");
  }
  if (edit) {
    if (typeof operation.old_text !== "string" || !operation.old_text || typeof operation.new_text !== "string") throw new Error("Give old_text to find and new_text to put in its place");
    if (Buffer.byteLength(operation.new_text) > WRITE_LIMIT) throw new Error("new_text is limited to 256 KiB");
  }
  if (append) {
    if (typeof operation.content !== "string") throw new Error("Give content to append");
    data = Buffer.from(operation.content, operation.encoding === "base64" ? "base64" : "utf8");
    if (data.length > WRITE_LIMIT) throw new Error("Content appended at once is limited to 256 KiB");
    await makeMissingFolders(folder, operation.path ?? "");
  }
  if (remove && !operation.expected_sha256) throw new Error("Read the file first and pass its sha256 as expected_sha256 to delete it");
  let opening = constants.O_RDONLY;
  if (write) opening = operation.expected_sha256 ? constants.O_RDWR : constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL;
  else if (edit) opening = constants.O_RDWR;
  else if (append) opening = constants.O_RDWR | constants.O_CREAT;
  const flags = opening | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const file = await fs.open(target, flags, 0o600);
  try {
    const stat = await file.stat({ bigint: true });
    if (!stat.isFile() || stat.nlink !== 1n || stat.size > READ_LIMIT) throw new Error("Only regular, single-link files up to 2 MiB can be shared");
    await sharedPath(folder, operation.path);
    const named = await fs.lstat(target, { bigint: true });
    if (named.ino !== stat.ino || named.dev !== stat.dev || named.isSymbolicLink()) throw new Error("The file changed while opening it; retry after inspecting the folder");
    // Re-decide containment against the opened descriptor's own identity, not the spelling.
    if (protectedRoots.has(`${stat.dev}:${stat.ino}`)) throw new Error(PROTECTED);
    await assertOutsideProtected(protectedRoots, target);
    let current = Buffer.alloc(0);
    if (!write || operation.expected_sha256) {
      const buffer = Buffer.alloc(READ_LIMIT + 1);
      let total = 0;
      while (total < buffer.length) {
        const { bytesRead } = await file.read(buffer, total, buffer.length - total, total);
        if (!bytesRead) break;
        total += bytesRead;
      }
      if (total > READ_LIMIT) throw new Error("File grew beyond the 2 MiB limit");
      current = buffer.subarray(0, total);
    }
    if (changes && operation.expected_sha256 && hash(current) !== operation.expected_sha256) throw new Error("File changed since it was read. Read it again first.");
    if (remove) {
      signal.throwIfAborted();
      // The path must still name the file just checked: never unlink what a swapped folder or file put there.
      await sharedPath(folder, operation.path);
      const named = await fs.lstat(target, { bigint: true });
      if (named.ino !== stat.ino || named.dev !== stat.dev || named.isSymbolicLink()) throw new Error("The file changed while deleting it; retry after inspecting the folder");
      await fs.unlink(target);
      return text({ deleted: true });
    }
    if (edit) data = editedText(current, operation.old_text, operation.new_text);
    // An append writes only its own bytes, after what is there.
    const at = append ? current.length : 0;
    if (data && at + data.length > READ_LIMIT) throw new Error("A file changed here is limited to 2 MiB");
    if (data) {
      signal.throwIfAborted();
      for (let offset = 0; offset < data.length;) {
        signal.throwIfAborted();
        const { bytesWritten } = await file.write(data, offset, data.length - offset, at + offset);
        if (!bytesWritten) throw new Error("File write did not make progress; inspect before retrying");
        offset += bytesWritten;
      }
      await file.truncate(at + data.length); await file.sync();
      const whole = append ? Buffer.concat([current, data]) : data;
      return text({ written: true, bytes: whole.length, sha256: hash(whole) });
    }
    signal.throwIfAborted();
    const read = text({ content: current.toString(operation.encoding === "base64" ? "base64" : "utf8"), encoding: operation.encoding ?? "utf8", bytes: current.length, sha256: hash(current) });
    // Text full of quotes or control characters grows when escaped twice; base64 never does.
    if (Buffer.byteLength(JSON.stringify(read)) > RESULT_LIMIT) throw new Error("This file is too big to read as text. Read it with encoding base64.");
    return read;
  } finally { await file.close(); }
}
