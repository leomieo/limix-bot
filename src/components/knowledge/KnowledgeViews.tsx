import { useCallback, useEffect, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import { lx } from "@/lib/limix-text";
import { DocumentDetail } from "./KnowledgeDocuments";
import { button, caption, card, field, primary, statusText, useOperation, useResource, type Call, type DocumentRow, type Settings } from "./client";

export function KnowledgeSources({ call, settings }: { call: Call; settings: Settings }) {
  const [revision, setRevision] = useState(0);
  const [url, setUrl] = useState("");
  const [archive, setArchive] = useState(false);
  const [doc, setDoc] = useState("");
  const [page, setPage] = useState(0);
  const [notice, setNotice] = useState("");
  const operation = useOperation();
  const sources = useResource(useCallback(signal => call<{ documents: DocumentRow[] }>("list_sources", { limit: 25, offset: 25 * page }, signal), [call, revision, page]));
  if (doc) return <DocumentDetail id={doc} settings={settings} call={call} close={() => { setDoc(""); setRevision(v => v + 1); }}/>;
  return <section className="space-y-3">
    {settings.collection && settings.canWrite && <form className={card} onSubmit={event => {
      event.preventDefault();
      setNotice("");
      void operation.run(async () => {
        const answer = await call<{ document_id: string; archived: boolean }>("ingest", { url: url.trim(), archive: settings.archive && archive });
        setNotice(answer.archived ? lx("Đã lưu nguồn và bản HTML ngoại tuyến.", "Saved the source and its offline HTML.") : lx("Đã lưu nguồn.", "Source saved."));
        setUrl(""); setPage(0); setRevision(v => v + 1);
      });
    }}><label className="block text-sm">{lx("URL nguồn công khai", "Public source URL")}<input required type="url" maxLength={2048} className={field} value={url} onChange={e => setUrl(e.target.value)}/></label>
      {settings.archive && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={archive} onChange={e => setArchive(e.target.checked)}/>{lx("Lưu thêm bản HTML ngoại tuyến", "Keep an offline HTML copy")}</label>}
      <button className={primary} disabled={operation.busy || !url.trim()}>{operation.busy ? lx("Đang thu thập…", "Collecting…") : lx("Thu thập nguồn", "Collect source")}</button>
    </form>}
    {!settings.collection && <p className={caption}>{lx("Bật Thu thập website trong Cài đặt để thêm nguồn từ URL.", "Enable website collection in Settings to add a source by URL.")}</p>}
    {operation.error && <p role="alert" className="text-danger">{operation.error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    <div className="flex items-center justify-between"><h4 className="font-medium">{lx("Nguồn đã lưu", "Saved sources")}</h4>
      <button type="button" className={button} onClick={() => setRevision(v => v + 1)}><RefreshCw size={14}/>{lx("Làm mới", "Refresh")}</button></div>
    {sources?.error && <p role="alert" className="text-danger">{sources.error}</p>}
    {sources?.value?.documents.length === 0 && <p className={caption}>{lx("Chưa có nguồn ở trang này.", "No sources on this page.")}</p>}
    <ul className="divide-y divide-hairline">{sources?.value?.documents.map(source => <li key={source.document_id}>
      <button className="w-full rounded-lg p-2 text-left hover:bg-control" onClick={() => setDoc(source.document_id)}>
        <span className="block break-words text-sm font-medium">{source.title}</span><span className={caption + " block break-all"}>{source.source_url}</span>
        <span className={caption}>{statusText(source.verification_status)} · v{source.version}</span>
      </button></li>)}</ul>
    {(page > 0 || sources?.value?.documents.length === 25) && <div className="flex gap-2"><button className={button} disabled={!page} onClick={() => setPage(v => v - 1)}>{lx("Trang trước", "Previous page")}</button>
      <button className={button} disabled={sources?.value?.documents.length !== 25} onClick={() => setPage(v => v + 1)}>{lx("Trang sau", "Next page")}</button></div>}
    {settings.collection && <CollectionJobs call={call} canWrite={settings.canWrite} active={operation.busy} revision={revision} onChange={() => setRevision(v => v + 1)}/>}
  </section>;
}

type Job = { job_id: string; source_url: string; archive: boolean; status: string; updated_at: string; steps: { stage: string; status: string; attempts: number }[] };
function jobStatus(status: string) {
  const words: Record<string, string> = { new: lx("Mới", "New"), done: lx("Hoàn tất", "Completed"), running: lx("Đang chạy", "Running"), cancelled: lx("Đã hủy", "Cancelled"), failed: lx("Lỗi", "Failed"), skipped: lx("Bỏ qua", "Skipped") };
  return words[status] ?? status;
}

function CollectionJobs({ call, canWrite, active, revision, onChange }: { call: Call; canWrite: boolean; active: boolean; revision: number; onChange: () => void }) {
  const [tick, setTick] = useState(0);
  const op = useOperation();
  const cancel = useOperation();
  useEffect(() => {
    if (!active && !op.busy) return;
    const timer = setInterval(() => { if (!document.hidden) setTick(v => v + 1); }, 3000);
    return () => clearInterval(timer);
  }, [active, op.busy]);
  const state = useResource(useCallback(signal => call<{ jobs: Job[] }>("jobs", {}, signal), [call, revision, tick]));
  return <div className={card}><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-medium">{lx("Quy trình thu thập", "Collection jobs")}</h4>
    <button className={button} onClick={() => setTick(v => v + 1)}>{lx("Cập nhật trạng thái", "Refresh jobs")}</button></div>
    {state?.value?.jobs.length === 0 && <p className={caption}>{lx("Chưa có lần thu thập nào.", "No collection jobs yet.")}</p>}
    {state?.value?.jobs.map(job => <details key={job.job_id} className="rounded border border-hairline px-2 py-1.5 text-sm">
      <summary className="cursor-pointer break-all">{jobStatus(job.status)} · {job.source_url}</summary>
      <p className={caption}>{new Date(job.updated_at).toLocaleString()}</p>
      <ol className={caption}>{job.steps.map(step => <li key={step.stage}>{step.stage} · {jobStatus(step.status)} · {step.attempts}</li>)}</ol>
      {canWrite && job.status === "running" && <button className={button} disabled={cancel.busy} onClick={() => void cancel.run(async () => { await call("cancel", { job_id: job.job_id }); onChange(); })}>{lx("Hủy quy trình", "Cancel job")}</button>}
      {canWrite && ["failed", "cancelled"].includes(job.status) && <button className={button} disabled={op.busy} onClick={() => void op.run(async () => {
        await call("ingest", { url: job.source_url, archive: job.archive }); onChange();
      })}>{lx("Tiếp tục thu thập", "Resume collection")}</button>}
    </details>)}
    {(op.error || cancel.error || state?.error) && <p role="alert" className="text-danger">{op.error || cancel.error || state?.error}</p>}
  </div>;
}

export function KnowledgeGraph({ call }: { call: Call }) {
  const graph = useResource(useCallback(signal => call<{ nodes: { id: string; title: string }[]; edges: { from: string; to: string }[] }>("graph", { limit: 100 }, signal), [call]));
  if (graph?.error) return <p role="alert">{graph.error}</p>;
  if (!graph?.value) return <p role="status">{lx("Đang đọc liên kết…", "Loading links…")}</p>;
  const { nodes, edges } = graph.value;
  const names = new Map(nodes.map(n => [n.id, n.title]));
  return <section className={card}><h4 className="font-medium">{lx("Mạng lưới tri thức", "Knowledge graph")}</h4>
    <p className={caption}>{nodes.length} {lx("tài liệu", "documents")} · {edges.length} {lx("liên kết", "links")}</p>
    <ul className="space-y-2">{edges.map(edge => <li key={edge.from + "/" + edge.to} className="flex flex-wrap items-center gap-2 text-sm">
      <span>{names.get(edge.from)}</span><ArrowRight size={15} aria-label={lx("Liên kết đến", "Links to")}/><span>{names.get(edge.to)}</span></li>)}</ul>
    {!edges.length && <p className={caption}>{lx("Mở một tài liệu để liên kết tới tài liệu khác trong kho.", "Open a document to link it to another document in the vault.")}</p>}
  </section>;
}

export function KnowledgeMemory({ call, settings, openMemory }: { call: Call; settings: Settings; openMemory: () => void }) {
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [results, setResults] = useState<{ path: string; snippet: string }[]>();
  const [review, setReview] = useState<{ duplicates: number; expired: number; possible_conflicts: { first: string; second: string }[] }>();
  const [notice, setNotice] = useState("");
  const operation = useOperation();
  return <section className="space-y-3">
    <form className={card} onSubmit={event => { event.preventDefault(); void operation.run(async () => {
      const { results } = await call<{ results: { path: string; snippet: string }[] }>("memory_recall", { query, limit: 12 }); setResults(results);
    }); }}><label className="block text-sm">{lx("Tìm trong bộ nhớ", "Search memory")}<input required type="search" maxLength={400} className={field} value={query} onChange={e => setQuery(e.target.value)}/></label>
      <button className={button} disabled={operation.busy || !query.trim()}>{lx("Tìm ký ức", "Recall")}</button>
      {results?.length === 0 && <p className={caption}>{lx("Không tìm thấy ký ức phù hợp.", "No matching memories.")}</p>}
      {results?.map((row, index) => <div key={row.path + index}><p className={caption}>{row.path}</p><p className="whitespace-pre-wrap break-words text-sm">{row.snippet}</p></div>)}
    </form>
    {settings.canWriteMemory && <form className={card} onSubmit={event => { event.preventDefault(); void operation.run(async () => {
      const result = await call<{ duplicate: boolean }>("memory_store", { text: note }); setNote(""); setResults(undefined); setReview(undefined);
      setNotice(result.duplicate ? lx("Ký ức này đã có.", "This memory already exists.") : lx("Đã ghi vào bộ nhớ của bot.", "Saved to the bot’s memory."));
    }); }}><label className="block text-sm">{lx("Thông tin cần ghi nhớ", "Fact to remember")}<textarea required rows={3} maxLength={1000} className={field} value={note} onChange={e => { setNote(e.target.value); setNotice(""); }}/></label>
      <button className={primary} disabled={operation.busy || !note.trim()}>{lx("Lưu ký ức", "Save memory")}</button>
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </form>}
    <div className={card}><div className="flex flex-wrap gap-2">
      <button className={button} disabled={operation.busy} onClick={() => void operation.run(async () => setReview(await call("memory_consolidate")))}>{lx("Rà soát ký ức", "Review memories")}</button>
      <button className={button} onClick={openMemory}>{lx("Quản lý sổ nhớ của bot", "Manage bot memory")}</button>
    </div>
    {review && <><p className="text-sm">{lx("Trùng lặp", "Duplicates")} · {review.duplicates}　{lx("Hết hạn", "Expired")} · {review.expired}　{lx("Có thể mâu thuẫn", "Potential conflicts")} · {review.possible_conflicts.length}</p>
      {review.possible_conflicts.map((pair, index) => <p className={caption} key={index}>{pair.first}<br/>{pair.second}</p>)}</>}
    </div>
    {operation.error && <p role="alert" className="text-danger">{operation.error}</p>}
  </section>;
}
