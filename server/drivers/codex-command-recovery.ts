// Narrow, bounded recovery for actual command failures. Never changes status,
// retries commands, expands permissions, or includes untrusted stderr in advice.
export type CommandFailureKind = "shell-syntax" | "node-parse" | "browser-harness" | "search-exit-status";

export function commandFailureKind(item: { type?: unknown; status?: unknown; exitCode?: unknown; aggregatedOutput?: unknown; command?: unknown }): CommandFailureKind | undefined {
  if (item.type !== "commandExecution" || item.status === "declined" ||
      typeof item.exitCode !== "number" || item.exitCode === 0 || typeof item.aggregatedOutput !== "string") return;
  const output = item.aggregatedOutput.slice(-16_384).replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
  // These are host-language and harness errors, not a failing product assertion.
  if (/ParserError:|Cannot find drive\. A drive with the name '[^'\r\n]*[|()\[\]\\][^'\r\n]*'|does not contain a method named 'op_Addition'|Missing an argument for parameter|Missing closing ['"\)\]]/i.test(output)) return "shell-syntax";
  if (/SyntaxError: (?:Invalid or unexpected token|Unexpected token|Unexpected end of input)/i.test(output) && /(?:node:|Node\.js|\[stdin\]|evalmachine\.<anonymous>)/i.test(output)) return "node-parse";
  if (/(?:ReferenceError: (?:document|window|indexedDB|THKIT|IC) is not defined|TypeError: document\.createElement is not a function)/i.test(output) &&
      /(?:evalmachine\.<anonymous>|node:vm|runInNewContext|\[stdin\])/i.test(output)) return "browser-harness";
  // PowerShell -Command can propagate rg's normal 1 (no matches), even after
  // a successful conditional check. This is only a diagnostic candidate;
  // the combined command may also have failed for another reason.
  if (item.exitCode === 1 && typeof item.command === "string" &&
      /(?:^|[\s;])(?:rg|rg\.exe)\s/i.test(item.command) &&
      /\bSelect-Object\s+-First\s+\d+/i.test(item.command) &&
      /\$LASTEXITCODE\s+-gt\s+1\b/i.test(item.command) &&
      !/(?:rg:|regex parse error|access (?:is )?denied|not recognized|not found|cannot find|Exception:|Error:|AssertionError:)/i.test(output))
    return "search-exit-status";
}

const advice: Record<CommandFailureKind, string> = {
  "search-exit-status": "The combined PowerShell command returned 1 after an rg search; this may mean no matches rather than an execution failure. Do not assume success or rerun preceding steps. Separate the read-only search from all edits/builds/tests. Capture $LASTEXITCODE immediately after rg (before filtering output); 0 means matches, 1 means no matches, and any other code is a real failure. In a standalone PowerShell search, report the result explicitly and exit 0 only for the verified 0/1 cases; propagate other codes unchanged. Do not suppress stderr or use a blanket exit 0. Prefer structured search if available.",
  "shell-syntax": "Use one native PowerShell invocation, not nested quoted commands. Read with -LiteralPath, pass explicit -Pattern or -SimpleMatch, and parenthesize every range before concatenating arrays: @(800) + (834..837). Break inspection into separate bounded calls; no automatic replay of edits.",
  "node-parse": "Stop putting complex JavaScript or JSON inside shell quoting. Use the native file editing tool to create a temporary .js or .mjs file within the authorized workspace, run node --check on that file, then run node with the file path. Do not re-run a partial write; check its effects first.",
  "browser-harness": "Stop adding ad-hoc stubs one global at a time to a Node vm. Inspect the project's existing test runner and run its real browser/Electron harness or configured DOM and IndexedDB test environment. Distinguish harness errors from product failures; verify through the user's entry point. If no authorized harness is available, report the limitation.",
};

// Deduplicate completion events; advise on an ambiguous search once immediately,
// on other repeated kinds after two failures, at most three advisories per turn.
export class CommandRecovery {
  private seen = new Set<string>();
  private counts = new Map<CommandFailureKind, number>();
  private advised = new Set<CommandFailureKind>();
  observe(item: { id?: unknown; type?: unknown; status?: unknown; exitCode?: unknown; aggregatedOutput?: unknown; command?: unknown }): string | undefined {
    if (typeof item.id !== "string" || this.seen.has(item.id) || this.seen.size >= 256 || this.advised.size >= 3) return;
    const kind = commandFailureKind(item);
    if (!kind) return;
    this.seen.add(item.id);
    const count = (this.counts.get(kind) ?? 0) + 1;
    this.counts.set(kind, count);
    if (count < (kind === "search-exit-status" ? 1 : 2) || this.advised.has(kind)) return;
    this.advised.add(kind);
    return "[Limix runtime diagnostic; not a new user request or permission change] " +
      (kind === "search-exit-status" ? "Possible search exit-status mismatch. " : "Repeated " + kind + " failures detected. ") + advice[kind] + " Keep the original task and permissions. Preserve failed tool results and only claim verified success.";
  }
}
