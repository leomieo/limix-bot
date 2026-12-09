import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { creativeSettings } from "../shared/creative-templates.ts";
import { launchVerificationServer } from "./control-omb.ts";

const { LIMIX_CREATIVE_LIVE_URL: baseUrl, LIMIX_CREATIVE_LIVE_KEY: key, LIMIX_CREATIVE_LIVE_MODEL: model,
  LIMIX_VERIFY_CREATIVE_FFMPEG: ffmpeg, LIMIX_VERIFY_CREATIVE_FFPROBE: ffprobe, LIMIX_CREATIVE_LIVE_CODEX_CLI: codexCli } = process.env;
assert(baseUrl && key && model && ffmpeg && ffprobe, "Provide the disposable test provider credentials, model, FFmpeg and ffprobe.");
const endpoint = new URL(baseUrl);
assert(!endpoint.username && !endpoint.password && !endpoint.hash && !endpoint.search &&
  (endpoint.protocol === "https:" || (endpoint.protocol === "http:" && endpoint.hostname === "127.0.0.1")), "Use HTTPS or an owned loopback provider.");

const fixture = await launchVerificationServer({}, undefined, undefined, undefined, undefined, undefined, [], undefined, undefined, undefined, undefined,
  { ffmpeg, ...(codexCli ? { codex: { cli: codexCli, url: baseUrl, model, token: key } } : {}) });
const base = fixture.info.url;
try {
  const call = async <T>(path: string, body?: unknown, code = body === undefined ? 200 : 201, method?: string) => {
    const response = await fetch(base + path, { method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { origin: base, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000) });
    assert.equal(response.status, code, path + " returned HTTP " + response.status);
    return await response.json() as T;
  };
  const instanceId = codexCli ? "creative-live-codex" : (await call<{ instanceId: string }>("/api/instances/openai-compat",
    { displayName: "Creative model check", url: baseUrl, key, models: [model] })).instanceId;
  const modelSelection = { instanceId, model };
  const template = "limix-video-creator";
  const { bot } = await call<{ bot: { id: string; threadId: string; modelSelection: { instanceId: string; model: string } } }>("/api/bots", {
    name: "Creative live verification", creativeTemplate: template, ...(codexCli ? {} : { modelSelection }),
  });
  if (codexCli) {
    const patched = await call<{ modelSelection?: { instanceId: string; model: string }; bot?: { modelSelection: { instanceId: string; model: string } } }>(
      "/api/bots/" + bot.id,
      { modelSelection, toolScope: { allow: [...creativeSettings(template).toolScope.allow, "native:*"] } }, 200, "PATCH");
    assert.deepEqual(patched.bot?.modelSelection ?? patched.modelSelection, modelSelection);
  } else assert.deepEqual(bot.modelSelection.instanceId, instanceId);
  const attachments: string[] = [];
  for (const [name, freq] of [["speech.wav", "440"], ["music.wav", "660"]] as const) {
    const file = join(fixture.info.dataDir, name);
    execFileSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=" + freq, "-t", "1", "-c:a", "pcm_s16le", file],
      { timeout: 5000, windowsHide: true });
    const upload = await fetch(base + "/api/files?name=" + name, { method: "POST",
      headers: { origin: base, "content-type": "audio/wav" }, body: readFileSync(file) });
    assert.equal(upload.status, 201);
    const entry = await upload.json() as { path: string };
    attachments.push(`<attached-file path="${entry.path}" name="${name}" />`);
  }
  await call("/api/bots/" + bot.id + "/messages", {
    threadId: bot.threadId, sendId: "creative-real-audio-run",
    text: ["Dùng công cụ Creative Stack creative_artifact để tạo và đính kèm video dọc MP4 dài đúng 1 giây với tiêu đề Đèn học Tân Bình. Dùng speech.wav làm lời thoại và music.wav làm nhạc nền. Đây là tài nguyên thử nghiệm được phép dùng trong video.", ...attachments].join("\n\n"),
  }, 202);
  const expires = Date.now() + 100_000;
  let accepted = false;
  let activity: Array<{ name: string; ok?: boolean }> = [];
  while (Date.now() < expires) {
    const { messages } = await call<{ messages: Array<{
      id: string;
      attachments?: Array<{ name: string; path: string }>;
      tool?: { name: string; ok?: boolean; output?: unknown };
    }> }>("/api/threads/" + bot.threadId + "/messages");
    activity = messages.flatMap(({ tool }) => tool ? [{ name: tool.name, ok: tool.ok }] : []);
    const completed = messages.find(row => row.attachments?.some(attachment => attachment.name === "preview.mp4"));
    const receipt = messages.find(row => row.tool?.name === "creative_artifact" && row.tool.ok === true);
    if (!completed || !receipt) { await delay(750); continue; }
    const media = completed.attachments!.find(attachment => attachment.name === "preview.mp4")!;
    const result = await fetch(base + "/api/threads/" + bot.threadId + "/messages/" + completed.id + "/file", {
      method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify({ path: media.path }),
    });
    assert.ok(result.ok, "The generated MP4 must be downloadable from the chat");
    const file = join(fixture.info.dataDir, "accepted.mp4");
    const bytes = Buffer.from(await result.arrayBuffer());
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    assert.ok(JSON.stringify(receipt.tool?.output ?? "").includes(sha256), "The MCP receipt must match the downloaded MP4");
    writeFileSync(file, bytes);
    const verified = JSON.parse(execFileSync(ffprobe, ["-v", "error", "-show_entries", "stream=codec_name,width,height,nb_frames", "-of", "json", file],
      { timeout: 5000, encoding: "utf8", windowsHide: true }));
    const [video, audio] = verified.streams;
    assert.equal(video.codec_name, "h264");
    assert.equal(video.nb_frames, "12");
    assert.ok(video.height > video.width, "The requested video must be vertical");
    assert.equal(audio.codec_name, "aac");
    console.log(JSON.stringify({ model, nativeCodexFixture: Boolean(codexCli), log: fixture.info.logPath,
      tool: "creative_artifact", artifact: "preview.mp4", sha256, streams: verified.streams }));
    accepted = true;
    break;
  }
  assert.ok(accepted, "The real model did not produce a valid video. Fixture log: " + fixture.info.logPath + ". Activity: " + JSON.stringify(activity));
} finally { await fixture.close(); }
