const CHATS = "/api/cloud-send/chats";
const THREAD = /^[\w-]{1,200}$/u;
const ATTACHMENT = /^[A-Za-z0-9-]{1,80}\.[A-Za-z0-9]{1,10}$/u;

async function copyAttachments(cloud, local, names) {
  const checked = await local.call("POST", `${CHATS}/attachments`, { names });
  if (!checked.ok || !Array.isArray(checked.body?.missing)) throw new Error("This computer could not check the chat attachments.");
  for (const name of checked.body.missing) {
    if (!names.includes(name)) throw new Error("This computer returned an invalid attachment name.");
    const route = `${CHATS}/attachment/${name}`;
    const file = await cloud.fetch(route);
    if (!file.ok) {
      await file.body?.cancel();
      if (file.status === 404) continue;
      throw new Error("My Cloud could not download a chat attachment.");
    }
    if (!(await local.receiveAttachment(route, file)).ok) throw new Error("This computer could not save a chat attachment.");
  }
}

export async function copyReturnedChats(cloud, local, botId = null) {
  const listed = await cloud.call("GET", botId ? `${CHATS}?bot=${encodeURIComponent(botId)}` : CHATS);
  const data = listed.body;
  if (!listed.ok || data?.v !== 1 || typeof data.dataDir !== "string" || !Array.isArray(data.conversations)) {
    throw new Error("My Cloud could not list this bot's conversations.");
  }
  const conversations = data.conversations.filter((head) => botId ? head?.bot === botId : typeof head?.room === "string");
  if (conversations.some((head) => head.busy || !THREAD.test(head.threadId ?? "")
    || !Number.isSafeInteger(head.last) || head.last <= 0 || typeof head.lastId !== "string")) {
    throw new Error("My Cloud could not finish preparing this bot's conversations. Try again.");
  }
  if (!botId) {
    for (const room of data.rooms ?? []) {
      if (!THREAD.test(room.threadId) || !THREAD.test(room.room)) throw Error("Invalid Cloud room.");
      conversations.push({ room: room.room, threadId: room.threadId, last: 0 });
    }
  }
  for (const head of conversations) {
    const { threadId } = head;
    let after = 0, id = "";
    do {
      const got = await cloud.call("GET", `${CHATS}/rows?thread=${threadId}&after=${after}&id=${encodeURIComponent(id)}`);
      const page = got.body;
      if (!got.ok || page?.v !== 1 || (botId ? page.bot !== botId : page.room !== head.room || !page.roomInfo) || page.threadId !== threadId || page.restarted) {
        throw new Error("My Cloud could not finish downloading a conversation. Try again.");
      }
      const owner = botId ? { bot: botId } : { room: head.room, roomInfo: page.roomInfo };
      if (!head.last && !botId && Array.isArray(page.rows) && !page.rows.length && !page.more) {
        const added = await local.call("POST", CHATS, { v: 1, dataDir: data.dataDir, conversations: [{ ...owner, threadId, task: page.task, rows: [], leaf: null, sent: false }] });
        if (!added.ok || !added.body?.accepted?.includes(threadId)) throw Error("Could not restore the empty Cloud room.");
        break;
      }
      if (
        !Array.isArray(page.rows) || !page.rows.length || !Number.isSafeInteger(page.last) || page.last <= after
        || page.last > head.last || typeof page.lastId !== "string" || page.rows.at(-1)?.id !== page.lastId
        || (page.last === head.last ? page.more || page.lastId !== head.lastId : !page.more)) {
        throw new Error("My Cloud could not finish downloading a conversation. Try again.");
      }
      const names = [...new Set((page.attachments ?? []).filter((name) => typeof name === "string" && ATTACHMENT.test(name)))];
      for (let i = 0; i < names.length; i += 2000) await copyAttachments(cloud, local, names.slice(i, i + 2000));
      const task = page.task ?? (botId ? { threadId, createdAt: page.rows[0].at } : null);
      const added = await local.call("POST", CHATS, { v: 1, dataDir: data.dataDir,
        conversations: [{ ...owner, threadId, task, rows: page.rows, leaf: page.leaf, sent: false }] });
      if (!added.ok || !added.body?.accepted?.includes(threadId)) {
        throw new Error("This computer could not add a conversation. Try again.");
      }
      after = page.last;
      id = page.lastId;
    } while (after < head.last);
  }
}

function botThreadIds(bot) {
  return [bot.threadId, ...(Array.isArray(bot.tasks) ? bot.tasks.map(task => task?.threadId) : [])]
    .filter(id => typeof id === "string" && THREAD.test(id));
}

export async function ensureReturnedBot(local, bot, existing) {
  if (!bot || bot.defaultBot || typeof bot.id !== "string" || !THREAD.test(bot.id) || typeof bot.threadId !== "string" || !THREAD.test(bot.threadId)) throw Error("This Cloud bot is unavailable.");
  if (existing) {
    const localThreads = new Set(botThreadIds(existing));
    if (existing.id !== bot.id || !botThreadIds(bot).some(id => localThreads.has(id))) throw Error("This computer already uses that bot ID for another conversation.");
  }
  if (!existing) {
    const fields = Object.fromEntries(["name", "title", "description", "soul", "color", "mascotBody", "mascotExpression", "section"].filter(key => typeof bot[key] === "string").map(key => [key, bot[key]]));
    const created = await local.call("POST", "/api/bots", { ...fields, id: bot.id, threadId: bot.threadId, useDefaults: false });
    if (!created.ok || created.body?.bot?.id !== bot.id) throw Error("Could not create this bot on the computer.");
  } else if (!existing.section && bot.section) {
    const grouped = await local.call("PATCH", `/api/bots/${bot.id}`, { section: bot.section });
    if (!grouped.ok) throw Error("Could not restore the bot's group.");
  }
}

export async function returnCloudBot(cloud, local, id) {
  const source = await cloud.call("GET", "/api/bots?messages=0");
  const bot = source.ok && source.body?.bots?.find(row => row.id === id);
  const here = await local.call("GET", "/api/bots?messages=0");
  if (!here.ok || !Array.isArray(here.body?.bots)) throw Error("Could not open this computer's bot list.");
  await ensureReturnedBot(local, bot, here.body.bots.find(row => row.id === id));
  await pauseAndReturnChats(cloud, local, id);
}

export async function pauseAndReturnChats(cloud, local, id, { allowMissing = false, activateLocal = false } = {}) {
  const before = await cloud.call("GET", "/api/paused");
  if (!before.ok || !Array.isArray(before.body?.bots)) throw Error("Could not check this bot's Cloud state.");
  const pause = paused => cloud.call("POST", "/api/paused", { kind: "bot", id, paused }, { timeoutMs: 60_000 });
  const paused = await pause(true);
  if (!paused.ok && !(allowMissing && paused.status === 404 && paused.body?.error === "No such bot.")) throw Error("Could not pause this bot on My Cloud.");
  try { if (paused.ok) await copyReturnedChats(cloud, local, id); }
  catch (error) {
    if (!before.body.bots.includes(id) && !(await pause(false).catch(() => null))?.ok) throw Error("The bot is paused on My Cloud. Retry the transfer.");
    throw error;
  }
  if (activateLocal) {
    const result = await local.call("POST", `/api/bot-moves/${id}`, { v: 1, state: "back", team: { id: "my-cloud", name: "My Cloud" } });
    if (!result.ok) throw Error("This computer could not activate the returned bot.");
  }
}
