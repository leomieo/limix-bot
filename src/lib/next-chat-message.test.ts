import { expect, it } from "vitest";
import { nextChatMessage } from "./next-chat-message";

it("turns an offered action into a user message", () => {
  expect(nextChatMessage("Tôi cần báo cáo.", "Bạn có muốn mình xuất báo cáo ra PDF không?", true))
    .toBe("Hãy xuất báo cáo ra PDF.");
  expect(nextChatMessage("What can we do next?", "Shall I check the invoice totals?", false))
    .toBe("Please check the invoice totals.");
});

it("uses the question's subject even when the answer has no named tool", () => {
  expect(nextChatMessage("Quang hợp là gì?", "Đây là quá trình chuyển hóa năng lượng ánh sáng.", true))
    .toBe("Cho tôi một ví dụ cụ thể về Quang hợp.");
});

it("leaves the regular placeholder when the exchange supplies no follow-up", () => {
  expect(nextChatMessage("Thanks!", "You're welcome!", false)).toBeUndefined();
});

it("follows the user's conversation language even when the interface differs", () => {
  expect(nextChatMessage("Explain photosynthesis.", "Plants convert light into energy.", true)).toBe("Show me a concrete example of photosynthesis.");
  expect(nextChatMessage("Quang hợp là gì?", "Cây chuyển ánh sáng thành năng lượng.", false)).toContain("Cho tôi");
});

it("does not infer the next task from an installer in the bot's workaround", () => {
  expect(nextChatMessage("Tôi nhập bot mẫu ra sao?", "Chạy `python -I -B install_bot.py` để cài đặt.", true,
    ["Tôi muốn thêm một bot riêng ngay trong giao diện, không cần Python."])).toBeUndefined();
});

it.each([
  ["Thanks!", "The API is fixed."],
  ["Draft a project update.", "Who will read the update?"],
  ["Soạn thư giúp tôi.", "Tôi chưa có địa chỉ người nhận."],
  ["Tell me about Docker.", "For example, Docker can run a test database."],
  ["Write a short draft for me.", "Here's the short draft."],
  ["Can you examine the folder?", "Shall I delete the old folder?"],
  ["What are my options?", "Would you like me to check the file and then delete it?"],
  ["What does this quote say?", "> Shall I check the invoice totals?"],
])("abstains when the exchange does not ground a new continuation: %s", (request, answer) => {
  expect(nextChatMessage(request, answer, false)).toBeUndefined();
});

it("retains earlier constraints when the latest request is ambiguous", () => {
  expect(nextChatMessage("Tiếp tục", "Bạn có muốn mình xuất báo cáo ra PDF không?", true, ["Chỉ xem, đừng tạo tệp."])).toBeUndefined();
});
