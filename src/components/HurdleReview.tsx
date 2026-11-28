import { useState } from "react";
import type { PendingPlugin, HurdleEvaluation } from "../../shared/plugin-hub";
import { pluginText as l } from "@/lib/hybrid-plugin-ui";

export function HurdleReview({ pending, busy, attach }: {
  pending: PendingPlugin;
  busy: boolean;
  attach: (record: HurdleEvaluation) => Promise<boolean>;
}) {
  const [failed, setFailed] = useState(false);
  const [reading, setReading] = useState(false);
  async function select(file: File) {
    setFailed(false);
    setReading(true);
    try {
      if (file.size > 8 * 1024 * 1024) throw Error();
      const { schemaVersion, id, state, verdict, snapshotFingerprint } = JSON.parse(await file.text());
      if (!await attach({ schemaVersion, id, state, verdict, snapshotFingerprint })) setFailed(true);
    } catch { setFailed(true); }
    finally { setReading(false); }
  }
  return <div className="space-y-1 text-sm">
    <label className="block">{l("Đính kèm kết quả Hurdle cho phiên bản đang duyệt (tùy chọn)", "Attach a Hurdle result for this revision (optional)")}
      <input type="file" accept=".json,application/json" className="block" disabled={busy || reading}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void select(file); }}/>
    </label>
    {pending.evaluation && <p className="break-all">{l("Kết quả do người duyệt cung cấp", "Reviewer-supplied result")} · {pending.evaluation.id} · {pending.evaluation.verdict}</p>}
    {failed && <p role="alert" className="text-danger">{l("Hãy chọn RunRecord Hurdle v2 hoặc v3 đã hoàn tất, tối đa 8 MiB.", "Choose a completed Hurdle v2 or v3 RunRecord up to 8 MiB.")}</p>}
  </div>;
}
