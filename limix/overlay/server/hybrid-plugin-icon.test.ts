import { expect,it } from "vitest";
import { readFileSync } from "node:fs";
import { manifestSchema,reviewManifest } from "./hybrid-plugin-manifest.ts";
const base=JSON.parse(readFileSync(new URL("../examples/hybrid-plugin/workspace-inspection.json",import.meta.url),"utf8"));
const png=readFileSync(new URL("../src/assets/rea-official.png",import.meta.url));
const iconImage={mediaType:"image/png",base64:png.toString("base64")};
const manifest={...base,id:"test.generic-icon",icon:"research",iconImage};
it("accepts generic embedded icon and includes it in approval integrity",()=>{
 const checked=manifestSchema.parse(manifest), old=manifestSchema.parse(base);
 expect(reviewManifest(checked).warnings).toEqual([]);
 expect(reviewManifest(checked).sha256).not.toBe(reviewManifest({...checked,iconImage:undefined}).sha256);
 expect(old.iconImage).toBeUndefined();
});
it("rejects malformed or unsupported images before approval",()=>{
 const broken=Buffer.from(png);broken[40]^=1;
 for (const invalid of [{mediaType:"image/svg+xml",base64:iconImage.base64},{mediaType:"image/png",base64:"A".repeat(100000)},{mediaType:"image/png",base64:"https://example.com/logo.png"},{mediaType:"image/png",base64:broken.toString("base64")},{...iconImage,path:"C:/private.png"}]){
  expect(manifestSchema.safeParse({...manifest,iconImage:invalid}).success).toBe(false);
 }
});
