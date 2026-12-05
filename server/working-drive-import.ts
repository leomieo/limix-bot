import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, lstat, mkdir, open, rename, rm, type FileHandle } from "node:fs/promises";
import { basename, join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

import { validWirePath, windowsProblem } from "../electron/cloud-sync-rules.mjs";
import { cloudHomeConfigured } from "./cloud-home.ts";
import { PASS, type RouteContext, type RouteHandler } from "./routes/table.ts";
import { resolveWorkingDriveFolder } from "./working-folders.ts";

const base = "/api/working-drive-import";
const ttl = 30 * 60_000;
const fileLimit = 64 * 1024 ** 2;
const chunkLimit = 8 * 1024 ** 2;

type Upload = {
  temporary: string;
  target: string;
  root: string;
  destination: FileHandle;
  stage: FileHandle;
  source: "googleDrive" | "cloudDrive";
  folder: string;
  expires: number;
  count: number;
  pending?: { path: string; temporary: string; size: number; offset: number };
  busy: boolean;
};

function validPath(path: string | null): path is string {
  return validWirePath(path) && !windowsProblem(path)
    && path.split("/").length <= 32 && !path.split("/").some(part => part === ".git" || Buffer.byteLength(part) > 240);
}

const fdPath = (handle: FileHandle) => "/proc/self/fd/" + handle.fd;
const openDirectory = (path: string) => open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);

async function sameDirectory(handle: FileHandle, path: string) {
  const entry = await lstat(path);
  const status = await handle.stat();
  return entry.isDirectory() && entry.ino === status.ino && entry.dev === status.dev;
}

async function discard(upload: Upload, remove: boolean) {
  try {
    const temporary = join(fdPath(upload.destination), basename(upload.temporary));
    if (remove && await sameDirectory(upload.stage, temporary)) await rm(temporary, { force: true, recursive: true });
  } finally {
    await Promise.allSettled([upload.stage.close(), upload.destination.close()]);
  }
}

