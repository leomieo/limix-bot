import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { GroupGoalRunCardData } from "../../shared/group-goal-run";
import type { Message } from "@/state/store";
import { GoalRunCard } from "./GoalRunCard";

function message(status: GroupGoalRunCardData["status"], detail?: string): Message {
  return {
    id: "goal-run-card",
    role: "bot",
    kind: "goal.run",
    at: 1,
    goalRun: {
      runId: "run-1",
      goal: "Write and polish the launch announcement",
      status,
      coordinatorBotId: "bot-1",
      coordinatorName: "Sprout",
      turnCount: status === "working" ? 2 : 5,
      maxTurns: 12,
      detail,
      startedAt: 1,
    },
  };
}

describe("GoalRunCard", () => {
  it("shows live goal progress without expanding into a run log", () => {
    const markup = renderToStaticMarkup(createElement(GoalRunCard, {
      message: message("working", "Luna is reviewing the second draft."),
    }));

    expect(markup).toContain("Write and polish the launch announcement");
    expect(markup).toContain("Working");
    expect(markup).toContain("Luna is reviewing the second draft.");
    expect(markup).toContain("Sprout coordinating · Turn 3 of 12");
    expect(markup).toContain('aria-label="Goal run: Working"');
  });

  it.each([
    ["completed", "Completed"],
    ["needs-input", "Needs your input"],
    ["blocked", "Blocked"],
    ["limit-reached", "Turn limit reached"],
    ["stopped", "Stopped"],
    ["failed", "Failed"],
  ] as const)("renders the %s terminal status", (status, label) => {
    const markup = renderToStaticMarkup(createElement(GoalRunCard, { message: message(status) }));
    expect(markup).toContain(label);
    expect(markup).toContain("Sprout coordinating · 5 turns");
  });

  it("shows a one-on-one run as the bot's own work, with Stop only while it works", () => {
    const working = renderToStaticMarkup(createElement(GoalRunCard, { message: message("working"), solo: true, onStop: () => {} }));
    expect(working).toContain("Sprout · Turn 3 of 12");
    expect(working).not.toContain("coordinating");
    expect(working).toContain(">Stop</button>");
    const done = renderToStaticMarkup(createElement(GoalRunCard, { message: message("completed"), solo: true, onStop: () => {} }));
    expect(done).toContain("Sprout · 5 turns");
    expect(done).not.toContain("<button");
    expect(renderToStaticMarkup(createElement(GoalRunCard, { message: message("working") }))).not.toContain("<button");
  });

  it("shows task counts, owner and dependencies in the existing goal card", () => {
    const planned = message("working");
    planned.goalRun!.plan = { revision: 2, items: [
      { id: "t1", title: "Write draft", status: "completed", ownerBotId: "a", ownerName: "Writer", dependsOn: [], evidence: "Draft saved" },
      { id: "t2", title: "Review draft", status: "in_progress", ownerBotId: "b", ownerName: "Reviewer", dependsOn: ["t1"] },
      { id: "t3", title: "Deliver", status: "pending", ownerBotId: "a", ownerName: "Writer", dependsOn: ["t2"] },
    ] };
    const markup = renderToStaticMarkup(createElement(GoalRunCard, { message: planned }));
    expect(markup).toContain("Project plan");
    expect(markup).toContain("1 completed");
    expect(markup).toContain("1 in progress");
    expect(markup).toContain("1 pending");
    expect(markup).toContain("Reviewer");
    expect(markup).toContain("Depends on");
    expect(markup).toContain("Draft saved");
    expect(markup).toContain("Agent-reported");
    expect(markup).toContain('data-plan-status="completed"');
    const stopped = { ...planned, goalRun: { ...planned.goalRun!, status: "stopped" as const } };
    expect(renderToStaticMarkup(createElement(GoalRunCard, { message: stopped }))).toContain("In progress when stopped");
  });

  it("keeps an incomplete payload readable", () => {
    const legacy: Message = {
      id: "goal-run-fallback",
      role: "bot",
      kind: "goal.run",
      at: 1,
      text: "The channel goal is complete.",
    };
    expect(renderToStaticMarkup(createElement(GoalRunCard, { message: legacy })))
      .toContain("The channel goal is complete.");
  });
});
