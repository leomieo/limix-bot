import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it } from "vitest";
import { dedicatedLocalCall, localSttPort, recognizeLocalPcm } from "./phowhisper.ts";

it("only permits a numeric local recognition port", () => {
  for (const invalid of ["", "0", "65536", "http://elsewhere:18084", "1.2", " 18084"]) {
    expect(localSttPort({ LIMIX_LOCAL_STT_PORT: invalid })).toBeUndefined();
  }
  expect(localSttPort({ LIMIX_LOCAL_STT_PORT: "18084" })).toBe(18084);
});

it("requires a loopback gateway port, a shared voice key and a pinned preset", () => {
  const key = "a".repeat(48);
  const env = { LIMIX_LOCAL_CALL_API_PORT: "18085", LIMIX_LOCAL_CALL_API_KEY: key, LIMIX_LOCAL_CALL_VOICE_ID: "truc_ly" };
  expect(dedicatedLocalCall(env)).toEqual({ port: 18085, base: "http://127.0.0.1:18085", authorization: "Bearer " + key, voice: "truc_ly" });
  expect(dedicatedLocalCall({ ...env, LIMIX_LOCAL_CALL_API_KEY: "" })).toBeUndefined();
  expect(dedicatedLocalCall({ ...env, LIMIX_LOCAL_CALL_API_PORT: "https://example.test" })).toBeUndefined();
  expect(dedicatedLocalCall({ ...env, LIMIX_LOCAL_CALL_VOICE_ID: "" })).toBeUndefined();
});

it("sends raw PCM only to the configured loopback endpoint and refuses redirects", async () => {
  const got: Array<[string | undefined, number]> = [];
  const server = createServer(async (req, res) => {
    let size = 0;
    for await (const frame of req) size += frame.length;
    got.push([req.url, size]);
    if (size === 3202) { res.writeHead(307, { location: "/redirect" }).end(); return; }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ text: " test " }));
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  try {
    const signal = new AbortController().signal;
    await expect(recognizeLocalPcm(address.port, new ArrayBuffer(3200), signal)).resolves.toEqual({ status: 200, text: "test" });
    await expect(recognizeLocalPcm(address.port, new ArrayBuffer(3202), signal)).rejects.toThrow();
    expect(got).toEqual([["/v1/transcribe", 3200], ["/v1/transcribe", 3202]]);
  } finally { server.close(); }
});
