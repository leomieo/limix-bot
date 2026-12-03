// Moving some of this computer's bots to My Cloud, while the rest go on here. This computer stays home, kept there by the
// switch that keeps its bots here, and never freezes: only the bots that go are held, each by its own hold on this
// computer's server (server/bot-moves.ts). Moving a bot from My Cloud into a team runs on the same phases (team-move.mjs):
// here one move carries a whole choice of bots to the "team" My Cloud, with the send kept to those bots (cloud-send.mjs).
import { randomUUID } from "node:crypto";

import { copyReturnedChats } from "./bot-return-chats.mjs";
import { createTeamMove, parseTeamMoves } from "./team-move.mjs";
import { QUEUE_POLL_MS, switchOn } from "./one-home.mjs";

export const MY_CLOUD = Object.freeze({ id: "my-cloud", name: "My Cloud" });
/** The most a chosen bots' move carries: past it, the move stops and asks for a lighter choice. */
export const MOVE_MAX_BYTES = 10 * 1024 ** 3;
const LEVELS = new Set(["bot", "chats", "full"]);
/** A move from before the choice carried everything. */
const levelOf = (move) => (LEVELS.has(move?.level) ? move.level : "full");
const ID = /^[\w-]{1,128}$/u;
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const nap = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The bots a person can choose from: every bot of this computer's but the helper every place has, one that moved, and an
 * archived one. */
export const choosable = (bots) => list(bots).filter((bot) => record(bot) && ID.test(bot.id ?? "") && typeof bot.name === "string" && !bot.defaultBot && !bot.hidden && !bot.movedTo);

/**
 * @param {{
 *   journal: { read(): unknown, write(value: unknown): void },
 *   local: { call(method: string, route: string, body?: unknown): Promise<{ ok: boolean, status: number, body: any }>, receiveAttachment(route: string, file: Response): Promise<Response> },
 *   send: { move(options: { final?: boolean, scope: string, level?: string }): Promise<unknown>, check(options: { scope: string, level?: string }): Promise<{ ok: boolean }> },
 *   session(): Promise<{ call(method: string, route: string, body?: unknown, options?: { timeoutMs?: number }): Promise<{ ok: boolean, status: number, body: any }>, fetch(route: string): Promise<Response> }>,
 *   lease?: { take(): Promise<null | { name: string }>, release(): Promise<void> },
 *   ready(): boolean,
 *   lend?(projects: string[]): Promise<unknown>,
 *   onChange?(): void,
 *   sleep?(ms: number): Promise<void>,
 *   now?(): number,
 *   timers?: { set(work: () => void, ms: number): unknown, clear(timer: unknown): void },
 *   log?(line: string): void,
 * }} deps `ready`: My Cloud is there to move to. `lease`: one computer at a time runs the heavy part of a move there.
 */
