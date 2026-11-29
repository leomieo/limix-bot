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
