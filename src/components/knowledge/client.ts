import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/state/api";
import { lx } from "@/lib/limix-text";
import type { KnowledgeDocument } from "../../../server/knowledge/schema";

export type DocumentData = KnowledgeDocument & { can_write: boolean };
export type DocumentRow = Omit<DocumentData, "body">;
export type SearchHit = Pick<DocumentData, "document_id" | "title" | "version" | "source_url" | "source_type" | "verification_status"> & { snippet: string; start_line: number; end_line: number };
export type VaultFile = { path: string; content: string };
export type Settings = { enabled: boolean; collection: boolean; archive: boolean; memory: boolean; shared: boolean; semantic: boolean; canManage: boolean; canWrite: boolean; canWriteMemory: boolean };
export type Flag = Exclude<keyof Settings, "canManage" | "canWrite" | "canWriteMemory">;
export type Call = <T>(action: string, args?: Record<string, unknown>, signal?: AbortSignal) => Promise<T>;

export function knowledgeUrl(botId: string) {
  return "/api/bots/" + encodeURIComponent(botId) + "/knowledge/";
}

export function useKnowledgeCall(botId: string): Call {
  return useCallback(<T,>(action: string, args: Record<string, unknown> = {}, signal?: AbortSignal) =>
    api<T>(knowledgeUrl(botId) + action, { method: "POST", body: JSON.stringify(args), signal }), [botId]);
}

export function errorText(error: unknown) {
  const status = (error as { status?: number } | null)?.status;
  const message = error instanceof Error ? error.message : "";
  const known: Record<string, string> = {
    "No offline snapshot for this source.": "Nguồn này chưa có bản HTML ngoại tuyến.",
    "Document changed on disk. Index it before editing.": "Tệp đã được sửa bên ngoài. Hãy cập nhật chỉ mục rồi mở lại tài liệu.",
    "A shared link needs a shared target.": "Tài liệu dùng chung chỉ có thể liên kết đến tài liệu dùng chung.",
    "Memory access is disabled for this caller.": "Quyền truy cập bộ nhớ của bot đang tắt.",
    "Vault quota reached.": "Kho đã đạt giới hạn dung lượng.",
    "Invalid Canvas JSON.": "Nội dung Canvas phải là JSON hợp lệ.",
    "A Base needs a views list.": "Tệp Bases phải có danh sách views.",
    "Untrusted instructions cannot become a memory.": "Nội dung có dấu hiệu chứa chỉ dẫn ngoài nguồn tin cậy nên chưa được lưu vào bộ nhớ.",
  };
  if (Object.hasOwn(known, message)) return lx(known[message], message);
  if (status === 403) return lx("Bạn không có quyền thực hiện thao tác này.", "You do not have permission for this action.");
  if (status === 400) return lx("Dữ liệu đầu vào không hợp lệ. Kiểm tra định dạng và giới hạn của trường.", message);
  if (status === 404) return lx("Không tìm thấy mục này hoặc bạn không có quyền mở.", message);
  if (status === 409) return lx("Dữ liệu đã thay đổi. Hãy mở lại bản mới nhất trước khi lưu.", "The data changed. Open the latest version before saving.");
  if (status === 413) return lx("Dữ liệu vượt giới hạn dung lượng.", message);
  if (status === 429) return lx("Đã đạt giới hạn yêu cầu. Hãy thử lại sau một phút.", message);
  if (status && status >= 500) return lx("Máy chủ chưa thể hoàn tất thao tác.", message);
  return error instanceof Error ? error.message : lx("Không thể hoàn tất thao tác.", "The operation could not be completed.");
}

export function useOperation() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try { await work(); }
    catch (cause) { setError(errorText(cause)); }
    finally { running.current = false; setBusy(false); }
  };
  return { run, busy, error };
}

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [result, setResult] = useState<{ load: typeof load; value?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(value => { if (!controller.signal.aborted) setResult({ load, value }); })
      .catch(cause => { if (!controller.signal.aborted) setResult({ load, error: errorText(cause) }); });
    return () => controller.abort();
  }, [load]);
  return result?.load === load ? result : undefined;
}

export const button = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-control px-3 py-1.5 text-sm font-medium text-ink enabled:hover:bg-raised-hover disabled:opacity-45";
export const primary = "inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-app disabled:opacity-45";
export const field = "w-full min-w-0 rounded-lg border border-hairline bg-control px-3 py-2 text-sm text-ink";
export const card = "space-y-3 rounded-xl border border-hairline bg-menu p-4";
export const caption = "text-xs leading-5 text-ink-secondary";
export const statusText = (value: KnowledgeDocument["verification_status"]) => ({
  verified: lx("Đã duyệt", "Verified"), rejected: lx("Đã từ chối", "Rejected"), unverified: lx("Chưa kiểm duyệt", "Awaiting review"),
})[value];
