import { useEffect, useState } from "react";
import { FolderOpen, Plus, X } from "lucide-react";

import { lx } from "@/lib/limix-text";
import { api } from "@/state/store";
import { WORKING_FOLDER_SOURCES, type WorkingFolder, type WorkingFolderListing, type WorkingFolderSource } from "../../shared/working-folders";

function sourceName(source: WorkingFolderSource): string {
  switch (source) {
    case "local": return lx("Máy local", "Local computer");
    case "cloud": return lx("Máy Cloud", "Cloud machine");
    case "googleDrive": return "Google Drive";
    case "cloudDrive": return lx("Ổ đĩa Cloud (Mini LT VM106)", "Cloud drive (Mini LT VM106)");
  }
}

export function WorkingFolders({ folders = [], disabled, onChange, appendOnly = false }: {
  folders?: WorkingFolder[];
  disabled?: boolean;
  onChange: (folders: WorkingFolder[]) => void | Promise<void>;
  appendOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<WorkingFolderSource>("local");
  const [availability, setAvailability] = useState<Partial<Record<WorkingFolderSource, boolean>> | null>(null);
  const [parts, setParts] = useState<string[]>([]);
  const [path, setPath] = useState("");
  const [listing, setListing] = useState<WorkingFolderListing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const drive = source === "googleDrive" || source === "cloudDrive";
  const relative = parts.join("/");
  const available = availability?.[source] === true;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void api<{ sources: Record<WorkingFolderSource, boolean> }>("/api/working-folders", { signal: controller.signal, timeoutMs: 10_000 })
      .then(({ sources }) => {
        if (controller.signal.aborted) return;
        setAvailability(sources);
        setSource(sources.local ? "local" : "cloud");
      }).catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!open || !available || !drive) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ source, folder: relative });
    void api<WorkingFolderListing>(`/api/working-folders?${query}`, { signal: controller.signal, timeoutMs: 10_000 })
      .then(result => { if (!controller.signal.aborted) setListing(result); })
      .catch(() => {
        if (!controller.signal.aborted) setError(lx("Không mở được thư mục trên ổ đĩa.", "Couldn't open this folder on the drive."));
      });
    return () => controller.abort();
  }, [open, available, drive, source, relative]);

  function navigate(next: string[]) {
    setError("");
    setListing(null);
    setParts(next);
  }

  async function save(next: WorkingFolder[]) {
    setBusy(true);
    setError("");
    try {
      await onChange(next);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const selected = drive ? listing?.path : path.trim();
    if (!available || !selected || disabled || busy) return;
    if (folders.some(folder => folder.path === selected)) {
      setError(lx("Thư mục này đã có trong danh sách.", "This folder is already on the list."));
      return;
    }
    if (await save([...folders, { source, path: selected }])) setOpen(false);
  }

  const title = lx("Thêm thư mục làm việc", "Add working folder");
  const locked = disabled || busy;
  return (
    <div className="mt-3 space-y-2 text-[13px]">
      {folders.length > 0 && <ul className="space-y-1" aria-label={lx("Thư mục làm việc bổ sung", "Additional working folders")}>
        {folders.map(folder => <li className="flex items-center gap-2 rounded-lg bg-inset px-2 py-1.5" key={folder.path}>
          <div className="min-w-0 flex-1">
            <p className="text-ink-secondary">{sourceName(folder.source)}</p>
            <p className="truncate font-mono" title={folder.path}>{folder.path}</p>
          </div>
          <button type="button" disabled={locked} className="ui-button" aria-label={lx(`Gỡ ${folder.path}`, `Remove ${folder.path}`)}
            onClick={() => void save(folders.filter(item => item.path !== folder.path))}><X size={14} /></button>
        </li>)}
      </ul>}
      <button type="button" aria-expanded={open} className="ui-button inline-flex items-center gap-1.5" disabled={locked} onClick={() => {
        setLoadError(false);
        setAvailability(null);
        setPath("");
        navigate([]);
        setOpen(!open);
      }}><Plus size={14} />{title}</button>
      {open && <div className="space-y-2 rounded-lg border border-hairline p-3">
        <label className="block">
          <span>{lx("Nguồn thư mục", "Folder source")}</span>
          <select className="mt-1 block w-full rounded-lg bg-inset p-2" value={source} disabled={locked || !availability}
            onChange={event => {
              setSource(event.target.value as WorkingFolderSource);
              setPath("");
              navigate([]);
            }}>
            {WORKING_FOLDER_SOURCES.map(item => <option key={item} value={item}>{sourceName(item)}</option>)}
          </select>
        </label>
        {loadError && <p role="alert">{lx("Không tải được các nguồn thư mục.", "Couldn't load folder sources.")}</p>}
        {availability && !available && <p className="text-ink-secondary">
          {drive
            ? lx("Ổ đĩa chưa được gắn trên máy đang chạy Limix Bot.", "The drive is not mounted on the machine running Limix Bot.")
            : lx("Mở Limix Bot trên máy này để chọn thư mục từ nguồn đó.", "Open Limix Bot on that machine to choose a folder from this source.")}
        </p>}
        {available && !drive && <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1">
            <span>{lx("Đường dẫn thư mục", "Folder path")}</span>
            <input className="mt-1 block w-full rounded-lg bg-inset p-2 font-mono" value={path} disabled={locked}
              onChange={event => { setPath(event.target.value); setError(""); }} />
          </label>
          {source === "local" && window.ogb?.pickFolder && <button type="button" className="ui-button inline-flex items-center gap-1.5" disabled={locked} onClick={async () => {
            setBusy(true);
            try {
              const chosen = await window.ogb?.pickFolder?.(path || undefined);
              if (chosen) setPath(chosen);
            } catch {
              setError(lx("Không mở được bộ chọn thư mục.", "Couldn't open the folder picker."));
            } finally { setBusy(false); }
          }}><FolderOpen size={14} />{lx("Duyệt", "Browse")}</button>}
        </div>}
        {available && drive && <>
          <div className="flex items-center gap-2">
            {parts.length > 0 && <button type="button" className="ui-button" disabled={locked} onClick={() => navigate(parts.slice(0, -1))}>
              {lx("Lên một cấp", "Up one level")}
            </button>}
            <span className="min-w-0 break-all font-mono">/{relative}</span>
          </div>
          <ul className="max-h-44 overflow-y-auto">
            {listing?.directories.map(name => <li key={name}><button type="button" disabled={locked}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-raised"
              onClick={() => navigate([...parts, name])}><FolderOpen size={14} className="shrink-0" />{name}</button></li>)}
          </ul>
          {listing?.truncated && <p>{lx("Đang hiển thị tối đa 300 thư mục con.", "Showing up to 300 subfolders.")}</p>}
        </>}
        <button type="button" className="ui-button" disabled={locked || !available || !(drive ? listing : path.trim())}
          onClick={() => void add()}>{appendOnly ? lx("Thêm vào danh sách", "Add to list") : lx("Thêm thư mục", "Add folder")}</button>
      </div>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
