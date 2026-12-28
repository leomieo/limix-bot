import { describe, expect, it } from "vitest";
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
