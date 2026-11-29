import { activePath } from "../cloud-chat-merge.ts";
import { createMessagePredictions, predictionContext } from "../next-message-suggestion.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { SideJobText } from "../side-jobs.ts";
import type { BotRecord, Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createMessageSuggestionRoute(deps: {
  store: Pick<Store, "projectBotForTask" | "messagesTail">;
  canRead(auth: RequestAuth, botId: string, threadId: string): boolean;
  threadBusy(botId: string, threadId: string): boolean;
  writer(bot: BotRecord): SideJobText | null;
}): RouteHandler {
  const predict = createMessagePredictions();
  return async ({path, method, auth, req, res, readBody, json}) => {
    const match = /^\/api\/bots\/([\w-]+)\/tasks\/([\w-]+)\/next-message-suggestion$/.exec(path);
    if (method !== "POST" || !match) return PASS;
    const botId = match[1]!;
    const threadId = match[2]!;
    if (!deps.canRead(auth, botId, threadId)) return json(res, 403, {error: "Conversation unavailable"});
    const bot = deps.store.projectBotForTask(botId, threadId);
    if (!bot) return json(res, 404, {error: "Conversation unavailable"});
    const body = await readBody(req, 2048);
    if (typeof body?.messageId !== "string" || !body.messageId || body.messageId.length > 160 ||
        typeof body.language !== "string" || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/i.test(body.language)) {
      return json(res, 400, {error: "Invalid prediction target"});
    }
    const context = () => {
      const tail = deps.store.messagesTail(threadId, 128);
      return predictionContext(activePath(tail.messages, tail.activeLeafId), body.messageId);
    };
    const lines = !deps.threadBusy(botId, threadId) && context();
    if (!lines) return json(res, 409, {error: "Conversation changed"});
    const writer = deps.writer(bot);
    if (!writer) return json(res, 503, {error: "Prediction unavailable"});
    try {
      const identity = JSON.stringify([botId, threadId, body.messageId, bot.modelSelection]);
      const suggestion = await predict(identity, lines, body.language, writer);
      if (!deps.canRead(auth, botId, threadId)) return json(res, 403, {error: "Conversation unavailable"});
      const current = deps.store.projectBotForTask(botId, threadId);
      if (!current || deps.threadBusy(botId, threadId) || JSON.stringify(current.modelSelection) !== JSON.stringify(bot.modelSelection)
          || JSON.stringify(context()) !== JSON.stringify(lines)) return json(res, 409, {error: "Conversation changed"});
      return json(res, 200, {suggestion});
    } catch {
      return json(res, 503, {error: "Prediction unavailable"});
    }
  };
}
