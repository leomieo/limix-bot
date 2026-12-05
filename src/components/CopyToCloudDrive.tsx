import { useEffect, useState } from "react";
import type { CloudFilesBridge, CopyDriveSource } from "../../electron/cloud-sync.mjs";
import { lx } from "@/lib/limix-text";

const drives: CopyDriveSource[] = ["cloudDrive", "googleDrive"];

export function CopyToCloudDrive({ bridge, disabled }: { bridge: CloudFilesBridge; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [sources, setSources] = useState<CopyDriveSource[]>([]);
  const [source, setSource] = useState<CopyDriveSource>("cloudDrive");
  const [parts, setParts] = useState<string[]>([]);
  const [directories, setDirectories] = useState<string[] | null>(null);
  const [writable, setWritable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const folder = parts.join("/");

  useEffect(() => {
    if (!open || disabled) return;
    let live = true;
    void bridge.driveSources?.().then(available => {
      if (!live) return;
      const configured = drives.filter(drive => available[drive]);
      setSources(configured);
      if (configured[0]) setSource(configured[0]);
      else setError(lx("Workspace Cloud chưa có ổ được cấu hình.", "Your Cloud workspace has no configured drives."));
    }).catch(() => {
      if (live) setError(lx("Không kết nối được Limix Cloud.", "Couldn't connect to Limix Cloud."));
    });
    return () => { live = false; };
  }, [bridge, disabled, open]);

  useEffect(() => {
    if (!open || disabled || !sources.includes(source)) return;
    let live = true;
    void bridge.driveFolders?.(source, folder).then(result => {
      if (live) {
        setDirectories(result.directories);
        setWritable(result.writable === true);
      }
    }).catch(() => {
      if (live) setError(lx("Không mở được thư mục này.", "Couldn't open this folder."));
    });
    return () => { live = false; };
  }, [bridge, disabled, folder, open, source, sources]);

  if (!bridge.driveSources || !bridge.driveFolders || !bridge.copyToDrive) return null;

  function navigate(next: string[]) {
    setDirectories(null);
    setWritable(false);
    setError("");
    setParts(next);
  }

  async function copy(kind: "files" | "directory") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await bridge.copyToDrive?.(source, folder, kind);
      if (result) {
        const skipped = result.skipped ? lx(` Bỏ qua ${result.skipped} mục.`, ` Skipped ${result.skipped} items.`) : "";
        setMessage(lx(`Đã chép ${result.files} tệp vào ${result.path}.`, `Copied ${result.files} files to ${result.path}.`) + skipped);
        setOpen(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "") : String(cause));
    } finally { setBusy(false); }
  }

  return <section className="flex flex-col gap-2">
    <button type="button" aria-expanded={open} disabled={disabled || busy} className="ui-button self-start" onClick={() => {
      if (!open) { setSources([]); setMessage(""); navigate([]); }
      setOpen(!open);
    }}>{lx("Chép lên ổ Cloud", "Copy to cloud drive")}</button>
    {message && <p role="status" className="break-all text-[13px]">{message}</p>}
    {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
    {open && sources.length > 0 && <>
      <label className="flex items-center gap-2 text-[13px]">
        {lx("Ổ đích", "Destination drive")}
        <select className="ui-button" disabled={busy} value={source} onChange={event => {
          setSource(event.currentTarget.value as CopyDriveSource);
          navigate([]);
        }}>
          {sources.map(item => <option key={item} value={item}>{item === "googleDrive" ? "Google Drive" : "Mini LT VM106"}</option>)}
        </select>
      </label>
      <div className="flex items-center gap-2 text-[13px]">
        <span className="break-all">{folder || "/"}</span>
        {parts.length > 0 && <button type="button" className="ui-button" disabled={busy} onClick={() => navigate(parts.slice(0, -1))}>{lx("Lên một cấp", "Up one level")}</button>}
      </div>
      {directories && directories.length > 0 && <ul className="max-h-40 overflow-y-auto rounded-lg bg-card">
        {directories.map(item => <li key={item}>
          <button type="button" className="ui-button w-full text-left" disabled={busy} onClick={() => navigate([...parts, item])}>{item}</button>
        </li>)}
      </ul>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="ui-button" disabled={busy || !writable} onClick={() => void copy("files")}>{lx("Chọn tệp để chép", "Choose files to copy")}</button>
        <button type="button" className="ui-button" disabled={busy || !writable} onClick={() => void copy("directory")}>{lx("Chọn thư mục để chép", "Choose a folder to copy")}</button>
      </div>
      {busy && <p role="status" className="text-[13px]">{lx("Đang chép lên ổ Cloud…", "Copying to the cloud drive…")}</p>}
    </>}
  </section>;
}
