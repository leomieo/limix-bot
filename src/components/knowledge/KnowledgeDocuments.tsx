import { useCallback, useState } from "react";
import { ChevronLeft, FileText, Plus, Search } from "lucide-react";
import { lx } from "@/lib/limix-text";
import { useStore } from "@/state/store";
import { button, caption, card, field, primary, statusText, useOperation, useResource, type Call, type DocumentData, type DocumentRow, type SearchHit, type Settings } from "./client";

const pageSize = 25;
const offlinePolicy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'">';

export function KnowledgeDocuments({ call, settings }: { call: Call; settings: Settings }) {
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [approved, setApproved] = useState(false);
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const list = useResource(useCallback(async (signal) => {
    const args = { limit: pageSize, verified_only: approved };
    if (term) {
      const answer = await call<{ results: SearchHit[]; estimated_tokens: number }>("search", { ...args, query: term, token_budget: 1200 }, signal);
      return { rows: answer.results, tokens: answer.estimated_tokens };
    }
    const answer = await call<{ documents: DocumentRow[] }>("list", { ...args, offset: page * pageSize }, signal);
    return { rows: answer.documents, tokens: undefined };
  }, [call, term, approved, page, revision]));
  if (selected) return <DocumentDetail key={selected} id={selected} call={call} settings={settings} close={() => { setSelected(""); setRevision(v => v + 1); }}/>;
  return <section className="space-y-3">
    <form className="flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); setPage(0); setTerm(query.trim()); setRevision(v => v + 1); }}>
      <label className="relative min-w-40 flex-1"><Search className="absolute left-3 top-2.5 text-ink-secondary" size={15}/>
        <input type="search" maxLength={400} className={field + " pl-9"} aria-label={lx("Tìm tri thức", "Search knowledge")} placeholder={lx("Tìm tri thức…", "Search knowledge…")} value={query} onChange={e => setQuery(e.target.value)}/></label>
      <button className={button}>{lx("Tìm", "Search")}</button>
      {settings.canWrite && <button type="button" className={primary} onClick={() => setSelected("new")}><Plus size={15}/>{lx("Tạo tài liệu", "New document")}</button>}
    </form>
    <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={approved} onChange={e => { setApproved(e.target.checked); setPage(0); }}/>{lx("Chỉ tài liệu đã duyệt", "Verified documents only")}</label>
    {list?.error && <p role="alert" className="text-danger">{list.error}</p>}
    {!list && <p role="status" className={caption}>{lx("Đang tải tài liệu…", "Loading documents…")}</p>}
    {list?.value && <>
      {list.value.tokens !== undefined && <p className={caption}>{lx("Token ước tính cho các trích đoạn", "Estimated tokens in retrieved snippets")} · {list.value.tokens}</p>}
      {!list.value.rows.length && <p className={card}>{term || approved ? lx("Không tìm thấy tài liệu phù hợp.", "No matching documents.") : lx("Chưa có tài liệu ở trang này.", "No documents on this page.")}</p>}
      <ul className="divide-y divide-hairline">{list.value.rows.map(row => <li key={row.document_id + ("start_line" in row ? "-" + row.start_line : "")}>
        <button type="button" className="flex w-full items-start gap-3 rounded-lg px-2 py-3 text-left hover:bg-control" onClick={() => setSelected(row.document_id)}>
          <FileText size={18} className="mt-0.5 shrink-0 text-ink-secondary"/><span className="min-w-0">
            <span className="block break-words text-sm font-medium">{row.title}</span>
            <span className={caption}>v{row.version} · {statusText(row.verification_status)}{"start_line" in row && " · " + lx("Dòng ", "Lines ") + row.start_line + "–" + row.end_line}</span>
            {"snippet" in row && <span className="mt-1 block whitespace-pre-wrap break-words text-sm">{row.snippet}</span>}
          </span></button>
      </li>)}</ul>
      {!term && (page > 0 || list.value.rows.length === pageSize) && <div className="flex justify-between gap-2">
        <button className={button} disabled={page === 0} onClick={() => setPage(p => p - 1)}>{lx("Trang trước", "Previous page")}</button>
        <button className={button} disabled={list.value.rows.length < pageSize} onClick={() => setPage(p => p + 1)}>{lx("Trang sau", "Next page")}</button>
      </div>}
    </>}
  </section>;
}

