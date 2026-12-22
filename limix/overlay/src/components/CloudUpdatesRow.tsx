import { useEffect, useRef, useState } from "react";
import { api } from "@/state/store";
import { t } from "@/lib/i18n";
import { appVersion } from "@/lib/app-links";
import { productName } from "@/lib/brand";
import { SettingRow } from "./SettingsPrimitives";

const endpoint = "/api/updates/managed";
type Phase = "available" | "idle" | "checking" | "downloading" | "ready" | "queued" | "updating" | "current" | "error" | "rolled-back";
type Update = { current: string; hostReady: boolean; phase: Phase; latest?: string; releaseUrl?: string; notes?: string };
const texts = {
  available: "cloudUpdate.available", idle: "cloudUpdate.idle", checking: "cloudUpdate.checking", downloading: "cloudUpdate.downloading",
  ready: "cloudUpdate.ready", queued: "cloudUpdate.queued", updating: "cloudUpdate.updating",
  current: "cloudUpdate.current", error: "cloudUpdate.error", "rolled-back": "cloudUpdate.rolledBack",
} as const;

/** The host, not the web client or the Cloud app container, downloads and installs the approved image. */
export function CloudUpdatesRow() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [failure, setFailure] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingNow = useRef(false);
  const requestOrder = useRef(0);
  const [installed, setInstalled] = useState<string | null>(null);
  const installTarget = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    let reading = false;
    const read = async (background: boolean) => {
      if (sendingNow.current || reading) return;
      reading = true;
      const order = ++requestOrder.current;
      try {
        const next = await api<Update>(endpoint, { timeoutMs: 4500, background });
        if (typeof next?.current !== "string" || typeof next.hostReady !== "boolean") throw new Error("Invalid Cloud update status");
        if (!active || order !== requestOrder.current) return;
        setUpdate(next);
        setFailure(false);
        if (installTarget.current === next.current) {
          installTarget.current = null;
          setInstalled(next.current);
        }
        if (next.phase === "rolled-back" || next.phase === "error") installTarget.current = null;
      } catch {
        if (active && order === requestOrder.current) setFailure(true);
      } finally { reading = false; }
    };
    void read(false);
    const timer = setInterval(() => void read(true), 5000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  async function request(action: "check" | "install") {
    if (sendingNow.current || !update?.hostReady || (action === "install" && (update.phase !== "ready" || !update.latest))) return;
    const order = ++requestOrder.current;
    sendingNow.current = true;
    setSending(true);
    setFailure(false);
    try {
      const next = await api<Update>(endpoint, {
        method: "POST", timeoutMs: 6000,
        body: JSON.stringify(action === "install" ? { action, version: update.latest } : { action }),
      });
      if (typeof next?.current !== "string" || typeof next.hostReady !== "boolean") throw new Error("Invalid Cloud update status");
      if (order !== requestOrder.current) return;
      if (action === "install" && next.phase === "queued") installTarget.current = update.latest ?? null;
      setUpdate(next);
    } catch { if (order === requestOrder.current) setFailure(true); }
    finally { sendingNow.current = false; setSending(false); }
  }

  const phase = update?.phase ?? "idle";
  const busyPhase = ["checking", "downloading", "queued", "updating"].includes(phase);
  const busy = sending || busyPhase;
  const reload = Boolean(installed || (update?.current && appVersion() !== "dev" && update.current !== appVersion()));
  const status = reload ? t("cloudUpdate.installed", { version: update?.current ?? installed! })
    : failure && !installTarget.current ? t("cloudUpdate.connection")
    : failure && installTarget.current ? t("cloudUpdate.reconnect")
    : update && !update.hostReady && !busy ? t("cloudUpdate.hostUnavailable")
    : t(texts[phase]);
  return <div data-managed-cloud-update>
    <SettingRow title={productName() + " " + (update?.current ?? appVersion())} subtitle={<span role="status">{status}</span>}>
      {reload ? <button type="button" className="ui-button" onClick={() => window.location.reload()}>{t("settings.simple.updates.reload")}</button>
        : phase === "ready" ? <button type="button" className="ui-button" disabled={busy || !update?.hostReady} onClick={() => void request("install")}>{t("cloudUpdate.install")}</button>
        : <button type="button" className="ui-button" disabled={busy || !update?.hostReady} onClick={() => void request("check")}>{sending && !busyPhase ? t("cloudUpdate.checking") : t(busyPhase ? texts[phase] : "settings.updates.check")}</button>}
    </SettingRow>
    {update?.latest && <div className="px-4 pb-3 text-[13px] text-ink-secondary">
      <p className="font-medium text-ink">{t("cloudUpdate.version", { version: update.latest })}</p>
      {update.notes && <div className="my-1 max-h-48 overflow-auto whitespace-pre-wrap break-words">{update.notes}</div>}
      {update.releaseUrl && <a className="underline" href={update.releaseUrl} target="_blank" rel="noreferrer">{t("settings.simple.updates.seeRelease")}</a>}
    </div>}
  </div>;
}
