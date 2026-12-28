import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommandRecovery, commandFailureKind } from "./codex-command-recovery.ts";

const fail = (id: string, aggregatedOutput: string) => ({ id, type: "commandExecution", status: "failed", exitCode: 1, aggregatedOutput });
const shell = "InvalidOperation: Method invocation failed because [System.Object[]] does not contain a method named 'op_Addition'.";
const node = "SyntaxError: Invalid or unexpected token\n at node:internal/vm:123\nNode.js v26";
const dom = "ReferenceError: indexedDB is not defined\n at evalmachine.<anonymous>:81:13\n at Script.runInContext (node:vm:150:12)";

describe("command recovery from actual Windows regression signatures", () => {
  it.each([[shell, "shell-syntax"], ["Cannot find drive. A drive with the name 'why|cur[1]' does not exist.", "shell-syntax"], [node, "node-parse"], [dom, "browser-harness"],
    ["TypeError: document.createElement is not a function\n at evalmachine.<anonymous>:22:1", "browser-harness"],
    ["ReferenceError: THKIT is not defined\n at node:vm:150:12", "browser-harness"]])("classifies %s", (output, expected) => expect(commandFailureKind(fail("one",output))).toBe(expected));
  it("preserves genuine product assertion, unrelated, successful, and declined tool results", () => {
    for (const item of [fail("1","AssertionError: expected 2 to be 3"), fail("2","HTTP 401 Unauthorized"), fail("missing-drive","Cannot find drive. A drive with the name 'F' does not exist."), {...fail("3", shell), exitCode:0}, {...fail("4",shell), status:"declined"}, {...fail("5",shell),type:"mcpToolCall"}]) {
      expect(commandFailureKind(item)).toBeUndefined();
    }
  });
  it("advises immediately for a possible search exit-status mismatch without reclassifying errors or echoing the command", () => {
    const command = "pwsh -Command 'Get-Content fixture.txt; rg -n missing fixture.txt | Select-Object -First 4; if ($LASTEXITCODE -gt 1) { throw $LASTEXITCODE }'";
    const item = { ...fail("search", "read completed"), command };
    expect(commandFailureKind(item)).toBe("search-exit-status");
    const r = new CommandRecovery();
    const hint = r.observe(item);
    expect(hint).toContain("may mean no matches");
    expect(hint).toContain("propagate other codes unchanged");
    expect(hint).not.toContain("fixture.txt");
    expect(r.observe({ ...item, id: "another" })).toBeUndefined();
    for (const other of [
      { ...item, exitCode: 0 }, { ...item, exitCode: 2 },
      { ...item, status: "declined" }, { ...item, command: "npm test" },
      { ...item, aggregatedOutput: "rg: missing.txt: IO error" },
      { ...item, aggregatedOutput: "AssertionError: expected 0" }
    ]) expect(commandFailureKind(other)).toBeUndefined();
  });
  it("sends fixed advice after repeated failures without copying stderr or replaying commands", () => {
    const r = new CommandRecovery();
    expect(r.observe(fail("1", shell))).toBeUndefined();
    expect(r.observe(fail("1", shell))).toBeUndefined();
    const first = r.observe(fail("2", shell + " private-data"));
    expect(first).toContain("@(800) + (834..837)");
    expect(first).not.toContain("private-data");
    expect(r.observe(fail("3", shell))).toBeUndefined();
    expect(r.observe(fail("4", dom))).toBeUndefined();
    expect(r.observe(fail("5", dom))).toContain("existing test runner");
    expect(r.observe(fail("6", node))).toBeUndefined();
    expect(r.observe(fail("7", node))).toContain("node --check");
    expect(r.observe(fail("8", node))).toBeUndefined();
    expect(new CommandRecovery().observe(fail("1", shell))).toBeUndefined();
  });
});

const nativeSearchAvailable = process.platform === "win32" &&
  spawnSync("pwsh.exe", ["-NoProfile", "-Command", "exit 0"]).status === 0 &&
  spawnSync("rg.exe", ["--version"]).status === 0;

it.skipIf(!nativeSearchAvailable)("reproduces the PowerShell no-match false failure and preserves real rg failures", () => {
  const cwd = mkdtempSync(join(tmpdir(), "limix-search-status-"));
  const run = (script: string) => spawnSync("pwsh.exe", ["-NoProfile", "-Command", script], { cwd, encoding: "utf8" });
  try {
    writeFileSync(join(cwd, "fixture.txt"), "alpha\n", "utf8");
    const old = run("$ErrorActionPreference='Stop'; Get-Content -LiteralPath fixture.txt; rg -n -F -- 'missing' fixture.txt | Select-Object -First 4; if ($LASTEXITCODE -gt 1) { throw $LASTEXITCODE }");
    expect(old.status).toBe(1);
    expect(old.stdout).toContain("alpha");
    expect(old.stderr).toBe("");
    const fixed = (pattern: string, file = "fixture.txt") =>
      run(`$hits = @(rg -n -F -- '${pattern}' '${file}'); $rc = $LASTEXITCODE; if ($rc -notin 0,1) { exit $rc }; $hits | Select-Object -First 20; if ($rc -eq 1) { Write-Output 'No matches' }; exit 0`);
    expect(fixed("missing")).toMatchObject({ status: 0, stdout: expect.stringContaining("No matches") });
    expect(fixed("alpha")).toMatchObject({ status: 0, stdout: expect.stringContaining("1:alpha") });
    const missing = fixed("alpha", "absent.txt");
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain("absent.txt");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
