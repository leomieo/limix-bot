/** Returns an editable follow-up for the last completed exchange. */
export function nextChatMessage(request: string, answer: string, vietnamese: boolean): string | undefined {
  const prose = answer.slice(-8000).replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  const offer = [...prose.matchAll(/(?:bạn (?:có )?muốn (?:mình|tôi)\s+([^?!\n]{3,160}?)\s+không|(?:would you like me to|shall I)\s+([^?!\n]{3,160}))\s*\?/giu)].at(-1);
  if (offer) {
    const action = (offer[1] ?? offer[2]).replace(/[*_`]/g, "").trim();
    return offer[1] ? `Hãy ${action}.` : `Please ${action}.`;
  }
  const named = [...prose.matchAll(/`([^\s`][^`\n]{0,64})`/g)].map(match => match[1])
    .find(name => /^[\p{L}\d][\p{L}\d ._/-]*$/u.test(name));
  const questionTopic = request.trim().match(/^(?:giải thích|tìm hiểu về|cho tôi biết về|explain|tell me about)\s+([^?!\n]{2,75})[?!.]?$/iu)?.[1]
    ?? request.trim().match(/^([^?!\n]{2,75}?)\s+là gì[?.!]?$/iu)?.[1];
  const topic = named || questionTopic?.replace(/[.!]$/, "") || prose.match(/\b(?:Limix(?: [A-Z][\w/-]*)+|MCP|API|Rust|TypeScript|Docker|GitHub)\b/u)?.[0];
  const context = request.slice(-1500) + " " + prose;
  const say = (vi: string, en: string) => vietnamese ? vi : en;
  if (/(?:cài đặt|cài lại|nhập .*bot|install|import)/iu.test(context))
    return topic ? say(`Làm sao kiểm tra ${topic} đã sẵn sàng để dùng?`, `How can I check that ${topic} is ready to use?`)
      : say("Hướng dẫn tôi kiểm tra kết quả sau khi cài đặt.", "Show me how to verify the installation.");
  if (/(?:sửa lỗi|khắc phục|kiểm thử|fix|debug|regression)/iu.test(context))
    return topic ? say(`Chỉ tôi cách kiểm tra lại ${topic} sau khi sửa.`, `Show me how to verify the fix for ${topic}.`)
      : say("Cho tôi các bước kiểm tra lại lỗi vừa xử lý.", "Show me how to retest the issue we just discussed.");
  if (/(?:soạn|viết|bản nháp|draft|write|compose)/iu.test(request))
    return say("Viết thêm một phiên bản ngắn gọn hơn, giữ nguyên các ý chính.", "Write a shorter version that keeps the main points.");
  if (topic) return say(`Cho tôi một ví dụ cụ thể về ${topic}.`, `Show me a concrete example of ${topic}.`);
  return undefined;
}
