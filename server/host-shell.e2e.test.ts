import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { expect, it } from "vitest";
import { launchVerificationServer, runControlOmb } from "../scripts/control-omb.ts";
import { hostTimeout } from "./testing/host-timeout.ts";

const TOOL = "host_shell_exec";
const windows = process.platform === "win32";
const shellResult = (content?: string) => JSON.parse(JSON.parse(content ?? "{}").result ?? "{}");
type ChatRequest = {
  messages: Array<{ role: string; content?: string; tool_call_id?: string }>;
  tools?: Array<{ function: { name: string } }>;
};

it("runs real host commands from a private local chat with approval, tool selection, timeout and Stop", async () => {
  let args: { cwd: string; command: string; timeoutMs?: number } | undefined;
  const requests: ChatRequest[] = [];
  const provider = createServer(async (req, res) => {
    if (req.url === "/v1/models") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ id: "fixture-qwen" }] }));
      return;
    }
    if (req.url !== "/v1/chat/completions" || req.method !== "POST") {
      res.writeHead(404).end();
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    const request: ChatRequest = JSON.parse(body);
    requests.push(request);
    const call = args && request.tools?.some(tool => tool.function.name === TOOL) && !request.messages.some(line => line.role === "tool");
    const delta = call
      ? { tool_calls: [{ index: 0, id: "shell-call", type: "function", function: { name: TOOL, arguments: JSON.stringify(args) } }] }
      : { content: "Host Shell fixture complete." };
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: call ? "tool_calls" : "stop" }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise<void>(resolve => provider.listen(0, "127.0.0.1", resolve));
  let fixture: Awaited<ReturnType<typeof launchVerificationServer>> | undefined;
  const evidence: unknown[] = [];
  try {
    fixture = await launchVerificationServer();
    const { url, dataDir, logPath } = fixture.info;
    const control = async (...command: string[]) => {
      const result = await runControlOmb([...command, "--url", url]) as any;
      evidence.push({ command, result });
      return result;
    };
    const api = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T> => {
      const response = await fetch(url + path, {
        method, headers: { "content-type": "application/json", origin: url },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const result = await response.json();
      expect(response.ok, JSON.stringify(result)).toBe(true);
      return result as T;
    };
    const address = provider.address();
    if (!address || typeof address === "string") throw new Error("Missing fixture provider address");
    const config = await api<{ openaiCompat: { hostShell: boolean } }>("PATCH", "/api/config", {
      openaiCompat: { key: "fixture-key", url: `http://127.0.0.1:${address.port}/v1`, model: "fixture-qwen" },
    });
    expect(config.openaiCompat.hostShell).toBe(false);
    await api("POST", "/api/instances/openaiCompat/refresh-models", {});
    const file = join(dataDir, "artifact.txt");
    const put = (name: string, value: string) => windows
      ? `[IO.File]::WriteAllText([IO.Path]::Combine([Environment]::CurrentDirectory, '${name}'), '${value}')`
      : `printf '%s' '${value}' > '${name}'`;
    const verify = (name: string) => ({
      cwd: dataDir,
      timeoutMs: 15_000,
      command: `${put("artifact.txt", name)}\n${windows ? "[Console]::WriteLine('stdout-marker'); [Console]::Error.WriteLine('stderr-marker')" : "printf 'stdout-marker\\n'; printf 'stderr-marker\\n' >&2"}`,
    });
    const cases = ["off", "ask", "deny", "full", "location", "nonzero", "timeout", "stop", "scope", "tools-off"] as const;
    for (const scenario of cases) {
      if (scenario === "ask") {
        expect((await api<typeof config>("PATCH", "/api/config", { openaiCompat: { hostShell: true } })).openaiCompat.hostShell).toBe(true);
      }
      if (scenario === "tools-off") await api("PATCH", "/api/instances/openaiCompat", { tools: false });
      const { bot } = await control("new-bot", "--name", `Shell ${scenario}`);
      await control("set-model", "--bot", bot.id, "--instance", "openaiCompat", "--model", "fixture-qwen");
      await api("PATCH", `/api/bots/${bot.id}`, {
        approvalMode: scenario === "ask" || scenario === "deny" ? "ask" : "full",
        ...(scenario === "scope" ? { toolScope: { allow: [] } } : {}),
      });
      const chat = ["--bot", bot.id, "--task", bot.activeTaskId];
      const before = requests.length;
      args = verify(scenario);
      if (scenario === "location") args = {
        cwd: dataDir,
        command: windows ? "(Get-Location).ProviderPath" : "pwd",
        timeoutMs: 60_000,
      };
      if (scenario === "nonzero") args.command = "exit 7";
      if (scenario === "timeout" || scenario === "stop") args = {
        cwd: dataDir,
        command: `${put(`${scenario}-started.txt`, "running")}\n${windows ? "[Threading.Thread]::Sleep(10000)" : "sleep 10"}\n${put(`${scenario}-late.txt`, "should not exist")}`,
        ...(scenario === "timeout" ? { timeoutMs: 3_000 } : {}),
      };
      expect((await control("send", ...chat, "--text", "Run a harmless shell check in the disposable fixture.")).success).toBe(true);
      if (scenario === "stop") {
        await expect.poll(() => existsSync(join(dataDir, "stop-started.txt")), { timeout: hostTimeout(12_000) }).toBe(true);
        await control("interrupt", ...chat);
      }
      const wait = () => control("wait", ...chat, "--timeout", scenario === "location" ? "90" : "45");
      let state = await wait();
      if (scenario === "ask" || scenario === "deny") {
        expect(state.status, JSON.stringify(requests[before])).toBe("needs-user");
        type Card = { requestId?: string; answered?: string };
        const { bots } = await api<{ bots: Array<{ id: string; messages: Array<{ card?: Card }> }> }>("GET", "/api/bots");
        const card = bots.find(item => item.id === bot.id)?.messages.find(item => item.card?.requestId && !item.card.answered)?.card;
        expect(card?.requestId).toBeTruthy();
        expect(scenario === "ask" ? existsSync(file) : readFileSync(file, "utf8") === "deny").toBe(false);
        await api("POST", `/api/bots/${bot.id}/respond`, { threadId: bot.activeTaskId, requestId: card?.requestId, behavior: scenario === "ask" ? "allow" : "deny" });
        state = await wait();
      }
      const messages = await control("messages", ...chat, "--limit", "20");
      const offered = requests[before]?.tools?.some(tool => tool.function.name === TOOL) === true;
      expect(offered, scenario).toBe(!["off", "scope", "tools-off"].includes(scenario));
      const result = requests[before + 1]?.messages.find(line => line.tool_call_id === "shell-call");
      evidence.push({ scenario, offered, state: state.status, result, artifact: existsSync(file) ? readFileSync(file, "utf8") : null });
      if (scenario === "ask" || scenario === "full") {
        expect(state.status, JSON.stringify({ scenario, messages: messages.messages, result })).toBe("settled");
        expect(readFileSync(file, "utf8")).toBe(scenario);
        expect(shellResult(result?.content)).toMatchObject({ exitCode: 0, stdout: expect.stringMatching(/^stdout-marker\r?\n$/), stderr: expect.stringMatching(/^stderr-marker\r?\n$/) });
        expect(messages.messages.some((line: any) => line.tool?.ok === true && line.tool.name === TOOL)).toBe(true);
        if (scenario === "full") expect(messages.messages.some((line: any) => line.card?.requestId)).toBe(false);
      }
      if (scenario === "deny") {
        expect(result?.content).toMatch(/denied/i);
        expect(readFileSync(file, "utf8")).toBe("ask");
      }
      if (scenario === "location") {
        expect(state.status, JSON.stringify({ scenario, messages: messages.messages, result })).toBe("settled");
        const location = shellResult(result?.content);
        expect(location.exitCode).toBe(0);
        expect(realpathSync.native(location.stdout.trim())).toBe(realpathSync.native(dataDir));
        expect(requests[before]?.messages.find(line => line.role === "system")?.content).toContain("Use host_shell_exec first");
      }
      if (scenario === "off") expect(requests[before]?.messages.find(line => line.role === "system")?.content).not.toContain("Use host_shell_exec first");
      if (scenario === "nonzero") expect(shellResult(result?.content)).toMatchObject({ exitCode: 7 });
      if (scenario === "timeout") expect(result?.content).toMatch(/timed out/);
      if (scenario === "stop") {
        expect(state.status).toBe("settled");
        expect(result).toBeUndefined();
      }
    }
    expect(existsSync(join(dataDir, "timeout-late.txt"))).toBe(false);
    expect(existsSync(join(dataDir, "stop-late.txt"))).toBe(false);
    expect(readFileSync(file, "utf8")).toBe("full");
    console.info(`Host Shell evidence: ${logPath}.host-shell.json`);
  } catch (error) {
    if (fixture) console.info(readFileSync(fixture.info.logPath, "utf8").slice(-6_000));
    throw error;
  } finally {
    if (fixture) {
      writeFileSync(`${fixture.info.logPath}.host-shell.json`, JSON.stringify(evidence, null, 2));
      await fixture.close();
    }
    provider.closeAllConnections();
    await new Promise<void>(resolve => provider.close(() => resolve()));
  }
}, hostTimeout(180_000));
