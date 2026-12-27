// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect,it,vi } from "vitest";
const {api}=vi.hoisted(()=>({api:vi.fn()}));
vi.mock("@/state/store",()=>({api}));
vi.mock("@/lib/i18n",()=>({activeLocale:()=>"vi",t:()=>""}));
import {ExplainerVideoPluginSetup,parseExplainerSetupConfig} from "./ExplainerVideoPluginSetup";
const c={type:"stdio",command:"C:\\Program Files\\nodejs\\node.exe",args:["F:\\Explainer Video\\Runtime\\server.mjs","F:\\Explainer Video\\Local config\\explainer.local.json"]};
const data={mcpServers:{"limix-explainer-video":c}};
it("validates only the scoped setup config and refuses unexpected commands and extra servers",()=>{
 expect(parseExplainerSetupConfig(JSON.stringify(data))).toEqual(c);
 expect(()=>parseExplainerSetupConfig(JSON.stringify({mcpServers:{"limix-explainer-video":{...c,command:"C:\\Windows\\System32\\cmd.exe"}}}))).toThrow();
 expect(()=>parseExplainerSetupConfig(JSON.stringify({mcpServers:{...data.mcpServers,other:c}}))).toThrow();
 expect(()=>parseExplainerSetupConfig(JSON.stringify({mcpServers:{"limix-explainer-video":{...c,args:["F:\\x\\..\\Runtime\\server.mjs",c.args[1]]}}}))).toThrow();
});
it("chooses a config, imports disabled, tests, then enables only at a separate explicit click",async()=>{
 const host=document.createElement("div"),root=createRoot(host);
 const disabled={name:"limix-explainer-video",enabled:false},enabled={...disabled,enabled:true};
 api.mockReset();
 api.mockResolvedValueOnce({servers:[]});
 try{
  await act(async()=>root.render(createElement(ExplainerVideoPluginSetup,{cloud:false})));
  const f=host.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(f,"files",{configurable:true,value:[new File([JSON.stringify(data)],"setup.json")]});
  await act(async()=>f.dispatchEvent(new Event("change",{bubbles:true})));
  expect(api.mock.calls.filter(([,opts])=>opts?.method)).toHaveLength(0);
  const button=(s:string)=>[...host.querySelectorAll("button")].find(b=>b.textContent?.includes(s))!;
  api.mockResolvedValueOnce({servers:[]}).mockResolvedValueOnce({}).mockResolvedValueOnce({servers:[disabled]});
  await act(async()=>button("Tạo kết nối MCP").click());
  expect(api.mock.calls.filter(([,opts])=>opts?.method).map(([url])=>url)).toEqual(["/api/mcp/servers/import"]);
  expect(button("Kiểm tra kết nối")).toBeDefined();
  api.mockResolvedValueOnce({ok:true,tools:["explainer_capabilities","explainer_create_project","explainer_render","explainer_status","explainer_project"].map(name=>({name}))});
  await act(async()=>button("Kiểm tra kết nối").click());
  expect(button("Bật kết nối đã kiểm tra")).toBeDefined();
  api.mockResolvedValueOnce({servers:[enabled]});
  await act(async()=>button("Bật kết nối đã kiểm tra").click());
  expect(api.mock.calls.filter(([,opts])=>opts?.method).map(([url,opts])=>[url,opts.method])).toEqual([["/api/mcp/servers/import","POST"],["/api/mcp/servers/limix-explainer-video/test","POST"],["/api/mcp/servers/limix-explainer-video","PATCH"]]);
 }finally{await act(async()=>root.unmount())}
});
