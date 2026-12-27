import { routineLineText } from "@/lib/activity-text";
import { lx } from "@/lib/limix-text";
import {
  CheckCircle2,
  CircleAlert,
  Circle,
  Hand,
  Loader2,
  Square,
  XCircle,
} from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useStore, type Message } from "@/state/store";
import type { GoalPlan, GroupGoalRunCardData } from "../../shared/group-goal-run";
import type { LocaleKey } from "@/locales";

const DETAIL_LIMIT = 280;

const COPY = {
  working: { label: "routines.goal.working", tone: "text-accent", border: "border-accent/30" },
  completed: { label: "routines.goal.completed", tone: "text-success", border: "border-success/30" },
  "needs-input": { label: "routines.goal.needs-input", tone: "text-warning", border: "border-warning/35" },
  blocked: { label: "routines.goal.blocked", tone: "text-warning", border: "border-warning/35" },
  "limit-reached": { label: "routines.goal.limit-reached", tone: "text-warning", border: "border-warning/35" },
  paused: { label: "routines.goal.paused", tone: "text-warning", border: "border-warning/35" },
  stopped: { label: "routines.goal.stopped", tone: "text-ink-secondary", border: "border-hairline/45" },
  failed: { label: "routines.goal.failed", tone: "text-danger", border: "border-danger/35" },
} satisfies Record<
  GroupGoalRunCardData["status"],
  { label: LocaleKey; tone: string; border: string }
>;

function compact(value: string | undefined, limit: number): string {
  const clean = value?.replace(/\s+/g, " ").trim() ?? "";
  return clean.length > limit ? `${clean.slice(0, limit - 1).trimEnd()}…` : clean;
}

function StatusIcon({ status }: { status: GroupGoalRunCardData["status"] }) {
  const className = "size-4 shrink-0";
  switch (status) {
    case "working":
      return <Loader2 aria-hidden="true" className={cn(className, "animate-spin text-accent")} />;
    case "completed":
      return <CheckCircle2 aria-hidden="true" className={cn(className, "text-success")} />;
    case "needs-input":
      return <Hand aria-hidden="true" className={cn(className, "text-warning")} />;
    case "blocked":
    case "limit-reached":
    case "paused":
      return <CircleAlert aria-hidden="true" className={cn(className, "text-warning")} />;
    case "stopped":
      return <Square aria-hidden="true" className={cn(className, "text-ink-secondary")} />;
    case "failed":
      return <XCircle aria-hidden="true" className={cn(className, "text-danger")} />;
  }
}

