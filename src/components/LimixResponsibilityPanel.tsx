import { useCallback, useEffect, useRef, useState } from "react";
import { ClipboardList, Clock, Plus, RefreshCw } from "lucide-react";
import { api, ApiError, useStore } from "@/state/store";
import { activeLocale, intlLocale } from "@/lib/i18n";
import { randomUuid } from "@/lib/random-uuid";
import { listenLiveFrames } from "@/lib/live-events";
import type { Responsibility, ResponsibilityRoutine, ResponsibilityView } from "../../shared/limix-responsibilities";

const copy = {
  vi: {
    title: "Trách nhiệm của trợ lý", sub: "Mục tiêu dài hạn, tiêu chí xác minh và các lịch đã có của bot chính. Lưu trách nhiệm không tự cấp quyền hành động.",
    add: "Thêm trách nhiệm", refresh: "Làm mới", goal: "Mục tiêu", scope: "Phạm vi và giới hạn quyền", criteria: "Tiêu chí xác minh (mỗi dòng một mục)",
    routine: "Gắn lịch hiện có (không bắt buộc)", none: "Chưa gắn lịch", save: "Lưu", cancel: "Hủy", discard: "Đóng trách nhiệm", resume: "Mở lại mục theo dõi",
    parked: "Tạm lưu", track: "Đang theo dõi", waiting: "Đang chờ", verified: "Đã xác minh bởi anh/chị", cancelled: "Đã đóng",
    paused: "Dừng lịch tương lai", unpause: "Tiếp tục lịch", pause: "Lịch đã dừng", on: "Lịch đang bật", verify: "Xác minh", reopen: "Mở lại tiêu chí", evidence: "Bằng chứng hoặc xác nhận của chủ tài khoản",
    noGoals: "Chưa có trách nhiệm lưu riêng.", schedules: "Lịch bot chính đã có", noSchedules: "Chưa có lịch riêng. Giao yêu cầu theo dõi trong chat hoặc tạo trong Tự động hóa.",
    source: "Mở tự động hóa", next: "Lần chạy kế", last: "Lần chạy gần nhất", check: "Lần kiểm tra", missing: "Lịch liên kết không còn", resultNote: "Một lần chạy xong không nghĩa là mục tiêu đã xác minh.",
    history: "Kết quả lần chạy", edit: "Sửa mục tiêu", reviseWarning: "Đổi mục tiêu/tiêu chí sẽ bỏ xác nhận cũ.", link: "Liên kết lịch", fetchError: "Không đọc được trách nhiệm", loading: "Đang tải…",
    pauseNote: "Để tạm lưu hoặc đóng trách nhiệm, hãy dừng các lần chạy tương lai của lịch đã liên kết. Lượt đang chạy quản lý tại Tự động hóa.",
    suggestions: "Gợi ý từ Memory Dream", consider: "Xem xét", suggestionNote: "Chỉ là gợi ý; chưa tạo trách nhiệm, lịch hay cấp quyền.",
  },
  en: {
    title: "Assistant responsibilities", sub: "Long-term goals, verified criteria and the main bot's existing automations. Tracking does not grant permission to act.",
    add: "Add responsibility", refresh: "Refresh", goal: "Goal", scope: "Scope and permission limits", criteria: "Verification criteria (one per line)",
    routine: "Link existing automation (optional)", none: "No linked automation", save: "Save", cancel: "Cancel", discard: "Close responsibility", resume: "Resume tracking",
    parked: "Parked", track: "Tracking", waiting: "Waiting", verified: "Owner verified", cancelled: "Closed",
    paused: "Pause future runs", unpause: "Resume automation", pause: "Paused", on: "Enabled", verify: "Verify", reopen: "Reopen criterion", evidence: "Evidence or owner's confirmation",
    noGoals: "No separately tracked responsibilities yet.", schedules: "Main bot's existing automations", noSchedules: "No separate automation. Ask in chat to monitor or create one in Automations.",
    source: "Open automation", next: "Next run", last: "Last run", check: "Last checked", missing: "Linked automation is no longer available", resultNote: "A successful run is not verification of the goal.",
    history: "Run result", edit: "Edit goal", reviseWarning: "Revising the goal/criteria clears old confirmations.", link: "Link automation", fetchError: "Could not load responsibilities", loading: "Loading…",
    pauseNote: "Pause future runs of a linked automation before parking or closing. Manage any active run in Automations.",
    suggestions: "Memory Dream suggestions", consider: "Review", suggestionNote: "Suggestions only; no responsibility, schedule or permission has been created.",
  },
};
type Words = typeof copy.en;
function time(at?: number | null) { return at == null ? "—" : new Date(at).toLocaleString(intlLocale(), { dateStyle: "short", timeStyle: "short" }); }
function stateText(record: Responsibility, w: Words) {
  return ({ active: w.track, waiting: w.waiting, parked: w.parked, verified: w.verified, cancelled: w.cancelled })[record.status];
}
function runText(status: string, vi: boolean) {
  if (!vi) return status;
  return ({ queued: "Đang chờ chạy", running: "Đang chạy", waiting: "Chờ phản hồi", completed: "Đã chạy xong", cancelled: "Đã hủy", missed: "Bỏ lỡ", failed: "Lỗi" } as Record<string, string>)[status] ?? status;
}
const field = "w-full rounded-md border border-hairline/50 bg-inset px-2 py-1.5 text-[12px] text-ink";
const btn = "rounded border border-hairline/50 px-2 py-1 text-[11px] text-ink hover:bg-raised disabled:opacity-50";

