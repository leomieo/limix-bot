import type { GoalPlan, GoalPlanItem, GoalPlanStatus } from "../shared/group-goal-run.ts";
import { redactSecretsInText } from "../shared/redact.ts";

/** Goal plans are a bounded coordinator-authored receipt, not a second execution engine. */
export const MAX_GOAL_PLAN_ITEMS = 12;
const ITEM_ID = /^[A-Za-z][A-Za-z0-9_-]{0,23}$/;
const MAX_TITLE = 160;
const MAX_EVIDENCE = 240;

type Member = { id: string; name: string; hidden?: boolean };
type Validated = { ok: true; plan: GoalPlan } | { ok: false; reason: string };

function bounded(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s+/g, " ");
  if (!text || text.length > limit) return null;
  return redactSecretsInText(text);
}

function sameItems(a: GoalPlanItem[], b: GoalPlanItem[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Only the goal coordinator's own settled control envelope reaches this validator.
 * Member identities come from the actual roster, never free-form model names. */
export function validateGoalPlan(raw: unknown, members: readonly Member[], previous?: GoalPlan): Validated {
  const fail = (reason: string): Validated => ({ ok: false, reason });
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_GOAL_PLAN_ITEMS) return fail("Use 1–12 plan items.");
  const old = new Map(previous?.items.map(item => [item.id, item]));
  const byId = new Map<string, GoalPlanItem>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return fail("Each plan item must be an object.");
    const { id, title: rawTitle, status: rawStatus, owner, dependsOn, evidence: rawEvidence } = entry as Record<string, unknown>;
    if (typeof id !== "string" || !ITEM_ID.test(id) || redactSecretsInText(id) !== id || byId.has(id)) return fail("Use unique, stable short plan ids.");
    const title = bounded(rawTitle, MAX_TITLE);
    if (!title) return fail("Provide a short task title (max 160 characters).");
    if (rawStatus !== "pending" && rawStatus !== "in_progress" && rawStatus !== "completed") return fail("Invalid task status.");
    const status: GoalPlanStatus = rawStatus;
    if (typeof owner !== "string") return fail("Each task needs an exact active member id.");
    const previousItem = old.get(id);
    const active = members.filter(m => !m.hidden);
    const names = active.filter(m => m.name.toLocaleLowerCase() === owner.trim().toLocaleLowerCase());
    const member = active.find(m => m.id === owner) ?? (names.length === 1 ? names[0] : undefined);
    // A finished item remains historical even when its worker later leaves the room; only its exact old id is accepted.
    const historical = previousItem?.status === "completed" && previousItem.ownerBotId === owner ? previousItem : undefined;
    const ownerBotId = member?.id ?? historical?.ownerBotId;
    const ownerName = historical?.ownerName ?? (member ? redactSecretsInText(member.name).slice(0, 100) : undefined);
    if (!ownerBotId || ownerName === undefined) return fail("Each unfinished task needs an exact active member id.");
    if (!Array.isArray(dependsOn) || dependsOn.length > MAX_GOAL_PLAN_ITEMS
      || !dependsOn.every((dep): dep is string => typeof dep === "string" && ITEM_ID.test(dep))
      || new Set(dependsOn).size !== dependsOn.length || dependsOn.includes(id)) return fail("Use valid, distinct dependency ids.");
    const evidence = rawEvidence === undefined ? undefined : bounded(rawEvidence, MAX_EVIDENCE);
    if (rawEvidence !== undefined && !evidence) return fail("Use short result evidence (max 240 characters).");
    if (status === "completed" && !evidence) return fail("Include a concrete result before marking a task completed.");
    const item: GoalPlanItem = { id, title, status, ownerBotId, ownerName, dependsOn, ...(evidence ? { evidence } : {}) };
    if (previousItem?.status === "completed" && (
      status !== "completed" || title !== previousItem.title || ownerBotId !== previousItem.ownerBotId
      || JSON.stringify(dependsOn) !== JSON.stringify(previousItem.dependsOn)
      || evidence !== previousItem.evidence
    )) return fail("Keep completed tasks unchanged; append a correction task if needed.");
    byId.set(id, item);
  }
  if ([...old.keys()].some(id => !byId.has(id))) return fail("Keep existing task ids in each update.");
  const items = [...byId.values()];
  if (items.filter(item => item.status === "in_progress").length > 1) return fail("Only one task can be active in this sequential goal run.");
  const visited = new Set<string>(), checking = new Set<string>();
  function acyclic(id: string): boolean {
    if (visited.has(id)) return true;
    const item = byId.get(id);
    if (!item || checking.has(id)) return false;
    checking.add(id);
    for (const dep of item.dependsOn) if (!acyclic(dep)) return false;
    checking.delete(id);
    visited.add(id);
    return true;
  }
  if (!items.every(item => acyclic(item.id))) return fail("Dependencies must reference existing tasks without cycles.");
  if (items.some(item => item.status !== "pending" && item.dependsOn.some(dep => byId.get(dep)?.status !== "completed"))) {
    return fail("Complete a task's dependencies before starting or completing it.");
  }
  const revision = previous ? (sameItems(items, previous.items) ? previous.revision : previous.revision + 1) : 1;
  return { ok: true, plan: { revision, items } };
}

/** Model-facing representation stays bounded and never contains server-only names or revision fields. */
export function goalPlanPrompt(plan: GoalPlan): string {
  return JSON.stringify(plan.items.map(item => ({
    id: item.id, title: item.title, status: item.status, owner: item.ownerBotId,
    dependsOn: item.dependsOn, ...(item.evidence ? { evidence: item.evidence } : {}),
  })));
}

/** An explicit rerun of the same unfinished goal can resume its checklist, never its previous active turn. */
export function resumeGoalPlan(plan: GoalPlan): GoalPlan {
  if (!plan.items.some(item => item.status === "in_progress")) return plan;
  return { revision: plan.revision + 1, items: plan.items.map(item => item.status === "in_progress" ? { ...item, status: "pending" } : item) };
}
