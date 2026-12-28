// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import manifest from "../../examples/hybrid-plugin/rea/Import/rea-1.0.2.json";
const {api}=vi.hoisted(()=>({api:vi.fn()}));
vi.mock("@/state/store",()=>({api,useStore:()=>({state:{},dispatch:vi.fn()})}));
vi.mock("@/lib/i18n",()=>({activeLocale:()=>"en",t:()=>"Done"}));
import {PluginLibrary} from "./PluginLibrary";

it("groups revision cards, renders actual package branding, and retains exact download and assignment actions",async()=>{
 const host=document.createElement("div"),root=createRoot(host);
 const label=(label:string)=>({en:label,vi:label});
 const available={id:"sample.available",version:"1.0.0",sha256:"a".repeat(64),name:label("Available sample"),description:label("Download sample"),requiresMcp:[],type:"hybrid"};
 const installed={id:manifest.id,version:manifest.version,sha256:"b".repeat(64),name:manifest.name,description:manifest.description,requiresMcp:[],manifest,teams:[],bots:{},instructions:"example"};
 const model={catalog:[available],installed:[installed],pending:[],history:[],teams:["Creative"],bots:[]};
 api.mockReset();api.mockResolvedValue(model);
 try{
  await act(async()=>root.render(createElement(PluginLibrary)));
  const installedTile=host.querySelector('[data-plugin-section="installed"] [data-plugin-tile]')!;
  const availableTile=host.querySelector('[data-plugin-section="available"] [data-plugin-tile]')!;
  expect(installedTile.getAttribute("data-plugin-revision")).toBe(installed.sha256);
  expect(installedTile.querySelector('[data-plugin-icon="embedded"] img')?.getAttribute("src")).toBe("data:image/png;base64,"+manifest.iconImage.base64);
  expect(installedTile.querySelector("details")?.open).toBe(false);
  expect(availableTile.getAttribute("data-plugin-revision")).toBe(available.sha256);
  const select=async(field:HTMLSelectElement,value:string)=>{await act(async()=>{field.value=value;field.dispatchEvent(new Event("change",{bubbles:true}));});};
  await select(host.querySelector('select[aria-label="Plugin type"]')!,"remote-mcp");
  expect(host.querySelector('[data-plugin-section="available"]')).toBeNull();
  await select(host.querySelector('select[aria-label="Plugin type"]')!,"");
  const download=[...host.querySelectorAll<HTMLButtonElement>('[data-plugin-section="available"] button')].find(b=>b.textContent?.includes("Download"))!;
  await act(async()=>download.click());
  expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({action:"install",id:available.id,sha256:available.sha256});
  await select(host.querySelector('select[aria-label="Applies to"]')!,"team:Creative");
  const choice=host.querySelector<HTMLSelectElement>('[data-plugin-section="installed"] select')!;
  await select(choice,"true");
  expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({action:"assign",id:installed.id,sha256:installed.sha256,target:"team",key:"Creative",enabled:true});
 }finally{await act(async()=>root.unmount())}
});