export function createBotMove({ journal, local, send, session, lease = null, ready, lend, onChange = () => {}, sleep = nap, now, timers, log = () => {} }) {
  const moves = () => parseTeamMoves(journal.read()).moves;
  const note = (id, change) => {
    const kept = parseTeamMoves(journal.read());
    journal.write({ ...kept, moves: kept.moves.map((entry) => (entry.bot.id === id ? { ...entry, ...change } : entry)) });
  };
  /** My Cloud reaches the folders of the bots that moved through this computer; while lending can't take them yet, a later look does. */
  let lending = false;
  async function lendWaiting() {
    if (lending) return;
    lending = true;
    try {
      for (const move of moves().filter((entry) => Array.isArray(entry.lend) && entry.phase === "done")) {
        try { if (move.lend.length) await lend?.(move.lend); note(move.bot.id, { lend: undefined }); }
        catch (error) { log(`bot move: lending waits (${error?.message ?? error})`); }
      }
    } finally { lending = false; }
  }

  function open(move) {
    let token = null;
    const current = () => moves().find((entry) => entry.bot.id === move.bot.id) ?? move;
    const ids = () => list(current().bots).map((bot) => bot.id);
    /** The chosen bots, named to this computer's server for this run: it keeps them in memory only. */
    const scope = async () => {
      if (token) return token;
      const asked = await local.call("POST", "/api/cloud-send/scope", { v: 1, bots: ids() });
      if (!asked.ok || typeof asked.body?.scope !== "string") throw Object.assign(new Error("Limix Bot on this computer did not answer."), { status: asked.status });
      token = asked.body.scope;
      return token;
    };
    return {
      engine: {
        move: async (options) => send.move({ final: options?.final === true, scope: await scope(), level: levelOf(current()) }),
        check: async () => send.check({ scope: await scope(), level: levelOf(current()) }),
      },
      /** A hold, or its end, for each bot of the choice; a bot still answering is what the move waits for. */
      myCloud: {
        async call(method, _route, body) {
          if (body?.state === "moving") await lease?.take().catch(() => null);
          const held = [];
          for (const id of ids()) {
            const answer = await local.call(method, `/api/bot-moves/${id}`, body);
            if (!answer.ok) return answer;
            held.push(...list(answer.body?.movedTo?.held));
          }
          return { ok: true, status: 200, body: { v: 1, released: true, movedTo: { held } } };
        },
      },
      /** Only bots a move would carry go: an untouched one has nothing to carry, and stays here. */
      async prepare() {
        const listed = await local.call("GET", `/api/cloud-send?move=1&scope=${await scope()}`);
        if (!listed.ok) throw Object.assign(new Error("Limix Bot on this computer did not answer."), { status: listed.status });
        const carried = new Set(list(listed.body?.items).filter((item) => item?.kind === "bot").map((item) => item.id));
        const bots = list(current().bots).filter((bot) => carried.has(bot.id));
        if (!bots.length) throw Object.assign(new Error("These bots have nothing to move yet."), { final: true });
        if (levelOf(current()) === "full") {
          const ids = new Set(bots.map((bot) => bot.id));
          const files = await local.call("GET", `/api/cloud-send/files?scope=${await scope()}`).catch(() => null);
          const bytes = list(files?.body?.files).filter((file) => ids.has(/^(?:workspaces|task-workspaces)\/([\w-]{1,128})\//u.exec(file?.path ?? "")?.[1]))
            .reduce((sum, file) => sum + (Number.isSafeInteger(file.size) ? file.size : 0), 0);
          if (bytes > MOVE_MAX_BYTES) throw Object.assign(new Error(`These bots' files are ${Math.ceil(bytes / 1024 ** 3)} GB, over the 10 GB a move carries. Move them with their chats only, or clear some files first.`), { final: true });
        }
        return { bots };
      },
      team: {
        /** Waits its turn at My Cloud, behind another computer's move there. */
        async begin() {
          for (let other = await lease?.take() ?? null; other; other = await lease.take()) {
            log(`bot move: waiting for ${other.name || "another computer"} to finish moving to My Cloud`);
            await sleep(QUEUE_POLL_MS);
          }
          return { name: move.bot.name };
        },
        /** My Cloud switches on what was on here, and keeps which computer the bots came from. */
        async done() {
          const there = await session();
          const held = list(current().held).filter((key) => typeof key === "string");
          for (const key of held) {
            const change = switchOn(key);
            if (!change) continue;
            const answer = await there.call(change.method, change.route, change.body);
            if (!answer.ok && answer.status !== 404) throw Object.assign(new Error(answer.body?.error ?? "My Cloud did not switch on an automation."), { status: answer.status });
          }
          const computer = String((await local.call("GET", "/api/cloud-connections").catch(() => null))?.body?.computer?.label ?? "").trim() || "this computer";
          const webhooks = held.flatMap((key) => (key.startsWith("webhook:") ? [key.slice("webhook:".length)] : []));
          const arrived = await there.call("POST", "/api/cloud-send/arrived", { v: 1, computer, webhooks });
          if (!arrived.ok) throw Object.assign(new Error(arrived.body?.error ?? "My Cloud did not finish the move."), { status: arrived.status });
          const going = new Set(ids());
          const bots = list((await local.call("GET", "/api/bots?messages=0").catch(() => null))?.body?.bots);
          note(move.bot.id, { lend: [...new Set(bots.filter((bot) => going.has(bot?.id) && typeof bot.cwd === "string" && bot.cwd).map((bot) => bot.cwd))] });
        },
      },
      close: async () => { await lease?.release().catch(() => {}); },
    };
  }

  const engine = createTeamMove({ journal, open, inTeam: () => ready(), onChange: () => onChange(), log, ...(now ? { now } : {}), ...(timers ? { timers } : {}) });
  let returning = false;

  return {
    kick: () => engine.kick().finally(lendWaiting),
    /** Moves this choice of bots for this account; bots already on their way are left out. Null when none is left to move. */
    start(bots, account = null, level = "bot") {
      const moving = new Set(moves().filter((move) => move.phase !== "done" && !move.stopped).flatMap((move) => list(move.bots).map((bot) => bot.id)));
      const fresh = bots.filter((bot) => !moving.has(bot.id));
      if (!fresh.length) return null;
      const id = `bots-${randomUUID()}`;
      void engine.start({ bot: { id, name: fresh[0].name }, team: MY_CLOUD, bots: fresh, account, level: LEVELS.has(level) ? level : "bot" }).finally(lendWaiting).catch((error) => log(`bot move: ${error?.message ?? error}`));
      return id;
    },
    view: () => engine.view(),
    seen: () => engine.seen(),
    retry: () => engine.retry(),
    /** A move still copying carries `level` from now on (its next pass, at once); one past copying keeps what it carries.
     * True when a move changed. */
    relevel(ids, level) {
      if (!LEVELS.has(level)) return false;
      const asked = new Set(ids);
      const changing = moves().filter((move) => move.phase === "copy" && !move.stopped && list(move.bots).some((bot) => asked.has(bot.id)));
      for (const move of changing) note(move.bot.id, { level, tries: 0, failing: false, error: "" });
      if (changing.length) void engine.retry();
      return changing.length > 0;
    },
    /** Each bot on its way now: moving or failing (it tries again by itself at retryAt), with the last error. */
    status: () => moves().filter((move) => move.phase !== "done").flatMap((move) => list(move.bots).map((bot) => ({
      id: bot.id, name: bot.name, phase: move.failing ? "failed" : "moving", step: move.phase, level: levelOf(move),
      ...(typeof move.error === "string" && move.error ? { error: move.error.slice(0, 300) } : {}),
      ...(Number.isSafeInteger(move.retryAt) ? { retryAt: move.retryAt } : {}),
      ...(Number.isSafeInteger(move.tries) ? { tries: move.tries } : {}),
    }))),
    /** The bots on their way now, by id. */
    moving: () => moves().filter((move) => move.phase !== "done").flatMap((move) => list(move.bots).map((bot) => bot.id)),
    copied: account => moves().filter(move => move.phase === "done" && account && move.account === account).flatMap(move => list(move.bots).map(bot => bot.id)),
    /** Everything is moving now instead: a choice still on its way stops, and its bots go on here until that move takes them.
     * One at its switch is past the point of no return (My Cloud has switched its automations on), so it finishes: let go
     * here, its bots would run in both places. */
    async drop() {
      for (const move of moves().filter((entry) => entry.phase !== "done" && entry.phase !== "switch")) {
        for (const bot of list(move.bots)) await local.call("DELETE", `/api/bot-moves/${bot.id}`).catch(() => null);
        const left = parseTeamMoves(journal.read());
        journal.write({ ...left, moves: left.moves.filter((entry) => entry.bot.id !== move.bot.id) });
      }
      onChange();
    },
    /** The person stops these bots' move: each runs on here as before, and can move again later with the choice they
     * make then. A move at its switch is past turning back and finishes (see drop). True when a bot stopped moving. */
    async cancel(ids) {
      const asked = new Set(ids);
      let stopped = false;
      for (const move of moves().filter((entry) => entry.phase !== "done" && entry.phase !== "switch" && list(entry.bots).some((bot) => asked.has(bot.id)))) {
        for (const bot of list(move.bots).filter((entry) => asked.has(entry.id))) {
          await local.call("DELETE", `/api/bot-moves/${bot.id}`).catch(() => null);
          const left = parseTeamMoves(journal.read());
          journal.write({ ...left, moves: left.moves.flatMap((entry) => {
            if (entry.bot.id !== move.bot.id) return [entry];
            const rest = list(entry.bots).filter((one) => one.id !== bot.id);
            return rest.length ? [{ ...entry, bots: rest }] : [];
          }) });
          log(`bot move: ${bot.name} stays on this computer`);
          stopped = true;
        }
      }
      onChange();
      return stopped;
    },
    async bringBack(ids, account = null) {
      if (returning) throw new Error("A bot is already coming back to this computer.");
      const asked = new Set(ids);
      const done = moves().filter((move) => move.phase === "done" && (!move.account || move.account === account) && list(move.bots).some((bot) => asked.has(bot.id)));
      if (!done.length) throw Object.assign(new Error("This bot is not on My Cloud."), { status: 404 });
      returning = true;
      try {
        const there = await session();
        for (const move of done) {
          for (const bot of list(move.bots).filter((entry) => asked.has(entry.id))) {
            const hold = { kind: "bot", id: bot.id };
            const before = await there.call("GET", "/api/paused");
            if (!before.ok || !Array.isArray(before.body?.bots)) throw new Error("My Cloud could not check whether this bot is paused.");
            const paused = await there.call("POST", "/api/paused", { ...hold, paused: true }, { timeoutMs: 60_000 });
            if (!paused.ok && !(paused.status === 404 && paused.body?.error === "No such bot.")) {
              throw Object.assign(new Error(paused.body?.error ?? `My Cloud did not pause ${bot.name}.`), { status: paused.status });
            }
            try {
              await copyReturnedChats(there, local, bot.id);
            } catch (error) {
              if (paused.ok && !before.body.bots.includes(bot.id)) {
                const resumed = await there.call("POST", "/api/paused", { ...hold, paused: false }).catch(() => null);
                if (!resumed?.ok) throw new Error("This bot is still paused on My Cloud. Try bringing it back again.", { cause: error });
              }
              throw error;
            }
            const answer = await local.call("POST", `/api/bot-moves/${bot.id}`, { v: 1, state: "back", team: MY_CLOUD });
            if (!answer.ok) throw Object.assign(new Error(answer.body?.error ?? `${bot.name} could not run here again.`), { status: answer.status });
            const left = parseTeamMoves(journal.read());
            journal.write({ ...left, moves: left.moves.flatMap((entry) => {
              if (entry.bot.id !== move.bot.id) return [entry];
              const rest = list(entry.bots).filter((one) => one.id !== bot.id);
              return rest.length ? [{ ...entry, bots: rest }] : [];
            }) });
            log(`bot move: ${bot.name} is back on this computer`);
          }
        }
      } finally {
        returning = false;
        onChange();
      }
    },
    /** This account's My Cloud ended: the bots that moved there are here again as they went. */
    async back(account) {
      for (const move of moves().filter((entry) => entry.phase === "done" && entry.account === account)) {
        for (const bot of list(move.bots)) {
          const answer = await local.call("POST", `/api/bot-moves/${bot.id}`, { v: 1, state: "back", team: MY_CLOUD }).catch(() => null);
          if (!answer?.ok) { log(`bot move: ${bot.name} comes back later`); return; }
        }
        const left = parseTeamMoves(journal.read());
        journal.write({ ...left, moves: left.moves.filter((entry) => entry.bot.id !== move.bot.id) });
      }
      onChange();
    },
    close: () => engine.close(),
  };
}
