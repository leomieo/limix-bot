import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { CLOUD_CODEX_AUTH_BYTES, parseCloudCodexAuth } from "./cloud-codex-auth.mjs";
import { homeOrigin } from "./cloud-home.mjs";
import { ownCloud } from "./cloud-list.mjs";
import { lxm } from "./limix-lang.mjs";

const route = "/api/cloud-send/codex-session";
const invalidFile = () => new Error(lxm("Hãy chọn tệp auth.json chứa phiên ChatGPT do Codex lưu. Nếu Codex dùng kho khóa của hệ điều hành, hãy đăng nhập trên My Cloud.", "Choose the auth.json for a file-backed Codex ChatGPT session. If Codex uses the OS keyring, sign in on My Cloud."));
const changed = () => new Error(lxm("Tài khoản hoặc My Cloud đã thay đổi. Hãy mở lại cửa sổ chuyển bot.", "The account or My Cloud has changed. Reopen the move dialog."));

export function personalAgentCloud(state) {
  const machine = state?.machine;
  if (state?.status !== "connected" || !state.account?.id || machine?.status !== "ready" || machine.hold) return null;
  const origin = homeOrigin(machine.origin);
  if (!origin) return null;
  const listed = state.clouds?.find(cloud => cloud.origin === origin && cloud.primary && ownCloud(cloud));
  if (Array.isArray(state.clouds) && !listed) return null;
  return { origin, account: state.account.id, id: listed?.id ?? null };
}

export async function readPickedCodexAuth(file) {
  if (typeof file !== "string" || !isAbsolute(file) || basename(file) !== "auth.json") throw invalidFile();
  let handle;
  try {
    const before = await lstat(file);
    if (!before.isFile() || before.nlink !== 1 || before.size < 2 || before.size > CLOUD_CODEX_AUTH_BYTES) throw invalidFile();
    handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.ino !== before.ino || stat.dev !== before.dev || stat.size !== before.size) throw invalidFile();
    const bytes = Buffer.alloc(stat.size);
    try {
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) throw invalidFile();
        offset += bytesRead;
      }
      const after = await handle.stat();
      if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) throw invalidFile();
      const auth = parseCloudCodexAuth(JSON.parse(bytes.toString("utf8")));
      if (!auth) throw invalidFile();
      return auth;
    } finally { bytes.fill(0); }
  } catch { throw invalidFile(); }
  finally { await handle?.close(); }
}

export function sameAgentCloud(target, current) {
  return Boolean(target && current && target.account === current.account && target.origin === current.origin && target.id === current.id);
}

export async function importCloudCodexSession({ target, current, pick, connect }) {
  const check = () => { if (!sameAgentCloud(target, current())) throw changed(); };
  check();
  const session = await connect(target);
  try {
    const supported = await session.call("GET", route);
    if (!supported.ok || supported.body?.v !== 1 || !["empty", "exists"].includes(supported.body.state)) {
      throw new Error(lxm("My Cloud chưa sẵn sàng nhận phiên Codex. Kiểm tra kết nối và phiên bản máy Cloud.", "My Cloud is not ready to receive a Codex session. Check the connection and Cloud version."));
    }
    check();
    const file = await pick(target.origin);
    if (!file) return "cancelled";
    check();
    const auth = await readPickedCodexAuth(file);
    check();
    const imported = await session.call("POST", route, { auth });
    if (imported.status === 409) throw new Error(lxm("My Cloud đã có cấu hình Codex khác. Mở cài đặt AI trên Cloud để kiểm tra, hoặc bỏ chọn chuyển phiên và tiếp tục.", "My Cloud already has a different Codex configuration. Check its AI settings or deselect the session transfer to continue."));
    if (!imported.ok || !["imported", "exists"].includes(imported.body?.state)) {
      throw new Error(lxm("My Cloud chưa nhận được phiên Codex. Bạn có thể thử lại hoặc đăng nhập trên Cloud.", "My Cloud could not import the Codex session. Retry or sign in on the Cloud."));
    }
    check();
    return imported.body.state;
  } finally { await session.close().catch(() => {}); }
}

export async function pickCloudCodexFile(dialog, window, origin) {
  if (!window || window.isDestroyed()) return null;
  const host = new URL(origin).host;
  const result = await dialog.showOpenDialog(window, {
    title: lxm(`Chọn auth.json của Codex để chuyển đến ${host}`, `Choose Codex auth.json for ${host}`),
    buttonLabel: lxm("Chuyển phiên tới Cloud này", "Transfer session to this Cloud"),
    properties: ["openFile", "showHiddenFiles", "dontAddToRecent"],
    filters: [{ name: "Codex auth.json", extensions: ["json"] }],
  });
  return result.canceled ? null : result.filePaths[0] ?? null;
}
