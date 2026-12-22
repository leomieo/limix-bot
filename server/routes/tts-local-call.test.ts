import { createServer, type RequestListener, type Server } from "node:http";
import { afterEach, expect, it, vi } from "vitest";
import { json, readBody } from "../harness/http.ts";
import { requiredScope } from "../request-auth.ts";
import { createTtsRoutes } from "./tts.ts";

const fixtures: Server[] = [];
async function serve(listener: RequestListener) {
  const server = createServer(listener);
  fixtures.push(server);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("TCP fixture failed");
  return address.port;
}
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await Promise.all(fixtures.splice(0).map(server => new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  })));
});

it("transcribes and streams speech in a single local call while retaining the regular provider", async () => {
  let sentBytes = 0;
  let speechBody: Record<string, unknown> = {};
  const httpConfig = { tts: { provider: "openai" as const } };
  const key = "s".repeat(48);
  const authorizations: string[] = [];
  const gateway = await serve(async (req, res) => {
    authorizations.push(req.headers.authorization ?? "");
    if (req.url === "/v1/transcribe") {
      for await (const frame of req) sentBytes += frame.length;
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ text: "chào anh" }));
    } else if (req.url === "/v1/audio/speech") {
      speechBody = await readBody(req);
      res.writeHead(200, { "content-type": "audio/pcm; rate=48000; bits=16; channels=1; encoding=signed-int" }).end(Buffer.from([1, 0, 2, 0]));
    } else {
      res.writeHead(404).end();
    }
  });
  vi.stubEnv("LIMIX_LOCAL_CALL_API_PORT", String(gateway));
  vi.stubEnv("LIMIX_LOCAL_CALL_API_KEY", key);
  vi.stubEnv("LIMIX_LOCAL_CALL_VOICE_ID", "truc_ly");
  const route = createTtsRoutes({ config: () => httpConfig });
  const app = await serve((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    void route({ req, res, url, path: url.pathname, method: req.method ?? "POST", json, readBody,
      auth: { kind: "loopback", scopes: ["admin", "client"] } });
  });
  const base = "http://127.0.0.1:" + app;
  const text = await fetch(base + "/api/tts/local-call/transcribe", {
    method: "POST", headers: { "content-type": "application/octet-stream" }, body: new Uint8Array(3200),
  });
  expect(await text.json()).toEqual({ text: "chào anh" });
  expect(sentBytes).toBe(3200);
  const speak = (local: boolean) => fetch(base + "/api/tts/speak", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "chào anh", voiceId: "ignored", format: "pcm", localCall: local }),
  });
  const audio = await speak(true);
  expect(audio.status).toBe(200);
  expect(Array.from(new Uint8Array(await audio.arrayBuffer()))).toEqual([1, 0, 2, 0]);
  expect(speechBody).toMatchObject({ input: "chào anh", voice: "truc_ly" });
  expect((await speak(false)).status).toBe(409);
  expect(authorizations).toEqual(["Bearer " + key, "Bearer " + key]);
  vi.stubEnv("LIMIX_LOCAL_CALL_API_KEY", "");
  expect((await speak(true)).status).toBe(409);
  expect(requiredScope("POST", "/api/tts/local-call/transcribe")).toBe("client");
  expect(requiredScope("POST", "/api/tts/transcribe-local")).toBe("admin");
  expect(requiredScope("POST", "/api/tts/transcribe")).toBe("admin");
  expect(httpConfig.tts.provider).toBe("openai");
});

it("uses a saved Limix Voice key for both operations at the fixed public origin", async () => {
  const key = "lv_" + "a".repeat(64);
  const origin = "https://vc.limixmedia.com";
  const route = createTtsRoutes({config: () => ({tts:{limixVoiceKey:key,baseUrl:"https://other.test",provider:"openai"}})});
  const app = await serve((req,res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    void route({req,res,url,path:url.pathname,method:req.method ?? "POST",json,readBody,auth:{kind:"loopback",scopes:["admin","client"]}});
  });
  const realFetch = globalThis.fetch;
  const requested: string[] = [];
  vi.spyOn(globalThis,"fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.startsWith("http://127.0.0.1:")) return realFetch(input, init);
    expect(url.startsWith(origin + "/v1/")).toBe(true);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + key);
    expect(init?.redirect).toBe("error");
    requested.push(url);
    if (url.endsWith("/transcribe")) return Response.json({text:"xin chào"});
    return new Response(new Uint8Array([1,0]), { headers: {"content-type":"audio/pcm; rate=48000; bits=16; channels=1; encoding=signed-int"} });
  });
  const base = "http://127.0.0.1:" + app;
  const stt = await fetch(base + "/api/tts/local-call/transcribe", {method:"POST",headers:{"content-type":"application/octet-stream"},body:new Uint8Array(3200)});
  expect(await stt.json()).toEqual({text:"xin chào"});
  const tts = await fetch(base + "/api/tts/speak", {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({format:"pcm",localCall:true,text:"xin chào"})});
  expect(Array.from(new Uint8Array(await tts.arrayBuffer()))).toEqual([1,0]);
  expect(requested).toEqual([origin+"/v1/transcribe",origin+"/v1/audio/speech"]);
});
