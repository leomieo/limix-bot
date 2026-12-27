// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import manifest from "../../examples/hybrid-plugin/rea-video.json";
import customManifest from "../../examples/hybrid-plugin/rea/Import/rea-1.0.2.json";
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store", () => ({ api, useStore: () => ({ state: { pluginsOpen: false }, dispatch: vi.fn() }) }));
vi.mock("@/lib/i18n", () => ({ activeLocale: () => "vi", t: () => "Đóng" }));
import { PluginLibrary } from "./PluginLibrary";

it("imports a JSON file directly from the catalog into review without installing, and rejects bad files", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const model = { catalog: [], installed: [], pending: [], history: [], teams: [], bots: [] };
  api.mockReset();
  api.mockResolvedValue(model);
  try {
    await act(async () => root.render(createElement(PluginLibrary)));
    const button = [...host.querySelectorAll("button")].find(b => b.textContent?.includes("Nhập plugin từ file"))!;
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(button).toBeDefined();
    expect(button.disabled).toBe(false);
    expect(input.accept).toContain(".json");
    const picker = vi.spyOn(input, "click").mockImplementation(() => {});
    await act(async () => button.click());
    expect(picker).toHaveBeenCalledTimes(1);
    const selectFile = async (file: File) => {
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    };
    await selectFile(new File(["not-json"], "invalid.json"));
    expect(host.querySelector('[role=alert]')?.textContent).toContain("JSON không hợp lệ");
    await selectFile(new File(["[]"], "array.json"));
    expect(host.querySelector('[role=alert]')?.textContent).toContain("manifest plugin JSON");
    await selectFile(new File(["x".repeat(1024 * 1024 + 1)], "large.json"));
    expect(host.querySelector('[role=alert]')?.textContent).toContain("1 MiB");
    expect(api.mock.calls.filter(([, opts]) => opts?.method === "POST")).toHaveLength(0);
    const pending = { ...manifest, manifest, warnings: [], sha256: "a".repeat(64), requiresMcp: manifest.components.mcpServers };
    api.mockResolvedValue({ ...model, pending: [pending] });
    await selectFile(new File(["\uFEFF" + JSON.stringify(manifest)], "rea-video.json", { type: "application/json" }));
    expect(api.mock.calls.filter(([, opts]) => opts?.method === "POST").map(([url, opts]) => [url, JSON.parse(opts.body)])).toEqual([
      ["/api/limix/plugins", { action: "import", manifest }],
    ]);
    expect(host.querySelector('button[aria-pressed=true]')?.textContent).toContain("Kiểm duyệt");
    expect(host.textContent).toContain("REA Video");
    expect(host.querySelector('[role=alert]')).toBeNull();
  } finally { await act(async () => root.unmount()); }
});


it("keeps legacy REA manifests on the official icon and takes a freshly approved import directly to setup without granting access", async () => {
  const host=document.createElement("div"), root=createRoot(host);
  const model={catalog:[],installed:[],pending:[],history:[],teams:["Creative"],bots:[{id:"creator",name:"Creator"}]};
  const legacy={...manifest,icon:"video" as const};
  const pending={...legacy,manifest:legacy,warnings:[],sha256:"b".repeat(64),requiresMcp:legacy.components.mcpServers};
  api.mockReset();api.mockResolvedValue(model);
  try{
    await act(async()=>root.render(createElement(PluginLibrary)));
    api.mockResolvedValue({...model,pending:[pending]});
    const input=host.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input,"files",{configurable:true,value:[new File([JSON.stringify(legacy)],"legacy.json")]});
    await act(async()=>input.dispatchEvent(new Event("change",{bubbles:true})));
    expect(host.querySelector('[data-plugin-icon="rea-video"] img')).not.toBeNull();
    const approve=[...host.querySelectorAll("button")].find(b=>b.textContent?.includes("Duyệt phiên bản này"))!;
    expect(approve.closest("details")).toBeNull();
    api.mockResolvedValue({...model,installed:[{...pending,instructions:"test",teams:[],bots:{}}]});
    await act(async()=>approve.click());
    expect(host.querySelector('button[aria-pressed=true]')?.textContent).toContain("Danh sách");
    expect(host.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe("limix.rea-video");
    expect(host.querySelector('[data-plugin-icon="rea-video"] img')).not.toBeNull();
    const writes=api.mock.calls.filter(([,opts])=>opts?.method==="POST").map(([,opts])=>JSON.parse(opts.body));
    expect(writes.map(x=>x.action)).toEqual(["import","approve"]);
    expect(writes[1]).toMatchObject({id:"limix.rea-video",sha256:"b".repeat(64),allowHostExecution:false});
  } finally {await act(async()=>root.unmount());}
});


it("imports an embedded PNG with any plugin ID and retains the image after review", async()=>{
 const host=document.createElement("div"), root=createRoot(host);
 const model={catalog:[],installed:[],pending:[],history:[],teams:[],bots:[]};
 const own={...customManifest,id:"example.custom-brand",icon:"plugin" as const};
 const pending={...own,manifest:own,warnings:[],sha256:"c".repeat(64),requiresMcp:own.components.mcpServers};
 api.mockReset();api.mockResolvedValue(model);
 try{
  await act(async()=>root.render(createElement(PluginLibrary)));
  api.mockResolvedValue({...model,pending:[pending]});
  const input=host.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input,"files",{configurable:true,value:[new File([JSON.stringify(own)],"custom-plugin.json")]});
  await act(async()=>input.dispatchEvent(new Event("change",{bubbles:true})));
  const src="data:image/png;base64,"+own.iconImage.base64;
  expect(host.querySelector('[data-plugin-icon="embedded"] img')?.getAttribute("src")).toBe(src);
  const importBody=api.mock.calls.filter(([,opts])=>opts?.method==="POST").map(([,opts])=>JSON.parse(opts.body))[0];
  expect(importBody.manifest.iconImage).toEqual(own.iconImage);
  const approve=[...host.querySelectorAll("button")].find(b=>b.textContent?.includes("Duyệt phiên bản này"))!;
  api.mockResolvedValue({...model,installed:[{...pending,instructions:"fixture",teams:[],bots:{}}]});
  await act(async()=>approve.click());
  expect(host.querySelector('[data-plugin-icon="embedded"] img')?.getAttribute("src")).toBe(src);
 }finally{await act(async()=>root.unmount())}
});
