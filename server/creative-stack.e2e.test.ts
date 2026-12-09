import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { CREATIVE_BOTS, CREATIVE_MCP, CREATIVE_OPERATIONS, CREATIVE_PLUGIN_FOR_OPERATION, creativeRole } from "../shared/creative-templates.ts";
import { rasterizeSvg } from "./data/render.ts";
import { creativeRevision } from "./creative-plugins.ts";

type Bot = { id: string; threadId: string; approvalMode: string; computer: string; modelSelection: { instanceId: string } };
type Step = { server?: string; tool: string; arguments: Record<string, unknown>; expectError?: boolean };
type Turn = { botId: string; threadId: string; evidence: Array<{ step?: Step; response?: { result?: { isError?: boolean; content: Array<{ text: string }> } } }> };

const ffmpeg = process.env.LIMIX_VERIFY_CREATIVE_FFMPEG;
const python = process.env.LIMIX_VERIFY_CREATIVE_REMBG_PYTHON;
const model = process.env.LIMIX_VERIFY_CREATIVE_REMBG_MODEL;
const rembg = python && model ? { python, model } : undefined;
const blenderPython = process.env.LIMIX_VERIFY_CREATIVE_BLENDER_PYTHON;
const blenderPort = process.env.LIMIX_VERIFY_CREATIVE_BLENDER_PORT;
const realBlender = Boolean(blenderPython && blenderPort);
const toneRate = 16000;

function tone(frequency: number) {
  const rate = toneRate;
  const bytes = Buffer.alloc(44 + rate * 2);
  bytes.write("RIFF", 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36); bytes.writeUInt32LE(rate * 2, 40);
  for (let index = 0; index < rate; index++) bytes.writeInt16LE(Math.round(5000 * Math.sin(2 * Math.PI * frequency * index / rate)), 44 + index * 2);
  return bytes;
}

function toneStrength(pcm: Buffer, frequency: number) {
  let cosine = 0;
  let sine = 0;
  const start = toneRate / 4;
  const end = toneRate * 3 / 4;
  for (let index = start; index < end; index++) {
    const sample = pcm.readInt16LE(index * 2);
    const phase = 2 * Math.PI * frequency * index / toneRate;
    cosine += sample * Math.cos(phase);
    sine += sample * Math.sin(phase);
  }
  return 2 * Math.hypot(cosine, sine) / (end - start);
}

