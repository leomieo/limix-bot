import { useRef, useState } from "react";
import { Download, FolderOpen } from "lucide-react";
import { lx } from "@/lib/limix-text";
import { button, caption, card, primary, useOperation, type Call, type VaultFile } from "./client";

const batchBytes = 2 * 1024 * 1024;
const safePath = (path: string) => path.length <= 260 && /\.(md|base|canvas)$/i.test(path) && path.split("/").every(part =>
  Boolean(part) && !part.startsWith(".") && !part.endsWith(".") && !part.endsWith(" ") && !/[\\:<>|?*"]/.test(part)
    && Array.from(part).every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
    && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
const invalid = () => new Error(lx("Tệp kho tri thức không hợp lệ.", "Invalid vault file."));
const batchError = () => new Error(lx("Mỗi lần nhập tối đa 64 tệp và 2 MiB. Hãy chọn ít tệp hơn.", "Import up to 64 files and 2 MiB at a time. Choose fewer files."));

export function checkedFiles(value: unknown): VaultFile[] {
  if (!Array.isArray(value) || !value.length || value.length > 64) throw batchError();
  const paths = new Set<string>();
  let bytes = 0;
  const encoder = new TextEncoder();
  const files = value.map(item => {
    if (!item || typeof item.path !== "string" || !safePath(item.path) || typeof item.content !== "string" || !item.content || item.content.length > 150000 || paths.has(item.path.toLowerCase())) throw invalid();
    bytes += encoder.encode(item.content).length;
    if (bytes > batchBytes) throw batchError();
    paths.add(item.path.toLowerCase());
    return { path: item.path, content: item.content };
  });
  if (encoder.encode(JSON.stringify({ files, dry_run: false })).length > 2_000_000) throw batchError();
  return files;
}

async function readSelected(files: FileList, folder: boolean): Promise<VaultFile[]> {
  const choices = Array.from(files);
  if (!folder && choices.length === 1 && /\.json$/i.test(choices[0].name)) {
    if (choices[0].size > batchBytes * 2) throw batchError();
    const data = JSON.parse(await choices[0].text());
    if (data?.format !== "limix-knowledge-v1") throw invalid();
    return checkedFiles(data.files);
  }
  const entries = choices.map(file => ({ file, path: folder ? file.webkitRelativePath.split("/").slice(1).join("/") : file.name }))
    .filter(({path}) => /\.(md|base|canvas)$/i.test(path) && !path.split("/").some(part => part.startsWith(".")));
  if (!entries.length || entries.length > 64 || entries.reduce((sum, entry) => sum + entry.file.size, 0) > batchBytes) throw batchError();
  return checkedFiles(await Promise.all(entries.map(async ({ file, path }) => ({ path, content: await file.text() }))));
}

type DirectoryPicker = (options: { mode: "readwrite" }) => Promise<FileSystemDirectoryHandle>;

async function exportFiles(call: Call) {
  const all: VaultFile[] = [];
  const paths = new Set<string>();
  let bytes = 0;
  let offset = 0;
  for (;;) {
    const { files, next_offset }: { files: VaultFile[]; next_offset: number | null } = await call("export", { offset, limit: 25 });
    for (const file of files) {
      if (!safePath(file.path) || paths.has(file.path.toLowerCase()) || typeof file.content !== "string") throw invalid();
      bytes += new TextEncoder().encode(file.content).length;
      if (bytes > 48 * 1024 * 1024) throw new Error(lx("Bản xuất vượt giới hạn 48 MiB của trình duyệt.", "This export exceeds the browser’s 48 MiB limit."));
      paths.add(file.path.toLowerCase());
      all.push(file);
    }
    if (next_offset == null) break;
    if (!Number.isSafeInteger(next_offset) || next_offset <= offset || next_offset > 100000) throw invalid();
    offset = next_offset;
  }
  return all;
}

export async function writeVaultDirectory(parent: FileSystemDirectoryHandle, name: string, files: VaultFile[]) {
  try {
    await parent.getDirectoryHandle(name);
    throw new Error(lx("Thư mục xuất đã tồn tại.", "The export directory already exists."));
  } catch (error) { if (!(error instanceof DOMException && error.name === "NotFoundError")) throw error; }
  const root = await parent.getDirectoryHandle(name, { create: true });
  for (const item of files) {
    if (!safePath(item.path)) throw invalid();
    let dir = root;
    const parts = item.path.split("/");
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
    const handle = await dir.getFileHandle(parts.at(-1)!, { create: true });
    const writer = await handle.createWritable();
    try { await writer.write(item.content); await writer.close(); }
    catch (error) { await writer.abort().catch(() => {}); throw error; }
  }
}

export function KnowledgeTransfer({ call, canWrite }: { call: Call; canWrite: boolean }) {
  const folder = useRef<HTMLInputElement>(null);
  const noteFiles = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ files: VaultFile[]; imported: number; duplicates: number }>();
  const [notice, setNotice] = useState("");
  const operation = useOperation();
  const picker = (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  const previewFiles = (input: HTMLInputElement, isFolder: boolean) => {
    if (!input.files?.length) return;
    setPreview(undefined); setNotice("");
    void operation.run(async () => {
      try {
        const files = await readSelected(input.files!, isFolder);
        const tested = await call<{ imported: number; duplicates: number }>("import", { files, dry_run: true });
        setPreview({ files, ...tested });
      } finally { input.value = ""; }
    });
  };
  const exportVault = (directory: boolean) => void operation.run(async () => {
    setNotice("");
    let parent: FileSystemDirectoryHandle | undefined;
    try { if (directory && picker) parent = await picker.call(window, { mode: "readwrite" }); }
    catch (error) { if (error instanceof DOMException && error.name === "AbortError") return; throw error; }
    const files = await exportFiles(call);
    if (!files.length) { setNotice(lx("Kho chưa có tài liệu để xuất.", "There are no documents to export.")); return; }
    const name = "Limix-Vault-" + crypto.randomUUID().slice(0, 8);
    if (parent) {
      setNotice(lx("Đang ghi vào thư mục ", "Writing to folder ") + name);
      await writeVaultDirectory(parent, name, files);
      setNotice(lx("Đã xuất ", "Exported ") + files.length + lx(" tệp vào ", " files to ") + name);
    } else {
      try { checkedFiles(files); }
      catch { throw new Error(lx("Kho lớn hơn một gói JSON. Hãy xuất thư mục bằng Chrome hoặc Edge trên máy tính.", "This vault exceeds one JSON package. Use directory export in desktop Chrome or Edge.")); }
      const blob = new Blob([JSON.stringify({ format: "limix-knowledge-v1", files })], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = name + ".json"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(lx("Đã tạo gói tải về gồm ", "Created a download containing ") + files.length + lx(" tệp.", " files."));
    }
  });
  return <section className="space-y-3">
    {canWrite && <div className={card}><h4 className="font-medium">{lx("Nhập tài liệu Obsidian", "Import Obsidian documents")}</h4>
      <p className={caption}>{lx("Chọn Markdown, Canvas, Bases hoặc gói JSON đã xuất. Bạn sẽ xem kết quả kiểm tra trước khi ghi.", "Choose Markdown, Canvas, Bases or an exported JSON package. Review the preview before importing.")}</p>
      <input type="file" hidden multiple ref={el => { folder.current = el; el?.setAttribute("webkitdirectory", ""); }} onChange={e => previewFiles(e.currentTarget, true)}/>
      <input type="file" hidden multiple accept=".md,.canvas,.base,.json" ref={noteFiles} onChange={e => previewFiles(e.currentTarget, false)}/>
      <div className="flex flex-wrap gap-2"><button className={button} disabled={operation.busy} onClick={() => folder.current?.click()}><FolderOpen size={15}/>{lx("Chọn thư mục Vault", "Choose vault folder")}</button>
        <button className={button} disabled={operation.busy} onClick={() => noteFiles.current?.click()}>{lx("Chọn tệp", "Choose files")}</button></div>
      {preview && <div className="space-y-2"><p className="text-sm">{lx("Sẽ nhập", "To import")} · {preview.imported}　{lx("Trùng lặp", "Duplicates")} · {preview.duplicates}</p>
        <details><summary className="text-sm">{lx("Xem danh sách tệp", "Review file list")}</summary><ul className={caption}>{preview.files.map(f => <li key={f.path}>{f.path}</li>)}</ul></details>
        <button className={primary} disabled={operation.busy || !preview.imported} onClick={() => void operation.run(async () => {
          const result = await call<{ imported: number }>("import", { files: preview.files, dry_run: false });
          setNotice(lx("Đã nhập ", "Imported ") + result.imported + lx(" tài liệu.", " documents.")); setPreview(undefined);
        })}>{lx("Xác nhận nhập", "Confirm import")}</button></div>}
    </div>}
    <div className={card}><h4 className="font-medium">{lx("Xuất Vault", "Export vault")}</h4><div className="flex flex-wrap gap-2">
      {picker && <button className={button} disabled={operation.busy} onClick={() => exportVault(true)}><FolderOpen size={15}/>{lx("Xuất thư mục Obsidian", "Export Obsidian folder")}</button>}
      <button className={button} disabled={operation.busy} onClick={() => exportVault(false)}><Download size={15}/>{lx("Tải gói JSON", "Download JSON package")}</button>
    </div></div>
    {canWrite && <div className={card}><p className={caption}>{lx("Sau khi chỉnh sửa tệp trong thư mục kho bằng ứng dụng khác, cập nhật chỉ mục để tìm kiếm phiên bản mới.", "After editing vault files in another app, update the search index to pick up changes.")}</p>
      <button className={button} disabled={operation.busy} onClick={() => void operation.run(async () => { await call("index"); setNotice(lx("Đã cập nhật chỉ mục.", "Search index updated.")); })}>{lx("Cập nhật chỉ mục", "Update search index")}</button></div>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {operation.error && <p role="alert" className="text-danger">{operation.error}</p>}
  </section>;
}
