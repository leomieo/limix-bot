import { afterEach, beforeEach, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPluginHub } from "../plugin-hub.ts";
import { readPluginComponent } from "./plugin-mcp.ts";
import type { RouteContext } from "./table.ts";
const bot = {id:"a",name:"A",section:"one"}, other={id:"b",name:"B",section:"two"};
let dir:string, hub:ReturnType<typeof createPluginHub>, sha:string;
const id="limix.recovery-test";
const names={skills:"using-test",resources:"ref",frameworks:"flow",guardrails:"scope"};
const content={skills:"---\nname: using-test\ndescription: Test skill\n---\nTest guidance",resources:"Resource body",frameworks:"Framework body",guardrails:"Guardrail body"};
const manifest={schemaVersion:"1.0.0",id,version:"1.0.0",type:"local",name:{en:"Test",vi:"Test"},description:{en:"Test",vi:"Test"},license:"MIT",localization:{core:"en",interface:"vi"},components:Object.fromEntries(Object.entries(names).map(([k,name])=>[k,[{name,description:name,content:content[k as keyof typeof content]}]]))};
async function act(body:unknown){
 let value:any;
 await hub.route({path:"/api/limix/plugins",method:"POST",auth:{kind:"loopback"},readBody:async()=>body,json:(_:unknown,status:number,v:unknown)=>{expect(status).toBe(200);value=v;}} as unknown as RouteContext);
 return value;
}
function read(body:unknown,target=bot){
 return readPluginComponent(hub,async()=>null,target,()=>[],body,dir,{},()=>false);
}
beforeEach(async()=>{
 dir=mkdtempSync(join(tmpdir(),"limix-plugin-read-"));hub=createPluginHub(dir,()=>({bots:[bot,other],teams:["one","two"]}));
 sha=(await act({action:"import",manifest})).pending[0].sha256;
 await act({action:"approve",id,sha256:sha});await act({action:"assign",id,sha256:sha,target:"bot",key:bot.id,enabled:true});
});
afterEach(()=>rmSync(dir,{recursive:true,force:true}));
it.each(["skills","resources","frameworks","guardrails"] as const)("accepts singular and plural %s without widening assigned scope",async kind=>{
 const args={plugin_id:id,sha256:sha,kind:kind.slice(0,-1),name:names[kind]};
 expect(await read(args)).toEqual({status:200,body:{text:content[kind]}});
 expect(await read({...args,kind})).toEqual({status:200,body:{text:content[kind]}});
 expect((await read(args,other)).status).toBe(403);
});
it("corrects metadata without reading an incorrect digest and rejects unassigned or revoked bots",async()=>{
 const args={plugin_id:id,sha256:sha,kind:"skill",name:names.skills};
 for(const bad of ["bad","a".repeat(64)]){
  const r=await read({...args,sha256:bad});expect(r.status).toBe(403);
  expect(r.body).toMatchObject({error:expect.stringContaining(JSON.stringify({...args,kind:"skills"}))});
  const rejected=await read({...args,sha256:bad},other);expect(rejected.status).toBe(403);expect(JSON.stringify(rejected)).not.toContain(sha);
 }
 const mismatch=await read({...args,name:"bad",sha256:"bad"});expect(mismatch.status).toBe(403);
 expect(JSON.stringify(mismatch)).toContain(names.skills);expect(JSON.stringify(mismatch)).toContain(sha);
 expect(JSON.stringify(mismatch)).not.toContain(content.skills);
 expect((await read({...args,kind:"not-a-kind"})).status).toBe(400);
 expect((await read({...args,query:"search"})).status).toBe(400);
 expect((await read({...args,file_uri:"skill://file"})).status).toBe(403);
 await act({action:"assign",id,sha256:sha,target:"bot",key:bot.id,enabled:false});
 const revoked=await read({...args,sha256:"bad"});expect(revoked.status).toBe(403);expect(JSON.stringify(revoked)).not.toContain(sha);
});
