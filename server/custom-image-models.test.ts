import { expect, it, vi } from "vitest";
import { loadCustomImageModels } from "./custom-image-models.ts";
const cfg = {imageGen:{customUrl:"https://router.example/v1",customApi:"images" as const,customApiKey:"fixture-image-token"}};
it("uses the dedicated image catalog, not chat model IDs, and returns no key",async()=>{
 const fetch=vi.fn(async()=>Response.json({data:[{id:"cx/gpt-image-2.5"},{id:"cx/gpt-image-2.6-flare"},{id:"cx/gpt-image-2.5"},{id:"fixture-image-token"},{id:"sk-0123456789abcdef"},{id:"invalid space"}]}));
 const result=await loadCustomImageModels(cfg,fetch);
 expect(result).toEqual({source:"custom",models:[{id:"cx/gpt-image-2.5",name:"cx/gpt-image-2.5",group:"more"},{id:"cx/gpt-image-2.6-flare",name:"cx/gpt-image-2.6-flare",group:"more"}]});
 expect(fetch).toHaveBeenCalledWith("https://router.example/v1/models/image",expect.objectContaining({redirect:"error",headers:{accept:"application/json",authorization:"Bearer fixture-image-token"}}));
 expect(JSON.stringify(result)).not.toContain("fixture-image-token");
});
it("refuses invalid metadata and leaves manual model selection when unsupported",async()=>{
 expect(await loadCustomImageModels(cfg,vi.fn(async()=>new Response("{}",{status:404})))).toMatchObject({source:"unavailable",reason:"unsupported"});
 expect(await loadCustomImageModels(cfg,vi.fn(async()=>new Response("{}",{status:403})))).toMatchObject({source:"unavailable",reason:"rejected"});
 expect(await loadCustomImageModels(cfg,vi.fn(async()=>Response.json({data:"wrong"})))).toMatchObject({source:"unavailable",reason:"invalid"});
 expect(await loadCustomImageModels(cfg,vi.fn(async()=>new Response("x".repeat(600000))))).toMatchObject({source:"unavailable",reason:"invalid"});
});
it("does not contact any endpoint until it has a configured Images API URL",async()=>{
 const fetch=vi.fn<typeof globalThis.fetch>();
 expect(await loadCustomImageModels({},fetch)).toMatchObject({source:"unavailable",reason:"not_configured"});
 expect(await loadCustomImageModels({imageGen:{...cfg.imageGen,customApi:"responses"}},fetch)).toMatchObject({source:"unavailable",reason:"not_configured"});
 expect(fetch).not.toHaveBeenCalled();
});diff --git a/server/routes/image-settings.ts b/server/routes/image-settings.ts
