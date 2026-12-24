import { useEffect, useRef, useState } from "react";
import { api } from "@/state/api";
import { lx } from "@/lib/limix-text";
import { limixTools } from "./LimixToolsDialog";

type Entry = { id?: string; name: string; kind: string; status: string; installable?: boolean; packages?: string[]; job?: { status: string; message?: string | null } | null };
type Snapshot = { supported: boolean; skillScan?: { error?: string; requirements?: Entry[] } | null };
const packages = [{ bin:"defuddle", pkg:"defuddle@0.19.13" }, {bin:"knap",pkg:"knap@0.6.0"},{bin:"ob",pkg:"obsidian-headless@0.0.14"}] as const;
const button = "rounded-lg bg-control px-3 py-1.5 text-sm text-ink disabled:opacity-50 hover:bg-raised-hover";

export function KnowledgePluginSetup({cloud = false}: {cloud?: boolean}) {
  const bridge = limixTools();
  const [snapshot,setSnapshot] = useState<Snapshot>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const operation = useRef(false);
  const mounted = useRef(true);
  const read = async (scan: boolean): Promise<Snapshot | undefined> => cloud
    ? api<Snapshot>("/api/limix/cloud-skill-tools")
    : scan ? bridge?.scan?.() ?? bridge?.state() : bridge?.state();
  async function refresh(scan = true) {
    if (operation.current) return;
    operation.current = true;setBusy(true);setError("");
    try {const next=await read(scan);if(mounted.current)setSnapshot(next);}
    catch(e){if(mounted.current)setError(e instanceof Error ? e.message:String(e));}
    finally{operation.current=false;if(mounted.current)setBusy(false);}
  }
  useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;};},[cloud,bridge]);
  const rows = snapshot?.skillScan?.requirements ?? [];
  const binRow = (bin:string) => rows.find(row=>row.kind==="bin" && row.name===bin && row.status==="found") ?? rows.find(row=>row.kind==="bin"&&row.name===bin && row.installable && row.id) ?? rows.find(row=>row.kind==="bin"&&row.name===bin);
  const working = packages.some(p=>binRow(p.bin)?.job?.status==="working");
  useEffect(()=>{if(!working)return;const timer=setInterval(()=>void refresh(false),1500);return()=>clearInterval(timer);},[working,cloud,bridge]);
  async function install(bin: string) {
    const row = binRow(bin);
    if(operation.current || working || !row?.id || !row.installable || row.status!=="missing")return;
    const tool = packages.find(p=>p.bin===bin);
    if(!tool)return;
    if(!cloud && (!bridge?.installRequirements || row.packages?.length !== 1 || row.packages[0]!==tool.pkg)) {
      setError(lx("Cần cập nhật Limix Bot trước khi cài gói được ghim.", "Update Limix Bot for the pinned installer."));return;
    }
    operation.current=true;setBusy(true);setError("");
    try{
      const next=cloud ? await api<Snapshot>("/api/limix/cloud-skill-tools",{method:"POST",body:JSON.stringify({ids:[row.id]})}) : await bridge!.installRequirements!([row.id],"");
      if(mounted.current)setSnapshot(next);
    }catch(e){if(mounted.current)setError(e instanceof Error?e.message:String(e));}
    finally{operation.current=false;if(mounted.current)setBusy(false);}
  }
  return <section data-knowledge-plugin-setup className="space-y-2 rounded-xl border border-hairline/50 p-3">
    <h4 className="font-medium text-sm">{lx("Thiết lập Kho Tri Thức","Prepare Knowledge Vault")}</h4>
    <p className="text-xs text-ink-secondary">{lx("Kho tài liệu, Markdown, Bases và JSON Canvas dùng được mà không cài thêm phần mềm. Chỉ cài công cụ tùy chọn còn thiếu khi bấm Cài đặt; không tự cấp quyền bot, đồng bộ hay đăng nhập.","Vault documents, Markdown, Bases and JSON Canvas require no extra software. Install optional missing tools only by clicking Install; no automatic bot grants, sync or login.")}</p>
    {!bridge && !cloud && <p>{lx("Mở Limix Bot trên desktop để cài công cụ cục bộ.","Open Limix Bot desktop to install local tools.")}</p>}
    {snapshot?.skillScan?.error && <p role="alert" className="text-danger text-xs">{snapshot.skillScan.error}</p>}
    {packages.map(tool=>{
      const row=binRow(tool.bin);
      return <div className="flex flex-wrap items-center gap-2" key={tool.bin}>
        <span className="text-sm font-medium">{tool.pkg}</span>
        <span className="text-xs text-ink-secondary">{row?.status==="found"?lx("Đã tìm thấy","Found"):row?.status==="missing"?lx("Còn thiếu","Missing"):lx("Chưa kiểm tra","Not checked")}</span>
        {row?.status==="missing"&&row.installable&&<button className={button} disabled={busy||working||!snapshot?.supported} onClick={()=>void install(tool.bin)}>{lx("Cài đặt","Install")} {tool.bin}</button>}
        {row?.job?.status==="working"&&<span role="status">{lx("Đang cài","Installing")}</span>}
        {row?.job?.status==="error"&&<span role="alert" className="text-danger text-xs">{row.job.message}</span>}
      </div>;
    })}
    <p className="text-xs">{lx("Obsidian CLI: cần ứng dụng Obsidian đang chạy và bật CLI trong Settings. Sync/Publish qua Headless cần tài khoản và dịch vụ riêng; không tự đăng nhập hay kết nối vault.","Obsidian CLI requires a running Obsidian app with CLI enabled in Settings. Headless Sync/Publish needs a separate account/subscription; no automatic login or vault connection.")}</p>
    {!cloud&&<a className={button} href="https://obsidian.md/download" target="_blank" rel="noreferrer noopener">{binRow("obsidian")?.status==="found"?lx("Tải hoặc cập nhật Obsidian","Download/update Obsidian"):lx("Cài Obsidian từ trang chính thức","Install Obsidian from official site")}</a>}
    {(bridge||cloud)&&<button className={button} disabled={busy||working} onClick={()=>void refresh()}>{lx("Kiểm tra lại","Check again")}</button>}
    {error&&<p role="alert" className="text-danger text-xs">{error}</p>}
  </section>;
}
