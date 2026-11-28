import { useState } from "react";
import type { InstalledPlugin, PendingPlugin } from "../../shared/plugin-hub";
import { pluginButton, pluginText as l } from "@/lib/hybrid-plugin-ui";

type Revision = InstalledPlugin | PendingPlugin;
function ConsentField({ row, value, change, busy }: { row: Revision; value: boolean; change: (v: boolean) => void; busy: boolean }) {
  const source = row.manifest?.source;
  if (!source) return null;
  return <fieldset className="space-y-1 rounded-lg border border-hairline px-3 py-2 text-sm">
    <legend>{l("Thực thi trên máy của bot", "Execution on the bot's host")}</legend>
    <p className="break-all">{source.server} · {source.uri} · {source.revision}</p>
    <p className="break-all">SHA-256 · {row.sha256}</p>
    <label className="flex items-start gap-2"><input type="checkbox" checked={value} disabled={busy} onChange={event => change(event.target.checked)}/>
      <span>{l("Cho phép các bot được gắn phiên bản này nạp chỉ dẫn của kỹ năng. Chỉ dẫn có thể yêu cầu bot chạy lệnh hoặc dùng công cụ trên máy, theo quyền hiện có của từng bot.",
        "Allow bots assigned this revision to load its skill instructions. They can prompt a bot to run commands or use tools on its host, subject to that bot's existing permissions.")}</span>
    </label>
  </fieldset>;
}

export function PluginApproval({ pending, busy, approve }: { pending: PendingPlugin; busy: boolean; approve: (allow: boolean) => Promise<boolean> }) {
  const [allow, setAllow] = useState(false);
  return <div className="space-y-1">
    <ConsentField row={pending} value={allow} change={setAllow} busy={busy}/>
    <button type="button" className={pluginButton} disabled={busy} onClick={() => void approve(Boolean(pending.manifest.source && allow))}>
      {l("Duyệt phiên bản này", "Approve this version")}
    </button>
  </div>;
}

export function PluginExecutionConsent({ plugin, busy, save }: { plugin: InstalledPlugin; busy: boolean; save: (enabled: boolean) => Promise<boolean> }) {
  const [edited, setEdited] = useState<boolean | null>(null);
  if (!plugin.manifest?.source) return null;
  const saved = plugin.allowHostExecution === true;
  const value = edited ?? saved;
  return <div className="space-y-1">
    <ConsentField row={plugin} value={value} change={setEdited} busy={busy}/>
    <button type="button" className={pluginButton} disabled={busy || value === saved} onClick={async () => { if (await save(value)) setEdited(null); }}>
      {l("Lưu quyền thực thi cho phiên bản này", "Save execution consent for this revision")}
    </button>
  </div>;
}
