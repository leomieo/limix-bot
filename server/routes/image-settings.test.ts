import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { IMAGE_DEFAULT_MODELS, IMAGE_MODEL_CHOICES } from "../../shared/image-generation.ts";
import type { ImageCredentials } from "../image-generation.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createImageSettingsRoutes } from "./image-settings.ts";
import { PASS } from "./table.ts";

const entry = (id: string, outputs: string[]) => ({ id, name: `Name of ${id}`, architecture: { output_modalities: outputs } });
const catalog = (...models: unknown[]) => new Response(JSON.stringify({ data: models }), { status: 200 });
const listSchema = z.object({ source: z.string(), models: z.array(z.object({ id: z.string(), group: z.string() })) });
const verdictSchema = z.object({ ok: z.boolean(), reason: z.string().optional(), model: z.string().optional(), freeTier: z.boolean().optional(), check: z.string().optional(), status: z.number().optional() });

async function call(route: ReturnType<typeof createImageSettingsRoutes>, path: string, method: string, body?: unknown, admin = true) {
  const req = new IncomingMessage(new Socket());
  const res = new ServerResponse(req);
  let answer: { status: number; body: unknown } | null = null;
  const out = await route({
    req, res, url: new URL(`http://localhost${path}`), path, method,
    readBody: async () => body,
    auth: { kind: "loopback", scopes: admin ? ["admin"] : ["client"] } as RequestAuth,
    json: (_res, status, sent) => { answer = { status, body: sent }; },
  });
  return { out, answer: answer as { status: number; body: unknown } | null };
}

const models = async (route: ReturnType<typeof createImageSettingsRoutes>) => listSchema.parse((await call(route, "/api/images/openrouter-models", "GET")).answer?.body);
const test = async (cfg: ImageCredentials, provider: string, fetchImpl: typeof fetch) => {
  const { answer } = await call(createImageSettingsRoutes({ config: () => cfg, fetch: fetchImpl }), "/api/images/test", "POST", { provider });
  return { status: answer?.status, verdict: verdictSchema.parse(answer?.body) };
};

describe("the OpenRouter image model list in Settings", () => {
  it("asks OpenRouter for image models only and lists the curated ones first, then the rest", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => catalog(
      entry("acme/painter-9", ["image"]),
      entry(IMAGE_DEFAULT_MODELS.openrouter, ["image", "text"]),
      entry("openrouter/auto", ["text", "image"]),
      entry("acme/chatty", ["text"]),
    ));
    const list = await models(createImageSettingsRoutes({ config: () => ({}), fetch: fetchImpl }));
    expect(String(fetchImpl.mock.calls[0]![0])).toBe("https://openrouter.ai/api/v1/models?output_modalities=image");
    expect(list.source).toBe("openrouter");
    expect(list.models.map((m) => [m.group, m.id])).toEqual([
      ["recommended", IMAGE_DEFAULT_MODELS.openrouter],
      ["more", "acme/painter-9"],
    ]);
  });

  it("falls back to the curated list, default first, when OpenRouter cannot be reached", async () => {
    const list = await models(createImageSettingsRoutes({ config: () => ({}), fetch: async () => { throw new TypeError("offline"); } }));
    expect(list.source).toBe("builtin");
    expect(list.models.map((m) => m.id)).toEqual(IMAGE_MODEL_CHOICES.openrouter.map((m) => m.id));
    expect(list.models[0]!.id).toBe(IMAGE_DEFAULT_MODELS.openrouter);
  });

  it("leaves other requests to the next route", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const route = createImageSettingsRoutes({ config: () => ({}), fetch: fetchImpl });
    expect((await call(route, "/api/images/openrouter-models", "POST")).out).toBe(PASS);
    expect((await call(route, "/api/decider/models", "GET")).out).toBe(PASS);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("previewing a bot avatar from Settings", () => {
  it("draws the avatar with the image provider and answers it as a data URL", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ data: [{ b64_json: png.toString("base64") }] }));
    const route = createImageSettingsRoutes({ config: () => ({ imageGen: { key: "openai-image-key", primary: { provider: "openai" } } }), fetch: fetchImpl });
    const { answer } = await call(route, "/api/bot-defaults/avatar", "POST", { profile: { name: "Scout" }, prompt: "a blue owl" });
    expect(answer).toEqual({ status: 200, body: { dataUrl: `data:image/png;base64,${png.toString("base64")}` } });
    expect(String(fetchImpl.mock.calls[0]?.[0])).toBe("https://api.openai.com/v1/images/generations");
    expect(String(fetchImpl.mock.calls[0]?.[1]?.body)).toContain("a blue owl");
  });
});

