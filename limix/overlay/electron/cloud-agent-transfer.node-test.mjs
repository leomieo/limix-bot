import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { importCloudCodexSession, personalAgentCloud } from "./cloud-agent-transfer.mjs";
import { installOneHome } from "./one-home-main.mjs";
import { world } from "./fixtures/home-window-world.mjs";

const origin = "https://cloud.example.test";
const state = { status: "connected", account: { id: "owner" }, machine: { status: "ready", origin, moves: true } };
const destination = personalAgentCloud(state);
const auth = { auth_mode: "chatgpt", OPENAI_API_KEY: null, tokens: { id_token: "fixture.identity.signature", access_token: "fixture-access", refresh_token: "fixture-refresh" } };

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "limix-codex-move-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "auth.json");
  await writeFile(file, JSON.stringify(auth));
  const calls = [];
  const session = {
    async call(method, path, body) {
      assert.equal(path, "/api/cloud-send/codex-session");
      calls.push(method);
      if (method === "GET") return { ok: true, body: { v: 1, state: "empty" } };
      assert.deepEqual(body, { auth });
      return { ok: true, body: { state: "imported" } };
    },
    close: async () => { calls.push("close"); },
  };
  return { file, calls, session, deps: { target: destination, current: () => destination, connect: async () => session, pick: async () => file } };
}

test("only a ready personal Cloud on the signed-in account is an import destination", () => {
  assert.equal(destination.origin, origin);
  for (const cloud of [
    { teamId: "team", role: "owner", primary: true }, { teamId: null, role: "member", primary: true },
    { teamId: null, role: "owner", primary: true, managed: false }, { teamId: null, role: "owner", primary: false },
  ]) assert.equal(personalAgentCloud({ ...state, clouds: [{ origin, ...cloud }] }), null);
  assert.equal(personalAgentCloud({ ...state, machine: { ...state.machine, origin: "http://cloud.example.test" } }), null);
});

test("a native file selection sends one validated sign-in to the pinned Cloud; cancelling sends nothing", async t => {
  const { deps, calls } = await fixture(t);
  assert.equal(await importCloudCodexSession(deps), "imported");
  assert.deepEqual(calls.splice(0), ["GET", "POST", "close"]);
  assert.equal(await importCloudCodexSession({ ...deps, pick: async () => null }), "cancelled");
  assert.deepEqual(calls, ["GET", "close"]);
});

test("account changes, incompatible Cloud versions and other credential modes abort before upload", async t => {
  const { deps, calls, file, session } = await fixture(t);
  let current = destination;
  await assert.rejects(importCloudCodexSession({ ...deps, current: () => current, pick: async () => { current = { ...destination, account: "another" }; return file; } }));
  assert.deepEqual(calls.splice(0), ["GET", "close"]);
  let picked = false;
  await assert.rejects(importCloudCodexSession({ ...deps, connect: async () => ({ ...session, call: async () => ({ ok: true, body: {} }) }), pick: async () => { picked = true; } }));
  assert.equal(picked, false);
  calls.length = 0;
  await writeFile(file, JSON.stringify({ OPENAI_API_KEY: "fixture-key" }));
  await assert.rejects(importCloudCodexSession(deps), error => !error.message.includes("fixture-key"));
  assert.deepEqual(calls, ["GET", "close"]);
});

test("an opted-in move only opens the picker on the local page; cancelling leaves the move unqueued", async t => {
  const { file } = await fixture(t);
  const handlers = new Map();
  let picks = 0;
  const local = value => new Response(JSON.stringify(value));
  const main = installOneHome({
    ipcMain: { handle: (k, v) => handlers.set(k, v) }, cloudPage: event => event.page, server: () => null,
    home: () => null, cookieFetch: () => local({}), reconnect: async () => false, power: { asleep: () => false },
    window: () => null, localOrigin: () => "http://127.0.0.1:8799", file: () => join(file, "unused"),
    localRequest: async path => local(path.includes("/bots?") ? { bots: [{ id: "b1", name: "Bot" }] } : {}),
    account: () => ({ state: () => state, pairHome: async () => ({ origin, code: "TEST-CODE" }) }),
    fetch: async url => local(url.endsWith("/auth/pair") ? { token: "omb_sess_fixture" } : { v: 1, state: "empty" }),
    pickCodexFile: async () => { picks++; return null; },
    journalFile: () => join(file, "unused"), tempRoot: () => file, journal: { read: () => null, write: () => assert.fail("move queued") },
  });
  t.after(() => main.close());
  for (const [channel, args] of [["cloud-send:move-bots", [["b1"], "bot", true]], ["cloud-send:move-everything", [true]]]) {
    await assert.rejects(handlers.get(channel)({ page: "cloud" }, ...args));
    assert.equal((await handlers.get(channel)({ page: "local" }, ...args)).cancelled, true);
  }
  assert.equal(picks, 2);
});

test("AI settings open on the personal Cloud and survive the pairing redirect", async () => {
  for (const signedIn of [false, true]) {
    const app = world({ cloud: { signedIn } });
    await app.home.show({ place: "cloud", open: "ai" });
    const opened = new URL(app.url);
    if (signedIn) assert.equal(opened.searchParams.get("connect"), "ai");
    else assert.equal(opened.searchParams.get("next"), "/?connect=ai");
  }
});
