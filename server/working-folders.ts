import { constants, realpathSync, statSync } from "node:fs";
import { access, realpath, stat, opendir } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

import { WORKING_FOLDER_SOURCES, type WorkingFolder, type WorkingFolderSource } from "../shared/working-folders.ts";
import { DATA_DIR } from "./config.ts";
import { hostedWorkspaceConfigured } from "./enterprise.ts";
import { ownerOrAdmin } from "./request-auth.ts";
import { PASS, type RouteHandler } from "./routes/table.ts";

function driveRoot(source: WorkingFolderSource): string | undefined {
  if (source === "googleDrive") return process.env.LIMIX_GOOGLE_DRIVE_ROOT;
  if (source === "cloudDrive") return process.env.LIMIX_CLOUD_DRIVE_ROOT;
  return undefined;
}

function drive(source: WorkingFolderSource): boolean {
  return source === "googleDrive" || source === "cloudDrive";
}

function machineSource(): "local" | "cloud" {
  const role = process.env.OMB_CLOUD_ROLE;
  return role === "home" || role === "team" || hostedWorkspaceConfigured() ? "cloud" : "local";
}

function inside(root: string, target: string): boolean {
  const child = relative(root, target);
  return child !== ".." && !child.startsWith(".." + sep) && !isAbsolute(child);
}

async function localDirectory(path: string): Promise<string> {
  if (!isAbsolute(path) || path.includes("\0")) throw new Error("Choose an absolute folder path");
  const actual = await realpath(path);
  if (!(await stat(actual)).isDirectory()) throw new Error("Choose an existing folder");
  return actual;
}

function checkDrivePath(folder: WorkingFolder): string | undefined {
  if (!drive(folder.source)) return;
  const configured = driveRoot(folder.source);
  if (!configured || !isAbsolute(configured) || !inside(resolve(configured), folder.path)) {
    throw new Error("Choose a folder inside the configured drive");
  }
  return configured;
}

function checkPrivateData(path: string, dataDir: string): void {
  if (inside(dataDir, path) || inside(path, dataDir)) throw new Error("Choose a project folder outside Limix Bot data");
}

async function checkedPath(folder: WorkingFolder): Promise<string> {
  const configured = checkDrivePath(folder);
  const actual = await localDirectory(folder.path);
  checkPrivateData(actual, await realpath(DATA_DIR));
  if (configured && !inside(await localDirectory(configured), actual)) {
    throw new Error("Choose a folder inside the configured drive");
  }
  return actual;
}

export function validateWorkingFolders(input: unknown, saved: WorkingFolder[] = []): WorkingFolder[] {
  if (!Array.isArray(input)) throw new Error("Working folders must be a list");
  const folders: WorkingFolder[] = [];
  const seen = new Set<string>();
  for (const entry of input) {
    if (!entry || !WORKING_FOLDER_SOURCES.includes(entry.source) || typeof entry.path !== "string" || !entry.path.trim() || entry.path.length > 4096 || entry.path.includes("\0")) {
      throw new Error("Choose a source and path for each working folder");
    }
    if (entry.account !== undefined) {
      if (machineSource() !== "local" || process.env.OMB_DESKTOP_PARENT !== "1" || !drive(entry.source)
          || typeof entry.account !== "string" || !/^limix:[a-z0-9._-]{1,64}$/.test(entry.account)
          || !validDriveSubfolder(entry.path)) throw new Error("Choose a working folder on your Limix account");
      const remoteKey = JSON.stringify([entry.account, entry.source, entry.path]);
      if (!seen.has(remoteKey)) folders.push({ source: entry.source, path: entry.path, account: entry.account });
      seen.add(remoteKey);
      continue;
    }
    const folder: WorkingFolder = { source: entry.source, path: resolve(entry.path) };
    if (!isAbsolute(entry.path)) throw new Error("Choose an absolute folder path");
    if (!saved.some(item => item.source === folder.source && item.path === folder.path)) {
      if (!drive(folder.source) && folder.source !== machineSource()) throw new Error("This source is unavailable on the current machine");
      try {
        const configured = checkDrivePath(folder);
        const actual = realpathSync(folder.path);
        checkPrivateData(actual, realpathSync(DATA_DIR));
        if (!statSync(actual).isDirectory() || (configured && !inside(realpathSync(configured), actual))) {
          throw new Error("Invalid folder");
        }
      } catch {
        throw new Error("The selected working folder is unavailable");
      }
    }
    const key = process.platform === "win32" ? folder.path.toLowerCase() : folder.path;
    if (seen.has(key)) continue;
    seen.add(key);
    folders.push(folder);
  }
  return folders;
}