describe("testing an image provider from Settings, without making an image", () => {
  const openrouter = (model?: string): ImageCredentials => ({ openrouter: { key: "or-key" }, imageGen: { primary: { provider: "openrouter", ...(model ? { model } : {}) } } });
  const answers = (routes: Record<string, () => Response>) => vi.fn<typeof fetch>(async (url) => {
    const found = Object.entries(routes).find(([prefix]) => String(url).startsWith(prefix));
    if (!found) throw new Error(`unexpected request to ${String(url)}`);
    return found[1]();
  });

  it("checks the OpenRouter key and that the chosen model exists, and reports an account without credit", async () => {
    const fetchImpl = answers({
      "https://openrouter.ai/api/v1/key": () => Response.json({ data: { is_free_tier: true } }),
      "https://openrouter.ai/api/v1/models/google/gemini-2.5-flash-image/endpoints": () => Response.json({ data: {} }),
    });
    expect(await test(openrouter(), "openrouter", fetchImpl)).toEqual({ status: 200, verdict: { ok: true, check: "authentication", freeTier: true } });
    expect(fetchImpl.mock.calls.find(([url]) => String(url).endsWith("/endpoints"))?.[1]?.headers).not.toHaveProperty("authorization");
  });

  it("names a model OpenRouter does not have", async () => {
    const fetchImpl = answers({
      "https://openrouter.ai/api/v1/key": () => Response.json({ data: { is_free_tier: false } }),
      "https://openrouter.ai/api/v1/models/acme/nope-9/endpoints": () => new Response("{}", { status: 404 }),
    });
    expect((await test(openrouter("acme/nope-9"), "openrouter", fetchImpl)).verdict).toEqual({ ok: false, reason: "model_missing", model: "acme/nope-9" });
  });

  it("says OpenRouter was unreachable when the model check gets no answer, never that the model is there", async () => {
    for (const endpoints of [() => new Response("{}", { status: 503 }), () => { throw new TypeError("fetch failed"); }]) {
      const fetchImpl = answers({
        "https://openrouter.ai/api/v1/key": () => Response.json({ data: { is_free_tier: false } }),
        "https://openrouter.ai/api/v1/models/google/gemini-2.5-flash-image/endpoints": endpoints,
      });
      expect((await test(openrouter(), "openrouter", fetchImpl)).verdict).toEqual({ ok: false, reason: "unreachable" });
    }
  });

  it("reports a refused key, and a missing key without calling anyone", async () => {
    const refused = answers({ "https://api.openai.com/v1/models": () => new Response("{}", { status: 401 }) });
    expect((await test({ imageGen: { key: "sk-wrong" } }, "openai", refused)).verdict).toEqual({ ok: false, reason: "rejected", status: 401 });
    const none = vi.fn<typeof fetch>();
    expect((await test({}, "gemini", none)).verdict).toEqual({ ok: false, reason: "no_key" });
    expect(none).not.toHaveBeenCalled();
  });

  it("sends a Gemini key to Google's OpenAI-compatible model list", async () => {
    const fetchImpl = answers({ "https://generativelanguage.googleapis.com/v1beta/openai/models": () => Response.json({ data: [{ id: "gemini-2.5-flash-image" }] }) });
    expect((await test({ imageGen: { geminiKey: "AIza-key" } }, "gemini", fetchImpl)).verdict).toEqual({ ok: true, check: "models" });
  });

  it("never sends a Custom key anywhere while Custom has no usable URL", async () => {
    const none = vi.fn<typeof fetch>();
    for (const customUrl of [undefined, "not a url"]) {
      const cfg: ImageCredentials = { imageGen: { customApiKey: "private-gateway-key", customUrl, primary: { provider: "custom", model: "local/image" } } };
      expect((await test(cfg, "custom", none)).verdict).toEqual({ ok: false, reason: "no_url" });
    }
    expect(none).not.toHaveBeenCalled();
  });

  it("refuses a request that names no known provider", async () => {
    const { answer } = await call(createImageSettingsRoutes({ config: () => ({}), fetch: vi.fn<typeof fetch>() }), "/api/images/test", "POST", { provider: "acme" });
    expect(answer?.status).toBe(400);
  });
});


