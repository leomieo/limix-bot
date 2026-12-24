// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const {api} = vi.hoisted(()=>({api:vi.fn()}));
vi.mock("@/state/api",()=>({api}));
vi.mock("@/lib/limix-text",()=>({lx:(_vi:string,en:string)=>en}));
import { KnowledgePluginSetup } from "./KnowledgePluginSetup";
const row=(name:string,status:string,id:string,packages?:string[])=>({kind:"bin",name,status,id,installable:true,packages});
const desktop={supported:true,items:[],skillScan:{requirements:[row("defuddle","missing","d",["defuddle@0.19.13"]),row("knap","found","k",["knap@0.6.0"]),row("ob","missing","o",["obsidian-headless@0.0.14"])]}};
it("requires an explicit click, only installs the named pinned missing package and leaves found tools alone",async()=>{
 const host=document.createElement("div"), root=createRoot(host);
 const state=vi.fn().mockResolvedValue(desktop),scan=vi.fn().mockResolvedValue(desktop);
 const installRequirements=vi.fn().mockResolvedValue({...desktop,skillScan:{requirements:[row("defuddle","found","d",["defuddle@0.19.13"]),...desktop.skillScan.requirements.slice(1)]}});
 Object.defineProperty(window,"ogb",{configurable:true,value:{limixTools:{state,scan,installRequirements}}});
 try {
  await act(async()=>root.render(createElement(KnowledgePluginSetup)));
  expect(installRequirements).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Missing");
  const click=(name:string)=>[...host.querySelectorAll("button")].find(b=>b.textContent===name);
  expect(click("Install knap")).toBeUndefined();
  await act(async()=>click("Install defuddle")!.click());
  expect(installRequirements).toHaveBeenCalledExactlyOnceWith(["d"],"");
  expect(click("Install defuddle")).toBeUndefined();
  expect(click("Install ob")).toBeDefined();
  expect(api).not.toHaveBeenCalled();
 }finally{await act(async()=>root.unmount());delete (window as any).ogb;}
});
it("on Cloud exposes only explicit install of a prepackaged tool",async()=>{
 const host=document.createElement("div"),root=createRoot(host);
 api.mockReset();
 api.mockResolvedValue({supported:true,items:[],skillScan:{requirements:[row("ob","missing","obsidian-headless")]}});
 try{
  await act(async()=>root.render(createElement(KnowledgePluginSetup,{cloud:true})));
  expect(api.mock.calls).toEqual([["/api/limix/cloud-skill-tools"]]);
  await act(async()=>[...host.querySelectorAll("button")].find(b=>b.textContent==="Install ob")!.click());
  expect(api).toHaveBeenLastCalledWith("/api/limix/cloud-skill-tools",{method:"POST",body:JSON.stringify({ids:["obsidian-headless"]})});
  expect(host.querySelector("a")).toBeNull();
 }finally{await act(async()=>root.unmount());api.mockReset();}
});
