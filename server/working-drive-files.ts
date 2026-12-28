import type { RouteHandler } from "./routes/table.ts";
import { PASS } from "./routes/table.ts";
import { access, realpath } from "node:fs/promises";
import { join } from "node:path";
import { constants } from "node:fs";
import { DATA_DIR } from "./config.ts";
import { sharedComputerOperation } from "./shared-computers.ts";
import { isSharedTextQuery, sharedTextQuery } from "./shared-file-query.ts";
import { resolveWorkingDriveFolder, validDriveSubfolder } from "./working-folders.ts";
import { executeSharedFileOperation } from "../electron/shared-file-access.mjs";

export const driveFileActions = new Set(["list_files", "read_file", "search_text", "write_file", "edit_file", "append_file"]);

export const workingDriveFileRoutes: RouteHandler = async ({ method, path, auth, req, res, readBody, json }) => {
  if (path !== "/api/working-drive-file" || method !== "POST") return PASS;
  if (auth.kind !== "session" || !auth.scopes.includes("admin")) return json(res, 403, { error: "Cloud owner access required." });
  const body = await readBody(req, 730_000);
  const operation = sharedComputerOperation.safeParse(body?.operation);
  const source = body?.source;
  if (!operation.success || !driveFileActions.has(operation.data.action) || !operation.data.folder_id
      || (source !== "cloudDrive" && source !== "googleDrive") || typeof body?.folder !== "string" || body.folder.length > 4096 || !validDriveSubfolder(body.folder)) {
    return json(res, 400, { error: "Invalid drive file operation." });
  }
  const pathParts = (operation.data.path ?? "").split("/");
  if (pathParts.some(part => /^\.(git|limix-copy-|limixbot-secrets)/i.test(part))) {
    return json(res, 403, { error: "This file is outside the bot's drive access." });
  }
  const abort = new AbortController();
  res.once("close", () => abort.abort());
  try {
    const { root, actual } = await resolveWorkingDriveFolder(source, body.folder);
    if (actual !== join(await realpath(root), ...body.folder.split("/"))) return json(res, 403, { error: "Linked folders are unavailable." });
    const writable = await access(actual, constants.W_OK).then(() => true, () => false);
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(20_000)]);
    const grant = { enabled: true, folders: [{ id: operation.data.folder_id, path: actual, write: writable }], protectedPaths: [DATA_DIR] };
    const result = isSharedTextQuery(operation.data)
      ? await sharedTextQuery(operation.data, async (base, active) => {
          if (!active()) throw new Error("Drive query was stopped.");
          if ((base.path ?? "").split("/").some(part => /^\.(git|limix-copy-|limixbot-secrets)/i.test(part))) throw new Error("This file is outside the bot's drive access.");
          return executeSharedFileOperation(grant, base, signal);
        }, () => !signal.aborted)
      : await executeSharedFileOperation(grant, operation.data, signal);
    return json(res, 200, { result });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    return json(res, code === "EROFS" || code === "EACCES" ? 403 : 409, { error: "Drive operation failed. Check the path, access and file version before retrying." });
  }
};
