import { useEffect, useRef, useState } from "react";
import { api } from "@/state/store";
import { activeLocale } from "@/lib/i18n";
import { pluginButton, pluginText as l } from "@/lib/hybrid-plugin-ui";
import type { HybridPluginManifest } from "../../shared/plugin-hub";
import { officialPluginUpdateUrls } from "../../shared/plugin-maintenance-source";

type Component = NonNullable<HybridPluginManifest["maintenance"]>[number];
type Item = { id: string; installed: boolean; installable?: boolean; source?: string | null; job?: { status: string; step?: string; progress?: number | null; message?: string } | null };
type Snapshot = { supported: boolean; items: Item[] };
type Bridge = { state(): Promise<Snapshot>; install(ids: string[]): Promise<Snapshot>; scan?(): Promise<Snapshot> };
type Release = { version: string; latest: string; updateAvailable: boolean | null; url: string };
type CheckResult = { at: number; release?: Release; error?: string };
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 256;
const checkCache = new Map<string, CheckResult>();
const pendingChecks = new Map<string, Promise<CheckResult>>();

function checkComponent(pluginId: string, sha256: string, componentId: string, manual = false): Promise<CheckResult> {
  const key = JSON.stringify([pluginId,sha256,componentId]);
  const existing = pendingChecks.get(key);
  if (existing) return existing;
  const cached = checkCache.get(key);
  if (!manual && cached && Date.now() - cached.at < CHECK_INTERVAL_MS) return Promise.resolve(cached);
  const request = (async () => {
    let result: CheckResult;
    try {
      const release = await api<Release>("/api/limix/plugins/check-component", { method: "POST", body: JSON.stringify({pluginId,sha256,componentId}) });
      result = { at: Date.now(), release };
    } catch (cause) {
      result = { at: Date.now(), error: cause instanceof Error ? cause.message : String(cause) };
    }
    checkCache.delete(key);
    checkCache.set(key,result);
    while (checkCache.size > MAX_CACHE_ENTRIES) checkCache.delete(checkCache.keys().next().value!);
    return result;
  })();
  pendingChecks.set(key,request);
  void request.finally(() => pendingChecks.delete(key));
  return request;
}

