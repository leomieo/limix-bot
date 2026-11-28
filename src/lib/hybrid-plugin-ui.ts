import { activeLocale } from "./i18n";

export const pluginText = (vi: string, en: string) => activeLocale().startsWith("vi") ? vi : en;
export const pluginButton = "rounded-lg bg-control px-3 py-1.5 text-sm text-ink disabled:opacity-50 hover:bg-raised-hover";
export const pluginField = "w-full rounded-lg border border-hairline bg-control px-3 py-2 text-sm text-ink";

const errors: Record<string,string> = {
  "Admin access required":"Cần quyền quản trị.",
  "Invalid discovery request":"Yêu cầu khám phá MCP không hợp lệ.",
  "Discovery already in progress":"Máy chủ đang xử lý một yêu cầu khám phá.",
  "This server is unavailable for workspace plugin discovery":"Máy chủ này chưa sẵn dùng để khám phá plugin chung.",
  "Could not verify this server or skill. Discover again and review its current revision.":"Không xác minh được máy chủ hoặc kỹ năng. Hãy khám phá lại và xem phiên bản mới nhất.",
  "Invalid draft request":"Yêu cầu tạo bản nháp không hợp lệ.",
  "Draft generation is busy":"Bot đang tạo bản nháp. Hãy thử lại sau.",
  "No text-generation engine is available for this bot":"Bot này chưa có mô hình khả dụng để soạn bản nháp.",
  "The engine could not produce a valid draft":"Mô hình chưa tạo được bản nháp hợp lệ.",
  "Invalid plugin action":"Thao tác hoặc cấu trúc manifest không hợp lệ.",
  "Remote provenance requires MCP discovery":"Hãy khám phá kỹ năng từ máy chủ MCP để xác minh nguồn.",
  "Plugin ID already in use":"Định danh plugin này đã được dùng.",
};
export const pluginError = (message:string) => activeLocale().startsWith("vi") ? errors[message] ?? message : message;

export function downloadPluginManifest(manifest: { id: string; version: string }) {
  const file = new Blob([JSON.stringify(manifest, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = manifest.id + "-" + manifest.version + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
