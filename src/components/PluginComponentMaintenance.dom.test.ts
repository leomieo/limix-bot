// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { HybridPluginManifest } from "../../shared/plugin-hub";
const {api} = vi.hoisted(()=>({api:vi.fn()}));
vi.mock("@/state/store",()=>({api}));
vi.mock("@/lib/i18n",()=>({activeLocale:()=>"en"}));
import { PluginComponentMaintenance } from "./PluginComponentMaintenance";
const manifest = {id:"test.plugin",maintenance:[{id:"source",name:{en:"Source",vi:"Nguon"},kind:"bundled",repository:"owner/repo",version:"1.0.0"},{id:"ffmpeg",name:{en:"FFmpeg",vi:"FFmpeg"},kind:"tool",toolId:"ffmpeg",repository:"FFmpeg/FFmpeg",version:"8.0.0"},{id:"unknown",name:{en:"Other",vi:"Other"},kind:"tool",toolId:"not-listed",repository:"owner/other",version:"1.0.0"}]} as HybridPluginManifest;
it("only installs a missing registered tool explicitly and checks releases without mutation",async()=>{
  const host=document.createElement("div"), root=createRoot(host), onImportUpdate=vi.fn();
  const toggle=()=>host.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  const missing={supported:true,items:[{id:"ffmpeg",installed:false,installable:true}]};
  const installed={supported:true,items:[{id:"ffmpeg",installed:true,installable:true}]};
  const state=vi.fn().mockResolvedValue(missing),install=vi.fn().mockResolvedValue(installed),scan=vi.fn().mockResolvedValue(installed);
  Object.defineProperty(window,"ogb",{configurable:true,value:{limixTools:{state,install,scan}}});
  api.mockResolvedValue({version:"1.0.0",latest:"v1.1.0",updateAvailable:true,url:"https://github.com/owner/repo/releases/latest"});
  const row=(id:string)=>host.querySelector<HTMLElement>(`[data-plugin-component="${id}"]`)!;
  const button=(id:string,word:string)=>[...row(id).querySelectorAll("button")].find(b=>b.textContent===word);
  try {
    await act(async()=>root.render(createElement(PluginComponentMaintenance,{manifest,sha256:"f".repeat(64),onImportUpdate})));
    expect(api).not.toHaveBeenCalled(); expect(install).not.toHaveBeenCalled(); expect(state).not.toHaveBeenCalled();
    expect(host.querySelector("[data-plugin-component]")).toBeNull();
    await act(async()=>toggle().click());
    expect(api).toHaveBeenCalledTimes(3); expect(install).not.toHaveBeenCalled();
    expect(api.mock.calls.map((call)=>JSON.parse(call[1].body).componentId)).toEqual(["source","ffmpeg","unknown"]);
    expect(row("source").textContent).toContain("v1.1.0");
    await act(async()=>button("source","Import reviewed update")!.click());
    expect(onImportUpdate).toHaveBeenCalledTimes(1);
    expect(button("ffmpeg","Import reviewed update")).toBeUndefined();
    await act(async()=>toggle().click());
    await act(async()=>toggle().click());
    expect(api).toHaveBeenCalledTimes(3); expect(install).not.toHaveBeenCalled();
    expect(button("source","Download and install")).toBeUndefined(); expect(button("unknown","Download and install")).toBeUndefined();
    await act(async()=>button("source","Check for updates")!.click());
    expect(api).toHaveBeenCalledTimes(4);
    expect(api).toHaveBeenCalledWith("/api/limix/plugins/check-component",expect.objectContaining({body:JSON.stringify({pluginId:manifest.id,sha256:"f".repeat(64),componentId:"source"})}));
    expect(row("source").textContent).toContain("v1.1.0"); expect(install).not.toHaveBeenCalled();
    await act(async()=>button("ffmpeg","Download and install")!.click());
    expect(install).toHaveBeenCalledExactlyOnceWith(["ffmpeg"]); expect(button("ffmpeg","Download and install")).toBeUndefined();
    await act(async()=>button("ffmpeg","Check for updates")!.click());
    expect(scan).toHaveBeenCalledTimes(1); expect(install).toHaveBeenCalledTimes(1);
    expect(row("ffmpeg").querySelector("a")).toBeNull(); // Mismatched repository URL is not linked.
  } finally {await act(async()=>root.unmount()); delete (window as any).ogb; api.mockReset();}
});
it("accepts exact known publisher or tag URLs, but not arbitrary upstream links", async () => {
  const host = document.createElement("div"), root = createRoot(host);
  const m = { id:"test.publisher", maintenance:[
    {id:"gsap",name:{en:"GSAP",vi:"GSAP"},kind:"bundled",repository:"greensock/GSAP",version:"3.15.1"},
    {id:"blender",name:{en:"Blender",vi:"Blender"},kind:"bundled",repository:"blender/blender",version:"5.2.5"},
    {id:"tags",name:{en:"Tags",vi:"Tags"},kind:"bundled",repository:"owner/repo",version:"1.0.0"},
    {id:"bad",name:{en:"Bad",vi:"Bad"},kind:"bundled",repository:"owner/other",version:"1.0.0"}
  ] } as HybridPluginManifest;
  const urls: Record<string,string> = {gsap:"https://www.npmjs.com/package/gsap",blender:"https://www.blender.org/download/",tags:"https://github.com/owner/repo/tags",bad:"https://www.blender.org/download/"};
  api.mockImplementation(async (_path, options) => ({version:"1.0.0",latest:"2.0.0",updateAvailable:true,url:urls[JSON.parse(options.body).componentId]}));
  try {
    await act(async()=>root.render(createElement(PluginComponentMaintenance,{manifest:m,sha256:"b".repeat(64)})));
    await act(async()=>host.querySelector<HTMLButtonElement>("button[aria-expanded]")!.click());
    for (const id of ["gsap","blender","tags"]) expect(host.querySelector(`[data-plugin-component="${id}"] a`)?.getAttribute("href")).toBe(urls[id]);
    expect(host.querySelector('[data-plugin-component="bad"] a')).toBeNull();
  } finally {await act(async()=>root.unmount());api.mockReset();}
});
