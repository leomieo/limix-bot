import { Blocks, Package, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, useStore } from "@/state/store";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { cn } from "@/lib/cn";
import { glassPopupFrameStyle } from "@/lib/glass-popup";
import { activeLocale, t } from "@/lib/i18n";
import { pluginText as line, pluginError, pluginField, downloadPluginManifest } from "@/lib/hybrid-plugin-ui";
import { HybridMcpSkills } from "./HybridMcpSkills";
import { PluginApproval, PluginExecutionConsent } from "./PluginExecutionConsent";
import { HurdleReview } from "./HurdleReview";
import { PluginHistory } from "./PluginHistory";
import { FactoryPluginPins } from "./FactoryPluginPins";
import { HybridPluginStudio } from "./HybridPluginStudio";
import { pluginContentKinds, pluginEnabled, type HybridPluginManifest, type InstalledPlugin, type PluginIndexEntry, type PluginLibrary as Library } from "../../shared/plugin-hub";

type View = Library & { bots: { id: string; name: string; section?: string }[]; teams: string[] };
const endpoint = "/api/limix/plugins";
const button = "rounded-lg bg-control px-3 py-1.5 text-sm text-ink disabled:opacity-50 hover:bg-raised-hover";

const errorMessages: Record<string, string> = {
  "forbidden: this session lacks the admin scope": "Chỉ quản trị viên mới có thể quản lý kho plugin.",
  "Could not sync the plugin catalog": "Chưa đồng bộ được kho plugin. Hãy kiểm tra kết nối và thử lại.",
  "Plugin download or integrity check failed": "Tải gói hoặc kiểm tra tính toàn vẹn thất bại. Hãy đồng bộ kho rồi thử lại.",
  "Refresh the catalog and review this version": "Hãy đồng bộ kho và xem lại phiên bản này.",
  "Review the installed version first": "Hãy mở lại kho để xem phiên bản đã cài.",
  "The saved plugin library could not be read": "Không đọc được dữ liệu kho plugin đã lưu.",
};
export const pluginLabel = () => line("Kho Plugin kết hợp", "Hybrid Plugin Architecture");

export function SidebarPluginButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const { state, dispatch } = useStore();
  const label = pluginLabel();
  const active = state.pluginsOpen && state.pluginsSurface === "library";
  return (
    <button type="button" data-sidebar-nav="plugins" aria-pressed={active} aria-label={label} title={label}
      className={cn("flex min-h-9 items-center gap-2 rounded-xl text-sm font-medium hover:bg-raised/50",
        iconOnly ? "size-9 shrink-0 justify-center" : "w-full px-3 py-1.5 text-left",
        active ? "bg-raised text-accent" : "text-ink")}
      onClick={() => dispatch({ type: "togglePlugins", open: true, surface: "library" })}>
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent-text">
        <Blocks size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
      {!iconOnly && <span>{label}</span>}
    </button>
  );
}

export function PluginLibraryDialog() {
  const { dispatch } = useStore();
  const dialog = useRef<HTMLDivElement>(null);
  const close = () => dispatch({ type: "togglePlugins", open: false });
  useModalDialog(dialog, close);
  return (
    <div className="glass-popup-frame" style={glassPopupFrameStyle()} onMouseDown={event => event.stopPropagation()}>
      <div aria-hidden="true" className="glass-scrim pointer-events-none absolute inset-0" />
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="plugin-library-title" tabIndex={-1}
        className="glass-surface glass-popup animate-pop-in relative flex max-w-[880px] flex-col overflow-hidden rounded-2xl text-ink">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline/50 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent-text">
              <Blocks size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h2 id="plugin-library-title" className="text-[20px] font-semibold">{pluginLabel()}</h2>
          </div>
          <button type="button" aria-label={t("common.close")} onClick={close} className="rounded-lg p-2 text-ink-secondary hover:bg-raised">
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4"><PluginLibrary /></div>
      </div>
    </div>
  );
}

type Surface = "catalog" | "review" | "mcp" | "studio";
type Row = { info: PluginIndexEntry; installed?: InstalledPlugin; catalog?: PluginIndexEntry };

function rowsOf(view: View): Row[] {
  const rows: Row[] = view.installed.map(installed => ({ info: installed, installed }));
  for (const catalog of view.catalog) {
    const versions = rows.filter(row => row.installed?.id === catalog.id && (!row.installed.manifest || row.installed.catalogSha256));
    const match = versions.find(row => (row.installed?.catalogSha256 ?? row.info.sha256) === catalog.sha256) ?? versions.at(-1);
    if (match) match.catalog = catalog;
    else rows.push({ info: catalog, catalog });
  }
  return rows;
}

