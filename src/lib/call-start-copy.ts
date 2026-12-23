import { activeLocale } from "./i18n";

export function callStartCopy(locale = activeLocale()) {
  return locale === "vi" || locale.startsWith("vi-") ? {
    connecting: "Đang gọi…",
    failed: "Không kết nối được giọng nói. Hãy gác máy rồi gọi lại.",
    greetings: ["Em đây.", "Em nghe đây.", "Mình đây.", "Mình nghe đây."],
  } : {
    connecting: "Calling…",
    failed: "Could not connect to the voice service. Hang up and try again.",
    greetings: ["I'm here.", "I'm listening.", "Ready when you are.", "Hi, I'm here."],
  };
}