export function DocumentDetail({ id, call, close, settings }: { id: string; call: Call; close: () => void; settings: Settings }) {
  const [revision, setRevision] = useState(0);
  const read = useResource(useCallback(async signal => id === "new" ? null : (await call<{ document: DocumentData }>("read", { document_id: id }, signal)).document, [id, call, revision]));
  if (read?.value === undefined) return <div className={card}><button className={button} onClick={close}>{lx("Danh sách tài liệu", "Documents")}</button>
    {read?.error ? <p role="alert">{read.error}</p> : <p role="status">{lx("Đang mở…", "Opening…")}</p>}</div>;
  return <DocumentEditor key={read.value?.version ?? "new"} doc={read.value} settings={settings} call={call} close={close} refresh={() => setRevision(v => v + 1)}/>;
}

function DocumentEditor({ doc, settings, call, close, refresh }: { doc: DocumentData | null; settings: Settings; call: Call; close: () => void; refresh: () => void }) {
  const { state } = useStore();
  const [readers, setReaders] = useState(doc?.reader_bot_ids ?? []);
  const [title, setTitle] = useState(doc?.title ?? "");
  const [body, setBody] = useState(doc?.body ?? "");
  const [tags, setTags] = useState(doc?.tags.join(", ") ?? "");
  const [format, setFormat] = useState<DocumentData["format"]>(doc?.format ?? "md");
  const [visibility, setVisibility] = useState<DocumentData["visibility"]>(doc?.visibility ?? "private");
  const [deleting, setDeleting] = useState(false);
  const [more, setMore] = useState(false);
  const operation = useOperation();
  const canEdit = settings.canWrite && (!doc || doc.can_write);
  const canManageReaders = !!doc && canEdit && settings.canManage && doc.visibility === "private";
  const readersDirty = canManageReaders && JSON.stringify([...readers].sort()) !== JSON.stringify(doc.reader_bot_ids ?? []);
  const contentDirty = title !== (doc?.title ?? "") || body !== (doc?.body ?? "") || tags !== (doc?.tags.join(", ") ?? "");
  const dirty = contentDirty || readersDirty;
  const closeEditor = () => { if (!dirty || window.confirm(lx("Bỏ các thay đổi chưa lưu?", "Discard unsaved changes?"))) close(); };
  const update = async () => {
    const content = { title, body, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean) };
    if (doc) { await call("update", { ...content, document_id: doc.document_id, version: doc.version }); refresh(); }
    else { await call("create", { ...content, format, visibility }); close(); }
  };
  return <section className={card}>
    <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" className={button} disabled={operation.busy} onClick={closeEditor}><ChevronLeft size={15}/>{lx("Danh sách tài liệu", "Documents")}</button>
      {doc && <span className={caption}>v{doc.version} · {statusText(doc.verification_status)} · {doc.visibility === "shared" ? lx("Dùng chung", "Shared") : doc.reader_bot_ids?.length ? lx("Chia sẻ với bot đã chọn", "Shared with selected bots") : lx("Riêng tư", "Private")}</span>}
    </div>
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); void operation.run(update); }}>
      <label className="block text-sm">{lx("Tiêu đề", "Title")}<input required maxLength={180} className={field} value={title} readOnly={!canEdit || readersDirty} onChange={e => setTitle(e.target.value)}/></label>
      <div className="flex flex-wrap gap-3">
        <label className="min-w-36 flex-1 text-sm">{lx("Thẻ (cách nhau bằng dấu phẩy)", "Tags (comma-separated)")}<input className={field} value={tags} readOnly={!canEdit || readersDirty} onChange={e => setTags(e.target.value)}/></label>
        {!doc && <>
          <label className="text-sm">{lx("Định dạng", "Format")}<select className={field} value={format} onChange={e => setFormat(e.target.value as typeof format)}><option value="md">Markdown</option><option value="canvas">JSON Canvas</option><option value="base">Bases</option></select></label>
          <label className="text-sm">{lx("Phạm vi", "Visibility")}<select className={field} value={visibility} onChange={e => setVisibility(e.target.value as typeof visibility)}><option value="private">{lx("Riêng tư", "Private")}</option>{settings.shared && settings.canManage && <option value="shared">{lx("Dùng chung", "Shared")}</option>}</select></label>
        </>}
      </div>
      <label className="block text-sm">{lx("Nội dung", "Content")}<textarea required maxLength={131072} rows={10} className={field + " mt-1 resize-y font-mono"} value={body} readOnly={!canEdit || readersDirty} onChange={e => setBody(e.target.value)}/></label>
      {canManageReaders && doc && <fieldset className="space-y-2 border-t border-hairline pt-3" disabled={operation.busy || contentDirty}>
        <legend className="text-sm font-medium">{lx("Cho bot cụ thể đọc", "Allow selected bots to read")}</legend>
        <p className={caption}>{lx("Chỉ áp dụng cho tài liệu đã lưu. Bot nhận cần bật quyền tài liệu dùng chung. Bỏ chọn để thu hồi. Sửa nội dung sẽ xóa danh sách này.", "Applies to the saved document. Recipient bots need shared document access. Deselect to revoke. Editing content clears this list.")}</p>
        <div className="flex max-h-40 flex-col gap-1 overflow-y-auto">
          {[...state.bots.filter(bot => bot.id !== doc.bot_id && !bot.hidden && !bot.movedTo).map(bot => ({ id: bot.id, name: bot.name })),
            ...readers.filter(id => !state.bots.some(bot => bot.id === id && !bot.hidden && !bot.movedTo)).map(id => ({ id, name: id }))].map(bot =>
            <label key={bot.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={readers.includes(bot.id)}
              disabled={!readers.includes(bot.id) && readers.length >= 24}
              onChange={event => setReaders(previous => event.target.checked ? [...previous, bot.id] : previous.filter(id => id !== bot.id))}/>{bot.name}</label>)}
        </div>
        <button type="button" className={button} disabled={!readersDirty || contentDirty} onClick={() => void operation.run(async () => {
          await call("set_readers", { document_id: doc.document_id, version: doc.version, bot_ids: readers });
          refresh();
        })}>{lx("Lưu quyền đọc", "Save read access")}</button>
      </fieldset>}
      <div className="flex flex-wrap gap-2">
        {canEdit && <button className={primary} disabled={!title.trim() || !body.trim() || operation.busy || (Boolean(doc) && (!contentDirty || readersDirty))}>{lx("Lưu tài liệu", "Save document")}</button>}
        {doc && <button type="button" className={button} aria-expanded={more} onClick={() => setMore(v => !v)}>{lx("Nguồn, liên kết và lịch sử", "Source, links and history")}</button>}
        {doc && canEdit && <button type="button" className={button + " text-danger"} disabled={operation.busy} onClick={() => setDeleting(v => !v)}>{lx("Xóa tài liệu", "Delete document")}</button>}
      </div>
    </form>
    {deleting && doc && <div role="group" className="space-y-2 rounded-md border border-danger/50 p-3"><p className="text-sm">{lx("Xóa tài liệu này và các mục liên quan trong chỉ mục?", "Delete this document and its search index entries?")}</p>
      <button className={button} disabled={operation.busy} onClick={() => setDeleting(false)}>{lx("Giữ tài liệu", "Keep document")}</button>{" "}
      <button className={button + " text-danger"} disabled={operation.busy} onClick={() => void operation.run(async () => { await call("delete", { document_id: doc.document_id, version: doc.version }); close(); })}>{lx("Xác nhận xóa", "Confirm deletion")}</button>
    </div>}
    {operation.error && <p role="alert" className="text-sm text-danger">{operation.error}</p>}
    {doc && more && <DocumentEvidence doc={doc} call={call} settings={settings} disabled={dirty || operation.busy} refresh={refresh}/>}
  </section>;
}