describe("saved image connection routes", () => {
  const connections = () => ({ api: { driver: "openai-compat", displayName: "My API", config: { url: "https://gateway.example/v1", key: "private-key" } } });
  it("lists only public metadata and imports credentials server-side without a backup", async () => {
    const saveImage = vi.fn(() => ({ imageGen: { customKeyConfigured: true } }));
    const route = createImageSettingsRoutes({ config: () => ({ imageGen: { customUrl: "https://previous.example/v1", customModel: "previous-model", customLocalImageExtension: true } }), connections, saveImage });
    const listed = await call(route, "/api/images/connections", "GET");
    expect(listed.answer?.body).toEqual({ connections: [{ id: "api", name: "My API", url: "https://gateway.example/v1" }] });
    expect(JSON.stringify(listed)).not.toContain("private-key");
    const imported = await call(route, "/api/images/connections", "POST", { id: "api" });
    expect(imported.answer?.status).toBe(200);
    expect(JSON.stringify(imported)).not.toContain("private-key");
    expect(saveImage).toHaveBeenCalledWith(expect.objectContaining({ customUrl: "https://gateway.example/v1", customApiKey: "private-key", primary: { provider: "custom", model: "" }, fallback: null, customLocalImageExtension: false }));
  });
  it("rejects non-admins, unknown IDs and client-supplied endpoint overrides before saving", async () => {
    const saveImage = vi.fn();
    const route = createImageSettingsRoutes({ config: () => ({}), connections, saveImage });
    expect((await call(route, "/api/images/connections", "GET", undefined, false)).answer?.status).toBe(403);
    expect((await call(route, "/api/images/connections", "POST", { id: "api" }, false)).answer?.status).toBe(403);
    expect((await call(route, "/api/images/connections", "POST", { id: "gone" })).answer?.status).toBe(404);
    expect((await call(route, "/api/images/connections", "POST", { id: "api", url: "https://evil.example" })).answer?.status).toBe(400);
    expect(saveImage).not.toHaveBeenCalled();
  });
});


it("lists only authorized custom image-model metadata and checks selected router image IDs", async () => {
  const cfg = { imageGen: { customUrl:"https://router.example/v1", customApi:"images" as const, customApiKey:"router-fixture", primary:{provider:"custom" as const,model:"cx/gpt-image-2.5"} } };
  const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({data:[{id:"cx/gpt-image-2.5"}]}));
  const route = createImageSettingsRoutes({config:()=>cfg,fetch:fetchImpl});
  expect((await call(route,"/api/images/custom-models","GET",undefined,false)).answer?.status).toBe(403);
  expect(fetchImpl).not.toHaveBeenCalled();
  const listed=await call(route,"/api/images/custom-models","GET");
  expect(listed.answer?.body).toEqual({source:"custom",models:[{id:"cx/gpt-image-2.5",name:"cx/gpt-image-2.5",group:"more"}]});
  expect(JSON.stringify(listed)).not.toContain("router-fixture");
  expect((await test(cfg,"custom",fetchImpl)).verdict).toEqual({ok:true,check:"models"});
  const missing={...cfg,imageGen:{...cfg.imageGen,primary:{provider:"custom" as const,model:"cx/not-image"}}};
  expect((await test(missing,"custom",fetchImpl)).verdict).toEqual({ok:false,reason:"model_missing",model:"cx/not-image"});
  expect(fetchImpl.mock.calls.every(([url])=>url==="https://router.example/v1/models/image")).toBe(true);
});
