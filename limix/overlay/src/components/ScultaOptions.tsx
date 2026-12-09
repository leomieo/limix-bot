import { useEffect, useState } from "react";
import { scultaChoices, type ScultaPreferences } from "../../shared/sculta-options";
import { lx } from "@/lib/limix-text";
import { api } from "@/state/store";

const labels = {
  unit: ["Đơn vị", "Units"], format: ["Định dạng xuất", "Export format"],
  size: ["Ảnh xem trước (px)", "Preview size (px)"], seconds: ["Thời gian tối đa (giây)", "Time limit (seconds)"],
  memory: ["Bộ nhớ hình học (MiB)", "Geometry memory (MiB)"], repairs: ["Số lần tự sửa tối đa", "Repair attempts"],
} as const;

export function ScultaOptions({ value, change }: { value: ScultaPreferences; change: (value: ScultaPreferences) => void }) {
  const [status, setStatus] = useState<"checking" | "installed" | "missing" | "unknown">("checking");
  useEffect(() => {
    let live = true;
    void api<{ installed: boolean }>("/api/limix/sculta/status").then(
      data => { if (live) setStatus(data.installed ? "installed" : "missing"); },
      () => { if (live) setStatus("unknown"); });
    return () => { live = false; };
  }, []);
  const statusText = {
    checking: lx("Đang kiểm tra Sculta…", "Checking Sculta…"),
    installed: lx("Đã cài Sculta 0.4.6", "Sculta 0.4.6 installed"),
    missing: lx("Chưa cài Sculta 0.4.6", "Sculta 0.4.6 is missing"),
    unknown: lx("Chưa xác định được trạng thái Sculta", "Sculta status unavailable"),
  };
  return <fieldset className="mt-4 grid gap-3 text-sm">
    <legend className="font-semibold">{lx("Thiết kế 3D", "3D design")}</legend>
    <p role="status">{statusText[status]}</p>
    <label>{lx("Thư mục kết quả trong workspace riêng", "Output folder in the private workspace")}
      <input className="ml-2 rounded border px-2" maxLength={40} value={value.folder} onChange={e => change({...value, folder:e.target.value})} />
    </label>
    {Object.entries(scultaChoices).map(([key, choices]) => {
      const [vi, en] = labels[key as keyof typeof labels];
      return <label key={key}>{lx(vi, en)}
      <select className="ml-2 rounded border px-2" value={value[key as keyof ScultaPreferences]} onChange={event => change({
        ...value, [key]: typeof choices[0] === "number" ? Number(event.target.value) : event.target.value,
      })}>{choices.map(choice => <option key={choice} value={choice}>{choice}</option>)}</select>
      </label>;
    })}
    <p>{lx("Hình học chạy trên máy. Khi chọn mô hình AI trực tuyến, nội dung chat sẽ được gửi đến nhà cung cấp đó.", "Geometry runs locally. An online AI model sends chat content to its provider.")}</p>
  </fieldset>;
}
