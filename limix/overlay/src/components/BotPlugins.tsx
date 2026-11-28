import { useEffect, useState } from "react";
import { activeLocale, t } from "@/lib/i18n";
import { pluginButton, pluginError, pluginText as text } from "@/lib/hybrid-plugin-ui";
import { api, useStore, type Bot } from "@/state/store";
import { inferPluginServiceIcon, pluginEnabled, type PluginLibrary } from "../../shared/plugin-hub";
import { PluginBadge } from "./PluginBadge";

const endpoint = "/api/limix/plugins";

export function BotPlugins({ bot }: { bot: Bot }) {
  const { state, dispatch } = useStore();
  const [library, setLibrary] = useState<PluginLibrary>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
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
    setSaving(true);
    setError("");
    try {
      setLibrary(await api<PluginLibrary>(endpoint, {
        method: "POST",
        body: JSON.stringify({ action: "assign", target: "bot", key: bot.id, id, sha256, enabled }),
      }));
    } catch (error) {
      setError(pluginError(error instanceof Error ? error.message : String(error)));
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-3">
    <button type="button" className={pluginButton} onClick={() => dispatch({type:"togglePlugins", open:true, surface:"library"})}>{t("plugins.openLibrary")}</button>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {!library && !error && <p role="status" className="text-sm text-ink-secondary">{text("Đang tải plugin…", "Loading plugins…")}</p>}
    {library?.installed.length === 0 && <p className="text-sm text-ink-secondary">{text("Chưa có plugin sẵn sàng để gắn.", "No plugins are ready to attach.")}</p>}
    {library?.installed.map(plugin => {
      const inherited = !Object.hasOwn(plugin.bots, bot.id);
      const value = inherited ? "inherit" : String(plugin.bots[bot.id]);
      const enabled = pluginEnabled(plugin, bot, library.installed);
      const needsConsent = plugin.manifest?.source && !plugin.allowHostExecution;
      return <article key={plugin.sha256} className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline p-3">
        <PluginBadge icon={plugin.manifest?.icon ?? inferPluginServiceIcon(plugin.id, plugin.name.en, plugin.name.vi, ...plugin.requiresMcp)} compact />
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-sm font-semibold">{plugin.name[lang]} <small className="text-ink-secondary">v{plugin.version}</small></h3>
          <p className="text-xs text-ink-secondary">{needsConsent
            ? text("Cần duyệt quyền dùng Skill từ xa trong kho", "Remote Skill execution consent required in the library")
            : enabled ? text("Đang gắn", "Attached") : text("Chưa gắn", "Detached")}</p>
        </div>
        <select className={pluginButton} value={value} disabled={saving} aria-label={plugin.name[lang] + " v" + plugin.version}
          onChange={event => void assign(plugin.id, plugin.sha256, event.target.value === "inherit" ? null : event.target.value === "true")}>
          <option value="inherit">{text("Theo nhóm", "Inherit from team")}</option>
          <option value="true" disabled={Boolean(needsConsent)}>{text("Gắn plugin", "Attach plugin")}</option>
          <option value="false">{text("Tắt trên bot", "Disable for this bot")}</option>
        </select>
      </article>;
    })}
  </section>;
}
