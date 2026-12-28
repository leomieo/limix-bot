import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { launchVerificationServer, runControlOmb } from "../scripts/control-omb.ts";
import { request } from "../scripts/mcp-server.ts";
import { SEND_TELEGRAM_MESSAGE } from "./bot-channels/telegram-outbound.ts";

it("sends from an app chat to the linked Telegram owner only after approval and requires a receipt", async () => {
  const token = "123456:" + "fixture_".repeat(5);
  const recipient = 1234;
  const updates: unknown[] = [];
  const sent: Array<{ chat_id: number; text: string }> = [];
  let skipReceipt = false;
  const telegram = createServer(async (req, res) => {
    if (!req.url?.startsWith(`/bot${token}/`)) {
      res.writeHead(404).end();
      return;
    }
    const buffers = [];
    for await (const chunk of req) buffers.push(chunk);
    const body = JSON.parse(Buffer.concat(buffers).toString());
    let result: unknown;
    switch (req.url.split("/").at(-1)) {
      case "getMe": result = { id: 9000, username: "fixture_bot" }; break;
      case "getUpdates":
        await delay(40);
        result = updates.splice(0);
        break;
      case "sendMessage":
        sent.push(body);
        result = skipReceipt ? {} : { message_id: 200 + sent.length, chat: { id: body.chat_id, type: "private" } };
        break;
      default: res.writeHead(404).end(); return;
    }
    res.setHeader("content-type", "application/json").end(JSON.stringify({ ok: true, result }));
  });
  await new Promise<void>(resolve => telegram.listen(0, "127.0.0.1", resolve));
  let fixture: Awaited<ReturnType<typeof launchVerificationServer>> | undefined;
  try {
    const address = telegram.address();
    if (!address || typeof address === "string") throw Error("Telegram fixture has no port");
    const session = fixture = await launchVerificationServer({
      ...process.env, OMB_TEST_TELEGRAM_API: `http://127.0.0.1:${address.port}`,
    }, undefined, undefined, undefined, undefined, { scripted: true });
    const cli = (...args: string[]) => runControlOmb(args, { env: { OPENMAUSBOT_URL: session.info.url } }) as Promise<any>;
    const api = (path: string, method = "GET", body?: unknown) =>
      request(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, session.info.url) as Promise<any>;
    const { bot } = await cli("new-bot", "--name", "Telegram summary fixture");
    const channel = `/api/bots/${bot.id}/telegram`;
    await api(`/api/bots/${bot.id}`, "PATCH", { outbound: { policy: "ask" } });
    await api(channel, "POST", { token });
    const { code } = await api(channel + "/link", "POST");
    updates.push({ update_id: 1, message: {
      message_id: 1, chat: { type: "private", id: recipient }, from: { id: recipient, first_name: "Fixture Owner" },
      text: `/link ${code}`,
    } });
    await expect.poll(async () => (await api(channel)).owner).toBe("Fixture Owner");
    await expect.poll(() => sent.length).toBe(1);
    const channelFile = join(session.info.dataDir, "limix-telegram.json");
    const savedChannel = JSON.parse(readFileSync(channelFile, "utf8"));
    expect(savedChannel.bots[bot.id].owner.chatId).toBe(String(recipient));
    delete savedChannel.bots[bot.id].owner.chatId;
    writeFileSync(channelFile, JSON.stringify(savedChannel));
    const thread = `/api/threads/${bot.activeTaskId}`;
    const target = ["--bot", bot.id, "--task", bot.activeTaskId];
    const plan = join(session.info.dataDir, "room-plan.json");
    const summary = "Tóm tắt dự án\n• Đã hoàn thành phần nghiên cứu.";
    const step = { tool: SEND_TELEGRAM_MESSAGE, arguments: { text: summary } };
    const start = async (outcome: string, expectError: boolean, duplicate = false) => {
      writeFileSync(plan, JSON.stringify({ [bot.id]: {
        steps: [{ ...step, expectError }, ...(duplicate ? [{ ...step, expectError: true }] : [])],
        reply: outcome,
      } }));
      await cli("send", ...target, "--text", "Gửi bản tóm tắt vào Telegram của tôi.");
      let id: string | undefined;
      await expect.poll(async () => {
        const rows = (await api(thread + "/messages")).messages as Array<{ card?: { tool?: string; answered?: string; requestId?: string } }>;
        id = rows.findLast(row => row.card?.tool === SEND_TELEGRAM_MESSAGE && !row.card.answered)?.card?.requestId;
        return Boolean(id);
      }, { timeout: 10_000 }).toBe(true);
      return id;
    };
    const respond = (id: string | undefined, behavior: "allow" | "deny") =>
      api(thread + "/respond", "POST", { requestId: id, behavior });
    const settle = async () => expect((await cli("wait", ...target, "--timeout", "25")).status).toBe("settled");

    const denied = await start("Đã từ chối gửi.", true);
    expect(sent).toHaveLength(1);
    await respond(denied, "deny");
    await settle();
    expect(sent).toHaveLength(1);

    const approved = await start("Đã gửi bản tóm tắt.", false, true);
    expect(sent).toHaveLength(1);
    await respond(approved, "allow");
    await settle();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ chat_id: recipient, text: summary });
    expect(readFileSync(plan + ".evidence.jsonl", "utf8")).toContain("message ID 202");

    skipReceipt = true;
    await respond(await start("Telegram chưa xác nhận.", true), "allow");
    await settle();
    expect(sent).toHaveLength(3);
    expect(readFileSync(plan + ".evidence.jsonl", "utf8")).toContain("Telegram delivery was not confirmed");

    const revoked = await start("Liên kết đã bị gỡ.", true);
    await api(channel + "/unlink", "POST");
    await respond(revoked, "allow");
    await settle();
    expect(sent).toHaveLength(3);
    const evidencePath = session.info.logPath + ".telegram-outbound.jsonl";
    copyFileSync(plan + ".evidence.jsonl", evidencePath);
    writeFileSync(session.info.logPath + ".telegram-chat.json", JSON.stringify(await cli("messages", ...target, "--limit", "30")));
    console.info(JSON.stringify({ evidencePath, serverLog: session.info.logPath }));
  } finally {
    await fixture?.close();
    telegram.closeAllConnections();
    await new Promise<void>(resolve => telegram.close(() => resolve()));
  }
}, 120_000);
