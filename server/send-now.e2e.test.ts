import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { openSse } from "./testing/sse.ts";

it("keeps a queued message visible until Send now records it in the conversation", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "limix-send-now-"));
  const gate = join(scratch, "finish");
  const fixture = await launchVerificationServer({ FAKE_CLAUDE_MODE: "slow", FAKE_CLAUDE_SLOW_FINISH_GATE: gate });
  const base = fixture.info.url;
  try {
    const events = await openSse(base + "/api/events", { origin: base });
    try {
      const post = async <T>(path: string, body: unknown, expected: number) => {
        const response = await fetch(base + path, {
          method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify(body),
        });
        const result = await response.json();
        expect(response.status, JSON.stringify(result).slice(0, 200)).toBe(expected);
        return result as T;
      };
      const { bot } = await post<{ bot: { id: string; threadId: string } }>("/api/bots", {
        name: "Queue fixture", modelSelection: { instanceId: "claude", model: "claude-sonnet-4-6[1m]" },
      }, 201);
      const prefix = "/api/bots/" + bot.id;
      await post(prefix + "/messages", { threadId: bot.threadId, text: "Keep working", sendId: "send-now-first-turn" }, 202);
      await expect.poll(() => existsSync(fixture.fixtureDumpPath), { timeout: 15_000 }).toBe(true);
      const text = "Add this queued instruction";
      const { queueId } = await post<{ queueId: string }>(prefix + "/messages", {
        threadId: bot.threadId, text, followUp: "queue", sendId: "send-now-queued-line",
      }, 202);
      expect(queueId).toBeTruthy();
      const isQueued = (frame: { queues?: Record<string, Array<{ queueId: string }>> }) =>
        frame.queues?.[bot.threadId]?.some(item => item.queueId === queueId) === true;
      const queued = await events.until(frame => frame.kind === "bot.queued" && isQueued(frame));
      const result = await post<{ steered: boolean; messages: Array<{ text: string; queueId: string }> }>(
        prefix + "/queue/" + queueId + "/steer", { threadId: bot.threadId }, 200);
      expect(result).toMatchObject({ steered: true, messages: [{ text, queueId }] });
      const recorded = await events.until(frame => frame.kind === "message" && frame.threadId === bot.threadId && frame.message?.queueId === queueId);
      await events.until(frame => frame.kind === "bot.queued" && !isQueued(frame) && events.frames.indexOf(frame) > events.frames.indexOf(queued));
      const firstRemoval = events.frames.slice(events.frames.indexOf(queued) + 1)
        .find(frame => frame.kind === "bot.queued" && !isQueued(frame));
      expect(events.frames.indexOf(firstRemoval)).toBeGreaterThan(events.frames.indexOf(recorded));
      expect(events.frames.filter(frame => frame.kind === "message" && frame.message?.queueId === queueId)).toHaveLength(1);
    } finally {
      writeFileSync(gate, "");
      events.close();
    }
  } finally {
    await fixture.close();
    rmSync(scratch, { recursive: true, force: true });
  }
}, 60_000);
