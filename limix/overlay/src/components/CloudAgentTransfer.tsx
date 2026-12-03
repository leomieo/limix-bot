import { useCallback, useEffect, useRef, useState } from "react";
import type { CloudSendPageBridge } from "../../electron/cloud-send.mjs";
import { ipcErrorText } from "@/lib/cloud-send";
import { lx } from "@/lib/limix-text";
import { Card } from "./SettingsPrimitives";
import { ConfirmDialog } from "./ConfirmDialog";

const codexFileHint = () => lx(
  "Chọn tệp auth.json của Codex để chuyển phiên ChatGPT sang My Cloud cá nhân. Sau khi chuyển, chỉ dùng phiên này trên Cloud. Muốn tiếp tục dùng Codex trên máy này, hãy đăng nhập một phiên riêng.",
  "Choose your Codex auth.json file to move its ChatGPT sign-in to your personal My Cloud. After the transfer, use this session only on Cloud. Sign in separately to keep using Codex on this computer.",
);

export function codexMoveCancelled() {
  return lx("Đã hủy chọn tệp Codex. Bạn có thể chọn lại hoặc bỏ chọn chuyển phiên để tiếp tục.", "Codex file selection was cancelled. Choose the file again or uncheck the sign-in option to continue.");
}

export function CloudAgentMoveOption({ bridge, checked, setChecked, openAfter, setOpenAfter, disabled }: {
  bridge: CloudSendPageBridge; checked: boolean; setChecked: (checked: boolean) => void;
  openAfter: boolean; setOpenAfter: (checked: boolean) => void; disabled: boolean;
}) {
  return <span className="flex flex-col gap-1">
    {bridge.importCloudCodexSession && <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={event => setChecked(event.target.checked)} data-move-codex="" />
      {lx("Chuyển cả phiên ChatGPT của Codex", "Move my Codex ChatGPT sign-in too")}
    </label>}
    {checked && <span className="text-[12px] leading-relaxed text-ink-secondary">
      {codexFileHint()}{" "}{lx("Nếu Cloud đã có phiên Codex, phiên bạn chọn phải trùng khớp.", "If Cloud already has a Codex sign-in, the sessions must match.")}
    </span>}
    {bridge.openCloudAgentSettings && <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
      <input type="checkbox" checked={openAfter} disabled={disabled} onChange={event => setOpenAfter(event.target.checked)} data-move-open-ai="" />
      {lx("Mở đăng nhập AI trên Cloud sau khi gửi yêu cầu chuyển", "Open AI sign-in on Cloud after submitting the move")}
    </label>}
    {openAfter && <span className="text-[12px] text-ink-secondary">{lx("Chọn Claude Code, Grok hoặc đăng nhập riêng cho Codex trên Cloud.", "Choose Claude Code, Grok or a separate Codex sign-in on Cloud.")}</span>}
  </span>;
}

const tOpenFailed = () => lx("Kiểm tra kết nối My Cloud rồi thử lại.", "Check the connection to My Cloud and try again.");

export function CloudSignInAfterMove({ openSettings, onClose }: { openSettings: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const open = useCallback(async () => {
    setBusy(true); setError(null);
    try { await openSettings(); onClose(); }
    catch (cause) { setError(ipcErrorText(cause) ?? tOpenFailed()); }
    finally { setBusy(false); }
  }, [openSettings, onClose]);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void open();
  }, [open]);
  return <ConfirmDialog open tone="neutral" title={lx("Đã gửi yêu cầu chuyển bot", "Bot move submitted")}
    body={error ? <span role="alert">{lx("Chưa mở được cài đặt AI trên Cloud.", "Could not open AI settings on Cloud.")} {error}</span>
      : lx("Đang mở cài đặt AI trên Cloud…", "Opening AI settings on Cloud…")}
    pending={busy} onConfirm={() => void open()} onCancel={() => { if (!busy) onClose(); }}
    confirmLabel={lx("Mở lại cài đặt AI", "Retry opening AI settings")} cancelLabel={lx("Đóng", "Close")} />;
}

export function CloudAgentSettings({ bridge }: { bridge: CloudSendPageBridge }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!bridge.importCloudCodexSession && !bridge.openCloudAgentSettings) return null;
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true); setNotice(null); setError(null);
    try { await work(); }
    catch (cause) { setError(ipcErrorText(cause) ?? tOpenFailed()); }
    finally { setBusy(false); }
  };
  const importCodex = async () => {
    const result = await bridge.importCloudCodexSession!();
    if (result === "imported") setNotice(lx("Đã nhập phiên Codex vào My Cloud. Mở cài đặt AI trên Cloud để kiểm tra kết nối.", "The Codex sign-in was imported. Open AI settings on Cloud to check the connection."));
    else if (result === "exists") setNotice(lx("My Cloud đã có phiên Codex này.", "My Cloud already has this Codex sign-in."));
  };
  return <Card title={lx("Tài khoản AI trên My Cloud", "AI accounts on My Cloud")}>
    {bridge.importCloudCodexSession && <p className="mb-2 text-[13px] text-ink-secondary">{codexFileHint()}</p>}
    <div className="flex flex-wrap gap-2">
      {bridge.importCloudCodexSession && <button type="button" className="ui-button" disabled={busy} onClick={() => void act(importCodex)}>
        {lx("Chọn tệp phiên Codex…", "Choose Codex sign-in file…")}
      </button>}
      {bridge.openCloudAgentSettings && <button type="button" className="ui-button" disabled={busy} onClick={() => void act(() => bridge.openCloudAgentSettings!())}>
        {lx("Mở cài đặt AI trên Cloud", "Open AI settings on Cloud")}
      </button>}
    </div>
    {bridge.openCloudAgentSettings && <p className="mt-2 text-[12px] text-ink-secondary">{lx("Trong cài đặt AI, bạn có thể kết nối Claude Code, Grok hoặc đăng nhập riêng cho Codex trên Cloud.", "In AI settings, you can connect Claude Code or Grok, or sign in to Codex separately on Cloud.")}</p>}
    {notice && <p role="status" className="mt-2 text-[13px] text-ink">{notice}</p>}
    {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
  </Card>;
}