function DocumentEvidence({ doc, call, settings, disabled, refresh }: { doc: DocumentData; call: Call; settings: Settings; disabled: boolean; refresh: () => void }) {
  const info = useResource(useCallback(async signal => {
    const args = { document_id: doc.document_id };
    const [history, backlinks, choices] = await Promise.all([
      call<{ history: { version: number; updated_at: string; action: string }[] }>("history", args, signal),
      call<{ documents: DocumentRow[] }>("backlinks", args, signal),
      doc.format === "md" && doc.can_write && settings.canWrite ? call<{ documents: DocumentRow[] }>("list", { limit: 100 }, signal) : { documents: [] },
    ]);
    return { history: history.history, backlinks: backlinks.documents, choices: choices.documents.filter(row => row.document_id !== doc.document_id && (doc.visibility !== "shared" || row.visibility === "shared")) };
  }, [call, doc.document_id, doc.format, doc.visibility, doc.can_write, settings.canWrite]));
  const [target, setTarget] = useState("");
  const [archive, setArchive] = useState("");
  const [historical, setHistorical] = useState<DocumentData>();
  const operation = useOperation();
  const version = { document_id: doc.document_id, version: doc.version };
  return <div className="space-y-3 border-t border-hairline pt-3 text-sm">
    <p className={caption}>ID · {doc.document_id}</p>
    {doc.source_url && <p className="break-all">{lx("Nguồn", "Source")} · {doc.source_url}</p>}
    {doc.warnings?.length > 0 && <p className="rounded-lg border border-warning/50 p-2">{lx("Nội dung có cảnh báo khi kiểm tra", "Content flagged during validation")} · {doc.warnings.join(", ")}</p>}
    {settings.canManage && <div className="flex flex-wrap gap-2">{(["verified","rejected","unverified"] as const).filter(status => status !== doc.verification_status).map(status =>
      <button className={button} key={status} disabled={disabled || operation.busy} onClick={() => void operation.run(async () => { await call("verify_source", { ...version, verification_status: status }); refresh(); })}>
        {{ verified: lx("Duyệt tài liệu", "Verify document"), rejected: lx("Từ chối", "Reject"), unverified: lx("Chuyển về chờ duyệt", "Return to review") }[status]}</button>)}</div>}
    {settings.archive && doc.source_type === "web" && <button className={button} disabled={operation.busy} onClick={() => void operation.run(async () => {
      const result = await call<{ html: string }>("archive", { document_id: doc.document_id });
      setArchive(result.html);
    })}>{lx("Xem bản lưu ngoại tuyến", "View offline archive")}</button>}
    {archive && <iframe sandbox="" referrerPolicy="no-referrer" srcDoc={offlinePolicy + archive} title={lx("Bản lưu HTML", "Archived HTML")} className="h-72 w-full rounded-md border border-hairline bg-white"/>}
    {info?.error && <p role="alert" className="text-danger">{info.error}</p>}
    {info?.value && <>
      <p>{lx("Tài liệu liên kết đến đây", "Linked from")} · {info.value.backlinks.map(row => row.title).join(", ") || lx("Chưa có", "None")}</p>
      {info.value.choices.length > 0 && <div className="flex gap-2"><select className={field} value={target} aria-label={lx("Tài liệu đích", "Target document")} onChange={e => setTarget(e.target.value)}>
        <option value="">{lx("Chọn tài liệu liên quan", "Choose a related document")}</option>
        {info.value.choices.map(row => <option key={row.document_id} value={row.document_id}>{row.title}</option>)}</select>
        <button className={button} disabled={!target || disabled || operation.busy} onClick={() => void operation.run(async () => { await call("link", { ...version, target_id: target }); refresh(); })}>{lx("Liên kết", "Link")}</button></div>}
      <h4 className="font-medium">{lx("Lịch sử cập nhật", "Revision history")}</h4>
      <ul className="space-y-1">{info.value.history.map(item => <li key={item.version} className={caption}><button type="button" className="rounded px-2 py-1 hover:bg-control" disabled={operation.busy}
        onClick={() => void operation.run(async () => setHistorical((await call<{ document: DocumentData }>("read", { document_id: doc.document_id, version: item.version })).document))}>
        v{item.version} · {new Date(item.updated_at).toLocaleString()} · {item.action}</button></li>)}</ul>
      {historical && <div className={card}><p className="font-medium">{historical.title} · v{historical.version}</p><pre className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words">{historical.body}</pre></div>}
    </>}
    {operation.error && <p role="alert" className="text-danger">{operation.error}</p>}
  </div>;
}
