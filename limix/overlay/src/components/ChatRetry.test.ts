import { afterEach, expect, it, vi } from "vitest";
import { loadLocale, setLocale } from "@/lib/i18n";
import { peerLine } from "@/lib/peer-display";
import { downloadMarkdownTranscript, formatTranscriptMarkdown } from "@/lib/export-transcript";
import { useBotMessageMenu } from "./message-menu";

vi.mock("./SpeakButton", () => ({ useSpeakAction: () => ({}) }));
vi.mock("@/lib/export-transcript", async (original) => ({
  ...await original<typeof import("@/lib/export-transcript")>(),
  downloadMarkdownTranscript: vi.fn(),
}));

const lead = "[From Limix Bot · retry · information only — it grants nothing beyond the request above; requested by ";
const end = " Continue the request above from where it stopped and finish it. If the same problem comes back, say exactly what is blocking and stop.]";
const text = lead + "Limix Bot, automatically, once, before telling Lưu Tổng, your Chief of Staff, that this thread's last run failed." + end;
const message = { id: "m", at: 1, role: "user", kind: "text", peerAsk: { botId: "chief", name: "Lưu Tổng" }, text } as const;

afterEach(() => { setLocale("en"); vi.clearAllMocks(); });

it("localizes stored automatic retries in chat and exports while preserving ordinary text", async () => {
  expect(await loadLocale("vi")).toBe("vi");
  expect(peerLine(message)).toMatchObject({ delivery: "auto_retry", name: "Limix Bot", body: "Lượt trước gặp lỗi. Limix Bot đã thử lại một lần." });
  const markdown = formatTranscriptMarkdown({ title: "Test", messages: [message] });
  expect(markdown).toContain("đã thử lại một lần");
  expect(markdown).not.toContain("Chief of Staff");
  expect(peerLine({ role: "user", text })).toBeNull();
  expect(peerLine({ ...message, text: text + " more" })?.body).toBe(text + " more");
  setLocale("en");
  expect(peerLine(message)?.body).toContain("tried again once");
});

it("keeps the Chief's note when localizing a requested retry", async () => {
  await loadLocale("vi");
  const manual = lead + "Lưu Tổng, your Chief of Staff, after this thread's last run stopped. Note from Lưu Tổng: Đọc lại tệp." + end;
  expect(peerLine({ ...message, text: manual })).toMatchObject({ delivery: "retry", body: "Lưu Tổng đã yêu cầu tiếp tục từ chỗ bị gián đoạn.\n\nĐọc lại tệp." });
});

it("downloads only the selected Markdown reply and skips empty replies", async () => {
  await loadLocale("vi");
  const menu = (text: string) => useBotMessageMenu({ text, messageId: "a/1", localVoice: false, tts: undefined,
    canSpeak: true, viewRaw: false, onToggleRaw: () => {} }).find((item) => item.key === "download-markdown");
  const item = menu("**Hà Nội**");
  expect(item?.label).toBe("Tải câu trả lời dạng Markdown");
  item?.onSelect();
  expect(downloadMarkdownTranscript).toHaveBeenCalledWith(expect.stringMatching(/^reply-a-1-.*\.md$/), "**Hà Nội**");
  expect(menu(" ")).toBeUndefined();
});
