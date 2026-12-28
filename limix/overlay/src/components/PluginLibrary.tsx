import { Check, Download, FileUp, RefreshCw, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, useStore } from "@/state/store";
import { cn } from "@/lib/cn";
import { activeLocale } from "@/lib/i18n";
import { pluginText as line, pluginError, pluginField, downloadPluginManifest } from "@/lib/hybrid-plugin-ui";
import { HybridMcpSkills } from "./HybridMcpSkills";
import { PluginBadge } from "./PluginBadge";
import { KnowledgePanel } from "./lazy-screens";
import { PluginComponentMaintenance } from "./PluginComponentMaintenance";
import { ReaVideoPluginSetup } from "./ReaVideoPluginSetup";
import { ExplainerVideoPluginSetup } from "./ExplainerVideoPluginSetup";
import { PluginIcon } from "./PluginIcon";
import { PluginApproval, PluginExecutionConsent } from "./PluginExecutionConsent";
import { HurdleReview } from "./HurdleReview";
import { PluginHistory } from "./PluginHistory";
import { FactoryPluginPins } from "./FactoryPluginPins";
import { inferPluginServiceIcon, pluginContentKinds, pluginEnabled, type HybridPluginManifest, type InstalledPlugin, type PluginIndexEntry, type PluginLibrary as Library } from "../../shared/plugin-hub";

type View = Library & { bots: { id: string; name: string; section?: string }[]; teams: string[] };
const endpoint = "/api/limix/plugins";
const button = "rounded-lg bg-control px-3 py-1.5 text-sm text-ink disabled:opacity-50 hover:bg-raised-hover";
const tileButton = "inline-flex min-h-7 items-center justify-center gap-1.5 rounded-full bg-control/80 px-3 text-[13px] font-medium leading-5 text-ink transition-colors hover:bg-raised-hover disabled:opacity-40";
const quietButton = "inline-flex min-h-7 items-center justify-center rounded-full px-2 text-[12px] text-ink-secondary hover:bg-control hover:text-ink disabled:opacity-40";


const errorMessages: Record<string, string> = {
  "forbidden: this session lacks the admin scope": "Chỉ quản trị viên mới có thể quản lý kho plugin.",
  CLI_EVALUATION_FAILED: "Báo cáo Hurdle hiện tại chưa đạt.",
  CLI_BUILD_FAILED: "Kiểm thử CLI thất bại. Kiểm tra Docker, ảnh Python đã ghim, mã nguồn và kết quả mong đợi.",
  "Could not sync the plugin catalog": "Chưa đồng bộ được kho plugin. Hãy kiểm tra kết nối và thử lại.",
  "Plugin download or integrity check failed": "Tải gói hoặc kiểm tra tính toàn vẹn thất bại. Hãy đồng bộ kho rồi thử lại.",
  "Refresh the catalog and review this version": "Hãy đồng bộ kho và xem lại phiên bản này.",
  "Review the installed version first": "Hãy mở lại kho để xem phiên bản đã cài.",
  "The saved plugin library could not be read": "Không đọc được dữ liệu kho plugin đã lưu.",
};
export const pluginLabel = () => "Plugins";

export function SidebarPluginButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const { state, dispatch } = useStore();
  const label = pluginLabel();
  const active = state.pluginsOpen;
  return (
    <button type="button" data-tour="nav-apps" data-sidebar-nav="plugins" aria-pressed={active} aria-label={label} title={label}
      className={cn("flex min-h-9 items-center gap-2 rounded-xl text-sm font-medium hover:bg-raised/50",
        iconOnly ? "size-9 shrink-0 justify-center" : "w-full px-3 py-1.5 text-left",
        active ? "bg-raised text-accent" : "text-ink")}
      onClick={() => dispatch({ type: "togglePlugins", open: true, surface: "library" })}>
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-control">
        <PluginIcon size={18} strokeWidth={1.75} aria-hidden="true" />
      </span>
      {!iconOnly && <span>{label}</span>}
    </button>
  );
}

