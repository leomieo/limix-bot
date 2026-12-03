import { useState } from "react";
import { lx } from "@/lib/limix-text";
import { button, caption, card, field, primary, useOperation, type Call, type VaultFile } from "./client";

export function KnowledgeTemplate({ call }: { call: Call }) {
  const [template, setTemplate] = useState("");
  const [data, setData] = useState("");
  const [preview, setPreview] = useState<VaultFile[]>();
  const [notice, setNotice] = useState("");
  const operation = useOperation();
  const render = (dryRun: boolean) => void operation.run(async () => {
    let rows: unknown;
    try { rows = JSON.parse(data); } catch { throw new Error(lx("Các hàng dữ liệu phải là một mảng JSON hợp lệ.", "Enter the rows as a valid JSON array.")); }
    const args = { template, rows, dry_run: dryRun };
    if (dryRun) setPreview((await call<{ files: VaultFile[] }>("render_template", args)).files);
    else {
      const result = await call<{ imported: number }>("render_template", args);
      setPreview(undefined);
      setNotice(lx("Đã nhập ", "Imported ") + result.imported + lx(" tài liệu từ mẫu.", " documents from this template."));
    }
  });
  const clear = () => { setPreview(undefined); setNotice(""); };
  return <details className={card}><summary className="cursor-pointer font-medium">{lx("Tạo tài liệu từ mẫu Knap", "Create documents from a Knap template")}</summary>
    <label className="block text-sm">{lx("Mẫu Markdown", "Markdown template")}<textarea rows={3} className={field + " font-mono"} maxLength={8192} placeholder={"# {{ title }}"} value={template}
      disabled={operation.busy} onChange={e => { setTemplate(e.target.value); clear(); }}/></label>
    <label className="block text-sm">{lx("Các hàng dữ liệu (JSON)", "Data rows (JSON)")}<textarea className={field + " font-mono"} rows={3}
      maxLength={150000} placeholder={'[{"filename":"report.md","variables":{"title":"Report"}}]'} value={data} disabled={operation.busy} onChange={e => { setData(e.target.value); clear(); }}/></label>
    <button className={button} disabled={!template.trim() || !data.trim() || operation.busy} onClick={() => render(true)}>{lx("Xem trước", "Preview template")}</button>
    {preview && <div className="space-y-2"><ul className="max-h-60 space-y-2 overflow-y-auto">{preview.map(file => <li key={file.path}><p className={caption}>{file.path}</p><pre className="whitespace-pre-wrap break-words text-sm">{file.content}</pre></li>)}</ul>
      <button className={primary} disabled={operation.busy || !preview.length} onClick={() => render(false)}>{lx("Ghi các tài liệu đã xem", "Save reviewed documents")}</button></div>}
    {operation.error && <p role="alert" className="text-sm text-danger">{operation.error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </details>;
}
