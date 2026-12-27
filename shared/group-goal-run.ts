import type { ServerTextParams } from "./server-text.ts";
/** Durable progress receipt for one goal-driven channel run. */
export type GroupGoalRunStatus =
  | "working"
  | "completed"
  | "needs-input"
  | "blocked"
  | "limit-reached"
  /** The operator (or a guard) parked the run. */
  | "paused"
  | "stopped"
  | "failed";

/** A coordinator-reported task plan, persisted on its existing goal-run card. */
export type GoalPlanStatus = "pending" | "in_progress" | "completed";
export interface GoalPlanItem {
  id: string;
  title: string;
  status: GoalPlanStatus;
  ownerBotId: string;
  ownerName: string;
  dependsOn: string[];
  evidence?: string;
}
export interface GoalPlan {
  revision: number;
  items: GoalPlanItem[];
}

export interface GroupGoalRunCardData {
  runId: string;
  goal: string;
  status: GroupGoalRunStatus;
  coordinatorBotId: string;
  coordinatorName: string;
  turnCount: number;
  maxTurns: number;
  detail?: string;
  /** Fixed detail words, used only while they reconstruct the stored English. */
  detailCode?: string;
  detailParams?: ServerTextParams;
  startedAt: number;
  finishedAt?: number;
  plan?: GoalPlan;
  /** Explicit manual reruns may continue this unfinished plan. Scheduled goals never set this. */
  planCanResume?: true;
}
