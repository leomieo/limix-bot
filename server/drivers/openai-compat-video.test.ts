import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { SendTurnInput } from "../contracts.ts";
import { recordEvents } from "../testing/events.ts";
import { CHAT_MP4_MAX_BYTES } from "./chat-images.ts";
import { OpenAICompatDriver } from "./openai-compat.ts";

afterEach(() => vi.unstubAllGlobals());

it.each([
  { label: "local video using selected model", url: "http://127.0.0.1:18080/prefix/v1", probe: true, supports: true, direct: true },
  { label: "local capability unavailable", url: "http://127.0.0.1:18080/prefix/v1", probe: true, supports: false, direct: false },
  { label: "hosted provider never sees MP4", url: "https://fixture.invalid/prefix/v1", probe: false, supports: true, direct: false },
  { label: "LAN provider never sees MP4", url: "https://192.168.1.5/prefix/v1", probe: false, supports: true, direct: false },
  { label: "guest turn never sends MP4", url: "http://127.0.0.1:18080/prefix/v1", probe: false, supports: true, direct: false, guest: true },
  { label: "oversized clip", url: "http://127.0.0.1:18080/prefix/v1", probe: false, supports: true, direct: false, oversized: true },
  { label: "multiple clips", url: "http://127.0.0.1:18080/prefix/v1", probe: false, supports: true, direct: false, multiple: true },
])("$label", async ({ url, probe, supports, direct, guest, oversized, multiple }) => {
  const dir = mkdtempSync(join(tmpdir(), "limix-mp4-driver-"));
  const mp4 = join(dir, "clip.mp4");
  const bytes = Buffer.from("000000146674797069736f6d0000000069736f6d", "hex");
  const still = join(dir, "frame.jpg");
  writeFileSync(mp4, bytes);
  writeFileSync(still, Buffer.from("ffd8ffdb00000000", "hex"));
  const calls: Array<{ url: URL; init?: RequestInit }> = [];
  vi.stubGlobal("fetch", vi.fn(async (raw: string | URL, init?: RequestInit) => {
    const url = new URL(raw);
    if (url.pathname.endsWith("/props")) {
      calls.push({ url, init });
      return Response.json({ modalities: { video: supports } });
    }
    if (!url.pathname.endsWith("/chat/completions")) return new Response(null, { status: 404 });
    calls.push({ url, init });
    return new Response("data: " + JSON.stringify({ choices: [{ delta: { content: "Seen." }, finish_reason: "stop" }] }) + "\n\ndata: [DONE]\n\n",
      { headers: { "content-type": "text/event-stream" } });
  }));
  const driver = await OpenAICompatDriver.create({
    instanceId: "mp4-fixture", displayName: "Video fixture", enabled: true,
    config: OpenAICompatDriver.decodeConfig({ url, managedModels: ["first-model", "video-model"], catalog: "openai", tools: false }),
    environment: { OPENAI_COMPAT_API_KEY: "fixture-no-secret" },
  });
  const events = recordEvents(driver.adapter);
  try {
    const clip = { path: mp4, mime: "video/mp4" as const, bytes: oversized ? CHAT_MP4_MAX_BYTES + 1 : bytes.length };
    const turn: SendTurnInput = {
      threadId: "video-turn", text: "Describe the clip.", model: "video-model", guestConfined: guest,
      videos: multiple ? [clip, clip] : [clip],
      images: [{ path: still, mime: "image/jpeg", bytes: 8, source: "video-frame" }],
    };
    await driver.adapter.sendTurn(turn);
    expect(await events.until(e => e.type === "turn.completed")).toMatchObject({ ok: true });
    expect(calls.map(call => call.url.pathname)).toEqual(probe ? ["/prefix/props", "/prefix/v1/chat/completions"] : ["/prefix/v1/chat/completions"]);
    if (probe) {
      expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({ model: "video-model", autoload: "false" });
      expect(calls[0]!.init?.redirect).toEqual("error");
    }
    const req = calls.at(-1)!;
    expect(req.init?.redirect).toEqual("error");
    const body = JSON.parse(String(req.init?.body));
    expect(body.messages.at(-1).content.map((part: { type: string }) => part.type)).toEqual(["text", direct ? "video_url" : "image_url"]);
    if (direct) expect(body.messages.at(-1).content[1].video_url.url).toEqual("data:video/mp4;base64," + bytes.toString("base64"));
    else expect(String(req.init?.body)).not.toContain("data:video/mp4");
  } finally {
    events.stop();
    await driver.dispose();
    rmSync(dir, { recursive: true, force: true });
  }
});
