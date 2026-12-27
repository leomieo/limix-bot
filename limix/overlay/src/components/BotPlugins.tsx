import { useEffect, useRef, useState } from "react";
import { activeLocale, t } from "@/lib/i18n";
import { pluginButton, pluginError, pluginText as text } from "@/lib/hybrid-plugin-ui";
import { api, useStore, type Bot } from "@/state/store";
import { inferPluginServiceIcon, pluginEnabled, type PluginLibrary } from "../../shared/plugin-hub";
import { PluginBadge } from "./PluginBadge";

const endpoint = "/api/limix/plugins";

type Scope = { bot: Bot; team?: never } | { team: string; bot?: never };
export function BotPlugins({ bot }: { bot: Bot }) {
  return <PluginAssignments scope={{ bot }} />;
}
export function TeamPlugins({ team, bots, onOpenLibrary }: { team: string; bots: Bot[]; onOpenLibrary: () => void }) {
  const [selected, setSelected] = useState("");
  const [saving, setSaving] = useState(false);
  const bot = bots.find(candidate => candidate.id === selected);
  const scope = bot ? { bot } : { team };
  return <section className="space-y-3">
    <p className="text-sm text-ink-secondary">{text("Gắn cho nhóm áp dụng cả bot mới. Bot có lựa chọn riêng sẽ giữ lựa chọn đó.", "Group assignments apply to future bots too. Individual overrides are preserved.")}</p>
    <label className="block text-sm">{text("Phạm vi áp dụng plugin", "Plugin assignment scope")}
      <select className={pluginButton + " mt-1 w-full"} value={bot?.id ?? ""} disabled={saving} onChange={event => setSelected(event.target.value)}>
        <option value="">{text("Tất cả bot theo nhóm", "All bots in the group")}</option>
        {bots.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
      </select>
    </label>
    {!team && !bot ? <p className="text-sm text-ink-secondary">{text("Nhóm chưa có tên; hãy chọn bot cụ thể.", "This group is unnamed; choose an individual bot.")}</p>
      : <PluginAssignments key={bot ? "bot:" + bot.id : "team:" + team} scope={scope} onOpenLibrary={onOpenLibrary} onSaving={setSaving} />}
  </section>;
}
function PluginAssignments({ scope, onOpenLibrary, onSaving }: { scope: Scope; onOpenLibrary?: () => void; onSaving?: (saving: boolean) => void }) {
  const bot = scope.bot;
  const team = scope.team;
  const { state, dispatch } = useStore();
  const [library, setLibrary] = useState<PluginLibrary>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const lang = activeLocale().startsWith("vi") ? "vi" : "en";

  useEffect(() => {
    if (state.pluginsOpen) return;
    const controller = new AbortController();
    api<PluginLibrary>(endpoint, { signal: controller.signal })
      .then(setLibrary)
      .catch((error: Error) => { if (!controller.signal.aborted) setError(pluginError(error.message)); });
    return () => controller.abort();
  }, [state.pluginsOpen]);

  async function assign(id: string, sha256: string, enabled: boolean | null) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    onSaving?.(true);
    setError("");
    try {
      setLibrary(await api<PluginLibrary>(endpoint, {
        method: "POST",
        body: JSON.stringify({ action: "assign", target: bot ? "bot" : "team", key: bot ? bot.id : team, id, sha256, enabled }),
      }));
    } catch (error) {
      setError(pluginError(error instanceof Error ? error.message : String(error)));
    } finally {
      inFlight.current = false;
      setSaving(false);
      onSaving?.(false);
    }
  }

  return <section className="space-y-3">
    <button type="button" className={pluginButton} onClick={() => { onOpenLibrary?.(); dispatch({type:"togglePlugins", open:true, surface:"library"}); }}>{t("plugins.openLibrary")}</button>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {!library && !error && <p role="status" className="text-sm text-ink-secondary">{text("Đang tải plugin…", "Loading plugins…")}</p>}
    {library?.installed.length === 0 && <p className="text-sm text-ink-secondary">{text("Chưa có plugin sẵn sàng để gắn.", "No plugins are ready to attach.")}</p>}
    {library?.installed.map(plugin => {
      const inherited = Boolean(bot && !Object.hasOwn(plugin.bots, bot.id));
      const value = bot ? inherited ? "inherit" : String(plugin.bots[bot.id]) : String(plugin.teams.includes(team!));
      const enabled = bot ? pluginEnabled(plugin, bot, library.installed) : plugin.teams.includes(team!);
      const needsConsent = plugin.manifest?.source && !plugin.allowHostExecution;
      return <article key={plugin.sha256} className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline p-3">
        <PluginBadge iconImage={plugin.manifest?.iconImage} icon={plugin.id==="limix.rea-video" ? "rea-video" : plugin.id==="limix.rea" ? "rea" : plugin.manifest?.icon ?? inferPluginServiceIcon(plugin.id, plugin.name.en, plugin.name.vi, ...plugin.requiresMcp)} compact />
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold">{plugin.name[lang]} <small className="text-ink-secondary">v{plugin.version}</small></h3>
          <p className="text-xs text-ink-secondary">{needsConsent
            ? text("Cần duyệt quyền dùng Skill từ xa trong kho", "Remote Skill execution consent required in the library")
            : enabled ? text("Đang gắn", "Attached") : text("Chưa gắn", "Detached")}</p>
        </div>
        <select className={pluginButton} value={value} disabled={saving} aria-label={plugin.name[lang] + " v" + plugin.version}
          onChange={event => void assign(plugin.id, plugin.sha256, event.target.value === "inherit" ? null : event.target.value === "true")}>
          {bot && <option value="inherit">{text("Theo nhóm", "Inherit from team")}</option>}
          <option value="true" disabled={Boolean(needsConsent)}>{text("Gắn plugin", "Attach plugin")}</option>
          <option value="false">{bot ? text("Tắt trên bot", "Disable for this bot") : text("Tắt trong nhóm", "Disable for this group")}</option>
        </select>
      </article>;
    })}
  </section>;
}
