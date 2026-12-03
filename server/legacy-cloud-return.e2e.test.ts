import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { launchCloudSendFixture, type CloudSendFixture } from "../scripts/testing/cloud-send-fixture.ts";
import { hostTimeout } from "./testing/host-timeout.ts";

let fx: CloudSendFixture;
beforeAll(async () => { fx = await launchCloudSendFixture({ onePasswordToken: `ops_fake-return-${randomBytes(8).toString("hex")}` }); }, hostTimeout(90_000));
afterAll(async () => { await fx?.close(); });

type Side = CloudSendFixture["local"];
type Row = { id: string; at: number; parentId: string | null; role: "user"; kind: "text"; text: string };
const message = (id: string, at: number, parentId: string | null): Row => ({ id, at, parentId, role: "user", kind: "text", text: id });
const rowIds = async (side: Side, thread: string) => {
  const answer = await side("GET", `/api/cloud-send/chats/ids?thread=${thread}&from=0`);
  expect(answer.status).toBe(200);
  expect(answer.body.more).toBe(false);
  expect(new Set(answer.body.ids).size).toBe(answer.body.ids.length);
  expect(new Set(answer.body.path)).toEqual(new Set(answer.body.ids));
  return answer.body.path as string[];
};

it("resumes a legacy all-bot return in the original workspace, retaining local chats, groups and AI settings", async () => {
  const ids = Array.from({ length: 13 }, (_, i) => `return-fixture-${i}`);
  const profile = join(fx.desktopDataDir, "providers", "chatgpt-plan", "fixture");
  mkdirSync(profile, { recursive: true });
  writeFileSync(join(profile, "test-marker"), "original");
  const instances = () => JSON.parse(readFileSync(join(fx.desktopDataDir, "config.json"), "utf8")).instances;
  const before = instances();
  for (const id of ids) {
    const bot = { id, threadId: `thread-${id}`, name: id, section: "Cloud group", useDefaults: false };
    expect((await fx.onCloud("POST", "/api/bots", bot)).status).toBe(201);
    if (id !== ids[12]) expect((await fx.local("POST", "/api/bots", { ...bot, section: "Original group" })).status).toBe(201);
    for (const [side, suffix] of [[fx.onCloud, "cloud"], [fx.local, "local"]] as const) {
      if (side === fx.local && id === ids[12]) continue;
      const row = message(`${id}-${suffix}`, Date.now(), null);
      const seeded = await side("POST", "/api/cloud-send/chats", { v: 1, dataDir: fx.desktopDataDir,
        conversations: [{ bot: id, threadId: bot.threadId, task: null, rows: [row], leaf: row.id, sent: false }] });
      expect(seeded.body.accepted).toContain(bot.threadId);
    }
  }
  fx.account.state = { ...fx.account.state, machine: { status: "ready", origin: fx.cloudBase, moves: true } };
  writeFileSync(fx.journalFile, JSON.stringify({ v: 1, phase: "keeping", keptFrom: "done", doneAt: 1, startedAt: 1,
    cloud: { origin: fx.cloudBase, account: "acct-fixture", machine: fx.cloudBase } }));
  await fx.call("one-home:keep-set", "local", true);
  await fx.oneHome.kick();
  expect(fx.oneHome.view()?.phase, fx.logs().split("\n").filter(line => line.startsWith("[main")).slice(-8).join("\n")).toBe("back");
  const roster = (await fx.local("GET", "/api/bots?messages=0")).body.bots as Array<{ id: string; section: string }>;
  for (const id of ids) {
    expect(roster.find(bot => bot.id === id)?.section).toBe(id === ids[12] ? "Cloud group" : "Original group");
    expect(await rowIds(fx.local, `thread-${id}`)).toEqual(expect.arrayContaining(id === ids[12] ? [`${id}-cloud`] : [`${id}-local`, `${id}-cloud`]));
  }
  expect(instances()).toEqual(before);
  expect(readFileSync(join(profile, "test-marker"), "utf8")).toBe("original");
}, hostTimeout(120_000));
