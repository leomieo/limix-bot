import { useState } from "react";
import type { InstalledPlugin } from "../../shared/plugin-hub";
import { pluginButton, pluginText as l } from "@/lib/hybrid-plugin-ui";

type Pin = { id: string; sha256: string };
interface Props {
  bot: { id: string; name: string };
  installed: InstalledPlugin[];
  apply: (pins: Pin[]) => Promise<boolean>;
  busy: boolean;
}
function parsePins(raw: string): Pin[] {
  const spec = JSON.parse(raw);
  if (spec?.schema_version !== "1.1" || spec?.lifecycle?.status !== "draft" || !Array.isArray(spec.plugins)
    || !spec.plugins.length || spec.plugins.length > 20) throw Error();
  const seen = new Set<string>();
  return spec.plugins.map((pin: unknown) => {
    if (!pin || typeof pin !== "object" || !("id" in pin) || !("sha256" in pin) || typeof pin.id !== "string"
      || typeof pin.sha256 !== "string" || pin.id.length > 80 || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(pin.id)
      || !/^[a-f0-9]{64}$/.test(pin.sha256) || seen.has(pin.id)) throw Error();
    seen.add(pin.id);
    return { id: pin.id, sha256: pin.sha256 };
  });
}

export function FactoryPluginPins({ bot, installed, apply, busy }: Props) {
  const [pins, setPins] = useState<Pin[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const approved = (pin: Pin) => installed.some(row => row.id === pin.id && row.sha256 === pin.sha256);
  async function load(file: File) {
    setPins([]);
    setError(false);
    setLoading(true);
    try {
      if (file.size > 1024 * 1024) throw Error();
      setPins(parsePins(await file.text()));
    } catch { setError(true); }
    finally { setLoading(false); }
  }
  return <details className="rounded-lg border border-hairline p-3 text-sm">
    <summary>{l("Gắn plugin từ Bot Mẫu", "Assign plugins from a BotSpec")}</summary>
    <label className="mt-2 block">{l("Chọn BotSpec JSON", "Choose BotSpec JSON")}
      <input className="block" type="file" accept=".json,application/json" disabled={busy || loading}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void load(file); }}/>
    </label>
    {error && <p role="alert" className="text-danger">{l("Cần BotSpec 1.1 dạng nháp, tối đa 1 MiB, với 1–20 phiên bản plugin.", "Choose a draft BotSpec 1.1 up to 1 MiB with 1–20 pinned plugin revisions.")}</p>}
    {pins.length > 0 && <>
      <p>{l("Bot nhận plugin", "Target bot")} · {bot.name}</p>
      <ul>{pins.map(p => <li className="break-all" key={p.id}>{p.id} · {p.sha256} · {approved(p) ? l("Đã duyệt","Approved") : l("Chưa cài phiên bản này","Revision unavailable")}</li>)}</ul>
      <button type="button" className={pluginButton} disabled={busy || !pins.every(approved)} onClick={async () => { if (await apply(pins)) setPins([]); }}>
        {l("Xác nhận gắn phiên bản cho bot", "Confirm plugin assignments")}
      </button>
    </>}
  </details>;
}
