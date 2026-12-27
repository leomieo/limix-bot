import { describe, expect, it } from "vitest";
import { goalPlanPrompt, MAX_GOAL_PLAN_ITEMS, resumeGoalPlan, validateGoalPlan } from "./goal-plan.ts";

const roster = [{ id: "lead-id", name: "Lead" }, { id: "worker-id", name: "Worker" }, { id: "hidden-id", name: "Hidden", hidden: true }];
const task = (id: string, changes: Record<string, unknown> = {}) => ({
  id, title: "Task " + id, owner: "lead-id", status: "pending", dependsOn: [], ...changes,
});

describe("durable goal checklist", () => {
  it("normalizes owner names to exact unique identities and records only safe descriptions", () => {
    const secret = "sk-abcdef1234567890abcdef";
    const result = validateGoalPlan([
      task("t1", { status: "completed", title: "Check " + secret, evidence: "Verified " + secret }),
      task("t2", { owner: "Worker", status: "in_progress", dependsOn: ["t1"] }),
      task("t3", { dependsOn: ["t2"] }),
    ], roster);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);
    expect(result.plan).toMatchObject({ revision: 1, items: [
      { id: "t1", ownerBotId: "lead-id", status: "completed" },
      { id: "t2", ownerBotId: "worker-id", ownerName: "Worker", status: "in_progress" },
      { id: "t3", status: "pending" },
    ] });
    expect(JSON.stringify(result.plan)).not.toContain(secret);
    expect(goalPlanPrompt(result.plan)).not.toContain(secret);
    const echoed = validateGoalPlan(JSON.parse(goalPlanPrompt(result.plan)), roster, result.plan);
    expect(echoed).toEqual(result);
  });

  it.each([
    null,
    [],
    Array.from({ length: MAX_GOAL_PLAN_ITEMS + 1 }, (_, i) => task("t" + i)),
    [task("t1"), task("t1")],
    [task("t1", { owner: "hidden-id" })],
    [task("t1", { owner: "not-in-room" })],
    [task("t1", { owner: "Wor" })],
    [task("t1", { status: "complete" })],
    [task("t1", { status: "completed" })],
    [task("t1", { status: "in_progress" }), task("t2", { status: "in_progress" })],
    [task("t1", { dependsOn: ["t1"] })],
    [task("t1", { dependsOn: ["t2"] })],
    [task("t1", { dependsOn: ["t2"] }), task("t2", { dependsOn: ["t1"] })],
    [task("t1"), task("t2", { status: "in_progress", dependsOn: ["t1"] })],
    [task("t1"), task("t2", { status: "completed", evidence: "done", dependsOn: ["t1"] })],
    [task("sk-abcdef1234567890")],
  ].map(plan => ({ plan })))("refuses an invalid plan %#", ({ plan }) => {
    expect(validateGoalPlan(plan, roster).ok).toBe(false);
  });

  it("rejects ambiguous member names", () => {
    expect(validateGoalPlan([task("t1", { owner: "Worker" })], [...roster, { id: "other-id", name: "Worker" }]).ok).toBe(false);
  });

  it("preserves task ids and completed evidence, permitting an unfinished owner to change", () => {
    const done = task("t1", { status: "completed", evidence: "Artifact exists" });
    const base = validateGoalPlan([done, task("t2", { owner: "worker-id" })], roster);
    if (!base.ok) throw new Error(base.reason);
    expect(validateGoalPlan([task("t2")], roster, base.plan).ok).toBe(false);
    expect(validateGoalPlan([task("t1"), task("t2")], roster, base.plan).ok).toBe(false);
    expect(validateGoalPlan([{ ...done, evidence: "rewritten" }, task("t2")], roster, base.plan).ok).toBe(false);
    const change = validateGoalPlan([done, task("t2", { status: "in_progress" })], roster, base.plan);
    if (!change.ok) throw new Error(change.reason);
    expect(change.plan.revision).toBe(2);
    expect(change.plan.items[1]).toMatchObject({ ownerBotId: "lead-id", status: "in_progress" });
  });

  it("retains completed historical owners while requiring current owners for unfinished work", () => {
    const done = task("t1", { owner: "worker-id", status: "completed", evidence: "Artifact exists" });
    const base = validateGoalPlan([done, task("t2")], roster);
    if (!base.ok) throw new Error(base.reason);
    expect(validateGoalPlan([done, task("t2", { status: "in_progress" })], roster.filter(m => m.id !== "worker-id"), base.plan).ok).toBe(true);
  });

  it("on explicit resume resets an active item, not completed tasks or source history", () => {
    const result = validateGoalPlan([
      task("t1", { status: "completed", evidence: "File saved" }),
      task("t2", { status: "in_progress", dependsOn: ["t1"] }),
    ], roster);
    if (!result.ok) throw new Error(result.reason);
    const resumed = resumeGoalPlan(result.plan);
    expect(resumed.revision).toBe(2);
    expect(resumed.items.map(item => item.status)).toEqual(["completed", "pending"]);
    expect(result.plan.items[1]?.status).toBe("in_progress");
  });
});