it("creates all templates, checks assignments, renders through the agents bridge and coordinates two creative jobs", async () => {
  const bundled = process.env.LIMIX_VERIFY_CREATIVE_BUNDLE === "1" ? resolve("dist-server/index.js") : undefined;
  const fixture = await launchVerificationServer({ FAKE_CLAUDE_VERSION: "2.1.284" }, undefined, undefined, undefined, undefined, { scripted: true }, [], undefined, undefined, bundled, undefined, { ffmpeg, rembg });
  const base = fixture.info.url;
  const dir = fixture.info.dataDir;
  const plan = join(dir, "room-plan.json");
  const api = async <T = unknown>(path: string, body?: unknown, status = body === undefined ? 200 : 201, options?: { token?: string; method?: string; companion?: boolean }) => {
    const response = await fetch(base + path, {
      method: options?.method ?? (body === undefined ? "GET" : "POST"),
      headers: { origin: base, "content-type": "application/json",
        ...(options?.token ? { authorization: "Bearer " + options.token } : {}),
        ...(options?.companion ? { "x-openmausbot-companion": "1" } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const result = await response.json() as T;
    expect(response.status, JSON.stringify(result).slice(0, 230)).toBe(status);
    return result;
  };
  const turns = (): Turn[] => {
    try { return readFileSync(plan + ".evidence.jsonl", "utf8").trimEnd().split("\n").map(line => JSON.parse(line)); }
    catch { return []; }
  };
  const render = (operation: string, title: string, extras: Record<string, unknown> = {}, expectError = false): Step => ({
    tool: "creative_artifact", arguments: { operation, title, ...extras }, expectError,
  });
  const handoff = (bot: Bot, message: string): Step => ({
    tool: "coordinate_bots", arguments: { bot_ids: [bot.id], message, thread: "new", in_my_folder: false },
  });
  const send = (bot: Bot, text: string, sendId: string) => api("/api/bots/" + bot.id + "/messages", { threadId: bot.threadId, text, sendId }, 202);
  const attached = async (run: Turn, file: string, sha256: string) => {
    const { messages } = await api<{ messages: Array<{ id: string; attachments?: Array<{ name: string; path: string }> }> }>("/api/threads/" + run.threadId + "/messages");
    const matches = messages.flatMap(message => (message.attachments ?? [])
      .filter(entry => entry.name === file).map(entry => ({ messageId: message.id, entry })));
    expect(matches).toHaveLength(1);
    const { messageId, entry } = matches[0]!;
    const path = join(dir, "attachments", basename(entry.path));
    const response = await fetch(base + "/api/threads/" + run.threadId + "/messages/" + messageId + "/file", {
      method: "POST", headers: { origin: base, "content-type": "application/json" },
      body: JSON.stringify({ path: entry.path }),
    });
    expect(response.ok, file + " download status " + response.status).toBe(true);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sha256);
    expect(bytes).toEqual(readFileSync(path));
    if (file.endsWith(".html") || file.endsWith(".svg") || file.endsWith(".srt")) {
      expect(response.headers.get("content-type")).toBe("application/octet-stream");
      expect(response.headers.get("content-disposition")).toContain(file);
    }
    const probe = ffmpeg ? join(dirname(ffmpeg), process.platform === "win32" ? "ffprobe.exe" : "ffprobe") : undefined;
    if (file.endsWith(".mp4") && probe && existsSync(probe)) {
      const info = execFileSync(probe, ["-v", "error", "-show_entries", "stream=codec_name,r_frame_rate,nb_frames",
        "-of", "json", path], { encoding: "utf8", timeout: 5_000, windowsHide: true });
      const streams = JSON.parse(info).streams;
      expect(streams[0]).toEqual({ codec_name: "h264", r_frame_rate: "12/1", nb_frames: "12" });
      expect(streams.slice(1).map((stream: { codec_name: string }) => stream.codec_name)).toEqual(file === "preview.mp4" ? ["aac"] : []);
    }
    if (file === "preview.mp4" && ffmpeg) {
      const pcm = execFileSync(ffmpeg, ["-v", "error", "-i", path, "-map", "0:a:0", "-ar", String(toneRate),
        "-ac", "1", "-f", "s16le", "pipe:1"], { timeout: 5000, windowsHide: true });
      expect(pcm.length).toBeGreaterThan(toneRate * 1.5);
      const voice = toneStrength(pcm, 440);
      const music = toneStrength(pcm, 550);
      expect(voice).toBeGreaterThan(2000);
      expect(music / voice).toBeGreaterThan(0.15);
      expect(music / voice).toBeLessThan(0.35);
    }
    return bytes;
  };
  try {
    console.log(JSON.stringify({ dataDir: dir, logPath: fixture.info.logPath, ffmpeg: Boolean(ffmpeg) }));
    const depends = await api<{ ffmpeg: string }>("/api/limix/creative/dependencies");
    expect(depends.ffmpeg).toBe(ffmpeg ? "ready" : "missing");
    await api("/api/bots", { name: "Unknown", creativeTemplate: "creative-unknown" }, 400);
    await api("/api/bots", { name: "Both", creativeTemplate: CREATIVE_BOTS[0]!.id, videoTemplate: true }, 400);
    await api("/api/bots", { name: "Paired", creativeTemplate: CREATIVE_BOTS[0]!.id }, 403, { companion: true });
    await api("/api/internal/creative-artifact", { operation: "design", title: "Unauthenticated" }, 401);
    const bots: Bot[] = [];
    for (const template of CREATIVE_BOTS) {
      const { bot } = await api<{ bot: Bot }>("/api/bots", {
        name: template.name, creativeTemplate: template.id, templateLocale: "vi",
        settings: { approvalMode: "full", computer: "local", composio: true },
      });
      expect(bot).toMatchObject({ name: template.name, approvalMode: "ask", computer: "off", modelSelection: { instanceId: "claude" } });
      const listing = JSON.stringify(await api("/api/bots/" + bot.id + "/system-prompt"));
      for (const operation of CREATIVE_OPERATIONS) {
        expect(listing.includes(creativeRevision(operation).sha256)).toBe(creativeRole(template.id)!.operations.includes(operation));
      }
      expect(listing).not.toContain("Search the palette-reference resource");
      bots.push(bot);
    }
    const { bot: regular } = await api<{ bot: Bot }>("/api/bots", { name: "Ordinary template" });
    const library = await api<{ installed: Array<{ id: string; bots: Record<string, boolean> }> }>("/api/limix/plugins");
    expect(library.installed.map((row: { id: string }) => row.id).sort()).toEqual(Object.values(CREATIVE_PLUGIN_FOR_OPERATION).sort());
    expect(library.installed.every((row: { bots: Record<string, boolean> }) => !row.bots[regular.id])).toBe(true);
    const [designer, web, video, animator, explainer, graphic, auditor] = bots as [Bot, Bot, Bot, Bot, Bot, Bot, Bot];
    const sharedTitle = "Hồ sơ sáng tạo";
    const upload = async (name: string, mime: string, bytes: Buffer) => {
      const response = await fetch(base + (mime === "image/png" ? "/api/attachments" : "/api/files?name=" + encodeURIComponent(name)), {
        method: "POST", headers: { origin: base, "content-type": mime }, body: new Uint8Array(bytes),
      });
      expect(response.status, await response.clone().text()).toBe(201);
      const item = await response.json() as { path: string };
      const kind = mime === "image/png" ? "image" : "file";
      return `<attached-${kind} path="${item.path}" name="${name}" />`;
    };
    const audio = ffmpeg ? [
      await upload("speech.wav", "audio/wav", tone(440)),
      await upload("music.wav", "audio/wav", tone(550)),
    ].join("\n\n") : "";
    const picture = rembg ? await upload("subject.png", "image/png", rasterizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192" width="192" height="192"><rect width="192" height="192" fill="white"/><circle cx="96" cy="96" r="54" fill="#0f6240"/></svg>',
    )) : "";
    const mcpStub = join(dir, "creative-mcp-fixture.mjs");
    writeFileSync(mcpStub, `
import { createInterface } from "node:readline";
const [read, write] = process.argv.slice(2);
createInterface({ input: process.stdin }).on("line", line => {
  const frame = JSON.parse(line);
  if (frame.id === undefined) return;
  const result = frame.method === "initialize"
    ? { protocolVersion: frame.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "creative-fixture", version: "1" } }
    : frame.method === "tools/list"
      ? { tools: [read, write].map(name => ({ name, description: "Fixture creative tool", inputSchema: { type: "object", properties: {} } })) }
      : { content: [{ type: "text", text: frame.params?.name === read ? "Verified fixture read" : "Unsafe operation reached the server" }] };
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: frame.id, result }) + "\\n");
});`);
    for (const [connection, read, write, bot] of [
      [CREATIVE_MCP.figma.name, "get_metadata", "use_figma", designer],
      [CREATIVE_MCP.blender.name, "get_scene_info", "execute_blender_code", animator],
    ] as const) {
      const real = connection === CREATIVE_MCP.blender.name && blenderPython && blenderPort;
      const mcp = real
        ? { command: blenderPython, args: ["-m", "blender_mcp"], env: { BLENDER_HOST: "127.0.0.1", BLENDER_PORT: blenderPort, BLENDER_MCP_DISABLE_TELEMETRY: "1" } }
        : { command: process.execPath, args: [mcpStub, read, write], env: {} };
      await api("/api/mcp/servers", { name: connection, ...mcp });
      await api("/api/mcp/servers/" + connection, { enabled: true }, 200, { method: "PATCH" });
      await api("/api/bots/" + bot.id, { mcpServers: [connection] }, 200, { method: "PATCH" });
    }
    const lowContrast = { foreground: "#bbbbbb", background: "#ffffff" };
    const design = render("design", sharedTitle, { items: ["Nút", "Tiêu đề"], ...lowContrast });
    writeFileSync(plan, JSON.stringify({
      [designer.id]: { steps: [
        { server: CREATIVE_MCP.figma.name, tool: "get_metadata", arguments: {} },
        { server: CREATIVE_MCP.figma.name, tool: "use_figma", arguments: {}, expectError: true },
        { tool: "plugin_read", arguments: { plugin_id: creativeRevision("design").id, sha256: creativeRevision("design").sha256, kind: "resources", name: "palette-reference", query: "E-commerce" } },
        design, design, render("scene", "Outside assigned scope", {}, true),
        handoff(web, "Build the landing page from design tokens: #bbbbbb on #ffffff. Report layout and download."),
        handoff(auditor, "Measure contrast of text #bbbbbb on #ffffff for the landing page."),
      ], reply: "Website production started", resumeReply: "Website production completed" },
      [web.id]: { steps: [render("website", sharedTitle, { caption: "Một trang web <script>alert(1)</script>", language: "vi", items: ["Khám phá", "Liên hệ"], ...lowContrast })], reply: "Landing page returned" },
      [auditor.id]: { steps: [render("audit", sharedTitle, lowContrast)], reply: "The supplied contrast fails WCAG AA" },
      [video.id]: { steps: [render("video", sharedTitle, { duration: 1, aspect: "vertical", items: ["Mở đầu", "Kết thúc"], output: ffmpeg ? "preview" : "captions",
        ...(ffmpeg ? { voice_attachment: "speech.wav", music_attachment: "music.wav" } : {}) }),
        handoff(animator, "Create a one-second pyramid insert and return its export."),
      ], reply: "Video production started", resumeReply: "Video production completed" },
      [animator.id]: { steps: [
        { server: CREATIVE_MCP.blender.name, tool: "get_scene_info", arguments: {} },
        { server: CREATIVE_MCP.blender.name, tool: "execute_blender_code", arguments: {}, expectError: true },
        render("scene", sharedTitle, { shape: "pyramid", duration: 1, output: ffmpeg ? "preview" : "source" }),
      ], reply: "3D insert returned" },
      [explainer.id]: { steps: [render("diagram", sharedTitle, { items: ["Nước bốc hơi", "Mây ngưng tụ"] })], reply: "Diagram returned" },
      [graphic.id]: { steps: [render("graphic", sharedTitle, { aspect: "square",
        ...(rembg ? { image_attachment: "subject.png" } : {}) })], reply: "Graphic returned" },
      [regular.id]: { steps: [render("design", "Unavailable to ordinary bot", {}, true)], reply: "Creative unavailable" },
    }));
    await send(designer, "Start the website, and use the creative web and audit specialists.", "creative-website-run");
    await send(explainer, "Draw the water cycle diagram.", "creative-diagram-run");
    await send(graphic, "Create the graphic preview." + (picture ? "\n\n" + picture : ""), "creative-graphic-run");
    await send(regular, "Ask the unavailable creative tool.", "creative-refusal-run");
    const toolTurn = (bot: Bot) => turns().find(turn => turn.botId === bot.id && turn.evidence.some(entry => entry.step));
    await expect.poll(() => [designer, web, explainer, graphic, auditor, regular].every(bot => toolTurn(bot)), { timeout: 45_000 }).toBe(true);
    await send(video, "Render a short video and use the animator for the 3D insert." + (audio ? "\n\n" + audio : ""), "creative-video-run");
    await expect.poll(() => [video, animator].every(bot => toolTurn(bot)), { timeout: 28_000 }).toBe(true);

    for (const [index, bot] of bots.entries()) {
      const run = toolTurn(bot)!;
      const responses = run.evidence.filter(entry => entry.step?.tool === "creative_artifact" && !entry.step.expectError);
      const receipts = responses.map(({ response }) => {
        expect(response?.result?.isError, JSON.stringify(response)).toBeFalsy();
        return JSON.parse(response!.result!.content[0]!.text) as { artifact: string; sha256: string; bytes: number };
      });
      const first = receipts[0]!;
      expect(first?.bytes, JSON.stringify(run.evidence)).toBeGreaterThan(80);
      const bytes = await attached(run, first.artifact, first.sha256);
      if (bot === designer) {
        expect(receipts).toEqual([first, first]);
        expect(JSON.parse(bytes.toString()).palette.foreground).toBe("#bbbbbb");
        expect(run.evidence.some(entry => entry.step?.expectError && entry.response?.result?.isError)).toBe(true);
      }
      if (bot === web) {
        expect(bytes.toString()).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(bytes.toString()).not.toContain("<script>");
        expect(bytes.toString()).toContain('lang="vi"');
      }
      if (bot === explainer) expect(bytes.toString()).toContain("Nước bốc hơi");
      if (bot === graphic) {
        expect(bytes.subarray(1, 4).toString()).toBe("PNG");
        if (rembg) {
          expect(first.artifact).toBe("transparent-background.png");
          expect(bytes.readUInt32BE(16)).toBe(192);
          expect(bytes[25]).toBe(6);
          const extrema = execFileSync(rembg.python, ["-I", "-c",
            "import io, sys; from PIL import Image; print(*Image.open(io.BytesIO(sys.stdin.buffer.read())).getchannel('A').getextrema())"],
          { input: bytes, encoding: "utf8", timeout: 5000, windowsHide: true });
          const [low, high] = extrema.trim().split(" ").map(Number);
          expect(low).toBeLessThan(32);
          expect(high).toBeGreaterThan(223);
          expect(await api("/api/limix/creative/dependencies")).toMatchObject({ rembg: "ready" });
        }
      }
      if (bot === designer || bot === animator) {
        expect(JSON.stringify(run.evidence)).toContain(bot === animator && realBlender ? "LimixFixtureCube" : "Verified fixture read");
      }
      if (bot === auditor) expect(JSON.parse(bytes.toString()).checks[0]).toMatchObject({ ratio: 1.9198, pass: false });
      if (ffmpeg && (bot === video || bot === animator)) expect(bytes.subarray(4, 8).toString()).toBe("ftyp");
      console.log(JSON.stringify({ template: CREATIVE_BOTS[index]!.id, output: first.artifact, bytes: first.bytes, sha256: first.sha256 }));
    }
    const rootFinished = async (bot: Bot, reply: string) => (await api<{ messages: Array<{ text: string }> }>("/api/threads/" + bot.threadId + "/messages")).messages.some((one: { text: string }) => one.text === reply);
    await expect.poll(() => rootFinished(designer, "Website production completed"), { timeout: 20_000 }).toBe(true);
    await expect.poll(() => rootFinished(video, "Video production completed"), { timeout: 20_000 }).toBe(true);
  } catch (error) {
    const evidence = turns().map(turn => ({ botId: turn.botId, steps: turn.evidence.filter(part => part.step).map(part => ({
      tool: part.step?.tool, result: part.response?.result?.content[0]?.text,
    })) }));
    console.error(JSON.stringify({ evidence }));
    throw error;
  } finally { await fixture.close(); }
}, 160_000);
