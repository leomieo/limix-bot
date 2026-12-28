// Codex owns history; this receipt only remembers which bot rules and which
// volatile context digest the native thread last carried.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "../config.ts";
import { writeFileAtomic } from "../atomic.ts";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export interface CodexInstructionReceipt {
  instructions: string;
  volatile?: string;
}

const isFingerprint = (value: string) => /^[0-9a-f]{64}$/.test(value);

function parseReceipt(raw: string | undefined): CodexInstructionReceipt | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (isFingerprint(trimmed)) return { instructions: trimmed };
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as { instructions?: unknown; volatile?: unknown };
      if (typeof record.instructions === "string" && isFingerprint(record.instructions)) {
        return {
          instructions: record.instructions,
          ...(typeof record.volatile === "string" && isFingerprint(record.volatile) ? { volatile: record.volatile } : {}),
        };
      }
    }
  } catch {}
  return null;
}

/** Windows command reliability guidance; it grants no tools or permissions. */
export const WINDOWS_COMMAND_RECOVERY = [
  "Windows command reliability (only for already-authorized work):",
  "Use available structured file read/search tools for inspection; otherwise use the authorized native shell, not a terminal window operated by screen input. Prefer LiteralPath and simple, bounded commands.",
  "PowerShell: Select-String may return no results; store its result in a fresh variable (e.g. $hits), test each hit for null before accessing .Matches, or use [regex]::Matches on text, and verify a match and capture count before indexing Groups. Validate an IndexOf result and string length before Substring; prefer a bounded slice or whole-line read. Never assume regex matches or fixed lengths.",
  "PowerShell: use a single native invocation and its cwd argument; do not construct nested pwsh -Command strings. For Select-String use explicit -LiteralPath and -Pattern or -SimpleMatch, not ambiguous positional regex arguments. Combine ranges only as separate arrays, e.g. (39..53) + (153..161) or @(800) + (834..837); never 800+834..837.",
  "When searching with ripgrep (rg) on Windows, use a standalone native shell call, not a compound read/edit/build/test command. rg exit 0 means matches; 1 means no matches; other codes mean a real error. Capture the exit code immediately after rg before any Select-Object filtering. Example for a read-only search: $hits = @(rg -n -F -- 'needle' 'file.txt'); $rc = $LASTEXITCODE; if ($rc -notin 0,1) { exit $rc }; $hits | Select-Object -First 20; if ($rc -eq 1) { Write-Output 'No matches' }; exit 0. PowerShell -Command otherwise can return 1 despite an empty, valid search. Only normalize the verified search result, not unrelated command failures. Do not suppress stderr or append unconditional exit 0 to compound commands.",
  "For multi-line JavaScript, Python or JSON use a real script file in the authorized workspace, written with the available native edit tool, not a nested escaped node -e or inline shell string. Run node --check for JavaScript before execution. Inspect package scripts and use the project's configured runner; validate each stage and leave real errors visible.",
  "For web or Electron UI tests use the existing browser/Electron test harness or configured DOM and IndexedDB environment. Do not evaluate UI bundles in an incomplete Node vm and repeatedly invent globals (document, window, indexedDB, IC, THKIT). If a harness is not available, state that fact rather than passing a stubbed test.",
  "Keep inspection, edits/builds and tests in separate calls. Check native executable exit codes; preserve actual stderr and failing status. On a failed read-only command use its diagnostic to make at most one materially different retry; if still failing, switch to an available structured inspection tool or report what is blocked. Do not replay a partially completed write, install, build or launch without verifying its effects and the applicable authorization.",
  "Expected negative tests may fail intentionally; distinguish those from unexpected failures and verify the final positive test. Do not hide or relabel errors.",
  "If Windows refuses a minimized launch because the foreground lock was unavailable, no process was started. Do not retry in foreground, force focus, or bypass the refusal. Verify with a read-only check if needed; use a normal visible launch only if the user specifically authorizes that interaction and applicable permissions allow it.",
].join("\n");

/** Preserve native configured rules when overriding Codex's developer slot. */
export function codexDeveloperInstructions(config: unknown, botInstructions: string, platform?: NodeJS.Platform): string {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Codex returned no effective configuration; cannot safely update bot instructions.");
  }
  const configured = (config as Record<string, unknown>).developer_instructions;
  if (configured != null && typeof configured !== "string") {
    throw new Error("Codex returned invalid developer instructions; cannot safely update bot instructions.");
  }
  if (platform === "win32") {
    botInstructions = [botInstructions, WINDOWS_COMMAND_RECOVERY].filter(Boolean).join("\n\n");
  }
  // Native rules go last, keeping their precedence over the bot's.
  return configured
    ? `${botInstructions || "No Limix Bot bot-specific instructions remain."}\n\n${configured}`
    : botInstructions;
}

export async function syncCodexInstructions(
  key: string,
  nativeThreadId: string,
  instructions: string,
  volatile: string,
  resumed: boolean,
  request: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  mentionTurn = false,
): Promise<{ deliverVolatile: boolean; hadVolatile: boolean; commitVolatile: (() => void) | null }> {
  const directory = join(DATA_DIR, "codex-instructions");
  const path = join(directory, `${digest(JSON.stringify([key, nativeThreadId]))}.sha256`);
  const fingerprint = digest(instructions);
  const volatileFingerprint = digest(volatile);
  let previous: CodexInstructionReceipt | null;
  try {
    previous = parseReceipt(readFileSync(path, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    previous = null;
  }
  if (resumed && previous?.instructions !== fingerprint) {
    // Codex 0.153.4 keeps the old initial developer message until compaction, so an update is appended
    // only on change. inject_items flushes history before acknowledging; only then is the receipt written.
    try {
      await request("thread/inject_items", {
        threadId: nativeThreadId,
        items: [{
          type: "message",
          role: "developer",
          content: [{
            type: "input_text",
            text: "The following replaces the previous developer instruction block supplied by Limix Bot, including its native configured rules and bot-specific instructions. Other Codex instructions and permissions still apply.\n\n"
              + (instructions || "No Limix Bot bot-specific instructions remain."),
          }],
        }],
      });
    } catch (error) {
      if (error instanceof Error && /method not found|unknown method/i.test(error.message)) {
        throw new Error(`This Codex version cannot update bot instructions in a resumed session. Update Codex and retry: ${error.message}`, { cause: error });
      }
      throw error;
    }
  }
  const deliverVolatile = !resumed || previous?.volatile !== volatileFingerprint || mentionTurn;
  const hadVolatile = typeof previous?.volatile === "string" && previous.volatile !== digest("");
  if (!resumed || previous?.instructions !== fingerprint) {
    // The volatile digest stays pending until the provider accepts the turn, so a rejected one redelivers.
    mkdirSync(directory, { recursive: true });
    writeFileAtomic(path, JSON.stringify({ instructions: fingerprint }), { mode: 0o600 });
  }
  const commitVolatile = previous?.instructions === fingerprint && previous?.volatile === volatileFingerprint
    ? null
    : () => {
        mkdirSync(directory, { recursive: true });
        writeFileAtomic(path, JSON.stringify({ instructions: fingerprint, volatile: volatileFingerprint }), { mode: 0o600 });
      };
  return { deliverVolatile, hadVolatile, commitVolatile };
}
