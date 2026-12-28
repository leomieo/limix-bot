import { useEffect, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { activeLocale } from "@/lib/i18n";
import { pluginButton, pluginError, pluginField, pluginText as text } from "@/lib/hybrid-plugin-ui";
import { api, useStore, type Bot } from "@/state/store";
import { inferPluginServiceIcon, pluginEnabled, type InstalledPlugin, type PluginLibrary } from "../../shared/plugin-hub";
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
      : <PluginAssignments key={bot ? "bot:" + bot.id : "team:" + team} scope={scope} members={bot ? undefined : bots} onOpenLibrary={onOpenLibrary} onSaving={setSaving} />}
  </section>;
}
function PluginAssignments({ scope, members, onOpenLibrary, onSaving }: { scope: Scope; members?: Bot[]; onOpenLibrary?: () => void; onSaving?: (saving: boolean) => void }) {
  const bot = scope.bot;
  const team = scope.team;
  const { state, dispatch } = useStore();
  const [library, setLibrary] = useState<PluginLibrary>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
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

  async function assign(id: string, sha256: string, enabled: boolean | null, member?: Bot) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    onSaving?.(true);
    setError("");
    try {
      setLibrary(await api<PluginLibrary>(endpoint, {
        method: "POST",
        body: JSON.stringify({ action: "assign", target: member || bot ? "bot" : "team", key: member?.id ?? bot?.id ?? team, id, sha256, enabled }),
      }));
    } catch (error) {
      setError(pluginError(error instanceof Error ? error.message : String(error)));
    } finally {
      inFlight.current = false;
      setSaving(false);
      onSaving?.(false);
    }
  }

  const installed = library?.installed ?? [];
  const enabled = (plugin: InstalledPlugin) => bot
    ? pluginEnabled(plugin, bot, installed)
    : plugin.teams.includes(team!);
  const teamMembers = !bot ? (members ?? []).filter(member => !member.hidden && (member.section?.trim() || "") === team?.trim()) : [];
  const memberOverride = (p: InstalledPlugin) => teamMembers.some(member => Object.hasOwn(p.bots, member.id));
  const shown = (p: InstalledPlugin) => enabled(p) || memberOverride(p);
  const attached = installed.filter(shown);
  const eligible = installed.filter(p => !shown(p));
  const search = query.trim().toLocaleLowerCase();
  const candidates = eligible.filter(p => !search || [p.name.vi, p.name.en, p.id, p.version].some(value => value.toLocaleLowerCase().includes(search)));
  const needsConsent = (p: InstalledPlugin) => Boolean(p.manifest?.source && !p.allowHostExecution);
  const groupHas = (p: InstalledPlugin) => Boolean(bot && p.teams.includes(bot.section ?? ""));
  const direct = (p: InstalledPlugin) => Boolean(bot && p.bots[bot.id] === true);
  const groupBlocked = (p: InstalledPlugin) => Boolean(bot && groupHas(p) && p.bots[bot.id] === false);
  const openLibrary = () => {
    onOpenLibrary?.();
    dispatch({type:"togglePlugins", open:true, surface:"library"});
  };
  function togglePicker() {
    setPickerOpen(value => !value);
    setQuery("");
  }
  function identity(plugin: InstalledPlugin) {
    return <>
      <PluginBadge iconImage={plugin.manifest?.iconImage} icon={plugin.id==="limix.rea-video" ? "rea-video" : plugin.id==="limix.rea" ? "rea" : plugin.manifest?.icon ?? inferPluginServiceIcon(plugin.id, plugin.name.en, plugin.name.vi, ...plugin.requiresMcp)} compact />
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-sm font-semibold">{plugin.name[lang]} <small className="font-normal text-ink-secondary">v{plugin.version}</small></h3>
        {needsConsent(plugin) && <p className="text-xs text-danger">{text("Cần duyệt quyền dùng Skill từ xa trong kho", "Remote Skill execution consent required in the library")}</p>}
      </div>
    </>;
  }
  return <section className="space-y-3" data-plugin-assignment-scope={bot ? "bot" : "team"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold">{text("Plugin đã gắn", "Attached plugins")} {library && <span className="font-normal tabular-nums text-ink-secondary">({attached.length})</span>}</h2>
      <button type="button" className={pluginButton + " flex items-center gap-1.5"} aria-expanded={pickerOpen}
        disabled={!library || saving} onClick={togglePicker}>{pickerOpen ? <X size={15} aria-hidden /> : <Plus size={15} aria-hidden />}{pickerOpen ? text("Đóng", "Close") : text("Gắn plugin", "Attach plugin")}</button>
    </div>
    <button type="button" className="text-xs text-ink-secondary hover:text-ink hover:underline" onClick={openLibrary}>{text("Mở Kho Plugins để cài đặt, duyệt và cập nhật", "Open Plugins library to install, review and update")}</button>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {!library && !error && <p role="status" className="text-sm text-ink-secondary">{text("Đang tải plugin.", "Loading plugins.")}</p>}
    {library && attached.length === 0 && <p className="rounded-lg bg-inset/50 p-3 text-sm text-ink-secondary">{bot ? text("Bot chưa được gắn plugin nào.", "This bot has no attached plugins.") : text("Nhóm chưa được gắn plugin nào.", "This group has no attached plugins.")}</p>}
    <div className="space-y-2" aria-label={text("Plugin đã gắn", "Attached plugins")}>
      {attached.map(plugin => <article key={plugin.sha256} className="rounded-lg border border-hairline/60 p-2.5" data-plugin-attached={plugin.sha256}>
        <div className="flex items-center gap-2.5">{identity(plugin)}</div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-ink-secondary">{bot
            ? direct(plugin) ? text("Gắn trực tiếp", "Attached directly") : text("Kế thừa từ nhóm", "Inherited from group")
            : enabled(plugin) ? text("Gắn cho cả nhóm", "Attached to the group") : text("Chỉ áp dụng lựa chọn riêng", "Individual overrides only")}</p>
          <div className="flex flex-wrap gap-1.5">
            {direct(plugin) && groupHas(plugin) && <button type="button" className={pluginButton} disabled={saving} onClick={() => void assign(plugin.id, plugin.sha256, null)}>{text("Theo nhóm", "Inherit from group")}</button>}
            {bot || enabled(plugin) ? <button type="button" className={pluginButton} disabled={saving} aria-label={text("Tắt", "Disable") + " " + plugin.name[lang] + " v" + plugin.version}
              onClick={() => void assign(plugin.id, plugin.sha256, false)}>{bot ? text("Tắt trên bot", "Disable for bot") : text("Gỡ khỏi nhóm", "Detach from group")}</button>
              : <button type="button" className={pluginButton} disabled={saving || needsConsent(plugin)}
                onClick={() => void assign(plugin.id, plugin.sha256, true)}>{text("Gắn cho cả nhóm", "Attach to the group")}</button>}
          </div>
        </div>
        {!bot && teamMembers.length > 0 && <details className="mt-2 rounded-md bg-inset/50 px-2.5 py-1.5" data-plugin-member-settings>
          <summary className="cursor-pointer text-xs font-medium">
            {text("Thiết lập từng bot", "Individual bot settings")}
            <span className="ml-2 font-normal text-ink-secondary tabular-nums">
              ({teamMembers.filter(member => pluginEnabled(plugin, member, installed)).length}/{teamMembers.length} {text("đang bật", "enabled")})
            </span>
          </summary>
          <div className="mt-1 divide-y divide-hairline/50">
            {teamMembers.map(member => {
              const choice = Object.hasOwn(plugin.bots, member.id) ? String(plugin.bots[member.id]) : "inherit";
              const active = pluginEnabled(plugin, member, installed);
              const other = installed.some(p => p.id === plugin.id && p.sha256 !== plugin.sha256 && pluginEnabled(p, member, installed));
              return <label key={member.id} className="flex items-center justify-between gap-2 py-1.5" data-plugin-member={member.id}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs">{member.name}</span>
                  <span className="block text-[11px] text-ink-secondary">{active ? text("Đang bật", "Enabled") : other ? text("Phiên bản khác đang bật", "Another version enabled") : text("Đang tắt", "Disabled")}</span>
                </span>
                <select className={pluginButton + " shrink-0"} aria-label={plugin.name[lang] + " v" + plugin.version + " – " + member.name}
                  value={choice} disabled={saving} onChange={event => {
                    const value = event.target.value;
                    if (value === "true" && needsConsent(plugin)) return;
                    if (value === "inherit" && enabled(plugin) && needsConsent(plugin)) return;
                    void assign(plugin.id, plugin.sha256, value === "inherit" ? null : value === "true", member);
                  }}>
                  <option value="inherit" disabled={enabled(plugin) && needsConsent(plugin)}>{text("Theo nhóm", "Inherit group")}</option>
                  <option value="true" disabled={needsConsent(plugin)}>{text("Bật riêng", "Enable")}</option>
                  <option value="false">{text("Tắt riêng", "Disable")}</option>
                </select>
              </label>;
            })}
          </div>
        </details>}
      </article>)}
    </div>
    {pickerOpen && library && <section className="space-y-2 rounded-lg border border-hairline p-3" aria-label={text("Chọn plugin từ kho", "Select plugin from library")} data-plugin-picker>
      <div className="flex items-center gap-2">
        <Search size={16} className="shrink-0 text-ink-secondary" aria-hidden />
        <input value={query} onChange={event => setQuery(event.target.value)} className={pluginField} placeholder={text("Tìm plugin hoặc phiên bản", "Search plugin or version")} aria-label={text("Tìm plugin", "Search plugins")} />
      </div>
      {eligible.length === 0 && <p className="text-xs text-ink-secondary">{installed.length === 0
        ? text("Kho chưa có plugin đã duyệt. Hãy mở Kho Plugins để nhập hoặc cài đặt.", "No reviewed plugins in the library. Open Plugins to import or install.")
        : text("Tất cả plugin đã được gắn trong phạm vi này.", "All plugins are attached in this scope.")}</p>}
      {eligible.length > 0 && candidates.length === 0 && <p className="text-xs text-ink-secondary">{text("Không tìm thấy plugin phù hợp.", "No matching plugins.")}</p>}
      <div className="max-h-64 space-y-2 overflow-y-auto">
        {candidates.map(plugin => <article key={plugin.sha256} className="rounded-lg bg-inset/50 p-2.5" data-plugin-candidate={plugin.sha256}>
          <div className="flex items-center gap-2.5">{identity(plugin)}</div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-secondary">{groupBlocked(plugin)
              ? text("Đã tắt riêng trên bot", "Disabled for this bot")
              : attached.some(p => p.id === plugin.id) ? text("Phiên bản khác đang gắn", "Another version is attached")
              : text("Chưa gắn", "Not attached")}</p>
            <div className="flex flex-wrap gap-1.5">
              {groupBlocked(plugin) && <button type="button" className={pluginButton} disabled={saving || needsConsent(plugin) || attached.some(p => p.id === plugin.id && direct(p))}
                onClick={() => void assign(plugin.id, plugin.sha256, null)}>{text("Theo nhóm", "Inherit from group")}</button>}
              <button type="button" className={pluginButton} disabled={saving || needsConsent(plugin)} aria-label={text("Gắn", "Attach") + " " + plugin.name[lang] + " v" + plugin.version}
                onClick={() => void assign(plugin.id, plugin.sha256, true)}>{attached.some(p => p.id === plugin.id) ? text("Chọn phiên bản", "Select version") : text("Gắn", "Attach")}</button>
            </div>
          </div>
        </article>)}
      </div>
      <p className="text-xs text-ink-secondary">{text("Chỉ gắn plugin đã được duyệt. Việc gắn không tự cấp thêm quyền hoặc cài công cụ.", "Only reviewed plugins can be attached. Attaching does not grant additional permissions or install tools.")}</p>
    </section>}
  </section>;
}
