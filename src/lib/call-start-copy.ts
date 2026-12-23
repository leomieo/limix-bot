import { activeLocale } from "./i18n";

export function callStartCopy(locale = activeLocale()) {
  return locale === "vi" || locale.startsWith("vi-") ? {
    connecting: "Đang gọi…",
    screenHeld: "Đang giữ màn hình sáng khi gọi",
    resumeAudio: "Tiếp tục âm thanh",
    micInterrupted: "Mic đã bị ngắt. Anh hãy gác máy rồi gọi lại.",
    waiting: "Bot vẫn đang xử lý, em sẽ đọc khi có kết quả.",
    failed: "Không kết nối được giọng nói. Hãy gác máy rồi gọi lại.",
    unclear: "Em chưa nghe rõ, anh nói lại nhé.",
    capped: "Câu nói quá dài và chưa được gửi. Anh nói lại thành câu ngắn hơn nhé.",
    greetings: ["Em đây.", "Em nghe đây.", "Mình đây.", "Mình nghe đây."],
  } : {
    connecting: "Calling…",
    screenHeld: "Keeping the screen awake during the call",
    resumeAudio: "Resume audio",
    micInterrupted: "The microphone was interrupted. Hang up and call again.",
    waiting: "The bot is still working. Replies will be spoken when available.",
    failed: "Could not connect to the voice service. Hang up and try again.",
    unclear: "I couldn’t hear that clearly. Please try again.",
    capped: "That sentence was too long and was not sent. Please repeat it in shorter sentences.",
    greetings: ["I'm here.", "I'm listening.", "Ready when you are.", "Hi, I'm here."],
  };
}
