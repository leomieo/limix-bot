import { z } from "zod";

export const SEND_TELEGRAM_MESSAGE = "send_telegram_message";
export const TELEGRAM_SEND_PATH = "/api/internal/telegram/send";
export const TELEGRAM_MESSAGE_MAX = 4096;
export const telegramSendSchema = z.object({
  text: z.string().trim().min(1).max(TELEGRAM_MESSAGE_MAX),
}).strict();
