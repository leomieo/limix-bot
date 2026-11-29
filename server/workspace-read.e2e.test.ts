import { expect, it } from "vitest";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { WORKSPACE_READ } from "./workspace-read.ts";

it("mounts a fresh workspace grant for each bot and applies edits and revoked access during a turn", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "limix-workspace-read-"));
  const alpha = join(scratch, "alpha");
  const beta = join(scratch, "beta");
  for (const dir of [alpha, beta]) mkdirSync(dir);
  writeFileSync(join(alpha, "code.ts"), "export const alpha = 'first';\n");
  writeFileSync(join(beta, "code.ts"), "export const beta = 'private';\n");
  writeFileSync(join(alpha, ".hidden.txt"), "private configuration\n");
  symlinkSync(beta, join(alpha, "redirect"), process.platform === "win32" ? "junction" : "dir");
  linkSync(join(beta, "code.ts"), join(alpha, "linked.ts"));
  const fixture = await launchVerificationServer({ FAKE_CLAUDE_MODE: "slow", FAKE_CLAUDE_SLOW_FINISH_GATE: join(scratch, "finish") });
  const base = fixture.info.url;
  const plugin = "/api/limix/plugins";
  const send = async <T = unknown>(path: string, body: unknown, status = 200, method = "POST") => {
    const response = await fetch(base + path, { method, headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json();
    expect(response.status, JSON.stringify(result).slice(0, 200)).toBe(status);
    return result as T;
  };
  type Mount = { url: string; headers: Record<string, string> };
  type Reply = {
    result: { serverInfo: { name: string }; tools: Array<{ name: string }>; content: Array<{ text: string }> };
    error: { code: number };
  };
  let sequence = 0;
  const rpc = async (mount: Mount, method: string, params: unknown, expected = 200) => {
    const response = await fetch(mount.url, { method: "POST", headers: { ...mount.headers, "content-type": "application/json" },
      body: JSON.stringify({ id: ++sequence, jsonrpc: "2.0", method, params }) });
    expect(response.status).toBe(expected);
    return await response.json() as Reply;
  };
  const slice = (path: string) => ({ path, start: 1, end: 1 });
  const tool = (name: string, args: unknown) => ({ name, arguments: args });
  const results = (reply: Reply) => JSON.parse(reply.result.content[0]!.text).results;
  try {
    const manifest = JSON.parse(readFileSync(new URL("../examples/hybrid-plugin/workspace-inspection.json", import.meta.url), "utf8"));
    const { id, sha256 } = (await send<{ pending: Array<{ id: string; sha256: string }> }>(plugin, { action: "import", manifest })).pending[0]!;
    await send(plugin, { action: "approve", id, sha256 });
    type Bot = { id: string; threadId: string };
    const dispatch = async (bot: Bot, sendId: string, prior?: Mount) => {
      await send("/api/bots/" + bot.id + "/messages", { threadId: bot.threadId, text: "Inspect the source file", sendId }, 202);
      let mount: Mount | undefined;
      await expect.poll(() => {
        try {
          const dump = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8"));
          if (dump.mcpConfig?.mcpServers?.agents?.env?.OMB_BOT_ID === bot.id) mount = dump.mcpConfig.mcpServers[WORKSPACE_READ];
        } catch {}
        return Boolean(mount?.url && (!prior || JSON.stringify(mount.headers) !== JSON.stringify(prior.headers)));
      }, { timeout: 25_000 }).toBe(true);
      return mount!;
    };
    const start = async (name: string, cwd: string) => {
      const { bot } = await send<{ bot: Bot }>("/api/bots", { name }, 201);
      await send("/api/bots/" + bot.id, { cwd }, 200, "PATCH");
      await send(plugin, { action: "assign", id, sha256, target: "bot", key: bot.id, enabled: true });
      return { bot, mount: await dispatch(bot, "workspace-fixture-" + name) };
    };
    const a = await start("alpha", alpha);
    expect((await rpc(a.mount, "initialize", { protocolVersion: "2025-06-18" })).result.serverInfo.name).toBe(WORKSPACE_READ);
    expect((await rpc(a.mount, "tools/list", {})).result.tools.map((entry: { name: string }) => entry.name)).toEqual(["batch_search", "quick_outline", "read_slices"]);
    expect(results(await rpc(a.mount, "tools/call", tool("quick_outline", { paths: ["code.ts"] })))[0].rows[0].line).toBe(1);
    const args = tool("read_slices", { ranges: ["code.ts", "../beta/code.ts", "redirect/code.ts", ".hidden.txt", "linked.ts"].map(slice) });
    const [own, ...refused] = results(await rpc(a.mount, "tools/call", args));
    expect(own.rows[0].text).toContain("first");
    expect(refused.every((entry: { error?: string; rows: unknown[] }) => entry.error && !entry.rows.length)).toBe(true);
    expect(results(await rpc(a.mount, "tools/call", tool("batch_search", { queries: [{ text: "alpha" }, { text: "private" }] })))).toMatchObject([
      { rows: [{ path: "code.ts", line: 1 }] }, { rows: [] },
    ]);
    writeFileSync(join(alpha, "new.ts"), "export const alpha = 'edited';\n");
    renameSync(join(alpha, "new.ts"), join(alpha, "code.ts"));
    expect(results(await rpc(a.mount, "tools/call", args))[0].rows[0].text).toContain("edited");

    rmSync(join(alpha, "linked.ts"));
    const b = await start("beta", beta);
    expect(b.mount.headers).not.toEqual(a.mount.headers);
    expect(results(await rpc(b.mount, "tools/call", tool("read_slices", { ranges: [slice("code.ts")] })))[0].rows[0].text).toContain("beta");

    await send(plugin, { action: "assign", id, sha256, target: "bot", key: a.bot.id, enabled: false });
    await rpc(a.mount, "tools/list", {}, 403);
    await send("/api/bots/" + b.bot.id + "/interrupt", { threadId: b.bot.threadId });
    await rpc(b.mount, "tools/list", {}, 401);
    const resumed = await dispatch(b.bot, "workspace-fixture-beta-next", b.mount);
    await rpc(b.mount, "tools/list", {}, 401);
    expect(results(await rpc(resumed, "tools/call", tool("read_slices", { ranges: [slice("code.ts")] })))[0].rows[0].text).toContain("beta");
    await send("/api/bots/" + b.bot.id, { cwd: alpha }, 200, "PATCH");
    await rpc(resumed, "tools/list", {}, 403);
  } finally {
    await fixture.close();
    rmSync(scratch, { recursive: true, force: true });
  }
}, 100_000);
