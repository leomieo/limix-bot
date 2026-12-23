import { useRef, useState } from "react";
import { useCallHandoff, dismissCallHandoff, callHandoffDraft } from "@/lib/call-handoff";
import { visibleMessages, type Bot } from "@/state/store";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { activeLocale } from "@/lib/i18n";

export function LocalCallHandoff({ bot }: { bot: Bot }) {
  const call = useCallHandoff();
  if (!call || call.botId !== bot.id || call.threadId !== bot.threadId) return null;
  const summary = callHandoffDraft(call, visibleMessages(bot));
  if (!summary.requests.length) return null;
  return <HandoffDraft key={call.id} id={call.id} summary={summary} />;
}

function HandoffDraft({ id, summary }: { id: string; summary: ReturnType<typeof callHandoffDraft> }) {
  const vi = activeLocale().startsWith("vi");
  const copy = vi ? {
    title: "Bàn giao sau cuộc gọi", done: "Đã làm (bước công cụ thành công)",
    tasks: "Cần làm / yêu cầu đã giao", pending: "Đang chờ xác minh kết quả",
    reported: "Bot đã trả lời (chưa xác minh kết quả công việc)", empty: "Chưa có dữ liệu",
    hint: "Bản nháp dựa trên tin đã nhận trong cuộc gọi này. Không tự tạo việc, không tự gửi.",
    close: "Đóng",
  } : {
    title: "Call handoff", done: "Done (successful tool steps only)",
    tasks: "To do / requests given", pending: "Awaiting a confirmed result",
    reported: "Bot replies (not independent proof of completion)", empty: "No data yet",
    hint: "Draft from messages accepted in this call. Nothing is sent or scheduled automatically.",
    close: "Close",
  };
  const section = (heading: string, lines: string[]) => heading + "\n" + (lines.length ? lines.map(s => "• " + s).join("\n") : copy.empty);
  const text = [
    section(copy.done, summary.done.map(r => r.label)),
    section(copy.tasks, summary.requests.map(r => r.text)),
    section(copy.pending, summary.pending.map(r => r.text)),
    section(copy.reported, summary.reported.map(r => r.text)),
  ].join("\n\n");
  const [edited, setEdited] = useState<string | null>(null);
  const dialog = useRef<HTMLElement>(null);
  useModalDialog(dialog, () => dismissCallHandoff(id));
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-app/95 p-4 backdrop-blur-sm">
      <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={copy.title} className="flex max-h-full w-full max-w-[600px] flex-col gap-3 rounded-xl border border-hairline bg-panel p-4 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">{copy.title}</h2>
          <button type="button" className="rounded-md bg-raised px-3 py-2 text-sm" onClick={() => dismissCallHandoff(id)}>{copy.close}</button>
        </div>
        <p className="text-xs text-ink-secondary">{copy.hint}</p>
        <textarea aria-label={copy.title} value={edited ?? text} onChange={e => setEdited(e.target.value)}
          className="min-h-[12rem] w-full flex-1 resize-none rounded-lg border border-hairline bg-app p-3 text-sm"
          rows={14} />
      </section>
    </div>
  );
}
