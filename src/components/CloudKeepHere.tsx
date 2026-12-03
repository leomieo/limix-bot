import { useEffect, useState } from "react";
import type { CloudSendPageBridge, KeepHereState } from "../../electron/cloud-send.mjs";
import { ipcErrorText } from "@/lib/cloud-send";
import { t } from "@/lib/i18n";
import { lx } from "@/lib/limix-text";
import { Switch } from "./SettingsPrimitives";

function returnErrorText(error: KeepHereState["returnError"]) {
  switch (error) {
    case "offline": return lx("Đang chờ My Cloud sẵn sàng. Kiểm tra đăng nhập và kết nối Cloud.", "Waiting for My Cloud. Check your sign-in and connection.");
    case "account": return lx("Phiên hiện tại chưa kết nối với My Cloud đã nhận các bot của máy này.", "The current session is not connected to the My Cloud that received these bots.");
    case "local": return lx("Chưa mở được thư mục dữ liệu gốc. Kiểm tra thư mục và thử lại.", "The original local workspace could not be opened. Check the folder and retry.");
    case "manifest": return lx("Chưa đọc được danh sách tác vụ tự động trên My Cloud. Bạn có thể thử lại.", "Could not read automations from My Cloud. You can retry.");
    case "merge": return lx("Chưa hoàn tất bước đưa bot và hội thoại về máy. Bạn có thể tiếp tục thử lại.", "Could not finish returning bots and conversations. You can retry.");
    case "transfer": return lx("Lượt đưa bot về bị gián đoạn. Bấm tiếp tục để thử lại.", "Returning bots was interrupted. Select Resume to try again.");
  }
}

export function CloudKeepHere({ bridge }: { bridge: CloudSendPageBridge | undefined }) {
  const read = bridge?.keepHere, write = bridge?.setKeepHere;
  return bridge && read && write ? <KeepHereSwitch bridge={bridge} read={read} write={write} /> : null;
}

function KeepHereSwitch({ bridge, read, write }: { bridge: CloudSendPageBridge; read: () => Promise<KeepHereState>; write: (on: boolean) => Promise<KeepHereState> }) {
  const [state, setState] = useState<KeepHereState | null>(null);
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const look = () => { void read().then((next) => { if (alive) setState(next); }).catch(() => {}); };
    look();
    // The move's line changes as this computer's bots move or come home: the switch follows it.
    const unsubscribe = bridge.onNotice(look);
    return () => { alive = false; unsubscribe(); };
  }, [bridge, read]);
  if (!state?.shown) return null;
  const set = (on: boolean) => {
    setConfirm(false); setBusy(true); setFailed(null);
    void write(on).then((next) => setState(next), (cause: unknown) => setFailed(ipcErrorText(cause) ?? t("cloudAccount.keepHere.failed"))).finally(() => setBusy(false));
  };
  const turn = () => {
    if (state.on) set(false);
    else if (state.moved) setConfirm(true);
    else set(true);
  };
  return <div data-cloud-keep={state.coming ? "coming" : state.on ? "on" : "off"} className="rounded-xl bg-card p-4">
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[14px] font-medium text-ink">{t("cloudAccount.keepHere.title")}</p>
        <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">{t("cloudAccount.keepHere.line")}</p>
      </div>
      <Switch checked={state.on || state.coming} disabled={busy || state.coming} aria-label={t("cloudAccount.keepHere.title")} onClick={turn} />
    </div>
    {busy && state.returnPending ? <p role="status" className="mt-3 text-[13px] text-ink-secondary">{lx("Đang thử lại lượt đưa bot về máy…", "Retrying the return to this computer…")}</p> : state.returnError ? <p role="alert" className="mt-3 text-[13px] text-danger">{returnErrorText(state.returnError)}</p>
      : state.coming && <p role="status" className="mt-3 text-[13px] text-ink-secondary">{t("cloudAccount.keepHere.coming")}</p>}
    {!confirm && (state.moved || state.returnPending) && <button type="button" className="ui-button mt-3" disabled={busy}
      onClick={() => state.returnPending ? set(true) : setConfirm(true)}>
      {state.returnPending ? lx("Tiếp tục đưa bot về máy này", "Resume bringing bots back") : lx("Đưa tất cả bot về máy này", "Bring all bots back to this computer")}
    </button>}
    {confirm && <div role="group" aria-label={t("cloudAccount.keepHere.confirmTitle")} className="mt-3 rounded-lg border border-hairline/40 p-3">
      <p className="text-[13px] font-medium text-ink">{t("cloudAccount.keepHere.confirmTitle")}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">{t("cloudAccount.keepHere.confirm")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" autoFocus className="ui-button" onClick={() => setConfirm(false)}>{t("common.cancel")}</button>
        <button type="button" className="ui-button ui-button-primary" onClick={() => set(true)}>{t("cloudAccount.keepHere.bringBack")}</button>
      </div>
    </div>}
    {failed && <p role="alert" className="mt-3 text-[13px] text-danger">{failed}</p>}
  </div>;
}
