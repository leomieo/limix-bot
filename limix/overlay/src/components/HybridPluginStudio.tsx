import { useEffect, useRef, useState, type FormEvent } from "react";
import { activeLocale } from "@/lib/i18n";
import { api } from "@/state/store";
import { pluginButton, pluginError, pluginField, pluginText as l } from "@/lib/hybrid-plugin-ui";
import { inferPluginIcon, inferPluginServiceIcon, isPluginServiceIcon, pluginServiceIcons, pluginIconKinds, pluginIconDataUri, PLUGIN_ICON_MAX_BYTES, type HybridPluginManifest } from "../../shared/plugin-hub";
import { PluginBadge } from "./PluginBadge";
import { useMcpServers } from "@/lib/mcp-servers";

type TextKind = "skills" | "resources" | "frameworks" | "guardrails";
type Part = { kind: TextKind; name: string; description: string; content: string };

export function HybridPluginStudio({ bots, busy, stage }: { bots:{id:string;name:string}[]; busy: boolean; stage: (manifest: unknown) => Promise<void> }) {
  const [mode, setMode] = useState<"compose" | "json">("compose");
  const [raw, setRaw] = useState("");
  let draft: Partial<HybridPluginManifest> | undefined;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) draft = parsed;
  } catch { /* JSON remains editable while incomplete. */ }
  const icon = draft?.icon && pluginIconKinds.includes(draft.icon) ? draft.icon : undefined;
  const lang = activeLocale().startsWith("vi") ? "vi" : "en";
  const title = draft?.name?.[lang];
  const summary = draft?.description?.[lang];
  const previewIcon = icon ?? inferPluginServiceIcon(...[draft?.id, draft?.name?.vi, draft?.name?.en].filter((label): label is string => typeof label === "string"));
  const [brief,setBrief] = useState("");
  const [writer,setWriter] = useState("");
  const [generating,setGenerating] = useState(false);
  async function generate() {
    setGenerating(true);
    setError("");
    try {
      const {manifest} = await api<{manifest:unknown}>("/api/limix/plugins/draft",{method:"POST",body:JSON.stringify({botId:writer,description:brief,servers:selectedServers})});
      setRaw(JSON.stringify(manifest,null,2));
      setMode("json");
    } catch (cause) {setError(cause instanceof Error ? cause.message : String(cause));}
    finally {setGenerating(false);}
  }
  const [error, setError] = useState("");
  const [parts, setParts] = useState<Part[]>([]);
  const [skillList, setSkillList] = useState<{ name: string; description: string }[]>([]);
  const [chosen, setChosen] = useState("");
  const [loadingSkill, setLoadingSkill] = useState(false);
  const [selectedServers, setSelectedServers] = useState<string[]>([]);
  const [toolsByServer, setToolsByServer] = useState<Record<string, string[]>>({});
  const [selectedTools, setSelectedTools] = useState<string[]>([]);
  const [probing, setProbing] = useState("");
  const [kind, setKind] = useState("local");
  const { servers, error: serversError } = useMcpServers();
  const form = useRef<HTMLFormElement>(null);
  const textKinds: Record<TextKind, string> = { skills: l("Kỹ năng", "Skill"), resources: l("Tài nguyên", "Resource"), frameworks: "Framework", guardrails: l("Quy tắc", "Guardrail") };
  useEffect(() => {
    const controller = new AbortController();
    api<{ skills: typeof skillList }>("/api/skills-library", { signal: controller.signal }).then(({ skills }) => setSkillList(skills ?? [])).catch(cause => {
      if (!controller.signal.aborted) setError(String(cause.message));
    });
    return () => controller.abort();
  }, []);
  const addPart = (kind: TextKind = "skills") => setParts(current => [...current, { kind, name: "", description: "", content: "" }]);
  async function addSkill() {
    const skill = skillList.find(item => item.name === chosen);
    if (!skill) return;
    setLoadingSkill(true);
    setError("");
    try {
      const { text } = await api<{ text: string }>("/api/skills-library/" + encodeURIComponent(skill.name));
      setParts(current => [...current, { kind: "skills", name: skill.name, description: skill.description, content: text }]);
      setChosen("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setLoadingSkill(false); }
  }
  async function probe(server: string) {
    setProbing(server);
    setError("");
    try {
      const result = await api<{items: {name:string}[]}>("/api/limix/plugins/mcp", {method:"POST",body:JSON.stringify({action:"inventory",server,kind:"tools"})});
      setToolsByServer(data => ({...data,[server]:result.items.map(tool=>tool.name)}));
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setProbing(""); }
  }
  function compose(event: FormEvent) {
    event.preventDefault();
    if (!form.current) return;
    const fields = new FormData(form.current);
    const field = (name: string) => String(fields.get(name) ?? "").trim();
    const components = Object.fromEntries(Object.keys(textKinds).map(key => [key, kind === "remote-mcp" ? [] : parts.filter(p => p.kind === key).map(({name, description, content}) => ({name, description, content}))]));
    const mcpServers = kind === "local" ? [] : selectedServers;
    const tools = selectedTools.filter(tool => mcpServers.some(server => toolsByServer[server]?.includes(tool)));
    const name = [field("nameVi"), field("nameEn"), field("id")];
    const descriptions = [field("descriptionVi"), field("descriptionEn")];
    const icon = inferPluginServiceIcon(...name) ?? inferPluginServiceIcon(...descriptions, ...mcpServers)
      ?? inferPluginIcon(...name, ...descriptions);
    setRaw(JSON.stringify({ icon, schemaVersion: "1.0.0", id: field("id"), version: field("version"), name: { en: field("nameEn"), vi: field("nameVi") }, description: { en: field("descriptionEn"), vi: field("descriptionVi") }, type: kind, license: field("license"), localization: { core: "en", interface: "vi" }, components: { ...components, mcpServers, tools } }, null, 2));
    setMode("json");
    setError("");
  }
  async function importFile(file?: File) {
    if (!file) return;
    setError("");
    try {
      if (file.size > 1024 * 1024) throw Error(l("Tệp lớn hơn 1 MiB.", "The file exceeds 1 MiB."));
      setRaw(await file.text());
      setMode("json");
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  }
  async function pickIcon(file?: File) {
    if (!file || !draft) return;
    setError("");
    try {
      if (file.size > PLUGIN_ICON_MAX_BYTES) throw Error(l("Icon PNG tối đa 64 KiB.", "PNG icon must be at most 64 KiB."));
      const bytes = new Uint8Array(await file.arrayBuffer());
      const iconImage = { mediaType: "image/png" as const, base64: btoa(String.fromCharCode(...bytes)) };
      if (!pluginIconDataUri(iconImage)) throw Error(l("Icon phải là PNG hợp lệ, tối đa 256 × 256.", "Choose a valid PNG image up to 256 × 256."));
      setRaw(current => {
        const parsed = JSON.parse(current);
        return JSON.stringify({ ...parsed, iconImage }, null, 2);
      });
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  }
  const input = (name: string, label: string, initial?: string) => <label key={name} className="grid gap-1 text-sm">{label}<input required name={name} className={pluginField} defaultValue={initial} /></label>;
  return <section className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={pluginButton} aria-pressed={mode === "compose"} onClick={() => setMode("compose")}>{l("Soạn plugin", "Compose plugin")}</button>
      <button type="button" className={pluginButton} aria-pressed={mode === "json"} onClick={() => setMode("json")}>{l("Nhập manifest JSON", "Import manifest JSON")}</button>
    </div>
    {mode === "compose" && <details className="rounded-lg border border-hairline p-3"><summary>{l("Tạo bản nháp từ mô tả","Draft from a description")}</summary>
      <div className="mt-2 grid gap-2"><label>{l("Bot viết bản nháp","Drafting bot")}<select className={pluginField} value={writer} onChange={e=>setWriter(e.target.value)}>
        <option value="">{l("Chọn bot","Choose bot")}</option>{bots.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label>{l("Yêu cầu gửi cho mô hình của bot","Description to send to the bot’s model")}<textarea className={pluginField} rows={3} maxLength={4000} value={brief} onChange={e=>setBrief(e.target.value)}/></label>
        <button className={pluginButton} disabled={busy || generating || !writer || !brief.trim()} onClick={()=>void generate()}>{generating ? l("Đang soạn…","Drafting…") : l("Tạo bản nháp","Generate draft")}</button>
      </div></details>}
    <form ref={form} hidden={mode !== "compose"} onSubmit={compose}>
      <div className="grid gap-3 sm:grid-cols-2">
        {input("id", "ID")}{input("version", l("Phiên bản", "Version"), "1.0.0")}
        {input("nameEn", "Name (EN)")}{input("nameVi", "Tên (VI)")}
        {input("descriptionEn", "Description (EN)")}{input("descriptionVi", "Mô tả (VI)")}
        {input("license", l("Giấy phép", "License"))}
        <label className="grid gap-1 text-sm">{l("Loại plugin", "Plugin type")}<select value={kind} onChange={e => setKind(e.target.value)} className={pluginField}>
          <option value="local">{l("Cục bộ", "Local")}</option><option value="remote-mcp">Remote MCP</option><option value="hybrid">{l("Kết hợp", "Hybrid")}</option>
        </select></label>
      </div>
      {kind !== "remote-mcp" && <fieldset className="my-3 space-y-2"><legend>{l("Thành phần cục bộ", "Local components")}</legend>
        {parts.map((part, index) => {
          const update = (change: Partial<Part>) => setParts(current => current.map((p,i) => i === index ? { ...p, ...change } : p));
          return <div key={index} className="grid gap-2 rounded-xl border border-hairline p-3">
            <select aria-label={l("Loại thành phần", "Component type")} className={pluginField} value={part.kind} onChange={e => update({kind:e.target.value as TextKind})}>
              {Object.entries(textKinds).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <label>{l("Định danh", "Identifier")}<input required className={pluginField} value={part.name} onChange={e => update({name:e.target.value})}/></label>
            <label>{l("Mô tả bằng tiếng Anh", "English description")}<input required className={pluginField} value={part.description} onChange={e => update({description:e.target.value})}/></label>
            <label>{l("Nội dung gốc", "Original content")}<textarea required rows={5} className={pluginField} value={part.content} onChange={e => update({content:e.target.value})}/></label>
            <button type="button" className={pluginButton} onClick={() => setParts(current => current.filter((_,i) => i !== index))}>{l("Xóa thành phần", "Remove component")}</button>
          </div>;
        })}
        <button type="button" className={pluginButton} onClick={() => addPart()}>{l("Thêm thành phần", "Add component")}</button>
        {skillList.length > 0 && <div className="flex flex-wrap gap-2">
          <select className={pluginButton} value={chosen} aria-label={l("Kỹ năng đã có", "Existing skill")} onChange={e => setChosen(e.target.value)}>
            <option value="">{l("Chọn từ thư viện kỹ năng", "Choose a library skill")}</option>
            {skillList.map(s => <option key={s.name}>{s.name}</option>)}
          </select>
          <button type="button" className={pluginButton} disabled={!chosen || loadingSkill} onClick={() => void addSkill()}>{l("Sao chép nội dung vào bản nháp", "Copy content to draft")}</button>
          <small>{l("Chỉ đóng gói nội dung mà giấy phép cho phép phân phối lại.", "Only package content licensed for redistribution.")}</small>
        </div>}
      </fieldset>}
      {kind !== "local" && <fieldset className="my-3 space-y-2"><legend>{l("Kết nối MCP cần có", "Required MCP connections")}</legend>
        {serversError && <p role="alert">{l("Không đọc được danh sách kết nối MCP.", "Could not load MCP connections.")}</p>}
        {servers?.length === 0 && <p>{l("Thêm kết nối trong mục Máy chủ MCP.", "Add a connection in MCP servers.")}</p>}
        {servers?.map(server => <div key={server.name} className="space-y-2">
          <label><input type="checkbox" checked={selectedServers.includes(server.name)} onChange={e => setSelectedServers(current => e.target.checked ? [...current, server.name] : current.filter(s => s !== server.name))}/> {server.name}</label>
          {selectedServers.includes(server.name) && <div className="ml-4 flex flex-wrap items-center gap-2">
            <button type="button" className={pluginButton} disabled={!!probing || !server.enabled} onClick={() => void probe(server.name)}>{l("Liệt kê công cụ", "List tools")}</button>
            {toolsByServer[server.name]?.map(tool => <label key={tool}><input type="checkbox" checked={selectedTools.includes(tool)} onChange={e => setSelectedTools(current => e.target.checked ? [...new Set([...current, tool])] : current.filter(t => t !== tool))}/> {tool}</label>)}
          </div>}
        </div>)}
      </fieldset>}
      <button className={pluginButton} type="submit">{l("Xem manifest", "Preview manifest")}</button>
    </form>
    {mode === "json" && <div className="grid gap-3">
      {draft && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-hairline p-3">
        <PluginBadge iconImage={draft?.iconImage} icon={previewIcon} />
        <div className="min-w-0 flex-1">
          {typeof title === "string" && <h3 className="break-words font-semibold">{title}</h3>}
          {typeof summary === "string" && <p className="break-words text-sm text-ink-secondary">{summary}</p>}
        </div>
        <label className="text-sm">
          <span className="sr-only">{l("Biểu tượng plugin", "Plugin icon")}</span>
          <select className={pluginField} value={icon ?? ""} onChange={event => {
            const { icon: _oldIcon, ...rest } = draft;
            const next = event.target.value;
            setRaw(JSON.stringify(next ? { ...rest, icon: next } : rest, null, 2));
          }}>
            <option value="">{l("Biểu tượng mặc định", "Default icon")}</option>
            {pluginIconKinds.map(kind => <option key={kind} value={kind}>{isPluginServiceIcon(kind) ? pluginServiceIcons[kind].label : {
              video: l("Video", "Video"), research: l("Nghiên cứu", "Research"), support: l("Hỗ trợ", "Support"),
              commerce: l("Bán hàng", "Commerce"), data: l("Dữ liệu", "Data"), automation: l("Tự động hóa", "Automation"),
              plugin: "Plugin",
            }[kind]}</option>)}
          </select>
        </label>
      </div>}
      {draft && <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm">{l("Icon riêng (PNG)", "Custom icon (PNG)")} <input type="file" accept="image/png,.png" onChange={event=>{void pickIcon(event.target.files?.[0]);event.target.value="";}} /></label>
        {draft.iconImage && <button type="button" className={pluginButton} onClick={()=>{const {iconImage: _oldImage,...rest}=draft;setRaw(JSON.stringify(rest,null,2));}}>{l("Bỏ icon riêng","Remove custom icon")}</button>}
      </div>}
      <label className="text-sm">{l("Chọn tệp JSON", "Choose JSON file")} <input type="file" accept=".json,application/json" onChange={event => void importFile(event.target.files?.[0])}/></label>
      <label className="grid gap-1 text-sm">Manifest JSON<textarea rows={12} className={pluginField + " font-mono"} value={raw} onChange={e => setRaw(e.target.value)}/></label>
      <button type="button" className={pluginButton} disabled={!raw.trim() || busy} onClick={async () => {
        setError("");
        try { await stage(JSON.parse(raw)); } catch (cause) { setError(cause instanceof SyntaxError ? l("JSON không hợp lệ.", "Invalid JSON.") : String(cause)); }
      }}>{l("Gửi kiểm duyệt", "Submit for review")}</button>
    </div>}
    {error && <p role="alert" className="text-danger">{pluginError(error)}</p>}
  </section>;
}
