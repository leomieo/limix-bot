import { expect, it, vi } from "vitest";
import { industryBotSettings } from "../shared/industry-templates.ts";
import { assertToolScopeSupported, TOOL_SCOPE_SUPPORT } from "../shared/tool-scope-support.ts";
import { allowsTool } from "../shared/tool-scope.ts";
import { operatorIndustryScope } from "./industry-care.ts";

vi.mock("./limix-skill-store.ts", () => ({
  bundledPicks: (id: string) => new Set(id === "care" ? ["industry-customer-care"] : []),
}));

it.each(Object.keys(TOOL_SCOPE_SUPPORT))("accepts the care template and its reminder on %s", engine => {
  const scope = operatorIndustryScope("care", industryBotSettings().toolScope, engine);
  expect(assertToolScopeSupported(engine, scope)).toEqual(scope);
  const trigger = { kind: "mcp", server: "agents", name: "trigger" } as const;
  expect(allowsTool(scope, trigger, { action: "create" })).toBe(true);
  expect(allowsTool(scope, trigger, { action: "delete" })).toBe(false);
});

it("preserves custom restrictions and other bots", () => {
  const original = industryBotSettings().toolScope;
  for (const scope of [undefined, { allow: [] }, { ...original, deny: ["native:*"] }]) {
    expect(operatorIndustryScope("care", scope, "codex")).toBe(scope);
  }
  expect(operatorIndustryScope("other", original, "codex")).toBe(original);
});
