type SuggestionLanguage = "vi" | "en";

function requestLanguage(request: string, vietnamese: boolean): SuggestionLanguage | undefined {
  if (/[ăâđêôơưạ-ỹ]/iu.test(request) || /\b(?:toi|minh|giup|khong)\b/i.test(request)) return "vi";
  if (/\b(?:please|could|can|the|how|what|why|is|write|draft|explain|tell|show|compare|thanks|help|my|we)\b/i.test(request)) return "en";
  if (/^[\d\p{P}\sA-Z_-]+$/u.test(request)) return vietnamese ? "vi" : "en";
  return undefined;
}

const CLOSING = /^(?:ok(?:ay)?|thanks?|thank you|all (?:good|done)|that's (?:all|enough)|got it|cảm ơn|xong rồi|đủ rồi|được rồi|ổn rồi|đã hiểu)(?:[!.,\s]*$|[!,]\s*(?:thanks|cảm ơn|vậy là đủ)[!.\s]*$)/iu;
const CONSTRAINT = /\b(?:only|without|never|instead|stop|don't|do not|read[- ]only)\b|(?:chỉ (?:xem|đọc|phân tích|cần|muốn)|đừng|không (?:được|cần|muốn)|khoan|từ từ)/iu;
const OFFER = /(?:^|[.!\n]\s*)(?:bạn (?:có )?muốn (?:mình|tôi)\s+([^.!?\n]{3,120}?)\s+không|(?:would you like me to|shall I)\s+([^!.?\n]{3,120}))\?\s*$/iu;
const SIMPLE_ACTION = /^(?:tóm tắt|so sánh|giải thích|kiểm tra|liệt kê|minh họa|xuất .{1,50} (?:ra|sang) PDF$|summari[sz]e|compare|explain|check|list|illustrate|export .{1,50} (?:as|to) PDF$)(?:\s|$)/iu;
const COMPOUND_OR_SENSITIVE = /[;&|/\\<>\x22\x27`]|(?:\b(?:and|or|then|send|upload|publish|password|token|secret|key|delete|transfer|execute|run)\b)|(?: và | hoặc | rồi | sau đó |gửi|đăng tải|công bố|mật khẩu|thông tin đăng nhập|khóa riêng|chuyển tiền|xóa|thực thi)/iu;

/** Suggests a short follow-up locally when the exchange supports one. */
export function nextChatMessage(
  request: string, answer: string, vietnamese: boolean, recentUserMessages: readonly string[] = [],
): string | undefined {
  const lastRequest = request.trim().slice(-1500);
  const language = requestLanguage(lastRequest, vietnamese);
  if (!language || CLOSING.test(lastRequest)) return;
  if ([...recentUserMessages.slice(-5), lastRequest].some(text => CONSTRAINT.test(text.slice(-1500)))) return;
  const prose = answer.slice(0, 8000)
    .replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/^[\t ]*>.*$/gm, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
  if (!prose || answer.length > 8000) return;

  const offer = prose.match(OFFER);
  if (offer) {
    const action = language === "vi" ? offer[1] : offer[2];
    if (!action || !SIMPLE_ACTION.test(action) || COMPOUND_OR_SENSITIVE.test(action)) return;
    return language === "vi" ? `Hãy ${action}.` : `Please ${action}.`;
  }

  if (prose.endsWith("?") || /(?:chưa (?:có|thể)|thiếu thông tin|không thể|\b(?:cannot|can.t|unable to|need more information)\b)/iu.test(prose)) return;
  if (/(?:soạn|viết|\b(?:draft|write|compose)\b)/iu.test(lastRequest)
    && !/(?:ngắn|rút gọn|tóm tắt|\b(?:short|shorter|brief|concise|condense|summary)\b)/iu.test(lastRequest))
    return language === "vi" ? "Viết thêm một phiên bản ngắn gọn hơn, giữ nguyên các ý chính."
      : "Write a shorter version that keeps the main points.";

  const subject = lastRequest.match(/^(?:giải thích|tìm hiểu về|cho tôi biết về|explain|tell me about|what is)\s+([\p{L}\p{N} ._-]{2,75}?)[.?!]?$/iu)?.[1]
    ?? lastRequest.match(/^([\p{L}\p{N} ._-]{2,75}?)\s+là gì[.?!]?$/iu)?.[1];
  if (subject && !/(?:ví dụ|chẳng hạn|\b(?:example|instance|e\.g\.)\b)/iu.test(prose))
    return language === "vi" ? `Cho tôi một ví dụ cụ thể về ${subject}.` : `Show me a concrete example of ${subject}.`;
}