type Surface = "catalog" | "review" | "mcp";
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
    {manifest.id.startsWith("cli.") && <p>{line("Quyền của CLI: chỉ đọc đầu vào JSON, chạy trong Docker với người dùng thường, không mạng và không thư mục máy chủ.", "CLI permissions: JSON input, unprivileged Docker, no network or host folders.")}</p>}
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
  const cloudHome = useStore().state.config?.cloudHome === true;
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
  const fileInput = useRef<HTMLInputElement>(null);
  const readingFile = useRef(false);
  const [importingFile, setImportingFile] = useState(false);
  const [focusedImport, setFocusedImport] = useState<{id:string; version:string; sha256?:string}>();
  const [approvedImport, setApprovedImport] = useState<{id:string; sha256:string}>();
  async function importPluginFile(file?: File) {
    if (!file || busy || readingFile.current || inFlight.current) return;
    readingFile.current = true;
    setImportingFile(true);
    setError("");
    try {
      if (file.size > 1024 * 1024) throw Error(line("Tệp lớn hơn 1 MiB.", "The file exceeds 1 MiB."));
      const manifest: unknown = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
      if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
        throw Error(line("Tệp phải chứa một manifest plugin JSON.", "The file must contain a JSON plugin manifest."));
      }
      if (await act({ action: "import", manifest })) {
        const row = manifest as {id?:unknown; version?:unknown};
        if (typeof row.id === "string" && typeof row.version === "string") setFocusedImport({id:row.id,version:row.version});
        setApprovedImport(undefined);
        setSurface("review");
      }
    } catch (cause) {
      setError(cause instanceof SyntaxError ? line("JSON không hợp lệ.", "Invalid JSON.") : cause instanceof Error ? cause.message : String(cause));
    } finally {
      readingFile.current = false;
      setImportingFile(false);
    }
  }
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
  const installedRows = visible.filter(row => row.installed);
  const availableRows = visible.filter(row => !row.installed);
  const team = scope.startsWith("team:");
  const key = scope.slice(scope.indexOf(":") + 1);
  const bot = view?.bots.find(b => b.id === key);
  const pending = view?.pending ?? [];
  const focusedPending = focusedImport && pending.find(p=>p.id===focusedImport.id && p.version===focusedImport.version);
  const pendingRows = focusedPending ? [focusedPending,...pending.filter(p=>p.sha256!==focusedPending.sha256)] : pending;
  const sections: [Surface,string][] = [
    ["catalog",line("Danh sách","Catalog")],["review",line("Kiểm duyệt","Review") + (pending.length ? " (" + pending.length + ")" : "")],
    ["mcp",line("Khám phá MCP","Discover MCP")]
  ];
  return <section className="space-y-5 @container">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
    <nav aria-label={line("Các mục của kho plugin","Plugin library sections")} className="flex flex-wrap gap-1">
      {sections.map(([name,label]) => <button type="button" key={name} aria-pressed={surface === name} className={cn(button,surface === name && "bg-raised text-accent-text")} onClick={() => {setError(""); setSurface(name);}}>{label}</button>)}
    </nav>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={cn(button, "inline-flex items-center gap-2")} disabled={busy || importingFile} onClick={() => void act({action:"sync"})}><RefreshCw size={14} />{line("Đồng bộ kho", "Refresh catalog")}</button>
      <input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label={line("Tệp plugin JSON", "Plugin JSON file")} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        void importPluginFile(file);
      }}/>
      <button type="button" className={cn(button, "inline-flex items-center gap-2 border border-hairline")} disabled={busy || importingFile} onClick={() => fileInput.current?.click()}>
        <FileUp size={15} aria-hidden="true"/>{line("Nhập plugin từ file", "Import plugin from file")}
      </button>
    </div>
    </div>
    {error && <p role="alert" className="text-danger">{lang === "vi" ? errorMessages[error] ?? pluginError(error) : error}</p>}
    {busy && <p role="status">{line("Đang xử lý…", "Working…")}</p>}
    {surface === "mcp" && <HybridMcpSkills stage={async (server,skill) => {
      if (await act({ action:"stage",server,uri:skill.uri,revision:skill.revision }, endpoint + "/mcp")) setSurface("review");
    }} />}
    {surface === "review" && <>
      <PluginHistory history={view?.history ?? []}/>
      {view && !pending.length && <p className="text-sm">{line("Chưa có plugin chờ duyệt.","No plugins await review.")}</p>}
      {focusedPending && <p role="status" className="rounded-lg bg-control p-3 text-sm">{line("Đã nhập file. Kiểm tra thành phần và duyệt đúng phiên bản bên dưới; sau đó thiết lập công cụ và chọn bot.","File imported. Review this version below, then prepare any tools and choose a bot.")}</p>}
      {pendingRows.map(p => <article key={p.sha256} className={cn("space-y-3 rounded-xl border border-hairline/60 bg-raised/20 p-3",focusedPending?.sha256===p.sha256 && "border-accent/60")}>
        <div className="flex items-start gap-3">
          <PluginBadge iconImage={p.manifest.iconImage} icon={p.id==="limix.rea-video" ? "rea-video" : p.id==="limix.rea" ? "rea" : p.manifest.icon ?? inferPluginServiceIcon(p.id, p.name.en, p.name.vi, ...p.requiresMcp)} />
          <div className="min-w-0"><h3 className="font-medium">{p.name[lang]} · v{p.version}</h3>
            <p className="break-words text-sm text-ink-secondary">{p.description[lang]}</p></div>
        </div>
        <p className="break-all text-xs text-ink-secondary">SHA-256 · {p.sha256}</p>
        <p className="text-sm text-ink-secondary">{line("Kỹ năng","Skills")} · {p.manifest.components.skills.length} · {line("Công cụ","Tools")} · {p.manifest.components.tools.length} · MCP · {p.requiresMcp.join(", ") || line("Không có","None")}</p>
        {p.warnings.map(warning => <p className="text-sm text-warning" key={warning}>{warning}</p>)}
        <p className="text-sm">{line("Duyệt nội dung không tự cài phần mềm hoặc cấp quyền cho bot.","Approving the content does not install software or grant bot access.")}</p>
        <details><summary>{line("Xem chi tiết thành phần và kiểm thử","Inspect components and evaluations")}</summary>
          <div className="mt-2 space-y-2">
            <ManifestDetails manifest={p.manifest}/>
            {p.cliQuality && <p>{line("Kiểm thử trong sandbox","Sandbox evaluation")} · {p.cliQuality.score}/100 · {p.cliQuality.passedCases} {line("ca đạt","passing cases")} · {p.cliQuality.elapsedMs} ms · {new Date(p.cliQuality.testedAt).toLocaleString()}</p>}
            <HurdleReview pending={p} busy={busy} attach={report=>act({action:"attach-evaluation",id:p.id,sha256:p.sha256,report})}/>
          </div>
        </details>
        <div className="flex flex-wrap items-end gap-2">
          <PluginApproval key={p.sha256} pending={p} busy={busy} approve={async allow=>{
            const ok=await act({action:"approve",id:p.id,sha256:p.sha256,allowHostExecution:allow});
            if(ok){setApprovedImport({id:p.id,sha256:p.sha256});setFocusedImport(undefined);setSurface("catalog");setQuery(p.id);setType("");setOrigin("");}
            return ok;
          }}/>
          <button type="button" className={button} disabled={busy} onClick={() => void act({action:"reject",id:p.id,sha256:p.sha256})}>{line("Từ chối","Reject")}</button>
        </div>
      </article>)}
    </>}
    {surface === "catalog" && <>
      {approvedImport && <div role="status" className="rounded-xl bg-control p-3 text-sm">
        <p className="font-medium">{line("Đã duyệt plugin","Plugin approved")}</p>
        <p>{line("Thiết lập công cụ còn thiếu nếu có; chọn bot hoặc nhóm rồi bật plugin. Quyền MCP được cấp riêng.","Prepare missing tools if needed, choose a bot or team, then enable the plugin. MCP grants remain separate.")}</p>
        <button type="button" className={button} onClick={()=>{setApprovedImport(undefined);setQuery("");}}>{line("Xem toàn bộ kho","Show all plugins")}</button>
      </div>}
      {view && <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          [line("Plugin trong kho","Plugins"),new Set(rows.map(r => r.info.id)).size],
          [line("Phiên bản đã cài","Installed versions"),view.installed.length],
          [line("Đang bật cho bot","Enabled for bots"),view.installed.filter(p => view.bots.some(b => pluginEnabled(p,b,view.installed))).length],
          [line("Có bản cập nhật","Updates"),rows.filter(row => row.catalog && row.installed && row.catalog.sha256 !== (row.installed.catalogSha256 ?? row.installed.sha256)).length],
        ].map(([label,value]) => <div key={label} className="rounded-xl bg-raised/40 px-3 py-2"><dt className="text-xs text-ink-secondary">{label}</dt><dd className="text-lg font-medium">{value}</dd></div>)}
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
        {view && <select className={button} aria-label={line("Phạm vi áp dụng", "Applies to")} value={scope} onChange={e => setScope(e.target.value)}>
          <option value="">{line("Chọn bot hoặc nhóm", "Choose a bot or team")}</option>
          <optgroup label={line("Nhóm bot", "Teams")}>{view.teams.map(s => <option value={"team:" + s} key={s}>{s}</option>)}</optgroup>
          <optgroup label="Bot">{view.bots.map(b => <option value={"bot:" + b.id} key={b.id}>{b.name}</option>)}</optgroup>
        </select>}
      </div>
      {view && !team && bot && <FactoryPluginPins key={bot.id} bot={bot} installed={view.installed} busy={busy}
        apply={plugins => act({action:"assign-pins", botId:bot.id, plugins})} />}
      {view && !visible.length && <p>{rows.length ? line("Không có plugin phù hợp.","No matching plugins.") : line("Đồng bộ kho hoặc nhập plugin từ file.", "Refresh the catalog or import a plugin from file.")}</p>}
      {([["installed",line("Đã cài đặt", "Installed"),installedRows],["available",line("Có thể tải về", "Available to install"),availableRows]] as const).map(([sectionId,title,sectionRows]) => sectionRows.length > 0 && <section key={sectionId} data-plugin-section={sectionId} aria-labelledby={`plugin-section-${sectionId}`}>
        <div className="mb-2 flex min-h-7 items-center justify-between gap-3 px-1">
          <h3 id={`plugin-section-${sectionId}`} className="text-[14px] font-semibold leading-5 text-ink">{title} <span className="ms-1 text-xs font-normal text-ink-tertiary">{sectionRows.length}</span></h3>
        </div>
        <div className="grid grid-cols-1 items-start gap-3 @xl:grid-cols-2">
        {sectionRows.map(({info, installed:local, catalog:found}) => {
        const changed = found && local && found.sha256 !== (local.catalogSha256 ?? local.sha256);
        const awaiting = found && pending.some(row => row.catalogSha256 === found.sha256);
        const assignment = local && (team ? String(local.teams.includes(key)) : Object.hasOwn(local.bots,key) ? String(local.bots[key]) : "inherit");
        const {id} = info;
        return <article key={id + "/" + info.sha256} data-plugin-tile={id} data-plugin-revision={info.sha256} className={cn("min-w-0 space-y-3 rounded-xl border border-hairline/60 bg-raised/20 p-3 transition-colors hover:bg-raised/40",approvedImport?.sha256===info.sha256 && "border-accent/60")}>
          <div className="flex min-w-0 items-start gap-3">
            <PluginBadge iconImage={local?.manifest?.iconImage} icon={info.id==="limix.rea-video" ? "rea-video" : info.id==="limix.rea" ? "rea" : local?.manifest?.icon ?? inferPluginServiceIcon(info.id, info.name.en, info.name.vi, ...info.requiresMcp)} />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5"><h4 className="truncate text-[14px] font-semibold leading-5 text-ink" title={info.name[lang]}>{info.name[lang]}</h4>
              {local && <Check size={13} strokeWidth={2.5} className="shrink-0 text-success" aria-label={line("Đã cài đặt","Installed")}/>}</div>
              <p className="line-clamp-2 text-[13px] leading-[18px] text-ink-secondary break-words" title={info.description[lang]}>{info.description[lang]}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-tertiary">
                <span className="rounded-md bg-control px-1.5 py-0.5">v{info.version}</span>
                <span>{typeName(local?.manifest?.type ?? info.type ?? "local")}</span>
                {awaiting ? <span className="text-warning">{line("Chờ duyệt","Awaiting review")}</span> : changed ? <span className="text-accent-text">{line("Có cập nhật","Update available")}</span> : local ? <span className="text-success">{line("Đã cài","Installed")}</span> : null}
              </div>
            </div>
          </div>
          <p className="text-xs leading-5 text-ink-secondary">{line("Quyền: thêm chỉ dẫn vào cuộc trò chuyện.", "Permission: add instructions to the conversation.")} {line("Kết nối MCP cần có", "Required MCP connections")} · {info.requiresMcp.join(", ") || line("Không có", "None")}</p>
          {!!info.requiresMcp.length && <p className="text-xs text-ink-secondary">{line("Bot cần được cấp kết nối MCP riêng để sử dụng các công cụ.", "The bot needs its own MCP connection grants to use the tools.")}</p>}
          {local && <details open={approvedImport?.sha256===info.sha256 || undefined} className="rounded-lg border border-hairline/50 px-2.5 py-2"><summary className="cursor-pointer text-[12px] font-medium text-ink-secondary hover:text-ink">{line("Quản lý plugin","Manage plugin")}</summary><div className="mt-2 space-y-2">
          {local?.id === "limix.rea-video" && <ReaVideoPluginSetup /> }
          {local?.id === "limix.explainer-video" && <ExplainerVideoPluginSetup cloud={cloudHome} />}
          {local?.manifest && <PluginComponentMaintenance manifest={local.manifest} sha256={local.sha256} onImportUpdate={()=>fileInput.current?.click()}/>}
          {local && (local.id === "limix-knowledge-engine" || (local.id === "limix.knowledge-vault" && !view?.installed.some(p=>p.id==="limix-knowledge-engine"))) && <details><summary>{line("Quản lý tài liệu hiện có","Manage existing documents")}</summary><div className="mt-3"><KnowledgePanel/></div></details>}
          {local && <details><summary>{line("Xem nội dung đã cài", "Inspect installed package")} · v{local.version}</summary>
            <p className="break-all text-xs">SHA-256 · {local.sha256}</p>
            <PluginExecutionConsent key={local.sha256} plugin={local} busy={busy} save={enabled=>act({action:"set-host-execution",id:local.id,sha256:local.sha256,enabled})}/>
            {local.manifest ? <ManifestDetails manifest={local.manifest}/> : <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words p-2">{local.instructions}</pre>}
          </details>}
          </div></details>}
          <div className="flex flex-wrap items-center gap-2 border-t border-hairline/40 pt-2">
            {awaiting && <button className={tileButton} onClick={()=>setSurface("review")}>{line("Xem bản đang chờ duyệt","Review downloaded version")}</button>}
            {found && !awaiting && (!local || changed) && <button disabled={busy} className={tileButton} onClick={() => void act({ action: "install", id, sha256: found.sha256 })}>
              <Download size={13} aria-hidden="true"/> {changed ? (found.type ? line("Tải bản cập nhật để duyệt","Download update for review") : line("Cập nhật và tắt để duyệt lại", "Update and disable for review")) + " · v" + found.version : line("Tải về", "Download")}
            </button>}
            {local && <>
              {scope && <select aria-label={info.name[lang] + " v" + info.version} className={button} disabled={busy} value={assignment} onChange={e => void act({action:"assign",id,sha256:local.sha256,target:team ? "team" : "bot",key,enabled:e.target.value === "inherit" ? null : e.target.value === "true"})}>
                {!team && <option value="inherit">{line("Theo nhóm", "Inherit from team")} · {bot && local.teams.includes(bot.section ?? "") ? line("Bật", "On") : line("Tắt", "Off")}</option>}
                <option value="true">{line("Bật", "On")}</option><option value="false">{line("Tắt", "Off")}</option>
              </select>}
              {scope && !team && bot && <span className="self-center text-xs">{pluginEnabled(local,bot,view?.installed) ? line("Đang bật","Enabled") : line("Đang tắt","Disabled")}</span>}
              <button className={quietButton + " ms-auto"} disabled={busy} onClick={() => void act({action:"remove",id,sha256:local.sha256})}>{line("Gỡ cài đặt","Uninstall")}</button>
            </>}
          </div>
          </article>;
        })}
        </div>
      </section>)}
    </>}
  </section>;
}
