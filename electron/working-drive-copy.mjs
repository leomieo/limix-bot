import { randomUUID } from "node:crypto";
import { lstat, open, readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { skipped, validWirePath, windowsProblem } from "./cloud-sync-rules.mjs";

const base = "/api/working-drive-import";
const fileLimit = 64 * 1024 ** 2;
const batchLimit = 1024 ** 3;

export function cloudDriveCopy({ fetch, cloudOrigin, cloudAccount, dialog, checkFolder }) {
  let ownerSession;
  async function ownerToken(origin, account, assertAccount, signal) {
    if (ownerSession?.origin === origin && ownerSession.account === account) return ownerSession.token;
    const grant = await cloudAccount().pairHome();
    signal.throwIfAborted();
    assertAccount();
    if (grant.origin !== origin) throw new Error("The verified Cloud address changed.");
    const response = await fetch(origin + "/api/auth/pair", {
      method: "POST", headers: { origin, "content-type": "application/json" }, credentials: "omit", redirect: "error", signal,
      body: JSON.stringify({ code: grant.code, label: "Limix Bot Local storage", attemptId: randomUUID() }),
    });
    const answer = await response.json().catch(() => null);
    assertAccount();
    if (!response.ok || typeof answer?.token !== "string") throw new Error("Could not connect to your Limix Cloud.");
    ownerSession = { account, origin, token: answer.token };
    return ownerSession.token;
  }
  function session(expectedAccount) {
    const origin = cloudOrigin();
    const account = cloudAccount().state().account?.id;
    if (!origin || !account || (expectedAccount && (account !== expectedAccount || cloudAccount().homeTarget()?.origin !== origin))) throw new Error("Sign in to your Limix Cloud.");
    const assertAccount = () => {
      if (cloudOrigin() !== origin || cloudAccount().state().account?.id !== account) throw new Error("The signed-in account changed.");
    };
    const request = async (route, { method = "GET", body, headers, signal, owner = false } = {}) => {
      signal ??= AbortSignal.timeout(180_000);
      if (owner && cloudAccount().homeTarget()?.origin !== origin) throw new Error("Sign in to your Limix Cloud.");
      const bearer = owner ? await ownerToken(origin, account, assertAccount, signal) : null;
      assertAccount();
      signal.throwIfAborted();
      const response = await fetch(origin + route, {
        method, body, headers: { origin, ...headers, ...(bearer ? { authorization: "Bearer " + bearer } : {}) }, credentials: bearer ? "omit" : "include", redirect: "error", cache: "no-store",
        signal,
      });
      if (owner && response.status === 401 && ownerSession?.token === bearer) ownerSession = undefined;
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Could not access the drive on Limix Cloud.");
      assertAccount();
      return result;
    };
    return { request, assertAccount, account };
  }

  async function collect(file, relative, state) {
    const stat = await lstat(file);
    if ((relative && (!validWirePath(relative) || windowsProblem(relative))) || stat.isSymbolicLink()) {
      state.skipped++;
      return;
    }
    if (stat.isDirectory()) {
      for (const item of await readdir(file, { withFileTypes: true })) {
        if (skipped(item.name, item.isDirectory())) { state.skipped++; continue; }
        await collect(join(file, item.name), relative ? relative + "/" + item.name.normalize("NFC") : item.name.normalize("NFC"), state);
      }
      return;
    }
    if (!stat.isFile() || stat.nlink !== 1) { state.skipped++; return; }
    state.bytes += stat.size;
    state.files.push({ file, relative, size: stat.size, mtime: stat.mtimeMs });
  }

  const sourceQuery = (source, folder) => {
    if (source !== "cloudDrive" && source !== "googleDrive") throw new Error("Choose a cloud drive.");
    if (typeof folder !== "string" || folder.length > 4096) throw new Error("Choose a folder.");
    return "/api/working-folders?" + new URLSearchParams({ source, folder });
  };

  return {
    sources: (owner = false) => session().request("/api/working-folders", { owner }).then(result => result.sources),
    async list(source, folder, owner = false) {
      const { request, account } = session();
      return { ...await request(sourceQuery(source, folder), { owner }), account };
    },
    async runWorkingDrive(folder, operation, signal) {
      const { request, assertAccount } = session(folder.account);
      const cancelled = new AbortController();
      const watch = setInterval(() => {
        try { assertAccount(); } catch { cancelled.abort(); }
      }, 150);
      try {
        return (await request("/api/working-drive-file", {
          method: "POST", body: JSON.stringify({ source: folder.source, folder: folder.path, operation }),
          headers: { "content-type": "application/json" }, owner: true, signal: AbortSignal.any([signal, cancelled.signal]),
        })).result;
      } finally {
        clearInterval(watch);
      }
    },
    async copy(source, folder, kind) {
      if (kind !== "directory" && kind !== "files") throw new Error("Choose files or a folder.");
      const { request, assertAccount } = session();
      await request(sourceQuery(source, folder));
      const picked = await dialog.showOpenDialog({ properties: kind === "directory" ? ["openDirectory"] : ["openFile", "multiSelections"] });
      if (picked.canceled || !picked.filePaths.length) return null;
      assertAccount();
      if (kind === "directory") {
        const checked = await checkFolder(picked.filePaths[0]);
        if (checked.refusal && checked.refusal !== "already-shared") throw new Error("Choose a project folder outside Limix Bot and private system folders.");
      }

      const collected = { files: [], bytes: 0, skipped: 0 };
      for (const file of picked.filePaths) await collect(file, kind === "directory" ? "" : basename(file).normalize("NFC"), collected);
      if (!collected.files.length) throw new Error("There are no files to copy.");
      const name = kind === "directory" ? basename(picked.filePaths[0]).normalize("NFC") : "Files";
      const { id, chunkBytes } = await request(base, { method: "POST", body: JSON.stringify({ source, folder, name }), headers: { "content-type": "application/json" } });
      const route = base + "/" + encodeURIComponent(id);
      try {
        const chunked = Number.isSafeInteger(chunkBytes) && chunkBytes > 0 && chunkBytes <= 8 * 1024 ** 2;
        if (!chunked && (collected.bytes > batchLimit || collected.files.length > 4096 || collected.files.some(item => item.size > fileLimit))) {
          throw new Error("Update Limix Cloud to copy larger files or folders.");
        }
        for (const item of collected.files) {
          assertAccount();
          const current = await lstat(item.file);
          if (!current.isFile() || current.nlink !== 1 || current.size !== item.size || current.mtimeMs !== item.mtime) {
            throw new Error("A file changed before it could be copied. Try again.");
          }
          const upload = route + "?" + new URLSearchParams({ path: item.relative });
          if (chunked) {
            const file = await open(item.file, "r");
            try {
              const opened = await file.stat();
              if (opened.ino !== current.ino || opened.dev !== current.dev || opened.size !== current.size || opened.mtimeMs !== current.mtimeMs) {
                throw new Error("A file changed before it could be copied. Try again.");
              }
              const buffer = Buffer.alloc(Math.min(item.size, chunkBytes));
              let offset = 0;
              do {
                const length = Math.min(item.size - offset, buffer.length);
                const content = buffer.subarray(0, length);
                let received = 0;
                while (received < length) {
                  const { bytesRead } = await file.read(content, received, length - received, offset + received);
                  if (!bytesRead) throw new Error("A file changed before it could be copied. Try again.");
                  received += bytesRead;
                }
                const result = await request(upload, {
                  method: "PUT", body: content,
                  headers: { "content-type": "application/octet-stream", "x-limix-file-size": String(length),
                    "x-limix-file-offset": String(offset), "x-limix-file-total": String(item.size) },
                });
                offset += length;
                if (offset < item.size && result?.nextOffset !== offset) throw new Error("Cloud did not confirm the uploaded segment.");
              } while (offset < item.size);
              const finished = await file.stat();
              if (finished.size !== opened.size || finished.mtimeMs !== opened.mtimeMs) throw new Error("A file changed during the copy. Try again.");
            } finally {
              await file.close();
            }
            continue;
          }
          const content = await readFile(item.file);
          if (content.length !== item.size) throw new Error("A file changed before it could be copied. Try again.");
          await request(upload, {
            method: "PUT", body: content, headers: { "content-type": "application/octet-stream", "x-limix-file-size": String(content.length) },
          });
        }
        return { ...await request(route, { method: "POST" }), skipped: collected.skipped };
      } catch (error) {
        await request(route, { method: "DELETE" }).catch(() => {});
        throw error;
      }
    },
  };
}
