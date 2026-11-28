import { useEffect, useRef, useState } from "react";
import { api, useStore } from "@/state/store";
import { pluginButton as button, pluginError, pluginText as l } from "@/lib/hybrid-plugin-ui";
import { useMcpServers } from "@/lib/mcp-servers";

interface RemoteSkill { uri: string; name: string; description: string; revision: string | null; fileCount: number }
interface Discovery {
  origin: string;
  capabilities: {skills: boolean; directoryRead: boolean; tools: boolean; resources: boolean; prompts: boolean; tasks: boolean};
  skills: RemoteSkill[];
}
interface Preview { origin: string; uri: string; revision: string | null; text: string }

export function HybridMcpSkills({ stage }: { stage: (server: string, skill: RemoteSkill) => Promise<void> }) {
  const { dispatch } = useStore();
  const { servers, error: loadError, refresh } = useMcpServers();
  const [server, setServer] = useState("");
  const [result, setResult] = useState<Discovery>();
  const [inventory,setInventory] = useState<{kind:string;items:{name:string;description?:string;uri?:string}[]}>();
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flight = useRef<AbortController | null>(null);
  const current = servers?.find(s => s.name === server && s.enabled);
  useEffect(() => () => flight.current?.abort(), []);
  const reset = () => {
    flight.current?.abort();
    setResult(undefined);
    setInventory(undefined);
    setPreview(undefined);
    setBusy(false);
    setError("");
  };
  const request = async (skill?: RemoteSkill) => {
    if (!current) return;
    flight.current?.abort();
    const controller = new AbortController();
    flight.current = controller;
    setBusy(true);
    setError("");
    setPreview(undefined);
    if (!skill) setResult(undefined);
    const payload = skill ? {action: "preview", server, uri: skill.uri, revision: skill.revision} : {action: "discover", server};
    const init = {method: "POST", body: JSON.stringify(payload), signal: controller.signal};
    try {
      if (skill) {
        const next = await api<Preview>("/api/limix/plugins/mcp", init);
        if (!controller.signal.aborted) setPreview(next);
      } else {
        const next = await api<Discovery>("/api/limix/plugins/mcp", init);
        if (!controller.signal.aborted) setResult(next);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    } finally { if (!controller.signal.aborted) setBusy(false); }
  };
  async function inspectInventory(kind:"tools"|"resources"|"prompts") {
    flight.current?.abort();
    const controller = new AbortController();
    flight.current=controller;
    setError(""); setBusy(true); setInventory(undefined);
    try {
      const data=await api<NonNullable<typeof inventory>>("/api/limix/plugins/mcp",{method:"POST",body:JSON.stringify({action:"inventory",kind,server}),signal:controller.signal});
      if (!controller.signal.aborted) setInventory(data);
    } catch(cause) { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  return <section className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={() => dispatch({type:"togglePlugins",open:true,surface:"mcp"})}>{l("Quản lý kết nối MCP", "Manage MCP connections")}</button>
      <select aria-label={l("Máy chủ MCP", "MCP server")} className={button} value={server} onChange={e => { reset(); setServer(e.target.value); }}>
        <option value="">{l("Chọn máy chủ", "Select a server")}</option>
        {servers?.map(s => <option key={s.name} disabled={!s.enabled} value={s.name}>{s.name}{s.enabled ? "" : l(" (tắt)", " (off)")}</option>)}
      </select>
      <button type="button" className={button} disabled={!current || busy} onClick={() => void request()}>{l("Khám phá năng lực", "Discover capabilities")}</button>
    </div>
    {loadError && <button className={button} onClick={() => void refresh()}>{l("Tải lại danh sách máy chủ", "Retry loading servers")}</button>}
    {error && <p role="alert" className="text-danger">{pluginError(error)}</p>}
    {busy && <p role="status">{l("Đang liên hệ máy chủ…", "Contacting server…")}</p>}
    {result && current && <>
      <p className="break-all text-xs text-ink-secondary">{result.origin}</p>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">{Object.entries(result.capabilities).map(([key,value]) => {
        const labels: Record<string,string> = { skills:l("Kỹ năng","Skills"), tools:l("Công cụ","Tools"), resources:l("Tài nguyên","Resources"), prompts:l("Mẫu prompt","Prompts"), tasks:l("Tác vụ","Tasks"), directoryRead:l("Đọc thư mục","Directory reads") };
        return <div key={key} className="flex justify-between gap-2 rounded-lg bg-control px-3 py-2"><dt>{labels[key] ?? key}</dt><dd>{value ? l("Đã công bố","Advertised") : l("Chưa công bố","Unavailable")}</dd></div>;
      })}</dl>
      <p className="text-xs text-ink-secondary">{l("Truyền tệp qua MCP chưa được hỗ trợ trong phiên bản này.", "MCP file uploads are unavailable in this version.")}</p>
      <div className="flex flex-wrap gap-2">{(["tools","resources","prompts"] as const).filter(kind=>result.capabilities[kind]).map(kind=>
        <button type="button" key={kind} className={button} disabled={busy} onClick={()=>void inspectInventory(kind)}>
          {{tools:l("Liệt kê công cụ","List tools"),resources:l("Liệt kê tài nguyên","List resources"),prompts:l("Liệt kê mẫu prompt","List prompts")}[kind]}</button>)}</div>
      {inventory && <div><strong>{inventory.items.length} {l("mục","items")}</strong><ul className="max-h-64 overflow-auto">{inventory.items.map((item,index)=>
        <li className="break-words p-1 text-sm" key={index}>{item.name}{item.uri && <code> · {item.uri}</code>}{item.description && <p>{item.description}</p>}</li>)}</ul></div>}
      {result.capabilities.skills && !result.skills.length && <p>{l("Máy chủ chưa công bố kỹ năng nào.", "This server lists no skills.")}</p>}
      {result.skills.map(skill => <article key={skill.uri} className="space-y-2 border-t border-hairline py-2">
        <h3 className="break-words font-medium">{skill.name}</h3><p className="break-words text-sm">{skill.description}</p>
        <p className="break-all text-xs text-ink-secondary">{skill.uri} · {skill.fileCount} {l("tệp","files")}</p>
        {skill.revision ? <button type="button" className={button} disabled={busy} onClick={() => void request(skill)}>{l("Xem kỹ năng", "Inspect skill")}</button> : <p>{l("Nội dung động · chưa thể duyệt theo phiên bản.", "Dynamic content · version approval unavailable.")}</p>}
        {preview?.uri === skill.uri && <div className="space-y-2">
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-control p-3 text-sm">{preview.text}</pre>
          {preview.revision && preview.revision === skill.revision && preview.origin === result.origin
            ? <button type="button" className={button} disabled={busy} onClick={async () => {
                setBusy(true);
                try { await stage(server, skill); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
                finally { setBusy(false); }
              }}>{l("Gửi bản đã xem để duyệt", "Submit inspected revision for review")}</button>
            : <p>{l("Nguồn chưa có phiên bản cố định có thể gửi duyệt.", "No pinned revision is available for review.")}</p>}
        </div>}
      </article>)}
    </>}
  </section>;
}
