import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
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
  const [localTask, cloudTask] = await Promise.all([fx.local, fx.onCloud].map(side =>
    side("POST", `/api/bots/${ids[2]}/tasks`, { title: "Recent conversation", select: true })));
  expect(localTask.status).toBe(201);
  expect(cloudTask.status).toBe(201);
  expect(localTask.body.bot.threadId).not.toBe(cloudTask.body.bot.threadId);
  for (const [side, task, id] of [[fx.local, localTask, "local-only"], [fx.onCloud, cloudTask, "cloud-only"]] as const) {
    const row = message(id, Date.now(), null);
    const seeded = await side("POST", "/api/cloud-send/chats", { v: 1, dataDir: fx.desktopDataDir,
      conversations: [{ bot: ids[2], threadId: task.body.task.threadId, task: task.body.task, rows: [row], leaf: id, sent: false }] });
    expect(seeded.body.accepted).toContain(task.body.task.threadId);
  }
  const memory = join(fx.desktopDataDir, "workspaces", ids[0]!, "MEMORY.md");
  mkdirSync(dirname(memory), { recursive: true });
  writeFileSync(memory, "Local-only memory");
  const scope = { id: "my-cloud", name: "My Cloud" };
  const localIds = ids.slice(0, -1);
  for (const id of localIds) {
    expect((await fx.local("POST", `/api/bot-moves/${id}`, { v: 1, state: "moving", team: scope })).status).toBe(200);
    expect((await fx.local("POST", `/api/bot-moves/${id}`, { v: 1, state: "moved", team: scope })).status).toBe(200);
  }
  writeFileSync(join(dirname(fx.journalFile), "bot-moves.json"), JSON.stringify({ v: 1, moves: [{
    bot: { id: "legacy-move-13", name: "Fixture bots" }, team: scope, phase: "done", startedAt: 1, account: "acct-fixture",
    bots: localIds.map(id => ({ id, name: id })),
  }] }));
  fx.account.state = { ...fx.account.state, machine: { status: "ready", origin: fx.cloudBase, moves: true } };
  writeFileSync(fx.journalFile, JSON.stringify({ v: 1, phase: "keeping", keptFrom: "done", doneAt: 1, startedAt: 1,
    cloud: { origin: fx.cloudBase, account: "acct-fixture", machine: fx.cloudBase } }));
  fx.intercept = url => url.includes(`?bot=${ids[4]}`) ? Response.json({}, { status: 503 }) : null;
  await fx.call("one-home:keep-set", "local", true);
  await fx.oneHome.kick();
  expect(await fx.call("one-home:keep", "local")).toMatchObject({ returnPending: true, returnError: "merge" });
  expect((await fx.onCloud("GET", "/api/paused")).body.bots).not.toContain(ids[4]);
  fx.intercept = null;
  await fx.call("one-home:keep-set", "local", true);
  await fx.oneHome.kick();
  expect(fx.oneHome.view()?.phase, fx.logs().split("\n").filter(line => line.startsWith("[main")).slice(-8).join("\n")).toBe("back");
  expect((await fx.onCloud("GET", "/api/paused")).body.bots).toEqual(expect.arrayContaining(ids));
  expect(await fx.call("cloud-send:bot-move-state", "local")).not.toHaveProperty("copied");
  const roster = (await fx.local("GET", "/api/bots?messages=0")).body.bots as Array<{ id: string; section: string }>;
  for (const id of ids) {
    expect(roster.find(bot => bot.id === id)?.section).toBe(id === ids[12] ? "Cloud group" : "Original group");
    expect(await rowIds(fx.local, `thread-${id}`)).toEqual(expect.arrayContaining(id === ids[12] ? [`${id}-cloud`] : [`${id}-local`, `${id}-cloud`]));
  }
  expect(instances()).toEqual(before);
  expect(await rowIds(fx.local, localTask.body.task.threadId)).toContain("local-only");
  expect(await rowIds(fx.local, cloudTask.body.task.threadId)).toContain("cloud-only");
  expect(readFileSync(join(profile, "test-marker"), "utf8")).toBe("original");
  expect(readFileSync(memory, "utf8")).toBe("Local-only memory");
  expect((await fx.local("POST", `/api/bots/${ids[0]}/messages`, { text: "Verify local turn", threadId: `thread-${ids[0]}` })).status).toBe(202);
}, hostTimeout(120_000));

it("refuses unrelated local and Cloud bots with the same ID before pausing or merging", async () => {
  const id = "return-fixture-collision";
  for (const [side, suffix] of [[fx.local, "local"], [fx.onCloud, "cloud"]] as const) {
    const bot = { id, threadId: `thread-${id}-${suffix}`, name: id, section: suffix, useDefaults: false };
    expect((await side("POST", "/api/bots", bot)).status).toBe(201);
  }
  fx.account.state = { ...fx.account.state, machine: { status: "ready", origin: fx.cloudBase, moves: true } };
  await expect(fx.call("cloud-send:bot-bring-back", "cloud", [id])).rejects.toThrow("already uses that bot ID");
  expect((await fx.onCloud("GET", "/api/paused")).body.bots).not.toContain(id);
  const bot = (await fx.local("GET", "/api/bots?messages=0")).body.bots.find((row: { id: string }) => row.id === id);
  expect(bot.section).toBe("local");
  expect(bot.tasks.map((task: { threadId: string }) => task.threadId)).toEqual([`thread-${id}-local`]);
}, hostTimeout(30_000));