function MaintenanceRow({ component, pluginId, sha256, checked, onChecked, onImportUpdate }: {
  component: Component; pluginId: string; sha256: string; checked?: CheckResult;
  onChecked(result: CheckResult): void; onImportUpdate?: () => void;
}) {
  const lang = activeLocale().startsWith("vi") ? "vi" : "en";
  const bridge = (window as unknown as { ogb?: { limixTools?: Bridge } }).ogb?.limixTools;
  const tool = component.kind === "tool";
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const release = checked?.release;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const item = snapshot?.items.find(row => row.id === component.toolId);
  const working = item?.job?.status === "working";
  useEffect(() => {
    if (!tool || !bridge) return;
    let cancelled = false;
    const refresh = async () => {
      try { const current = await bridge.state(); if (!cancelled) setSnapshot(current); }
      catch { if (!cancelled) setError(l("Không đọc được trạng thái công cụ.", "Could not read tool status.")); }
    };
    void refresh();
    const timer = working ? setInterval(() => void refresh(), 1500) : undefined;
    return () => { cancelled = true; clearInterval(timer); };
  }, [tool, bridge, working]);
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { pending.current = false; setBusy(false); }
  }
  function install() {
    if (!bridge || !snapshot?.supported || !item?.installable || item.installed || working || !component.toolId) return;
    void run(async () => { setSnapshot(await bridge.install([component.toolId!])); });
  }
  function check() {
    void run(async () => {
      if (tool && bridge) setSnapshot(bridge.scan ? await bridge.scan() : await bridge.state());
      onChecked(await checkComponent(pluginId,sha256,component.id,true));
    });
  }
  const officialUrl = release && Object.values(officialPluginUpdateUrls(component.repository)).includes(release.url) ? release.url : undefined;
  return <article className="space-y-2 rounded-lg border border-hairline/50 p-3" data-plugin-component={component.id}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="text-sm">{component.name[lang]}</strong>
      <small className="text-ink-secondary">{l("Phiên bản trong gói", "Package version reference")}: {component.version}</small>
    </div>
    {tool && <>
      <p className="text-xs" role="status">{!bridge || snapshot?.supported === false ? l("Chưa hỗ trợ trên máy này.", "Not supported on this computer.") : !snapshot ? l("Đang kiểm tra máy…", "Checking computer…") : !item ? l("Chưa có bộ cài tích hợp cho công cụ này.", "No built-in installer for this tool.") : item.installed ? l("Đã phát hiện công cụ; chưa xác minh phiên bản cài đặt.", "Tool detected; installed version not verified.") : l("Chưa cài đặt.", "Not installed.")}</p>
      {item?.job?.status === "working" && <p className="text-xs" role="status">{item.job.step}{typeof item.job.progress === "number" ? ` ${Math.round(item.job.progress * 100)}%` : ""}</p>}
      {item?.job?.status === "error" && <p className="text-xs text-danger" role="alert">{item.job.message}</p>}
    </>}
    <div className="flex flex-wrap gap-2">
      {tool && snapshot?.supported && item?.installable && !item.installed && <button className={pluginButton} disabled={busy || working} onClick={install}>{l("Tải và cài đặt", "Download and install")}</button>}
      <button className={pluginButton} disabled={busy || working} onClick={check}>{l("Kiểm tra cập nhật", "Check for updates")}</button>
    </div>
    {release && <div className="space-y-1 text-xs" role="status">
      <p>{l("Phiên bản nguồn mới nhất", "Latest upstream release")}: {release.latest}</p>
      <p>{release.updateAvailable === true ? l("Có bản mới hơn phiên bản tham chiếu trong gói.", "Newer than the version referenced in the package.") : release.updateAvailable === false ? l("Không có bản nguồn mới hơn phiên bản tham chiếu.", "No upstream release newer than the package reference.") : l("Không thể so sánh tự động nhãn phiên bản.", "Version tags cannot be compared automatically.")}</p>
      {officialUrl && release.updateAvailable !== false && <a className="text-accent underline" href={officialUrl} target="_blank" rel="noopener noreferrer">{l("Xem bản cập nhật chính thức", "View official update")}</a>}
      {!tool && release.updateAvailable === true && onImportUpdate && <button className={pluginButton} onClick={onImportUpdate}>{l("Nhập bản cập nhật để duyệt", "Import reviewed update")}</button>}
      {release.updateAvailable !== false && <p>{tool ? l("Bộ cài hiện tại không thay thế công cụ đã cài. Cần cập nhật qua cơ chế được nhà phát hành hỗ trợ.", "The current installer does not replace installed tools. Update through the publisher's supported mechanism.") : l("Cập nhật cần bản plugin mới được nhập và duyệt; kiểm tra không thay đổi bản đang dùng.", "An update requires a newly imported and reviewed plugin package; checking does not change the active revision.")}</p>}
    </div>}
    {(error || checked?.error) && <p role="alert" className="text-xs text-danger">{error || checked?.error}</p>}
  </article>;
}

export function PluginComponentMaintenance({ manifest, sha256, onImportUpdate }: {
  manifest: HybridPluginManifest; sha256: string; onImportUpdate?: () => void;
}) {
  const [open,setOpen] = useState(false);
  const [checked,setChecked] = useState<Record<string,CheckResult>>({});
  const components = manifest.maintenance;
  const revisionKey = JSON.stringify([manifest.id,sha256]);
  useEffect(() => {
    if (!open || !components?.length) return;
    let cancelled = false;
    // Only a visible panel triggers checks; use the per-revision TTL cache.
    // Sequential requests respect the manifest's 24-component validation cap.
    void (async () => {
      for (const component of components.slice(0,24)) {
        if (cancelled) break;
        const result = await checkComponent(manifest.id,sha256,component.id);
        if (!cancelled) setChecked(previous => ({ ...previous, [revisionKey+component.id]:result }));
      }
    })();
    return () => { cancelled = true; };
  },[open,components,manifest.id,sha256,revisionKey]);
  if (!components?.length) return null;
  return <section aria-label={l("Quản lý thành phần", "Component maintenance")} className="space-y-2 rounded-lg border border-hairline/50 p-2">
    <button className={pluginButton + " w-full justify-between"} aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
      {l("Cài đặt và cập nhật thành phần", "Component installation and updates")} ({components.length}) <span aria-hidden>{open ? "▾" : "▸"}</span>
    </button>
    {open && <>
      <p className="text-xs text-ink-secondary">{l("Tự kiểm tra khi mở, tối đa mỗi 4 giờ cho mỗi phiên bản. Không tự cài đặt.", "Checks when opened, at most every 4 hours per revision. Never installs automatically.")}</p>
      {components.map(component => <MaintenanceRow key={`${sha256}:${component.id}`} component={component} pluginId={manifest.id} sha256={sha256}
        checked={checked[revisionKey+component.id]} onChecked={result=>setChecked(previous=>({...previous,[revisionKey+component.id]:result}))} onImportUpdate={onImportUpdate} />)}
    </>}
  </section>;
}
