// The server sends requests, never paths to grant, commands to install or permission changes: only the saved grant decides.
import path from "node:path";
import { spawn } from "node:child_process";
import readline from "node:readline";
import { executeSharedFileOperation } from "./shared-file-access.mjs";
export { assertOutsideProtected, insideGitInternals, insideHomeSettings, protectedIdentities, sharedPath } from "./shared-file-access.mjs";
import { lentScreenArguments, lentScreenToolListing } from "./lent-screen-tools.mjs";
import { typeOneCharacterAtATime, typesInOneBurst } from "./paced-typing.mjs";
import { helperMissing } from "./lent-screen-failures.mjs";
import { commandPath } from "./shell-path.mjs";
import { LENT_MCP_ACTIONS, lentMcpRefusal } from "./lent-mcp.mjs";

const OUTPUT_LIMIT = 256 * 1024;
// A process the command left running in the background can hold its output pipes open long after the command ended,
// and on Windows a grandchild whose parent has exited is outside the tree taskkill /T ends. A command's result is
// therefore what it wrote by shortly after it exited, and a stopped command ends shortly after the stop.
const COMMAND_SECONDS = 120;
const MAX_COMMAND_SECONDS = 900;
const PIPE_GRACE_MS = 1000;
const STOP_GRACE_MS = 5000;
/** Keys that open a shell or an account, and places that run code by themselves: no folder grant reaches these. Relative to home. */
const PERSONAL_SECRETS = [
  ".ssh", ".gnupg", ".aws", ".azure", ".kube", ".docker", ".netrc", ".git-credentials", ".gitconfig", ".npmrc", ".pypirc",
  // Shell start-up files run in every new terminal and often export API keys.
  ".profile", ".bashrc", ".bash_profile", ".bash_login", ".bash_logout", ".zshenv", ".zprofile", ".zshrc", ".zlogin", ".zlogout",
  ".claude", ".claude.json", ".codex", ".mozilla", ".local/share/keyrings", ".local/bin",
  ".config/gh", ".config/gcloud", ".config/op", ".config/git", ".config/fish", ".config/autostart", ".config/systemd",
  ".config/google-chrome", ".config/chromium", ".config/BraveSoftware", ".config/microsoft-edge",
  "Library/Keychains", "Library/Cookies", "Library/LaunchAgents", "Library/Safari",
  "Library/Application Support/Google/Chrome", "Library/Application Support/Chromium",
  "Library/Application Support/BraveSoftware", "Library/Application Support/Microsoft Edge",
  "Library/Application Support/Firefox", "Library/Application Support/Arc",
  ".cua",
  // Windows: the browsers' saved passwords and cookies, the credential vault and its keys, and what runs at sign-in.
  "AppData/Local/Google/Chrome/User Data", "AppData/Local/Microsoft/Edge/User Data", "AppData/Local/BraveSoftware/Brave-Browser/User Data",
  "AppData/Roaming/Mozilla", "AppData/Local/Mozilla",
  "AppData/Roaming/Microsoft/Credentials", "AppData/Local/Microsoft/Credentials", "AppData/Roaming/Microsoft/Protect",
  "AppData/Roaming/Microsoft/Vault", "AppData/Local/Microsoft/Vault",
  "AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Startup",
  "Documents/PowerShell", "Documents/WindowsPowerShell",
];
export function personalSecretPaths(home) {
  return typeof home === "string" && home ? PERSONAL_SECRETS.map(entry => path.join(home, ...entry.split("/"))) : [];
}

export { LENT_SCREEN_TOOLS } from "./lent-screen-tools.mjs";

const text = value => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }] });

const POSIX_PATH = /(?:\/[^/\s]+)+/g;
/** A Windows folder may hold spaces, so everything up to a line's last backslash goes. */
const WINDOWS_FOLDERS = /(?:[A-Za-z]:|\\\\[^\\\s]+)\\(?:[^\\\r\n]*\\)*/g;
/** Job error text crosses to a remote workspace, so absolute paths collapse to their basename (the original is logged here). */
const basenameMessage = message => {
  const original = String(message);
  if (!original.match(POSIX_PATH) && !original.match(WINDOWS_FOLDERS)) return original;
  console.warn("Shared computer error before path sanitization:", original);
  return original.replace(WINDOWS_FOLDERS, "").replace(POSIX_PATH, matched => matched.slice(matched.lastIndexOf("/") + 1));
};
export const sharedComputerError = error => ({ ...text(basenameMessage(error?.message ?? "Computer action failed")), isError: true });