export async function availableWorkingFolders(folders: WorkingFolder[] | undefined): Promise<string[]> {
  return (await Promise.all((folders ?? [])
    .filter(folder => !folder.account && (drive(folder.source) || folder.source === machineSource()))
    .map(folder => checkedPath(folder).catch(() => null))))
    .filter((path): path is string => path !== null);
}

export function validDriveSubfolder(folder: string): boolean {
  return folder.length > 0 && folder.split("/").every(part => part && !part.startsWith(".") && !/[\\:\x00-\x1f]/.test(part));
}

export async function resolveWorkingDriveFolder(source: "googleDrive" | "cloudDrive", folder: string): Promise<{ root: string; parts: string[]; actual: string }> {
  const root = driveRoot(source);
  if (!root || !isAbsolute(root)) throw new Error("Drive unavailable");
  const parts = folder ? folder.split("/") : [];
  if (parts.some(part => !part || part.startsWith(".") || /[\\:\x00-\x1f]/.test(part))) throw new Error("Invalid drive folder");
  return { root, parts, actual: await checkedPath({ source, path: join(root, ...parts) }) };
}

export function createWorkingFolderRoutes(): RouteHandler {
  return async ({ path, method, auth, url, res, json }) => {
    if (path !== "/api/working-folders" || method !== "GET") return PASS;
    if (!ownerOrAdmin(auth)) return json(res, 403, { error: "Working folder browsing requires owner or admin access" });
    const choose = url.searchParams.get("source");
    if (choose === null) {
      const availability = await Promise.all(WORKING_FOLDER_SOURCES.map(async source => {
        if (!drive(source)) return [source, source === machineSource()];
        const root = driveRoot(source);
        return [source, root ? await localDirectory(root).then(() => true, () => false) : false];
      }));
      return json(res, 200, { sources: Object.fromEntries(availability) });
    }
    if (choose !== "googleDrive" && choose !== "cloudDrive") return json(res, 400, { error: "Choose a drive source" });
    const root = driveRoot(choose);
    if (!root || !isAbsolute(root)) return json(res, 404, { error: "This drive is unavailable on the current machine" });
    const subfolder = url.searchParams.get("folder") ?? "";
    const parts = subfolder ? subfolder.split("/") : [];
    if (parts.some(part => !part || part.startsWith(".") || /[\\:\x00-\x1f]/.test(part))) {
      return json(res, 400, { error: "Invalid drive folder" });
    }
    const selected = join(root, ...parts);
    try {
      const actual = await checkedPath({ source: choose, path: selected });
      const directories: string[] = [];
      const folder = await opendir(actual);
      for await (const entry of folder) {
        if (entry.isDirectory() && !entry.name.startsWith(".") && !/[\\:\x00-\x1f]/.test(entry.name)) directories.push(entry.name);
        if (directories.length > 300) break;
      }
      return json(res, 200, { path: selected, directories: directories.sort((a, b) => a.localeCompare(b)).slice(0, 300), truncated: directories.length > 300, writable: await access(actual, constants.W_OK).then(() => true, () => false) });
    } catch {
      return json(res, 404, { error: "This folder is unavailable" });
    }
  };
}