const typeName = (kind: string) => ({ local: line("Cục bộ","Local"), "remote-mcp":"Remote MCP", hybrid:line("Kết hợp","Hybrid") })[kind] ?? kind;

function ManifestDetails({ manifest }: { manifest: HybridPluginManifest }) {
  const groupNames = { skills:line("Kỹ năng","Skills"), resources:line("Tài nguyên","Resources"), guardrails:line("Quy tắc","Guardrails"), frameworks:"Frameworks" };
  return <div className="space-y-2 break-words text-sm">
    <p>{line("Định danh","ID")} · {manifest.id} · {line("Giấy phép","License")} · {manifest.license}</p>
    {manifest.source && <p className="break-all">MCP · {manifest.source.server} · {manifest.source.uri} · {manifest.source.revision}</p>}
    {manifest.components.tools.length > 0 && <p>{line("Công cụ tham chiếu","Referenced tools")} · {manifest.components.tools.join(", ")}</p>}
    {manifest.components.mcpServers.length > 0 && <p>MCP · {manifest.components.mcpServers.join(", ")}</p>}
    {pluginContentKinds.map(kind => manifest.components[kind].length > 0 && <div key={kind}>
      <h4 className="font-medium">{groupNames[kind]}</h4>
      {manifest.components[kind].map(part => <details key={part.name} className="ml-2">
        <summary>{part.name} · {part.description}</summary>
        <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-control p-2">{part.content}</pre>
      </details>)}
    </div>)}
    <button type="button" className={button} onClick={() => downloadPluginManifest(manifest)}>{line("Xuất manifest JSON","Export manifest JSON")}</button>
  </div>;
}

