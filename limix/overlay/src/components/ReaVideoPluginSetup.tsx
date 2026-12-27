import { useEffect, useState } from "react";
import { api } from "@/state/store";
import { lx } from "@/lib/limix-text";

type Ready = { ready: true; command: string; serverScript: string; executable: string; ffmpegDir: string; modelsDir: string; readyMarker: string; reportsDir: string };
type Snapshot = { supported: boolean; items: { id: string; installed: boolean; job?: { status: string; step?: string; progress?: number | null; message?: string } | null }[]; reaVideoSetup?: Ready | { ready: false } };
type Server = { name: string; enabled?: boolean; command?: string; args?: string[] };
type Desktop = { limixTools?: { state(): Promise<Snapshot>; install(ids: string[]): Promise<Snapshot> }; pickFolder?(current?: string): Promise<string | null> };
const button = "rounded-lg bg-control px-3 py-1.5 text-sm text-ink disabled:opacity-50 hover:bg-raised-hover";
const serverName = "limix-rea-video";
const requiredTools = ["rea_video_local_capabilities", "rea_video_start_full", "rea_video_probe", "rea_video_status", "rea_video_report", "rea_video_frames", "rea_video_frame"];

export function ReaVideoPluginSetup() {
  const desktop = (window as unknown as { ogb?: Desktop }).ogb;
  const bridge = desktop?.limixTools;
  const [state, setState] = useState<Snapshot>();
  const [server, setServer] = useState<Server>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [verified, setVerified] = useState(false);
  const [folders, setFolders] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const item = state?.items.find(x => x.id === "rea-video-full");
  const ready = state?.reaVideoSetup?.ready === true ? state.reaVideoSetup : undefined;
  const working = item?.job?.status === "working";
  useEffect(() => {
    if (!bridge) return;
    let stopped = false;
    const refresh = async () => {
      try {
        const [snapshot,list] = await Promise.all([bridge.state(), api<{servers: Server[]}>("/api/mcp/servers")]);
        if (!stopped) { setState(snapshot); setServer(list.servers?.find(s => s.name === serverName)); }
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void refresh();
    const timer = setInterval(() => { if (working) void refresh(); }, 1500);
    return () => { stopped = true; clearInterval(timer); };
  }, [bridge, working]);
  async function install() {
    if (!bridge || busy || working) return;
    setBusy(true); setError("");
    try { setState(await bridge.install(["rea-video-full"])); }
    catch(e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function checkConnection() {
    const test = await api<{ ok?: boolean; tools?: {name:string}[]; error?: string }>(`/api/mcp/servers/${serverName}/test`, { method:"POST" });
    if (!test.ok || !requiredTools.every(n => test.tools?.some(t=>t.name===n))) throw new Error(test.error || "REA Video MCP full tool inventory is incomplete.");
    setVerified(true);
  }
  async function addFolder() {
    if (!ready || !desktop?.pickFolder || busy || folders.length >= 16) return;
    setBusy(true);setError("");
    try {
      const folder=await desktop.pickFolder();
      if (!folder) return;
      if (/^(?:[A-Za-z]:[\\/]?|[\\/]{1,2})$/.test(folder) || /^[\\/]{2}/.test(folder)) throw new Error(lx("Chọn thư mục riêng, không chọn cả ổ đĩa hoặc UNC.","Choose a local folder, not a drive root or UNC path."));
      if(folders.some(f=>f.toLowerCase()===folder.toLowerCase())) throw new Error(lx("Thư mục đã có.","Folder already selected."));
      setFolders(old=>[...old,folder]);setVerified(false);
    } catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  }
  async function configure() {
    if (!ready || busy || !folders.length || (server && (!editing || server.enabled))) return;
    setBusy(true);setError("");setVerified(false);
    try {
      const list = await api<{servers:Server[]}>("/api/mcp/servers");
      const existing=list.servers?.find(s=>s.name===serverName);
      if(existing && (!editing || existing.enabled)) throw new Error("Disable the existing connection and explicitly edit its folder list.");
      const connection={type:"stdio",command:ready.command,args:[
        ready.serverScript,...folders.flatMap((folder,i)=>["--input-folder",`root${i+1}`,folder]),"--report-root",ready.reportsDir,
        "--exe",ready.executable,"--ffmpeg-dir",ready.ffmpegDir,"--models-dir",ready.modelsDir,"--ready-marker",ready.readyMarker
      ]};
      if(existing){await api(`/api/mcp/servers/${serverName}`,{method:"PUT",body:JSON.stringify(connection)});}
      else{await api("/api/mcp/servers/import",{method:"POST",body:JSON.stringify({json:JSON.stringify({mcpServers:{[serverName]:connection}})})});}
      const now=await api<{servers:Server[]}>("/api/mcp/servers");
      const added=now.servers?.find(s=>s.name===serverName);
      if(!added) throw new Error("MCP import was not verified.");
      if(added.enabled) throw new Error("Expected disabled connection after setup.");
      setServer(added);setEditing(false);setFolders([]);
      // Leave disabled; show separate enable action after successful tests.
      await checkConnection();
    } catch(e) {setError(e instanceof Error?e.message:String(e));}
    finally {setBusy(false);}
  }
  async function verify() {
    setBusy(true);setError("");setVerified(false);
    try { await checkConnection(); } catch(e){setError(e instanceof Error?e.message:String(e));} finally{setBusy(false);}
  }
  async function enable() {
    if (!verified || busy || server?.enabled) return;
    setBusy(true);setError("");
    try {
      const result=await api<{servers:Server[]}>(`/api/mcp/servers/${serverName}`,{method:"PATCH",body:JSON.stringify({enabled:true})});
      const changed=result.servers?.find(s=>s.name===serverName);
      if (!changed?.enabled) throw new Error("MCP enable was not verified.");
      setServer(changed);
    }catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  }
  return <section data-rea-video-setup className="space-y-2 rounded-xl border border-hairline/50 p-3">
    <h5 className="font-medium text-sm">{lx("Thiết lập REA Video đầy đủ trên máy này","Prepare full local REA Video on this computer")}</h5>
    <p className="text-xs text-ink-secondary">{lx("Cài một lần: OCR, nhận dạng giọng nói, VAD và tách âm thanh. Chỉ tải phần thiếu sau khi anh/chị bấm cài; không bật VLM hoặc dịch vụ tính phí. Chọn riêng thư mục video, kết nối chỉ được bật sau kiểm tra.", "Install once: OCR, speech recognition, VAD and audio separation. Downloads require your Install click; no hosted VLM or paid services. Choose a video directory and enable the connection only after testing.")}</p>
    {!bridge || state && !state.supported ? <p className="text-xs">{lx("Mở ứng dụng desktop Windows để cài bộ local.", "Open the Windows desktop app for local setup.")}</p> : <>
      {item?.installed && ready ? <p role="status">{lx("Bộ local đầy đủ đã được kiểm tra.","Verified full local runtime.")}</p> :
      <button disabled={busy || working || !state || !item} className={button} onClick={() => void install()}>{working ? lx("Đang cài / tải mô hình…","Installing / downloading models…") : lx("Cài phần còn thiếu","Install missing components")}</button>}
      {working && <p role="status">{item?.job?.step}{typeof item?.job?.progress==="number" ? ` ${Math.round(item.job.progress*100)}%` : ""}</p>}
      {item?.job?.status==="error" && <p role="alert">{item.job.message}</p>}
      {ready && (!server || editing) && <>
        <ul className="text-xs space-y-1">{folders.map((f,i)=><li key={f}><span>root{i+1}: {f}</span> <button className={button} disabled={busy} onClick={()=>setFolders(old=>old.filter(x=>x!==f))}>{lx("Bỏ","Remove")}</button></li>)}</ul>
        <button className={button} disabled={busy || !desktop?.pickFolder || folders.length>=16} onClick={()=>void addFolder()}>{lx("Thêm thư mục video","Add video folder")}</button>
        <button className={button} disabled={busy || !folders.length} onClick={()=>void configure()}>{editing?lx("Lưu danh sách thay thế và kiểm tra","Save replacement folders and test"):lx("Tạo kết nối MCP","Create MCP connection")}</button>
        {editing && <button className={button} disabled={busy} onClick={()=>{setEditing(false);setFolders([]);}}>{lx("Hủy","Cancel")}</button>}
      </>}
      {ready && server && !editing && <button className={button} disabled={busy || server.enabled} onClick={()=>{setEditing(true);setFolders([]);setVerified(false);}}>{lx("Chọn lại danh sách thư mục (khi MCP đã tắt)","Replace folder list (when MCP disabled)")}</button>}
      {server && <p className="text-xs">{server.enabled ? lx("MCP đang bật; gán riêng plugin và quyền công cụ cho bot cần dùng.","MCP enabled; assign the plugin and tool grants to the intended bot.") : lx("MCP đã tạo nhưng chưa bật.","MCP created but disabled.")}</p>}
      {server?.enabled && <button className={button} disabled={busy} onClick={async()=>{setBusy(true);setError("");setVerified(false);try{const result=await api<{servers:Server[]}>(`/api/mcp/servers/${serverName}`,{method:"PATCH",body:JSON.stringify({enabled:false})});const changed=result.servers?.find(s=>s.name===serverName);if(!changed||changed.enabled)throw new Error("Disable not verified.");setServer(changed);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}}>{lx("Tắt kết nối MCP","Disable MCP connection")}</button>}
      {server && ready && !editing && !verified && <button className={button} disabled={busy} onClick={() => void verify()}>{lx("Kiểm tra kết nối","Test connection")}</button>}
      {server && !editing && verified && !server.enabled && <button className={button} disabled={busy} onClick={() => void enable()}>{lx("Bật kết nối MCP đã kiểm tra","Enable verified MCP connection")}</button>}
    </>}
    {error && <p role="alert" className="text-danger text-xs">{error}</p>}
  </section>;
}
