import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { skipped, validWirePath, windowsProblem } from "./cloud-sync-rules.mjs";

const base = "/api/working-drive-import";
const fileLimit = 64 * 1024 ** 2;
const batchLimit = 1024 ** 3;

export function cloudDriveCopy({ fetch, cloudOrigin, cloudAccount, dialog, checkFolder }) {
  function session() {
    const origin = cloudOrigin();
    const account = cloudAccount().state().account?.id;
    if (!origin || !account) throw new Error("Sign in to your Limix Cloud.");
    const assertAccount = () => {
      if (cloudOrigin() !== origin || cloudAccount().state().account?.id !== account) throw new Error("The signed-in account changed.");
    };
    const request = async (route, { method = "GET", body, headers } = {}) => {
      assertAccount();
      const response = await fetch(origin + route, {
        method, body, headers: { origin, ...headers }, credentials: "include", redirect: "error", cache: "no-store",
        signal: AbortSignal.timeout(180_000),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error ?? "Could not access the drive on Limix Cloud.");
      return result;
    };
    return { request, assertAccount };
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
    if (stat.size > fileLimit || state.bytes + stat.size > batchLimit || state.files.length >= 4096) {
      throw new Error("This copy supports up to 64 MiB per file, 1 GiB total, and 4,096 files.");
    }
    state.bytes += stat.size;
    state.files.push({ file, relative, size: stat.size, mtime: stat.mtimeMs });
  }

  const sourceQuery = (source, folder) => {
    if (source !== "cloudDrive" && source !== "googleDrive") throw new Error("Choose a cloud drive.");
    if (typeof folder !== "string" || folder.length > 4096) throw new Error("Choose a folder.");
    return "/api/working-folders?" + new URLSearchParams({ source, folder });
  };

  return {
    sources: () => session().request("/api/working-folders").then(result => result.sources),
    list: (source, folder) => session().request(sourceQuery(source, folder)),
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
      const { id } = await request(base, { method: "POST", body: JSON.stringify({ source, folder, name }), headers: { "content-type": "application/json" } });
      const route = base + "/" + encodeURIComponent(id);
      try {
        for (const item of collected.files) {
          assertAccount();
          const current = await lstat(item.file);
          if (!current.isFile() || current.nlink !== 1 || current.size !== item.size || current.mtimeMs !== item.mtime) {
            throw new Error("A file changed before it could be copied. Try again.");
          }
          const content = await readFile(item.file);
          if (content.length !== item.size) throw new Error("A file changed before it could be copied. Try again.");
          await request(route + "?" + new URLSearchParams({ path: item.relative }), {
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