function killTree(child) {
  if (!child.pid) return;
  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    killer.on("error", () => child.kill());
  } else {
    try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
  }
}

/** No inherited API keys, provider credentials or shell startup files, but still UNRESTRICTED host execution once terminal is on. */
/** No inherited API keys or provider credentials. On Windows a child without SystemRoot cannot start Winsock, one
 * without USERPROFILE has no home, and one without TEMP or TMP puts temporary files in the Windows folder. */
const hostEnvironment = () => Object.fromEntries(["PATH", "PATHEXT", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "LANG"].filter(key => process.env[key]).map(key => [key, process.env[key]]));
/** cua-driver 0.28.2 keeps its settings, history and cursor themes under Windows' own folders, which hold no secret. */
const driverEnvironment = () => ({ ...hostEnvironment(), ...Object.fromEntries(["LOCALAPPDATA", "APPDATA", "ProgramData", "SystemDrive", "windir"]
  .filter(key => process.env[key]).map(key => [key, process.env[key]])) });

export const validCommandSeconds = value => value === undefined || (Number.isInteger(value) && value >= 1 && value <= MAX_COMMAND_SECONDS);

export async function sharedCommand(command, cwd, signal, seconds = COMMAND_SECONDS) {
  if (typeof command !== "string" || !command.trim() || command.length > 8000) throw new Error("Give a command of at most 8000 characters");
  if (!validCommandSeconds(seconds)) throw new Error(`Give timeout_seconds as a whole number from 1 to ${MAX_COMMAND_SECONDS}`);
  signal.throwIfAborted();
  const PATH = await commandPath();
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const windows = process.platform === "win32";
    // PowerShell searches third-party modules before its own cmdlets, so a cold `echo` can exhaust the deadline: prefer built-ins.
    // A ScriptBlock wrapper would lose native failure status, so a child CLI runs the original text.
    const script = windows
      ? `$env:PSModulePath = "$PSHOME\\Modules;$env:PSModulePath"; & "$PSHOME\\powershell.exe" -NoProfile -NonInteractive -OutputFormat Text -EncodedCommand '${Buffer.from(command, "utf16le").toString("base64")}'; exit $LASTEXITCODE`
      : command;
    const child = spawn(windows ? "powershell.exe" : "/bin/sh", windows ? ["-NoProfile", "-NonInteractive", "-Command", script] : ["-c", script], {
      cwd, detached: !windows, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
      // Without PATHEXT, PowerShell treats even .exe files as documents.
      env: { ...hostEnvironment(), ...(PATH ? { PATH } : {}) },
    });
    const chunks = []; let bytes = 0; let reason; let keepOutput = false; let settled = false;
    const graces = [];
    const settle = (code, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer); for (const grace of graces) clearTimeout(grace);
      signal.removeEventListener("abort", abort);
      child.stdout.destroy(); child.stderr.destroy();
      const output = Buffer.concat(chunks).toString("utf8");
      if (error) reject(error);
      else if (keepOutput) resolve({ ...text({ exitCode: null, stopped: reason, output }), isError: true });
      else if (reason) reject(new Error(reason));
      else resolve(text({ exitCode: code, output }));
    };
    const stop = (message, withOutput = false) => {
      if (settled || reason) return;
      reason = message; keepOutput = withOutput;
      killTree(child);
      graces.push(setTimeout(() => settle(null), STOP_GRACE_MS));
    };
    const abort = () => stop("Computer access was revoked or the requesting turn ended. Inspect the result before retrying.");
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => stop(`Stopped at its ${seconds}-second limit; output is what it printed until then. Inspect before retrying, or give a longer timeout_seconds.`, true), seconds * 1000);
    for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => {
      bytes += chunk.length;
      if (bytes <= OUTPUT_LIMIT) chunks.push(chunk); else stop(`Stopped after ${OUTPUT_LIMIT / 1024} KB of output; output is its first ${OUTPUT_LIMIT / 1024} KB. Send long output to a file and read it.`, true);
    });
    child.once("error", error => settle(null, error));
    child.once("close", code => settle(code));
    child.once("exit", code => { graces.push(setTimeout(() => settle(code), PIPE_GRACE_MS)); });
  });
}

