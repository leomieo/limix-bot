import { randomUUID } from "node:crypto";
import { constants, createWriteStream } from "node:fs";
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
const batchLimit = 1024 ** 3;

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
  bytes: number;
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
  if (!Number.isSafeInteger(length) || length < 0 || length > fileLimit || upload.bytes + length > batchLimit || upload.count >= 4096) {
    ctx.req.resume();
    return ctx.json(ctx.res, 413, { error: "The file or folder is too large to copy." });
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
    temporary = join(fdPath(directory), ".part-" + randomUUID());
    try {
      await lstat(file);
      ctx.req.resume();
      return ctx.json(ctx.res, 409, { error: "A file with this name already exists in the copy." });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await pipeline(ctx.req.iterator({ destroyOnReturn: false }), limit, createWriteStream(temporary, { flags: "wx", mode: 0o600 }));
    if (bytes !== length) throw new Error("The file size changed.");
    await rename(temporary, file);
    upload.count++;
    upload.bytes += bytes;
    ctx.json(ctx.res, 200, { ok: true });
  } finally {
    if (temporary) await rm(temporary, { force: true }).catch(() => {});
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
          uploads.set(id, { target, temporary, root: actual, destination, stage, source, folder, expires: Date.now() + ttl, count: 0, bytes: 0, busy: false });
          return json(res, 201, { id });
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
