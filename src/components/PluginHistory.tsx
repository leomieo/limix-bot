import { activeLocale } from "@/lib/i18n";
import { pluginText as l } from "@/lib/hybrid-plugin-ui";
import type { PluginHistoryEntry } from "../../shared/plugin-hub";

export function PluginHistory({ history }: { history: PluginHistoryEntry[] }) {
  if (!history.length) return null;
  const labels: Record<PluginHistoryEntry["action"], string> = {
    "cli-success": l("Đã chạy CLI", "CLI completed"), "cli-failure": l("CLI thất bại", "CLI failed"),
    import: l("Chờ duyệt", "Pending review"), install: l("Đã cài", "Installed"), approve: l("Đã duyệt", "Approved"),
    reject: l("Từ chối", "Rejected"), remove: l("Đã gỡ", "Removed"), invalidate: l("Thu hồi nội dung đã đổi", "Changed content revoked"),
    assign: l("Đổi gán", "Assignment changed"), "assign-pins": l("Gắn từ Bot Mẫu", "Assigned from BotSpec"),
    "attach-evaluation": l("Gắn kết quả đánh giá", "Attached evaluation"),
    "set-host-execution": l("Đổi quyền thực thi trên máy", "Host execution consent changed"),
  };
  return <details className="rounded-lg border border-hairline p-3 text-sm">
    <summary>{l("Lịch sử quản lý plugin", "Plugin management history")}</summary>
    <ol className="max-h-80 space-y-2 overflow-y-auto pt-2">{history.toReversed().map((item, index) => <li key={index} className="break-all">
      <time dateTime={item.at}>{new Date(item.at).toLocaleString(activeLocale())}</time> · {labels[item.action]} · {item.id} · {item.sha256.slice(0,12)}
      {item.target && <> · {item.target}</>}
      {item.enabled !== undefined && <> · {item.enabled === null ? l("Theo nhóm","Inherit") : item.enabled ? l("Bật","Enabled") : l("Tắt","Disabled")}</>}
      {" · "}{item.actor === "owner" ? l("Chủ sở hữu","Owner") : item.actor}
    </li>)}</ol>
  </details>;
}