async function writeFile(ctx: RouteContext, upload: Upload, path: string) {
  const length = Number(ctx.req.headers["x-limix-file-size"]);
  const offsetHeader = ctx.req.headers["x-limix-file-offset"];
  const chunked = offsetHeader !== undefined;
  const offset = chunked ? Number(offsetHeader) : 0;
  const size = chunked ? Number(ctx.req.headers["x-limix-file-total"]) : length;
  if (!Number.isSafeInteger(length) || length < 0 || length > (chunked ? chunkLimit : fileLimit)
      || !Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(offset) || offset < 0
      || offset > size || length > size - offset || (length === 0 && offset < size)) {
    ctx.req.resume();
    return ctx.json(ctx.res, 413, { error: "Invalid upload segment size." });
  }
  if (upload.pending ? !chunked || upload.pending.path !== path || upload.pending.size !== size || upload.pending.offset !== offset : offset !== 0) {
    ctx.req.resume();
    return ctx.json(ctx.res, 409, { error: "Upload segment does not match the current file." });
  }
  const parts = path.split("/");
  let directory = upload.stage;
  let temporary: string | undefined;
  let bytes = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      done(bytes > length ? new Error("The file size changed.") : null, bytes <= length ? chunk : undefined);
    },
  });
  try {
    for (const part of parts.slice(0, -1)) {
      const child = join(fdPath(directory), part);
      try { await mkdir(child); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      const next = await openDirectory(child);
      if (directory !== upload.stage) await directory.close();
      directory = next;
    }
    const file = join(fdPath(directory), parts.at(-1)!);

    try {
      await lstat(file);
      ctx.req.resume();
      return ctx.json(ctx.res, 409, { error: "A file with this name already exists in the copy." });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    temporary = upload.pending?.temporary ?? join(fdPath(upload.stage), ".part-" + randomUUID());
    const flags = constants.O_WRONLY | constants.O_NOFOLLOW
      | (offset ? constants.O_APPEND : constants.O_CREAT | constants.O_EXCL);
    const destination = await open(temporary, flags, 0o600);
    try {
      await pipeline(ctx.req.iterator({ destroyOnReturn: false }), limit, destination.createWriteStream());
    } finally {
      await destination.close();
    }
    if (bytes !== length) throw new Error("The file size changed.");
    const nextOffset = offset + bytes;
    if (nextOffset < size) {
      upload.pending = { path, temporary, size, offset: nextOffset };
      temporary = undefined;
      return ctx.json(ctx.res, 200, { nextOffset });
    }
    await rename(temporary, file);
    upload.pending = undefined;
    upload.count++;
    ctx.json(ctx.res, 200, { ok: true });
  } finally {
    if (temporary) {
      upload.pending = undefined;
      await rm(temporary, { force: true }).catch(() => {});
    }
    if (directory !== upload.stage) await directory.close();
  }
}

export function createWorkingDriveImportRoutes(): RouteHandler {
  const uploads = new Map<string, Upload>();
  function expire() {
    for (const [id, upload] of uploads) {
      if (!upload.busy && upload.expires < Date.now()) {
        uploads.delete(id);
        void discard(upload, true).catch(() => {});
      }
    }
  }
  const timer = setInterval(expire, ttl);
  timer.unref();
  return async ctx => {
    const { path, method, auth, req, res, url, json, readBody } = ctx;
    if (path !== base && !path.startsWith(base + "/")) return PASS;
    if (process.platform !== "linux" || !cloudHomeConfigured()) return PASS;
    if (auth.kind !== "session" || !auth.scopes.includes("admin")) return json(res, 403, { error: "Sign in to your own Limix Cloud to copy files." });

    let upload: Upload | undefined;
    try {
      if (path === base && method === "POST") {
        expire();
        const body = await readBody(req, 8192);
        const source = body?.source;
        const folder = body?.folder ?? "";
        if ((source !== "googleDrive" && source !== "cloudDrive") || typeof folder !== "string") {
          return json(res, 400, { error: "Choose a drive and folder." });
        }
        if (uploads.size >= 8) return json(res, 429, { error: "Too many copies are in progress." });
        const { root, parts, actual } = await resolveWorkingDriveFolder(source, folder);
        const id = randomUUID();
        const label = typeof body?.name === "string" && validPath(body.name) && !body.name.includes("/") && !body.name.startsWith(".") ? [...body.name].slice(0, 50).join("") : "Files";
        const target = join(actual, label + " - " + id);
        const temporary = join(actual, ".limix-copy-" + id);
        let destination = await openDirectory(root);
        try {
          for (const part of parts) {
            const child = await openDirectory(join(fdPath(destination), part));
            await destination.close();
            destination = child;
          }
          await access(fdPath(destination), constants.W_OK);
          if (!await sameDirectory(destination, actual)) throw new Error("Drive changed");
          const stagePath = join(fdPath(destination), basename(temporary));
          await mkdir(stagePath, { mode: 0o700 });
          const stage = await openDirectory(stagePath);
          uploads.set(id, { target, temporary, root: actual, destination, stage, source, folder, expires: Date.now() + ttl, count: 0, busy: false });
          return json(res, 201, { id, chunkBytes: chunkLimit });
        } catch (error) {
          await destination.close();
          throw error;
        }
      }

      const id = path.slice(base.length + 1);
      upload = uploads.get(id);
      if (!upload || upload.expires < Date.now()) return json(res, 404, { error: "This copy has expired. Start again." });
      if (upload.busy) return json(res, 409, { error: "This copy is busy." });
      upload.busy = true;
      try {
        const { actual } = await resolveWorkingDriveFolder(upload.source, upload.folder);
        const stagePath = join(fdPath(upload.destination), basename(upload.temporary));
        if (actual !== upload.root || !await sameDirectory(upload.destination, actual)) throw new Error("Drive changed");
        if (!await sameDirectory(upload.stage, stagePath)) throw new Error("Copy folder changed");
        if (method === "PUT") {
          const file = url.searchParams.get("path");
          if (!validPath(file)) {
            req.resume();
            return json(res, 400, { error: "Invalid file name." });
          }
          return await writeFile(ctx, upload, file);
        }
        if (method === "DELETE") {
          uploads.delete(id);
          await discard(upload, true);
          return json(res, 200, { ok: true });
        }
        if (method === "POST" && upload.pending) return json(res, 409, { error: "A file upload is incomplete." });
        if (method === "POST" && upload.count > 0) {
          await rename(stagePath, join(fdPath(upload.destination), basename(upload.target)));
          uploads.delete(id);
          await discard(upload, false);
          return json(res, 201, { path: upload.target, name: basename(upload.target), files: upload.count });
        }
        return json(res, 400, { error: "There are no files to copy." });
      } finally {
        upload.busy = false;
        upload.expires = Date.now() + ttl;
      }
    } catch {
      if (!res.headersSent && !res.destroyed) json(res, 409, { error: "Could not write to that drive folder. Check its connection and write access." });
    }
  };
}
