import { describe, expect, it, vi } from "vitest";
import type { Message } from "./store.ts";
import { createMessagePredictions, parseSuggestion, predictionContext } from "./next-message-suggestion.ts";

const row = (id: string, role: Message["role"], text: string, extra: Partial<Message> = {}): Message & {text: string} =>
  ({ id, role, kind: "text", at: 1, ...extra, text });
const lines = [row("u", "user", "Chỉ đọc, không dùng Python."), row("b", "bot", "Đã tìm được lỗi.")];

describe("next-message predictions", () => {
  it("accepts only the requested completed visible turn and stops at fresh starts", () => {
    expect(predictionContext([...lines, row("new", "user", "Khoan")], "b")).toBeNull();
    expect(predictionContext([...lines, row("reset", "bot", "", {kind:"compaction", compaction: {fresh:true} as Message["compaction"]}), lines[1]!], "b")).toBeNull();
    expect(predictionContext([...lines, row("tools", "bot", "", {kind:"activity"})], "b")).toHaveLength(2);
  });

  it("filters a suggestion that speaks for the assistant or reintroduces an excluded tool", () => {
    for (const suggestion of ["Sửa cấu hình.", "Hãy dùng Python để tạo tệp.", "Bạn muốn tôi giải thích chứ?", lines[1]!.text]) {
      expect(parseSuggestion(JSON.stringify({suggestion}), lines)).toBeNull();
    }
    expect(parseSuggestion('{"suggestion":"Giải thích nguyên nhân lỗi."}', lines)).toBe("Giải thích nguyên nhân lỗi.");
  });

  it("skips the model after explicit closure and reuses concurrent requests", async () => {
    const predict = createMessagePredictions();
    const generateText = vi.fn(async () => '{"suggestion":"Could you explain the cause?"}');
    const writer = { via:"engine" as const, generateText };
    const closed = [row("u", "user", "Thanks, that's all."), row("b", "bot", "You're welcome.")];
    expect(await predict("a", closed, "en", writer)).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
    await Promise.all([predict("a", lines, "en", writer),predict("a", lines, "en", writer)]);
    await predict("a", lines, "en", writer);
    expect(generateText).toHaveBeenCalledTimes(1);
    await predict("other-thread", lines, "en", writer);
    expect(generateText).toHaveBeenCalledTimes(2);
  });
});

it("asks for the person's stated approach when the suggested workaround conflicts with it", async () => {
  const predict = createMessagePredictions();
  const writer = {via: "engine" as const, generateText: vi.fn(async () => '{"suggestion":null}')};
  const user = row("u", "user", "Tôi muốn nhập bot riêng trong Bản mẫu, không dùng Python.");
  const answer = row("a", "bot", "Bạn có thể tạm dùng Python để cài.");
  expect(await predict("a", [user, answer], "vi", writer)).toBe("Làm sao để nhập bot riêng trong Bản mẫu, không dùng Python?");
  expect(writer.generateText).not.toHaveBeenCalled();
  expect(await predict("a", [user, row("u2", "user", "Bây giờ dùng Python cũng được."), answer], "vi", writer)).toBeNull();
  expect(writer.generateText).toHaveBeenCalledOnce();
});

it("leaves an unresolved personal choice to the user", async () => {
  const generateText = vi.fn(async () => '{"suggestion":"Tuesday."}');
  const answer = row("b", "bot", "Monday morning or Tuesday afternoon. Which do you prefer?");
  const predict = createMessagePredictions();
  expect(await predict("a", [row("u", "user", "Which slots are available?"), answer], "en", {via:"engine", generateText})).toBeNull();
  expect(generateText).not.toHaveBeenCalled();
  await predict("a", [row("u", "user", "I prefer Tuesday afternoons."), answer], "en", {via:"engine", generateText});
  expect(generateText).toHaveBeenCalledOnce();
});

it("carries earlier user choices into the same offered alternatives", async () => {
  const generateText = vi.fn(async () => '{"suggestion":null}');
  const predict = createMessagePredictions();
  const tail = [row("u2", "user", "Đã thấy nguyên nhân chưa?"), row("b2", "bot", "Tôi có thể sửa cấu hình hoặc giải thích.")];
  for (const [request, expected] of [
    ["Chỉ phân tích nguyên nhân, đừng sửa mã.", "Được, chỉ phân tích nguyên nhân, đừng sửa mã."],
    ["Hãy sửa cấu hình và kiểm thử lại.", "Được, sửa cấu hình và kiểm thử lại."],
  ]) {
    expect(await predict("a", [row("u", "user", request!), ...tail], "vi", { via:"engine", generateText })).toBe(expected);
  }
  expect(generateText).not.toHaveBeenCalled();
});