/** Readable on narrow phones, with the project receipt's own counts rather than invented progress. */
function ProjectPlan({ plan, working }: { plan: GoalPlan; working: boolean }) {
  const done = plan.items.filter(item => item.status === "completed").length;
  const active = plan.items.filter(item => item.status === "in_progress").length;
  const pending = plan.items.length - done - active;
  const titles = new Map(plan.items.map(item => [item.id, item.title]));
  return (
    <div className="mt-2.5 border-t border-hairline/50 pt-2.5" data-goal-plan>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h4 className="text-xs font-semibold text-ink">{lx("Kế hoạch dự án", "Project plan")}</h4>
        <span className="text-[11px] text-ink-tertiary">{lx("Bot báo cáo", "Agent-reported")}</span>
      </div>
      <div aria-live="polite" className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px]">
        <span className="text-success">{done} {lx("hoàn thành", "completed")}</span>
        <span className="text-accent">{active} {lx("đang làm", "in progress")}</span>
        <span className="text-ink-secondary">{pending} {lx("chờ", "pending")}</span>
      </div>
      <div aria-hidden="true" className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-inset">
        <div className="h-full rounded-full bg-success" style={{ width: `${plan.items.length ? Math.round(done / plan.items.length * 100) : 0}%` }} />
      </div>
      <ul className="mt-2 space-y-2">
        {plan.items.map(item => {
          const iconClass = "mt-0.5 size-3.5 shrink-0";
          const label = item.status === "completed" ? lx("Hoàn thành", "Completed") : item.status === "in_progress"
            ? (working ? lx("Đang làm", "In progress") : lx("Đang làm khi dừng", "In progress when stopped"))
            : lx("Chờ", "Pending");
          const dependencies = item.dependsOn.map(id => titles.get(id) ?? id);
          return (
            <li key={item.id} className="flex min-w-0 items-start gap-2" data-plan-status={item.status}>
              {item.status === "completed" ? <CheckCircle2 aria-hidden="true" className={cn(iconClass, "text-success")} />
                : item.status === "in_progress" && working ? <Loader2 aria-hidden="true" className={cn(iconClass, "animate-spin text-accent")} />
                  : <Circle aria-hidden="true" className={cn(iconClass, "text-ink-tertiary")} />}
              <div className="min-w-0 flex-1 break-words text-[12px] leading-relaxed">
                <div className="text-ink">{item.title}</div>
                <div className="text-[11px] text-ink-secondary">{label} · {item.ownerName}</div>
                {dependencies.length > 0 && <div className="text-[11px] text-ink-tertiary">{lx("Phụ thuộc", "Depends on")}: {dependencies.join(", ")}</div>}
                {item.evidence && <div className="text-[11px] text-ink-secondary">{lx("Kết quả", "Result")}: {item.evidence}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** `solo` is a one-on-one chat's run, where the bot works alone; `onStop` ends a working run from the card. */
export function GoalRunCard({ message, solo = false, onStop }: { message: Message; solo?: boolean; onStop?: () => void }) {
  const run = message.goalRun;
  if (!run) {
    const fallback = compact(message.text, DETAIL_LIMIT);
    return fallback ? (
      <div className="w-fit max-w-[min(var(--chat-bubble-max),var(--chat-card-pct))] rounded-2xl bg-card px-4 py-2.5 text-[14px] leading-relaxed text-ink">
        {fallback}
      </div>
    ) : null;
  }

  const copy = COPY[run.status];
  const goal = compact(run.goal, 180);
  const detail = compact(routineLineText(run.detailCode, run.detail ?? "", run.detailParams), DETAIL_LIMIT);
  const turns = run.status === "working"
    ? t("routines.goal.turnOf", { turn: Math.min(run.turnCount + 1, run.maxTurns), max: run.maxTurns })
    : run.turnCount === 1 ? t("routines.goal.turnsOne") : t("routines.goal.turnsMany", { count: run.turnCount });

  return (
    <section
      aria-label={t("routines.goal.runLabel", { status: t(copy.label) })}
      className={cn("w-full max-w-[680px] rounded-2xl border bg-card px-3.5 py-3 shadow-sm", copy.border)}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-inset">
          <StatusIcon status={run.status} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="truncate text-[14px] font-semibold text-ink">{goal || t("routines.goal.groupGoal")}</h3>
            <span aria-live="polite" className={cn("text-[12px] font-medium", copy.tone)}>
              {t(copy.label)}
            </span>
          </div>
          {detail && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-secondary">{detail}</p>}
          <p className="mt-1 text-[12px] text-ink-tertiary">
            {solo ? `${run.coordinatorName} · ${turns}` : t("routines.goal.coordinating", { name: run.coordinatorName, turns })}
          </p>
          {run.plan && Array.isArray(run.plan.items) && run.plan.items.length > 0 && <ProjectPlan plan={run.plan} working={run.status === "working"} />}
        </div>
        {onStop && run.status === "working" && (
          <button
            type="button"
            onClick={onStop}
            className="shrink-0 rounded-lg border border-hairline/50 px-2.5 py-1 text-[12px] font-medium text-ink-secondary hover:bg-raised hover:text-ink"
          >
            {t("chat.stop")}
          </button>
        )}
      </div>
    </section>
  );
}

export function GoalRunRow({ botId, threadId, message }: { botId: string; threadId?: string; message: Message }) {
  const { dispatch } = useStore();
  return (
    <div className="flex justify-start">
      <GoalRunCard message={message} solo onStop={() => dispatch({ type: "interrupt", botId, threadId })} />
    </div>
  );
}
