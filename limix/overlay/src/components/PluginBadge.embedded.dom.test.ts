// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PluginBadge } from "./PluginBadge";
import { pluginIconDataUri } from "../../shared/plugin-hub";
const png=readFileSync("src/assets/rea-official.png").toString("base64");
const iconImage={mediaType:"image/png",base64:png};
it("renders custom image directly from a generic plugin manifest, not a service favicon",async()=>{
 const host=document.createElement("div");const root=createRoot(host);
 try{
  await act(async()=>root.render(createElement(PluginBadge,{icon:"research",iconImage})));
  expect(host.querySelector('[data-plugin-icon="embedded"] img')?.getAttribute("src")).toBe("data:image/png;base64,"+png);
  expect(host.innerHTML).not.toContain("google.com/s2/favicons");
  await act(async()=>root.render(createElement(PluginBadge,{icon:"research",iconImage:{mediaType:"image/svg+xml",base64:png}})));
  expect(host.querySelector('[data-plugin-icon="research"]')).not.toBeNull();
 }finally{await act(async()=>root.unmount())}
});
it("rejects invalid, oversized, URL and altered PNG data",()=>{
 expect(pluginIconDataUri(iconImage)).toBe("data:image/png;base64,"+png);
 expect(pluginIconDataUri({mediaType:"image/png",base64:"https://example.com/icon.png"})).toBeUndefined();
 expect(pluginIconDataUri({mediaType:"image/png",base64:"A".repeat(90000)})).toBeUndefined();
 const broken=Buffer.from(png,"base64"); broken[40]^=1;
 expect(pluginIconDataUri({mediaType:"image/png",base64:broken.toString("base64")})).toBeUndefined();
 expect(pluginIconDataUri({...iconImage,externalUrl:"https://example.com"})).toBeUndefined();
});
