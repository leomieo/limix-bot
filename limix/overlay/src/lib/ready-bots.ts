export * from "../../shared/ready-bots";
import { readyBot as findBot, VIDEO_WORKFLOW, readyBotCopy as originalCopy, type ReadyBot } from "../../shared/ready-bots";
import { activeLocale, tFromServer } from "./i18n";
import { creativeTemplate } from "../../shared/creative-templates";
import { industryTemplate } from "../../shared/industry-templates";

export function readyBotCopy(bot: ReadyBot) {
  const localized = creativeTemplate(bot.id, activeLocale()) ?? industryTemplate(bot.id, activeLocale());
  if (localized) return originalCopy(localized);
  const base = originalCopy(bot);
  const key = `readyBots.bot.${bot.id}`;
  return {
    title: tFromServer(`${key}.title`, base.title),
    description: tFromServer(`${key}.description`, base.description),
    tryAsking: tFromServer(`${key}.try`, base.tryAsking),
  };
}

export function readyBot(id: string): ReadyBot | undefined {
  const bot = creativeTemplate(id, activeLocale()) ?? findBot(id);
  if (!bot || bot.id !== VIDEO_WORKFLOW.id) return bot;
  const copy = readyBotCopy(bot);
  return { ...bot, title: copy.title, description: copy.description,
    tryAsking: [copy.tryAsking, tFromServer("readyBots.bot.video-workflow.try2", bot.tryAsking[1]!)] };
}
