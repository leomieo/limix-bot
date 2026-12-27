// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store",()=>({api}));
vi.mock("@/lib/limix-text",()=>({lx:(_vi:string,en:string)=>en}));
import { ReaVideoPluginSetup } from "./ReaVideoPluginSetup";
it("prompts once for setup, never downloads on view, tests the selected scope before explicit enable",async()=>{
 const host=document.createElement("div"),root=createRoot(host);
 const ready={ready:true,command:"C:/node/node.exe",serverScript:"C:/Limix/resources/skills/rea-video/mcp-server.mjs",executable:"C:/tools/rea.exe",ffmpegDir:"C:/tools/ffmpeg",modelsDir:"C:/tools/models",readyMarker:"C:/tools/ready.json",reportsDir:"C:/tools/reports"};
 const missing={supported:true,items:[{id:"rea-video-full",installed:false}],reaVideoSetup:{ready:false}};
 const done={supported:true,items:[{id:"rea-video-full",installed:true}],reaVideoSetup:ready};
 const state=vi.fn().mockResolvedValue(missing),install=vi.fn().mockResolvedValue(done);
 const pickFolder=vi.fn().mockResolvedValueOnce("D:/Approved videos").mockResolvedValueOnce("F:/Other videos");
 Object.defineProperty(window,"ogb",{configurable:true,value:{limixTools:{state,install},pickFolder}});
 let servers:any[]=[];
 const toolNames=["rea_video_local_capabilities","rea_video_start_full","rea_video_probe","rea_video_status","rea_video_report","rea_video_frames","rea_video_frame"];
 api.mockImplementation(async (url:string,init?:{method?:string,body?:string})=>{
  if(url.endsWith("/import")){servers=[{name:"limix-rea-video",enabled:false}];return {servers};}
  if(url.endsWith("/test"))return {ok:true,tools:toolNames.map(name=>({name}))};
  if(init?.method==="PATCH"){servers=[{name:"limix-rea-video",enabled:true}];return {servers};}
  return {servers};
 });
 const button=(word:string)=>[...host.querySelectorAll("button")].find(b=>b.textContent?.includes(word))!;
 try{
  await act(async()=>root.render(createElement(ReaVideoPluginSetup)));
  expect(install).not.toHaveBeenCalled();
  expect(pickFolder).not.toHaveBeenCalled();
  await act(async()=>button("Install missing components").click());
  expect(install).toHaveBeenCalledWith(["rea-video-full"]);
  state.mockResolvedValue(done);
  await act(async()=>button("Add video folder").click());
  await act(async()=>button("Add video folder").click());
  expect(pickFolder).toHaveBeenCalledTimes(2);
  await act(async()=>button("Create MCP connection").click());
  const imported=api.mock.calls.find(([url])=>url.endsWith("/import"));
  const config=JSON.parse(JSON.parse(imported![1].body).json);
  expect(config.mcpServers["limix-rea-video"].args).toEqual(expect.arrayContaining(["--input-folder","root1","D:/Approved videos","root2","F:/Other videos"]));
  expect(api.mock.calls.some(([url,init])=>url.endsWith("/limix-rea-video")&&init?.method==="PATCH")).toBe(false);
  expect(host.textContent).toContain("MCP created but disabled");
  await act(async()=>button("Enable verified MCP").click());
  expect(api.mock.calls.some(([url,init])=>url.endsWith("/limix-rea-video")&&init?.method==="PATCH")).toBe(true);
  expect(host.textContent).toContain("MCP enabled");
 }finally{await act(async()=>root.unmount());delete (window as any).ogb;api.mockReset();}
});
