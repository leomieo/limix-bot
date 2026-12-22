import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import { launchVerificationServer, runControlOmb } from "../scripts/control-omb.ts";

it("connects local recognition, one isolated bot reply and the configured Rust PCM output without a Live provider", async () => {
  const recognition: number[] = [];
  const rendered: string[] = [];
  const services = createServer(async (req, res) => {
    if (req.method === "POST" && req.url === "/v1/transcribe") {
      let bytes = 0;
      for await (const part of req) bytes += part.length;
      recognition.push(bytes);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ text: "test local call" }));
      return;
    }
    if (req.method === "POST" && req.url === "/v1/audio/speech") {
      let body = "";
      for await (const part of req) body += part;
      const command = JSON.parse(body);
      if (command.response_format !== "pcm" || command.voice !== "truc_ly" || !command.stream) {
        res.writeHead(400).end(); return;
      }
      rendered.push(command.input);
      const bytes = new Uint8Array(3840);
      res.writeHead(200, { "content-type": "audio/pcm; rate=48000; bits=16; channels=1; encoding=signed-int" });
      res.write(bytes);
      setTimeout(() => res.end(bytes), 20);
      return;
    }
    res.writeHead(404).end();
  }).listen(0, "127.0.0.1");
  await once(services, "listening");
  const address = services.address();
  if (!address || typeof address === "string") throw new Error("Missing isolated fixture port");
  const fixture = await launchVerificationServer({ ...process.env, LIMIX_LOCAL_STT_PORT: String(address.port) })
    .catch((error) => { services.close(); throw error; });
  const control = (args: string[]) => runControlOmb([...args, "--url", fixture.info.url]);
  const req = (path: string, init?: RequestInit, origin = fixture.info.url) => fetch(fixture.info.url + path, {
    ...init, headers: { origin, "content-type": "application/json", ...init?.headers },
  });
  try {
    const audio = { method: "POST", headers: { "content-type": "application/octet-stream" }, body: new ArrayBuffer(3200) };
    const disabled = await req("/api/tts/transcribe-local", audio);
    expect(disabled.status).toBe(409);
    const changed = await req("/api/config", { method: "PUT", body: JSON.stringify({
      tts: { provider: "chatterbox", model: "vieneu-rust-q8", baseUrl: "http://127.0.0.1:" + address.port, voice: "truc_ly" },
    }) });
    expect(changed.ok, await changed.text()).toBe(true);
    const rejected = await req("/api/tts/transcribe-local", audio, "https://unrelated.example");
    expect([401, 403]).toContain(rejected.status);
    const heard = await req("/api/tts/transcribe-local", audio);
    expect(heard.status).toBe(200);
    expect(heard.headers.get("cache-control")).toContain("no-store");
    const { text } = await heard.json() as { text: string };
    expect(text).toBe("test local call");
    expect(recognition).toEqual([3200]);
    const created = await control(["new-bot", "--name", "Offline pilot"]) as { bot: { id: string; activeTaskId: string } };
    const bot = created.bot;
    await control(["send", "--bot", bot.id, "--task", bot.activeTaskId, "--text", text]);
    await control(["wait", "--bot", bot.id, "--task", bot.activeTaskId, "--timeout", "30"]);
    const response = await req("/api/threads/" + bot.activeTaskId + "/messages");
    const { messages } = await response.json() as { messages: { role: string; kind: string; text?: string }[] };
    const reply = messages.find((message) => message.role === "bot" && message.kind === "text" && message.text)?.text;
    expect(reply).toBeTruthy();
    const speech = await req("/api/tts/speak", { method: "POST", body: JSON.stringify({ text: reply, voiceId: "truc_ly", format: "pcm" }) });
    expect(speech.ok).toBe(true);
    expect(speech.headers.get("content-type")).toContain("audio/pcm");
    expect((await speech.arrayBuffer()).byteLength).toBe(7680);
    expect(rendered).toEqual([reply]);
  } finally {
    await fixture.close();
    services.close();
  }
}, 75_000);
