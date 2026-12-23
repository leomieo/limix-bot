import { activeLocale } from "./i18n";

export function callStartCopy(locale = activeLocale()) {
  return locale === "vi" || locale.startsWith("vi-") ? {
    connecting: "Đang gọi…",
    failed: "Không kết nối được giọng nói. Hãy gác máy rồi gọi lại.",
    unclear: "Em chưa nghe rõ, anh nói lại nhé.",
    capped: "Câu nói quá dài và chưa được gửi. Anh nói lại thành câu ngắn hơn nhé.",
    greetings: ["Em đây.", "Em nghe đây.", "Mình đây.", "Mình nghe đây."],
  } : {
    connecting: "Calling…",
    failed: "Could not connect to the voice service. Hang up and try again.",
    unclear: "I couldn’t hear that clearly. Please try again.",
    capped: "That sentence was too long and was not sent. Please repeat it in shorter sentences.",
    greetings: ["I'm here.", "I'm listening.", "Ready when you are.", "Hi, I'm here."],
  };
}
