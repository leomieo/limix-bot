import { useEffect, useRef, useState } from "react";
import { api } from "@/state/store";
import { pluginText as line } from "@/lib/hybrid-plugin-ui";

const name="limix-explainer-video";
const button="rounded-lg bg-control px-3 py-1.5 text-sm text-ink disabled:opacity-50 hover:bg-raised-hover";
const required=["explainer_capabilities","explainer_create_project","explainer_render","explainer_status","explainer_project"];
type Connection={ type:"stdio"; command:string; args:string[] };
type Server={name:string;enabled?:boolean;command?:string;args?:string[]};
export function parseExplainerSetupConfig(raw:string):Connection {
  const doc=JSON.parse(raw.replace(/^\uFEFF/,""));
  const servers=doc?.mcpServers;
  const c=servers?.[name];
  if(!servers||Object.keys(servers).length!==1||Object.keys(doc).length!==1||!c||Object.keys(c).some(k=>!["type","command","args"].includes(k))||c.type!=="stdio"||typeof c.command!=="string"||!Array.isArray(c.args)||c.args.length!==2)throw Error("Invalid Explainer Video setup JSON");
  const absolute=(v:unknown)=>typeof v==="string"&&/^[a-zA-Z]:[\\/]/.test(v)&&!/[\r\n\u0000]/.test(v)&&!v.split(/[\\/]/).includes("..");
  if(!absolute(c.command)||!absolute(c.args[0])||!absolute(c.args[1])||!/[\\/]node\.exe$/i.test(c.command)||!/[\\/]Runtime[\\/]server\.mjs$/i.test(c.args[0])||!/[\\/]Local config[\\/]explainer\.local\.json$/i.test(c.args[1]))throw Error("Unexpected local tool paths");
  return {type:"stdio",command:c.command,args:c.args};
}
export function ExplainerVideoPluginSetup({cloud}:{cloud:boolean}){
  const [server,setServer]=useState<Server>();
  const [config,setConfig]=useState<Connection>();
  const [busy,setBusy]=useState(false),[verified,setVerified]=useState(false),[error,setError]=useState("");
  const file=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(cloud)return;let cancelled=false;api<{servers:Server[]}>("/api/mcp/servers").then(r=>{if(!cancelled)setServer(r.servers?.find(s=>s.name===name));}).catch(e=>{if(!cancelled)setError(String(e.message??e))});return()=>{cancelled=true}},[cloud]);
  async function perform(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError("");try{await fn()}catch(e){setError(e instanceof Error?e.message:String(e))}finally{setBusy(false)}}
  async function add(){if(!config||server)return;await perform(async()=>{const existing=await api<{servers:Server[]}>("/api/mcp/servers");if(existing.servers?.some(s=>s.name===name))throw Error("A connection already exists; review it in MCP settings.");
    await api("/api/mcp/servers/import",{method:"POST",body:JSON.stringify({json:JSON.stringify({mcpServers:{[name]:config}})})});
    const list=await api<{servers:Server[]}>("/api/mcp/servers");const found=list.servers?.find(s=>s.name===name);if(!found||found.enabled)throw Error("Expected disabled imported connection");setServer(found);setConfig(undefined);setVerified(false);
  })}
  async function test(){await perform(async()=>{setVerified(false);const result=await api<{ok?:boolean;tools?:{name:string}[];error?:string}>("/api/mcp/servers/"+name+"/test",{method:"POST"});if(!result.ok||!required.every(n=>result.tools?.some(t=>t.name===n)))throw Error(result.error||"Explainer MCP tool inventory is incomplete");setVerified(true);})}
  async function enable(){if(!verified||server?.enabled)return;await perform(async()=>{const result=await api<{servers:Server[]}>("/api/mcp/servers/"+name,{method:"PATCH",body:JSON.stringify({enabled:true})});const found=result.servers?.find(s=>s.name===name);if(!found?.enabled)throw Error("Enable was not verified");setServer(found);})}
  return <section data-explainer-setup className="space-y-2 rounded-xl border border-hairline/50 p-3">
    <h5 className="font-medium text-sm">{line("Thiết lập Explainer Video local","Set up local Explainer Video")}</h5>
    {cloud?<p className="text-xs">{line("Bộ render chạy trên PC Windows, không cài công cụ nặng lên Cloud.","The renderer runs on the Windows PC, not on Cloud.")}</p>:<>
      {!server&&<><p className="text-xs text-ink-secondary">{line("Giải nén gói Explainer Video và chạy Setup.cmd một lần. Chỉ cài phần thiếu khi anh/chị xác nhận. Sau đó chọn file kết nối mà Setup đã tạo, không cần nhập lệnh thủ công.","Extract the package and run Setup.cmd once. Install missing components only on confirmation. Then select the generated connection file instead of typing commands.")}</p>
      <input ref={file} type="file" accept=".json,application/json" hidden aria-label={line("File kết nối Explainer Video","Explainer connection file")} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";setConfig(undefined);if(!f)return;void perform(async()=>{if(f.size>32*1024)throw Error("Setup JSON exceeds 32 KiB");setConfig(parseExplainerSetupConfig(await f.text()));})}}/>
      <button className={button} disabled={busy} onClick={()=>file.current?.click()}>{line("Chọn file kết nối từ Setup","Choose connection file from Setup")}</button>
      {config&&<div className="space-y-1 text-xs"><p className="break-all">{config.command} · {config.args.join(" · ")}</p><button className={button} disabled={busy} onClick={()=>void add()}>{line("Tạo kết nối MCP (chưa bật)","Create disabled MCP connection")}</button></div>}</>}
      {server&&!verified&&<button className={button} disabled={busy} onClick={()=>void test()}>{line("Kiểm tra kết nối","Test connection")}</button>}
      {server&&verified&&!server.enabled&&<button className={button} disabled={busy} onClick={()=>void enable()}>{line("Bật kết nối đã kiểm tra","Enable verified connection")}</button>}
      {server&&<p className="text-xs">{server.enabled?line("MCP đã bật; chọn bot và cấp quyền công cụ. Dùng explainer_capabilities để kiểm tra runtime.","MCP enabled; select a bot and grant tools. Use explainer_capabilities to check runtime.") : line("MCP đã tạo, chưa bật.","Connection created, not enabled.")}</p>}
    </>}
    {error&&<p role="alert" className="text-danger text-xs">{error}</p>}
  </section>;
}