export function LimixResponsibilityPanel({ botId, threadId }: { botId: string; threadId: string }) {
  const vi = activeLocale().startsWith("vi"), w = copy[vi ? "vi" : "en"];
  const { dispatch } = useStore();
  const [data, setData] = useState<ResponsibilityView | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<{ id: string; editing?: Responsibility; goal: string; scope: string; criteria: string; routineId: string } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [link, setLink] = useState<Record<string, string>>({});
  const alive = useRef(true);
  const generation = useRef(0);
  const endpoint = "/api/bots/" + encodeURIComponent(botId) + "/responsibilities";
  const load = useCallback(async (background = false) => {
    const current = ++generation.current;
    try {
      const result = await api<ResponsibilityView>(endpoint, { background, timeoutMs: 10000 });
      if (!alive.current || current !== generation.current) return;
      if (!Array.isArray(result.records) || !Array.isArray(result.routines) || !Array.isArray(result.suggestions)) throw new Error("Invalid responsibility response");
      setData(result); setUnavailable(false); setError("");
    } catch (e) {
      if (!alive.current || current !== generation.current) return;
      if (e instanceof ApiError && [403, 404].includes(e.status)) { setUnavailable(true); setData(null); return; }
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [endpoint]);
  useEffect(() => {
    alive.current = true; setData(null); setUnavailable(false); setError(""); setForm(null); setNotes({}); setLink({});
    void load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = listenLiveFrames({ onMissedFrames: () => void load(true), onFrame: frame => {
      if (frame.kind !== "routine" && frame.kind !== "routine.run" && frame.kind !== "routine.deleted") return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(true), 500);
    } });
    return () => { alive.current = false; generation.current++; close(); if (timer) clearTimeout(timer); };
  }, [load]);
  const mutate = async (path: string, method: string, body: unknown) => {
    setBusy(true); setError("");
    try { await api(path, { method, body: JSON.stringify(body), timeoutMs: 10000 }); if (alive.current) await load(); return true; }
    catch (e) { if (alive.current) { setError(e instanceof Error ? e.message : String(e)); } return false; }
    finally { if (alive.current) setBusy(false); }
  };
  const patch = (row: Responsibility, body: Record<string, unknown>) => mutate(endpoint + "/" + encodeURIComponent(row.id), "PATCH", { ...body, revision: row.revision });
  const showRoutine = (id: string) => dispatch({ type: "showRoutines", view: "list", botId, routineId: id });
  const renderRoutine = (r: ResponsibilityRoutine) => (
    <div key={r.id} className="rounded-md border border-hairline/30 p-2 space-y-1">
      <div className="flex items-center justify-between gap-1"><span className="truncate font-medium text-ink text-[12px]">{r.name}</span><span className="text-[10px] text-ink-secondary">{r.enabled ? w.on : w.pause}</span></div>
      <div className="text-[11px] text-ink-secondary">{w.next}: {time(r.nextRunAt)} · {w.last}: {r.lastRun ? runText(r.lastRun.status, vi) + " · " + time(r.lastRun.at) : "—"}</div>
      {r.checkedAt !== undefined && <div className="text-[11px] text-ink-secondary">{w.check}: {time(r.checkedAt)}</div>}
      <div className="flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={() => showRoutine(r.id)}>{w.source}</button>
        {(r.enabled || r.scheduleType !== "once") && <button type="button" className={btn} disabled={busy} onClick={() => void mutate("/api/routines/" + encodeURIComponent(r.id), "PATCH", { enabled: !r.enabled })}>{r.enabled ? w.paused : w.unpause}</button>}
      </div>
    </div>
  );
  if (unavailable) return null;
  return <section data-limix-responsibilities className="border-b border-hairline/40 px-4 pb-3 pt-3 space-y-2">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex gap-1.5 items-center font-semibold text-[13px] text-ink"><ClipboardList size={15} />{w.title}</h3>
      <div className="flex gap-1"><button className={btn} type="button" disabled={busy} aria-label={w.refresh} title={w.refresh} onClick={() => void load()}><RefreshCw size={12} /></button><button type="button" disabled={busy || !data} className={btn} onClick={() => setForm({ id: randomUuid(), goal: "", scope: "", criteria: "", routineId: "" })}><Plus size={11} className="inline" /> {w.add}</button></div>
    </div>
    <p className="text-[11px] text-ink-secondary">{w.sub}</p>
    {error && <p role="alert" className="rounded bg-danger/10 p-2 text-[11px] text-danger">{w.fetchError}: {error}</p>}
    {!data && !error && <p className="text-[11px] text-ink-secondary">{w.loading}</p>}
    {form && <form className="space-y-2 rounded-md border border-hairline/60 p-2" onSubmit={e => {
      e.preventDefault();
      const criteria = form.criteria.split("\n").map(s => s.trim()).filter(Boolean);
      const payload = { goal: form.goal, scope: form.scope, criteria };
      void (form.editing ? patch(form.editing, { action: "revise", ...payload }) : mutate(endpoint, "POST", { ...payload, id: form.id, sourceThreadId: threadId, ...(form.routineId ? { routineId: form.routineId } : {}) })).then(ok => { if (ok) setForm(null); });
    }}>
      <label className="block text-[11px] text-ink-secondary">{w.goal}<input required maxLength={300} className={field} value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })} /></label>
      <label className="block text-[11px] text-ink-secondary">{w.scope}<textarea required maxLength={1000} className={field} rows={2} value={form.scope} onChange={e => setForm({ ...form, scope: e.target.value })} /></label>
      <label className="block text-[11px] text-ink-secondary">{w.criteria}<textarea required maxLength={3600} className={field} rows={3} value={form.criteria} onChange={e => setForm({ ...form, criteria: e.target.value })} /></label>
      {!form.editing && <label className="block text-[11px] text-ink-secondary">{w.routine}<select className={field} value={form.routineId} onChange={e => setForm({ ...form, routineId: e.target.value })}><option value="">{w.none}</option>{data?.routines.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
      {form.editing && <p className="text-[11px] text-warning">{w.reviseWarning}</p>}
      <div className="flex gap-1"><button type="submit" disabled={busy} className={btn}>{w.save}</button><button type="button" className={btn} disabled={busy} onClick={() => setForm(null)}>{w.cancel}</button></div>
    </form>}
    {data && data.suggestions.some(idea => !data.records.some(row => row.goal === idea)) && <div className="space-y-1 rounded-md border border-hairline/40 p-2"><h4 className="text-[12px] font-medium text-ink">{w.suggestions}</h4><p className="text-[11px] text-ink-secondary">{w.suggestionNote}</p>{data.suggestions.filter(idea => !data.records.some(row => row.goal === idea)).map(idea => <div key={idea} className="flex gap-1.5 items-start"><p className="flex-1 break-words text-[12px]">{idea}</p><button type="button" className={btn} disabled={busy} onClick={() => setForm({ id: randomUuid(), goal: idea, scope: "", criteria: "", routineId: "" })}>{w.consider}</button></div>)}</div>}
    {data && !data.records.length && <p className="text-[12px] text-ink-secondary">{w.noGoals}</p>}
    {data?.records.map(row => {
      const routine = data.routines.find(r => r.id === row.routineId);
      return <article key={row.id} className="space-y-2 rounded-md border border-hairline/50 p-2" data-responsibility={row.id}>
        <div className="flex justify-between gap-1"><strong className="break-words text-[13px] text-ink">{row.goal}</strong><span className="shrink-0 text-[10px] text-ink-secondary">{stateText(row, w)}</span></div>
        <p className="whitespace-pre-wrap break-words text-[11px] text-ink-secondary">{row.scope}</p>
        <div className="space-y-1">{row.steps.map(step => {
          const key = row.id + ":" + step.id;
          return <div key={step.id} className="rounded bg-inset px-2 py-1 text-[12px]">
            <div className="flex items-start gap-1"><span aria-hidden>{step.evidence ? "✓" : "○"}</span><span className="flex-1 break-words">{step.label}</span></div>
            {step.evidence ? <div className="text-[11px] text-ink-secondary break-words">{step.evidence.note} · {time(step.evidence.at)} {row.status !== "cancelled" && <button className={btn} type="button" disabled={busy} onClick={() => void patch(row, { action: "reopen", stepId: step.id })}>{w.reopen}</button>}</div> : row.status !== "cancelled" && row.status !== "parked" && <div className="flex gap-1 mt-1"><input aria-label={w.evidence + ": " + step.label} placeholder={w.evidence} maxLength={1000} className={field} value={notes[key] ?? ""} onChange={e => setNotes(n => ({ ...n, [key]: e.target.value }))} /><button className={btn} type="button" disabled={busy || !(notes[key] ?? "").trim()} onClick={() => void patch(row, { action: "verify", stepId: step.id, note: notes[key] }).then(ok => { if (ok) setNotes(n => ({ ...n, [key]: "" })); })}>{w.verify}</button></div>}
          </div>;
        })}</div>
        {row.status !== "cancelled" && <div className="flex flex-wrap gap-1">
          <button type="button" className={btn} disabled={busy} onClick={() => setForm({ id: row.id, editing: row, goal: row.goal, scope: row.scope, criteria: row.steps.map(s => s.label).join("\n"), routineId: row.routineId ?? "" })}>{w.edit}</button>
          {row.status !== "verified" && <><button className={btn} type="button" disabled={busy} onClick={() => void patch(row, { action: "state", status: row.status === "parked" ? "active" : "parked" })}>{row.status === "parked" ? w.resume : w.parked}</button><button className={btn} type="button" disabled={busy} onClick={() => void patch(row, { action: "state", status: row.status === "waiting" ? "active" : "waiting" })}>{row.status === "waiting" ? w.resume : w.waiting}</button></>}
          <button className={btn} type="button" disabled={busy} onClick={() => void patch(row, { action: "state", status: "cancelled" })}>{w.discard}</button>
        </div>}
        {row.status !== "cancelled" && <div className="flex gap-1"><select aria-label={w.routine} className={field} value={link[row.id] ?? row.routineId ?? ""} onChange={e => setLink(v => ({ ...v, [row.id]: e.target.value }))}><option value="">{w.none}</option>{data.routines.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select><button type="button" className={btn} disabled={busy || (link[row.id] ?? row.routineId ?? "") === (row.routineId ?? "")} onClick={() => void patch(row, { action: "link", routineId: link[row.id] || null }).then(ok => { if (ok) setLink(v => { const { [row.id]: _old, ...rest } = v; return rest; }); })}>{w.link}</button></div>}
        {routine ? <>{renderRoutine(routine)}<p className="text-[10px] text-ink-secondary">{w.resultNote} {w.pauseNote}</p></> : row.routineId ? <p className="text-[11px] text-warning">{w.missing}</p> : null}
      </article>;
    })}
    {data && <div className="space-y-1"><h4 className="flex gap-1 items-center font-medium text-[12px] text-ink"><Clock size={12} />{w.schedules}</h4>{data.routines.filter(r => !data.records.some(x => x.routineId === r.id && x.status !== "cancelled")).map(renderRoutine)}{!data.routines.length && <p className="text-[11px] text-ink-secondary">{w.noSchedules}</p>}</div>}
  </section>;
}
