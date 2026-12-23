/** A personal owner's goal, distinct from a scheduled run's output or long-term memory. */
export type ResponsibilityStatus = "active" | "waiting" | "parked" | "verified" | "cancelled";
export interface ResponsibilityStep {
  id: string;
  label: string;
  evidence?: { note: string; at: number; by: "owner" };
}
export interface Responsibility {
  id: string;
  botId: string;
  goal: string;
  scope: string;
  sourceThreadId?: string;
  routineId?: string;
  status: ResponsibilityStatus;
  steps: ResponsibilityStep[];
  revision: number;
  createdAt: number;
  updatedAt: number;
}
export interface ResponsibilityRoutine {
  id: string;
  name: string;
  enabled: boolean;
  scheduleType: string;
  nextRunAt: number | null;
  checkedAt?: number;
  lastRun?: { id: string; status: string; at: number; report?: "quiet" | "pending" | "posted" };
}
export interface ResponsibilityView {
  records: Responsibility[];
  routines: ResponsibilityRoutine[];
  suggestions: string[];
}
