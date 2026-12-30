import { createServer, type Server } from "node:http";
import { expect, it } from "vitest";
import { launchVerificationServer, runControlOmb } from "../scripts/control-omb.ts";
import { fixtureApi } from "../scripts/testing/preview-fixture.ts";

const listen = (server: Server, port = 0) => new Promise<number>((resolve, reject) => {
  server.once("error", reject);
  server.listen(port, "127.0.0.1", () => { server.removeListener("error", reject); resolve((server.address() as { port: number }).port); });
});
const close = (server: Server) => new Promise<void>(resolve => {
  if (!server.listening) return resolve();
  server.closeAllConnections();
  server.close(() => resolve());
});

it("a real API-model chat omits an unreachable custom MCP, continues, then mounts it after recovery", async () => {
  const requests: Array<{ messages?: unknown; tools?: Array<{ function: { name: string } }> }> = [];
  const provider = createServer(async (req, res) => {
    if (req.url === "/v1/models") { req.resume(); return res.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify({ data: [{ id: "fixture-model" }] })); }
    if (req.url !== "/v1/chat/completions") { req.resume(); return res.writeHead(404).end(); }
    let raw = ""; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw); requests.push(body);
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: "Fixture reply" }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
  });
  const port = await listen(provider);
  const methods: string[] = [];
  const toolServer = createServer(async (req, res) => {
    if (req.method === "DELETE") { req.resume(); return res.writeHead(200).end(); }
    if (req.method !== "POST") { req.resume(); return res.writeHead(405).end(); }
    let raw = ""; for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw); methods.push(msg.method);
    if (msg.id === undefined) return res.writeHead(202).end();
    const result = msg.method === "initialize"
      ? { protocolVersion: "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "recovery-fixture", version: "1" } }
      : msg.method === "tools/list"
        ? { tools: [{ name: "read_fixture", description: "Read a fixture", inputSchema: { type: "object", properties: {} } }] }
        : {};
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
  });
  const toolPort = await listen(toolServer);
  await close(toolServer);
  const fixture = await launchVerificationServer();
  try {
    const api = fixtureApi(fixture.info.url);
    const control = (args: string[]) => runControlOmb([...args, "--url", fixture.info.url]) as Promise<any>;
    await api("PUT", "/api/config", {
      openaiCompat: { url: `http://127.0.0.1:${port}/v1`, key: "fixture-key", model: "fixture-model" },
      instances: { openaiCompat: { driver: "openai-compat" } },
    });
    await api("POST", "/api/mcp/servers/import", { json: JSON.stringify({ mcpServers: {
      limix_hub: { type: "http", url: `http://127.0.0.1:${toolPort}/mcp`, headers: {} },
    } }) });
    await api("PATCH", "/api/mcp/servers/limix_hub", { enabled: true });
    const { bot } = await control(["new-bot", "--name", "Recovery fixture"]);
    await control(["set-model", "--bot", bot.id, "--instance", "openaiCompat", "--model", "fixture-model"]);
    await api("PATCH", `/api/bots/${bot.id}`, { mcpServers: ["limix_hub"] });
    const turn = async () => {
      const start = requests.length;
      await control(["send", "--bot", bot.id, "--text", "Reply briefly."]);
      expect((await control(["wait", "--bot", bot.id, "--timeout", "30"])).status).toBe("settled");
      return requests.slice(start);
    };
    const first = await turn();
    expect(first.length).toBeGreaterThan(0);
    expect(JSON.stringify(first)).toContain("No connection to its address could be made");
    expect(JSON.stringify(first)).not.toContain("only for Limix Studio work");
    expect(first.flatMap(r => r.tools ?? []).some(t => t.function.name.includes("read_fixture"))).toBe(false);
    const second = await turn();
    expect(second.flatMap(r => r.tools ?? []).some(t => t.function.name.includes("read_fixture"))).toBe(false);
    await listen(toolServer, toolPort);
    const recovered = await turn();
    expect(methods).toContain("tools/list");
    expect(JSON.stringify(recovered)).toContain("only for Limix Studio work");
    expect(recovered.flatMap(r => r.tools ?? []).some(t => t.function.name.includes("read_fixture"))).toBe(true);
  } finally { await fixture.close(); await close(toolServer); await close(provider); }
}, 60_000);
