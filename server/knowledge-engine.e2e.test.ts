import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { agentsMcp } from "./drivers/agents-mcp.ts";
import { hostTimeout } from "./testing/host-timeout.ts";

it("grants the Knowledge Vault to one bot, cites real notes over MCP and revokes a running turn", async () => {
  const dir = mkdtempSync(join(tmpdir(), "limix-knowledge-test-"));
  const fixture = await launchVerificationServer({ FAKE_CLAUDE_MODE: "slow", FAKE_CLAUDE_SLOW_FINISH_GATE: join(dir, "finish") });
  const request = async (path: string, method = "GET", input?: object, status = 200) => {
    const response = await fetch(fixture.info.url + path, { method, headers: { origin: fixture.info.url, "content-type": "application/json" },
      body: input === undefined ? undefined : JSON.stringify(input) });
    const body = await response.json() as { bot: { id: string; threadId: string }; document: { document_id: string }; stored: boolean; results: unknown[];
      installed: Array<{ id: string; sha256: string }> };
    expect(response.status, JSON.stringify(body).slice(0, 180)).toBe(status);
    return body;
  };
  try {
    const { bot } = await request("/api/bots", "POST", { name: "Knowledge librarian" }, 201);
    const { bot: other } = await request("/api/bots", "POST", { name: "Second librarian" }, 201);
    const route = (id: string) => "/api/bots/" + id + "/knowledge/";
    const api = (action: string, input: object = {}, status = 200) => request(route(bot.id) + action, "POST", input, status);
    expect(await request(route(bot.id) + "settings")).toMatchObject({ enabled: false, canManage: true });
    await api("list", {}, 403);
    await request(route(bot.id) + "settings", "PUT", { enabled: true, memory: true });
    await request(route(other.id) + "settings", "PUT", { enabled: true });
    const note = (await api("create", { title: "Policy", body: "Orchid returns require the original invoice.", tags: ["product"] })).document;
    await request(route(other.id) + "read", "POST", { document_id: note.document_id }, 404);
    await api("verify_source", { document_id: note.document_id, version: 1, verification_status: "verified" });
    await api("update", { document_id: note.document_id, version: 1, body: "stale" }, 409);
    await api("ingest", { url: "https://example.org" }, 403);
    const saved = await api("memory_store", { text: "The user prefers concise orchid reports." });
    expect(saved.stored).toBe(true);
    expect((await api("memory_recall", { query: "orchid" })).results.length).toBeGreaterThan(0);
    await request("/api/bots/" + bot.id + "/messages", "POST", { threadId: bot.threadId, text: "Find our policy on orchid returns." }, 202);
    let env: Record<string, string> = {};
    await expect.poll(() => {
      try { env = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8")).mcpConfig.mcpServers.agents.env; } catch { return false; }
      return env.LIMIX_KNOWLEDGE === "1";
    }, { timeout: hostTimeout(25_000) }).toBe(true);
    const rpc = agentsMcp({ ...env, OMB_AGENTS_TOOL_BRIDGE: "0" });
    const search = () => rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "knowledge_search", arguments: { query: "invoice", verified_only: true } } });
    expect(await search()).toMatchObject({ result: { structuredContent: { results: [{ document_id: note.document_id, version: 2, start_line: 1 }] } } });
    const { installed } = await request("/api/limix/plugins");
    const pin = installed.find((row: { id: string }) => row.id === "limix-knowledge-engine");
    if (!pin) throw Error("Installed knowledge revision missing.");
    await request("/api/limix/plugins", "POST", { action: "assign", target: "bot", key: bot.id, id: pin.id, sha256: pin.sha256, enabled: false });
    expect(await search()).toMatchObject({ result: { isError: true } });
    await api("search", { query: "invoice" }, 403);
    expect(await request(route(other.id) + "settings")).toMatchObject({ enabled: true });
  } finally { await fixture.close(); rmSync(dir, { recursive: true, force: true }); }
}, hostTimeout(90_000));


it("grants and revokes read-only access to a named bot through the isolated Knowledge API", async () => {
  const fixture = await launchVerificationServer({});
  const request = async (path: string, method: string, input: object, status = 200) => {
    const response = await fetch(fixture.info.url + path, { method, headers: { origin: fixture.info.url, "content-type": "application/json" }, body: JSON.stringify(input) });
    const body = await response.json() as { bot: { id: string }; document: { document_id: string }; results: unknown[] };
    expect(response.status, JSON.stringify(body).slice(0, 180)).toBe(status);
    return body;
  };
  try {
    const { bot } = await request("/api/bots", "POST", { name: "Warehouse" }, 201);
    const { bot: other } = await request("/api/bots", "POST", { name: "Support" }, 201);
    const route = (id: string) => "/api/bots/" + id + "/knowledge/";
    const api = (action: string, input: object = {}, status = 200) => request(route(bot.id) + action, "POST", input, status);
    await request(route(bot.id) + "settings", "PUT", { enabled: true });
    await request(route(other.id) + "settings", "PUT", { enabled: true });
    const { bot: accounting } = await request("/api/bots", "POST", { name: "Accounting librarian" }, 201);
    await request(route(accounting.id) + "settings", "PUT", { enabled: true, shared: true });
    await request(route(other.id) + "settings", "PUT", { shared: true });
    const scoped = (await api("create", { title: "Stock guide", body: "Camellia stock counts go to the warehouse." })).document;
    const readers = { document_id: scoped.document_id, version: 1, bot_ids: [other.id] };
    await api("set_readers", readers);
    expect(await request(route(other.id) + "read", "POST", { document_id: scoped.document_id })).toMatchObject({ document: { can_write: false } });
    expect((await request(route(other.id) + "search", "POST", { query: "Camellia" })).results).toMatchObject([{ document_id: scoped.document_id }]);
    await request(route(accounting.id) + "read", "POST", { document_id: scoped.document_id }, 404);
    await api("set_readers", { ...readers, version: 2, bot_ids: [] });
    await request(route(other.id) + "read", "POST", { document_id: scoped.document_id }, 404);
    expect((await request(route(other.id) + "search", "POST", { query: "Camellia" })).results).toEqual([]);
  } finally { await fixture.close(); }
}, hostTimeout(45_000));
