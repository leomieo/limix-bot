import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { augmentedPath } from "./env-path.ts";
import { killCliTree, spawnCli } from "./procs.ts";

const HOST_ENV = /^(?:APPDATA|COMMONPROGRAMFILES(?:\(X86\)|W6432)?|HOMEDRIVE|HOMEPATH|LANG|LC_\w+|LOCALAPPDATA|PATHEXT|PROCESSOR_ARCHITECTURE|PROGRAMDATA|PROGRAMFILES(?:\(X86\)|W6432)?|PUBLIC|SYSTEMDRIVE|SYSTEMROOT|TEMP|TMP|TMPDIR|USER|USERNAME|USERPROFILE|HOME|WINDIR)$/i;
const OUTPUT_LIMIT = 20 * 1024;

export const HOST_SHELL_GUIDANCE =
  "Use host_shell_exec first for commands, scripts, builds, and host files. Keep these tasks in the background. Never open PowerShell, CMD or another terminal, or use Computer Use to type or paste shell commands. If Host Shell fails or permission is denied, report it and stop that operation without switching to a visible terminal.";

const TERMINAL_APP = /^(?:cmd|command prompt|powershell(?: 7)?|windows powershell(?: 5\.1)?|pwsh|wt|windowsterminal(?:preview)?|windows terminal(?: preview)?|terminal|iterm2?|wezterm|alacritty|gnome-terminal|xfce4-terminal|konsole|xterm|kitty|bash|zsh|wsl)(?:\.(?:exe|app|lnk))?$/i;

export function launchesTerminal(args: Record<string, unknown>): boolean {
  const app = [args.name, args.bundle_id, args.app_id, args.app_name, args.path, args.app_path, args.executable];
  const urls = [args.url, ...(Array.isArray(args.urls) ? args.urls : [])];
  return app.some(value => {
    if (typeof value !== "string") return false;
    const name = value.trim().replace(/^["']|["']$/g, "").replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) ?? "";
    return TERMINAL_APP.test(name) || /^(?:com\.apple\.Terminal|com\.googlecode\.iterm2|org\.gnome\.Terminal|org\.kde\.konsole|Microsoft\.WindowsTerminal(?:Preview)?_[\w]+!App)$/i.test(name);
  }) || urls.some(value => typeof value === "string" && /^(?:ms-terminal|wt|powershell):/i.test(value.trim()));
}

export const HOST_SHELL_TOOL = {
  type: "function",
  function: {
    name: "host_shell_exec",
    description: "Run a shell script in the background on the computer running Limix Bot. Use this for commands, builds and host files instead of typing into a terminal window. Windows uses Windows PowerShell syntax. Linux and macOS use /bin/sh. Each call gets a fresh process and returns stdout, stderr and exit code.",
    parameters: {
      type: "object",
      properties: {
        command: { type: "string", minLength: 1, maxLength: 4_096, description: "Shell command or multiline script to run." },
        cwd: { type: "string", minLength: 1, maxLength: 4_096, description: "Absolute host working directory. Omit to use the conversation's host folder." },
        timeoutMs: { type: "integer", minimum: 100, maximum: 600_000, description: "Time limit in milliseconds. Defaults to 120000." },
      },
      required: ["command"],
      additionalProperties: false,
    },
  },
} satisfies import("./drivers/chat-mcp-tools.ts").ChatToolDefinition;

export type HostShellAccess = { cwd: string; available(): boolean };
type HostShellInput = { command: string; cwd?: string; timeoutMs?: number };

export async function runHostShell({ command, cwd, timeoutMs = 120_000 }: HostShellInput, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!cwd || !isAbsolute(cwd) || command.includes("\0") || cwd.includes("\0")) {
    return { ok: false, text: "Host Shell requires an absolute working directory and input without null bytes." };
  }
  if (!(await stat(cwd).catch(() => null))?.isDirectory()) {
    return { ok: false, text: "Host Shell's working directory does not exist or cannot be opened." };
  }
  signal.throwIfAborted();

  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => HOST_ENV.test(key)));
  env.PATH = augmentedPath();
  env.HOME ??= homedir();
  const windows = process.platform === "win32";
  const executable = windows ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "/bin/sh";
  const script = "[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)\n$ProgressPreference = 'SilentlyContinue'\n$ErrorActionPreference = 'Stop'\n& {\n" + command
    + "\n}\n$limixSucceeded = $?\nif ($LASTEXITCODE) { exit $LASTEXITCODE }\nif (-not $limixSucceeded) { exit 1 }";
  const args = windows ? ["-NoLogo", "-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")] : ["-c", command];
  const child = spawnCli(executable, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
  child.stdin.end();

  const output = () => {
    const chunks: Buffer[] = [];
    let size = 0, truncated = false;
    return {
      add(chunk: Buffer) {
        const remaining = OUTPUT_LIMIT - size;
        if (chunk.length > remaining) truncated = true;
        if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
        size += Math.min(chunk.length, remaining);
      },
      text: () => Buffer.concat(chunks).toString("utf8") + (truncated ? "\n[Output truncated]" : ""),
    };
  };
  const stdout = output(), stderr = output();
  child.stdout.on("data", stdout.add);
  child.stderr.on("data", stderr.add);
  const deadline = AbortSignal.timeout(timeoutMs);
  const stop = AbortSignal.any([signal, deadline]);
  const cause = await new Promise<{ code: number | null; signal: string | null; stopped?: boolean; error?: boolean }>((resolve) => {
    const abort = () => resolve({ code: null, signal: null, stopped: true });
    child.once("error", () => resolve({ code: null, signal: null, error: true }));
    child.once("close", (code, signal) => resolve({ code, signal }));
    stop.addEventListener("abort", abort, { once: true });
    child.once("close", () => stop.removeEventListener("abort", abort));
  });
  if (cause.stopped) {
    const reaped = await killCliTree(child, process.platform === "win32" ? 15_000 : 1_000);
    child.stdout.destroy();
    child.stderr.destroy();
    if (!reaped) throw new Error("Host Shell shutdown could not be confirmed. Check the process before retrying.");
    signal.throwIfAborted();
  }
  return {
    ok: cause.code === 0,
    text: JSON.stringify({
      cwd,
      exitCode: cause.code,
      ...(cause.signal ? { signal: cause.signal } : {}),
      ...(cause.stopped ? { error: "Host Shell timed out. Check for any effects before retrying." } : {}),
      ...(cause.error ? { error: "Host Shell could not be started." } : {}),
      stdout: stdout.text(),
      stderr: stderr.text(),
    }),
  };
}
