import { useState } from "react";
import { api } from "@/state/store";
import { pluginButton, pluginField, pluginText as l } from "@/lib/hybrid-plugin-ui";
import { cliExample, cliImage, officeContract, officeRevision } from "../../shared/cli-contract";
import type { InstalledPlugin } from "../../shared/plugin-hub";
import catalog from "../../shared/cli-hub-index.json";

export default function CliTools({ bots, installed, busy, build }: {
  bots: { id: string; name: string }[]; installed: InstalledPlugin[]; busy: boolean; build: (contract: unknown) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [raw, setRaw] = useState(JSON.stringify(cliExample, null, 2));
  const [brief, setBrief] = useState("");
  const [writer, setWriter] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [index,setIndex] = useState(catalog);
  const [commit,setCommit] = useState(officeRevision);
  const [syncing,setSyncing] = useState(false);
  const [hostTools,setHostTools] = useState<string[]>();
  const [repos,setRepos] = useState<{name:string;description:string;stars:number}[]>();
  async function find(source:"github"|"local") {
    setSyncing(true);
    setError("");
    try {
      if (source === "local") setHostTools((await api<{names:string[]}>("/api/limix/plugins/cli-local")).names);
      else setRepos((await api<{repositories:NonNullable<typeof repos>}>("/api/limix/plugins/cli-github?q="+encodeURIComponent(query))).repositories);
    } catch { setError(l("Không đọc được nguồn công cụ đã chọn.", "The selected discovery source is unavailable.")); }
    finally {setSyncing(false);}
  }
  const q = query.trim().toLowerCase();
  const aliases:Record<string,string> = {"văn bản":"office", "tài liệu":"office", "chỉnh sửa ảnh":"image", "đồ họa vector":"inkscape", "mô hình 3d":"blender"};
  const term = Object.entries(aliases).find(([phrase])=>q.includes(phrase))?.[1] ?? q;
  async function sync() {
    setSyncing(true);
    setError("");
    try {
      const result = await api<{commit:string;tools:typeof catalog}>("/api/limix/plugins/cli-hub");
      setIndex(result.tools);
      setCommit(result.commit);
    } catch { setError(l("Chưa tải được chỉ mục CLI-Hub. Bạn vẫn có thể tìm trong bản đã lưu.", "Could not refresh CLI-Hub. The cached index remains available.")); }
    finally { setSyncing(false); }
  }
  const matches = index.filter(row => [row.display_name, row.name, row.category, row.description].join(" ").toLowerCase().includes(term));
  const local = installed.filter(row => row.id.startsWith("cli.") && [row.id, row.description.vi, row.description.en].join(" ").toLowerCase().includes(q));
  async function draft() {
    setGenerating(true);
    setError("");
    try {
      const result = await api<{contract:unknown}>("/api/limix/plugins/cli-draft", {method:"POST",body:JSON.stringify({botId:writer,description:brief})});
      setRaw(JSON.stringify(result.contract, null, 2));
    } catch { setError(l("Bot chưa tạo được hợp đồng CLI hợp lệ.", "The bot could not generate a valid CLI contract.")); }
    finally { setGenerating(false); }
  }
  return <div className="space-y-3">
    <label className="grid gap-1">{l("Tìm công cụ theo tên hoặc chức năng","Find tools by name or capability")}
      <input className={pluginField} value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {local.map(row=><article key={row.sha256} className="rounded-lg border border-hairline p-2">
      {row.id} · {row.version} · {l("Đã cài","Installed")} · Linux / Windows (Docker)
      <p>{l("Bot được gán trực tiếp","Direct bot assignments")} · {bots.filter(b=>row.bots[b.id]).map(b=>b.name).join(", ") || "—"}</p>
    </article>)}
    <button type="button" disabled={syncing} className={pluginButton} onClick={()=>void sync()}>{syncing ? l("Đang đồng bộ…","Refreshing…") : l("Cập nhật chỉ mục CLI-Hub","Refresh CLI-Hub index")}</button>
    <small className="ml-2">Git · {commit.slice(0,12)}</small>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={pluginButton} disabled={syncing} onClick={()=>void find("local")}>{l("Kiểm tra CLI có trên máy chủ","Check host CLI installations")}</button>
      <button type="button" className={pluginButton} disabled={syncing || q.length < 2 || q.length > 96} onClick={()=>void find("github")}>{l("Tìm từ khóa trên GitHub","Search GitHub for this query")}</button>
    </div>
    {hostTools && <p>{l("CLI tìm thấy trong PATH của máy chủ","CLI names found on the host PATH")} · {hostTools.join(", ") || l("Không có trong danh sách hỗ trợ","None from the supported list")}</p>}
    {repos && <ul>{repos.length ? repos.map(repo=><li key={repo.name}><a className="underline" href={"https://github.com/"+repo.name} target="_blank" rel="noreferrer">{repo.name}</a> · {repo.stars} ★ · {l("Chưa kiểm duyệt","Unreviewed")}<p>{repo.description}</p></li>) : <li>{l("Không tìm thấy kho phù hợp.","No matching repositories.")}</li>}</ul>}
    <details><summary>CLI-Hub · {matches.length} {l("kết quả","results")}</summary>
      <ul className="max-h-64 overflow-auto">{matches.map(row=><li key={row.name} className="border-b border-hairline py-2">
        <strong>{row.display_name} · {row.version}</strong> · {l("Chưa kiểm duyệt","Unreviewed")}
        <p>{row.description}</p><small>{row.requires}</small>
        {row.name === "libreoffice" && <p>{l("Bản đã ghim cho ODT", "Pinned ODT adapter")} · {officeContract.version} · {officeRevision.slice(0,12)}</p>}
        {row.name === "libreoffice" && <button type="button" className={pluginButton} disabled={busy} onClick={()=>void build(officeContract)}>{l("Kiểm thử và gửi duyệt lệnh tạo tệp ODT", "Test and submit the ODT creation command")}</button>}
      </li>)}</ul></details>
    <details open><summary>{l("Tạo và kiểm thử CLI xử lý văn bản","Build and test a text CLI")}</summary>
      <p className="text-sm">{l("Docker phải chạy Linux containers và có sẵn ảnh Python sau.","Docker must run Linux containers with this Python image available.")}</p>
      <code className="break-all">docker pull {cliImage}</code>
      <label className="mt-2 grid gap-1">{l("Bot tạo CLI","CLI author")}<select className={pluginField} value={writer} onChange={e=>setWriter(e.target.value)}>
        <option value="">{l("Chọn bot","Choose bot")}</option>{bots.map(bot=><option key={bot.id} value={bot.id}>{bot.name}</option>)}</select></label>
      <label className="grid gap-1">{l("Mã nguồn hoặc yêu cầu biến đổi văn bản","Source or text transformation request")}
        <textarea className={pluginField} maxLength={4000} value={brief} onChange={e=>setBrief(e.target.value)}/></label>
      <button type="button" className={pluginButton} disabled={!writer || !brief.trim() || busy || generating} onClick={()=>void draft()}>{generating ? l("Đang tạo…","Generating…") : l("Tạo bản nháp","Generate draft")}</button>
      <label className="grid gap-1">{l("Hợp đồng lệnh và ca kiểm thử (JSON)","Command contract and test cases (JSON)")}
        <textarea className={pluginField} rows={10} maxLength={64000} value={raw} onChange={e=>setRaw(e.target.value)} /></label>
      <button type="button" className={pluginButton} disabled={busy || generating} onClick={()=>{setError("");try {void build(JSON.parse(raw));} catch {setError(l("JSON không hợp lệ.","Invalid JSON."));}}}>
        {busy ? l("Đang kiểm thử…","Testing…") : l("Kiểm thử và gửi duyệt","Test and submit for review")}</button>
    </details>
    {error && <p role="alert" className="text-danger">{error}</p>}
  </div>;
}