/** Persistent transport: Cua observation references survive to the next call. Ending sharing closes this, not the app's daemon. */
export function createSharedCua(connection, { platform = process.platform, t } = {}) {
  const child = spawn(connection.mcpCommand, connection.mcpArgs, {
    stdio: ["pipe", "pipe", "ignore"], windowsHide: true,
    env: { ...driverEnvironment(), ...connection.mcpEnv },
  });
  let sequence = 0; let closed = false; let bytes = 0;
  const pending = new Map();
  const fail = error => {
    closed = true;
    const reason = child.pid === undefined ? new Error(helperMissing(platform, t)) : error;
    for (const item of pending.values()) item.reject(reason);
    pending.clear(); child.kill();
  };
  child.on("error", fail);
  child.stdin.on("error", fail);
  child.on("exit", () => fail(new Error("Computer-control transport closed")));
  child.stdout.on("data", chunk => { bytes += chunk.length; if (bytes > 4_000_000) fail(new Error("Computer-control response exceeded limit")); });
  const lines = readline.createInterface({ input: child.stdout });
  lines.on("line", line => {
    let message; try { message = JSON.parse(line); } catch { return; }
    const waiting = pending.get(message.id);
    if (!waiting) return;
    pending.delete(message.id); bytes = 0;
    if (message.error) waiting.reject(new Error(message.error.message)); else waiting.resolve(message.result);
  });
  const request = (method, params, signal) => new Promise((resolve, reject) => {
    if (closed || signal?.aborted) return reject(new Error("Computer control is disconnected"));
    const id = ++sequence;
    const abort = () => fail(new Error("Computer control stopped. An action already admitted by the driver may have completed."));
    const timer = setTimeout(abort, 30_000);
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener("abort", abort); };
    pending.set(id, { resolve: result => { cleanup(); resolve(result); }, reject: error => { cleanup(); reject(error); } });
    signal?.addEventListener("abort", abort, { once: true });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  let driver;
  const ready = request("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "omb-shared-desktop", version: "1" } }).then(answer => {
    driver = answer?.serverInfo;
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  });
  ready.catch(() => {});
  return {
    async call(operation, signal) {
      await ready; signal.throwIfAborted();
      if (operation.action === "computer_tools") {
        const listed = await request("tools/list", {}, signal);
        return text({ ...listed, tools: lentScreenToolListing(listed?.tools) });
      }
      if (typeof operation.tool_name !== "string" || !operation.tool_name) throw new Error("Choose a tool from computer_tools first");
      // Every tool and argument is checked here: nothing the server sends reaches the driver unless a lent screen accepts it.
      const lent = lentScreenArguments(operation.tool_name, operation.arguments);
      if (lent.error) throw new Error(lent.error);
      if (typesInOneBurst(platform, driver?.version, operation.tool_name, lent.arguments)) {
        return typeOneCharacterAtATime((name, args) => request("tools/call", { name, arguments: args }, signal), lent.arguments);
      }
      return request("tools/call", { name: operation.tool_name, arguments: lent.arguments }, signal);
    },
    close() { lines.close(); fail(new Error("Computer sharing stopped")); },
  };
}

export async function executeSharedOperation(grant, operation, signal, cua, lentMcp) {
  signal.throwIfAborted();
  if (grant.enabled !== true) throw new Error("Computer sharing is off");
  if (LENT_MCP_ACTIONS.has(operation.action)) {
    const refused = lentMcpRefusal(grant, operation.server);
    if (refused) throw new Error(refused);
    return (await lentMcp()).call(operation, signal);
  }
  if (operation.action === "run_command") {
    if (grant.terminal !== true) throw new Error("Terminal access is not enabled for this server");
    return sharedCommand(operation.command, grant.folders[0]?.path ?? process.env.HOME ?? process.env.USERPROFILE, signal, operation.timeout_seconds);
  }
  if (["computer_tools", "computer_call"].includes(operation.action)) {
    if (grant.computer !== true) throw new Error("Computer control is not enabled for this server");
    return (await cua()).call(operation, signal);
  }
  return executeSharedFileOperation(grant, operation, signal);
}