export function PluginLibrary() {
  const [view, setView] = useState<View>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scope, setScope] = useState("");
  const [surface, setSurface] = useState<Surface>("catalog");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [origin, setOrigin] = useState("");
  const lang = activeLocale().startsWith("vi") ? "vi" : "en";
  useEffect(() => {
    const abort = new AbortController();
    setBusy(true);
    setError("");
    api<View>(endpoint, { signal: abort.signal }).then(setView).catch(e => {
      if (!abort.signal.aborted) setError(e.message);
    }).finally(() => { if (!abort.signal.aborted) setBusy(false); });
    return () => abort.abort();
  }, []);
  const inFlight = useRef(false);
  async function act(payload: Record<string, unknown>, url = endpoint) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try { setView(await api<View>(url, { method: "POST", body: JSON.stringify(payload) })); return true; }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; }
    finally { inFlight.current = false; setBusy(false); }
  }
  const rows = view ? rowsOf(view) : [];
  const term = query.trim().toLowerCase();
  const visible = rows.filter(({info, installed}) => {
    const manifest = installed?.manifest;
    return (!type || (manifest?.type ?? info.type ?? "local") === type)
      && (!origin || (manifest?.source ? "mcp" : manifest && !installed?.catalogSha256 ? "import" : "catalog") === origin)
      && [info.id, info.name.en, info.name.vi, info.description.vi, info.description.en, ...info.requiresMcp].some(value => value.toLowerCase().includes(term));
  });
  const team = scope.startsWith("team:");
  const key = scope.slice(scope.indexOf(":") + 1);
  const bot = view?.bots.find(b => b.id === key);
  const pending = view?.pending ?? [];
  const sections: [Surface,string][] = [
    ["catalog",line("Kho plugin","Catalog")],["review",line("Kiểm duyệt","Review") + (pending.length ? " (" + pending.length + ")" : "")],
    ["mcp",line("Máy chủ MCP","MCP servers")],["studio","Plugin Studio"]
  ];
  return <section className="space-y-4">
    <nav aria-label={line("Các mục của kho plugin","Plugin library sections")} className="flex flex-wrap gap-1 border-b border-hairline pb-2">
      {sections.map(([name,label]) => <button type="button" key={name} aria-pressed={surface === name} className={cn(button,surface === name && "bg-raised text-accent-text")} onClick={() => {setError(""); setSurface(name);}}>{label}</button>)}
    </nav>
    {error && <p role="alert" className="text-danger">{lang === "vi" ? errorMessages[error] ?? pluginError(error) : error}</p>}
    {busy && <p role="status">{line("Đang xử lý…", "Working…")}</p>}
    {surface === "studio" && <HybridPluginStudio bots={view?.bots ?? []} busy={busy} stage={async manifest => { if (await act({action:"import",manifest})) setSurface("review"); }} />}
    {surface === "mcp" && <HybridMcpSkills stage={async (server,skill) => {
      if (await act({ action:"stage",server,uri:skill.uri,revision:skill.revision }, endpoint + "/mcp")) setSurface("review");
    }} />}
    {surface === "review" && <>
      <PluginHistory history={view?.history ?? []}/>
      {view && !pending.length && <p className="text-sm">{line("Chưa có plugin chờ duyệt.","No plugins await review.")}</p>}
      {pending.map(p => <article key={p.sha256} className="space-y-2 border-b border-hairline pb-3">
        <h3 className="font-medium">{p.name[lang]} · v{p.version}</h3>
        <p className="break-words text-sm">{p.description[lang]}</p>
        <p className="break-all text-xs text-ink-secondary">SHA-256 · {p.sha256}</p>
        <details><summary>{line("Xem thành phần và xét duyệt","Inspect components and review")}</summary>
          <div className="mt-2 space-y-2">
            <ManifestDetails manifest={p.manifest}/>
            <HurdleReview pending={p} busy={busy} attach={report=>act({action:"attach-evaluation",id:p.id,sha256:p.sha256,report})}/>
            {p.warnings.map(warning => <p className="text-sm" key={warning}>{warning}</p>)}
            <p className="text-sm">{line("Sau khi duyệt, chọn bot hoặc nhóm trong kho để bật phiên bản này.","After approval, enable this version for a bot or team in the catalog.")}</p>
            <div className="flex gap-2">
              <PluginApproval key={p.sha256} pending={p} busy={busy} approve={allow=>act({action:"approve",id:p.id,sha256:p.sha256,allowHostExecution:allow})}/>
              <button type="button" className={button} disabled={busy} onClick={() => void act({action:"reject",id:p.id,sha256:p.sha256})}>{line("Từ chối","Reject")}</button>
            </div>
          </div>
        </details>
      </article>)}
    </>}
    {surface === "catalog" && <>
      {view && <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          [line("Plugin trong kho","Plugins"),new Set(rows.map(r => r.info.id)).size],
          [line("Phiên bản đã cài","Installed versions"),view.installed.length],
          [line("Đang bật cho bot","Enabled for bots"),view.installed.filter(p => view.bots.some(b => pluginEnabled(p,b,view.installed))).length],
          [line("Có bản cập nhật","Updates"),rows.filter(row => row.catalog && row.installed && row.catalog.sha256 !== (row.installed.catalogSha256 ?? row.installed.sha256)).length],
        ].map(([label,value]) => <div key={label} className="rounded-xl border border-hairline px-3 py-2"><dt className="text-xs text-ink-secondary">{label}</dt><dd className="text-lg font-medium">{value}</dd></div>)}
      </dl>}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-40 flex-1 items-center gap-2 rounded-lg border border-hairline bg-control px-2"><Search size={16} aria-hidden="true"/><input type="search" className={pluginField + " border-0 px-0"} aria-label={line("Tìm plugin","Search plugins")} placeholder={line("Tìm plugin…","Search plugins…")} value={query} onChange={e => setQuery(e.target.value)}/></label>
        <select aria-label={line("Loại plugin","Plugin type")} value={type} onChange={e => setType(e.target.value)} className={button}>
          <option value="">{line("Mọi loại","All types")}</option>{["local","remote-mcp","hybrid"].map(kind => <option value={kind} key={kind}>{typeName(kind)}</option>)}
        </select>
        <select aria-label={line("Nguồn plugin","Plugin source")} value={origin} onChange={e => setOrigin(e.target.value)} className={button}>
          <option value="">{line("Mọi nguồn","All sources")}</option><option value="catalog">{line("Kho Limix","Limix catalog")}</option><option value="import">{line("Manifest đã nhập","Imported manifest")}</option><option value="mcp">MCP</option>
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className={button} disabled={busy} onClick={() => void act({ action: "sync" })}>{line("Đồng bộ kho", "Sync catalog")}</button>
        {view && <select className={button} aria-label={line("Phạm vi áp dụng", "Applies to")} value={scope} onChange={e => setScope(e.target.value)}>
          <option value="">{line("Chọn bot hoặc nhóm", "Choose a bot or team")}</option>
          <optgroup label={line("Nhóm bot", "Teams")}>{view.teams.map(s => <option value={"team:" + s} key={s}>{s}</option>)}</optgroup>
          <optgroup label="Bot">{view.bots.map(b => <option value={"bot:" + b.id} key={b.id}>{b.name}</option>)}</optgroup>
        </select>}
      </div>
      {view && !team && bot && <FactoryPluginPins key={bot.id} bot={bot} installed={view.installed} busy={busy}
        apply={plugins => act({action:"assign-pins", botId:bot.id, plugins})} />}
      {view && !visible.length && <p>{rows.length ? line("Không có plugin phù hợp.","No matching plugins.") : line("Đồng bộ kho hoặc nhập manifest trong Plugin Studio.", "Sync the catalog or import a manifest in Plugin Studio.")}</p>}
      {visible.map(({info, installed:local, catalog:found}) => {
        const changed = found && local && found.sha256 !== (local.catalogSha256 ?? local.sha256);
        const awaiting = found && pending.some(row => row.catalogSha256 === found.sha256);
        const assignment = local && (team ? String(local.teams.includes(key)) : Object.hasOwn(local.bots,key) ? String(local.bots[key]) : "inherit");
        const {id} = info;
        return <article key={id + "/" + info.sha256} className="space-y-2 border-t border-line pt-3">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-hairline/60 bg-control text-ink-secondary"><Package size={18} aria-hidden="true"/></span>
            <div className="min-w-0"><h3 className="break-words font-medium">{info.name[lang]} <small className="text-ink-tertiary">v{info.version} · {typeName(local?.manifest?.type ?? info.type ?? "local")}</small></h3>
              <p className="break-words text-sm text-ink-secondary">{info.description[lang]}</p></div>
          </div>
          <p className="text-sm">{line("Quyền: thêm chỉ dẫn vào cuộc trò chuyện.", "Permission: add instructions to the conversation.")} {line("Kết nối MCP cần có", "Required MCP connections")} · {info.requiresMcp.join(", ") || line("Không có", "None")}</p>
          {!!info.requiresMcp.length && <p className="text-xs text-ink-secondary">{line("Bot cần được cấp kết nối MCP riêng để sử dụng các công cụ.", "The bot needs its own MCP connection grants to use the tools.")}</p>}
          {local && <details><summary>{line("Xem nội dung đã cài", "Inspect installed package")} · v{local.version}</summary>
            <p className="break-all text-xs">SHA-256 · {local.sha256}</p>
            <PluginExecutionConsent key={local.sha256} plugin={local} busy={busy} save={enabled=>act({action:"set-host-execution",id:local.id,sha256:local.sha256,enabled})}/>
            {local.manifest ? <ManifestDetails manifest={local.manifest}/> : <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words p-2">{local.instructions}</pre>}
          </details>}
          <div className="flex flex-wrap gap-2">
            {awaiting && <button className={button} onClick={()=>setSurface("review")}>{line("Xem bản đang chờ duyệt","Review downloaded version")}</button>}
            {found && !awaiting && (!local || changed) && <button disabled={busy} className={button} onClick={() => void act({ action: "install", id, sha256: found.sha256 })}>
              {changed ? (found.type ? line("Tải bản cập nhật để duyệt","Download update for review") : line("Cập nhật và tắt để duyệt lại", "Update and disable for review")) + " · v" + found.version : line("Tải về", "Download")}
            </button>}
            {local && <>
              {scope && <select aria-label={info.name[lang] + " v" + info.version} className={button} disabled={busy} value={assignment} onChange={e => void act({action:"assign",id,sha256:local.sha256,target:team ? "team" : "bot",key,enabled:e.target.value === "inherit" ? null : e.target.value === "true"})}>
                {!team && <option value="inherit">{line("Theo nhóm", "Inherit from team")} · {bot && local.teams.includes(bot.section ?? "") ? line("Bật", "On") : line("Tắt", "Off")}</option>}
                <option value="true">{line("Bật", "On")}</option><option value="false">{line("Tắt", "Off")}</option>
              </select>}
              {scope && !team && bot && <span className="self-center text-xs">{pluginEnabled(local,bot,view?.installed) ? line("Đang bật","Enabled") : line("Đang tắt","Disabled")}</span>}
              <button className={button} disabled={busy} onClick={() => void act({action:"remove",id,sha256:local.sha256})}>{line("Gỡ cài đặt","Uninstall")}</button>
            </>}
          </div>
        </article>;
      })}
    </>}
  </section>;
}
