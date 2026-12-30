import { expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { callTool, toolCallContextFromEnv } from "./drivers/agents-call.ts";
import { grantPluginAccess, pluginGateway } from "./hybrid-plugin-gateway.ts";
import { discoverMcpSkills, previewMcpSkill } from "./mcp-skills.ts";

it("reviews and pins plugin content, reads it through a bot turn, and revokes a scoped stdio client", async () => {
  const scratch = mkdtempSync(join(tmpdir(),"limix-plugin-turn-"));
  const draftRoutes = join(scratch,"text-routes.json");
  writeFileSync(draftRoutes,JSON.stringify({"Draft a Limix Bot plugin manifest":JSON.stringify({ ...JSON.parse(readFileSync(resolve("examples/hybrid-plugin/local-research.json"),"utf8")), icon:"support" })}));
  const harness = process.env.LIMIX_VERIFY_PLUGIN_BUNDLE === "1" ? resolve("dist-server/index.js") : undefined;
  const fixture = await launchVerificationServer({FAKE_CLAUDE_TEXT_ROUTES:draftRoutes,FAKE_CLAUDE_MODE:"slow",FAKE_CLAUDE_SLOW_FINISH_GATE:join(scratch,"finish")}, undefined, undefined, undefined, undefined, undefined, [], undefined, undefined, harness);
  const base = fixture.info.url, dir = fixture.info.dataDir, endpoint = "/api/limix/plugins";
  const call = async (path: string, body?:unknown, options: {method?:string; token?:string; status?:number}={}) => {
    const response = await fetch(base+path,{method:options.method ?? (body ? "POST" : "GET"),
      headers:{origin:base,"content-type":"application/json",...(options.token ? {authorization:"Bearer "+options.token} : {})},
      body:body === undefined ? undefined : JSON.stringify(body)});
    const result = await response.json() as any;
    expect(response.status, JSON.stringify(result).slice(0,200)).toBe(options.status ?? 200);
    return result;
  };
  try {
    const { bot } = await call("/api/bots",{name:"Plugin verification"},{status:201});
    const { bot:other } = await call("/api/bots",{name:"Separate bot"},{status:201});
    const source = resolve("examples/hybrid-plugin");
    const read = (file:string) => JSON.parse(readFileSync(join(source,file),"utf8"));
    const local = read("local-research.json");
    const draft = await call(endpoint+"/draft",{botId:bot.id,description:"Limix YouTube Intelligence phân tích video."});
    expect(draft.manifest.id).toBe(local.id);
    expect(draft.manifest.icon).toBe("youtube");
    expect((await call(endpoint)).installed).toHaveLength(0);
    expect((await call(endpoint)).pending).toHaveLength(0);
    const pending = (await call(endpoint,{action:"import",manifest:draft.manifest})).pending[0];
    expect(pending.manifest.icon).toBe("youtube");
    const {id,sha256} = pending;
    const preview = (botId:string) => call("/api/bots/"+botId+"/system-prompt").then(JSON.stringify);
    expect(await preview(bot.id)).not.toContain(sha256);
    expect((await call(endpoint,{action:"approve",id,sha256})).installed[0].manifest.icon).toBe("youtube");
    await call(endpoint,{action:"assign-pins",botId:bot.id,plugins:[{id,sha256}]});
    expect(await preview(bot.id)).toContain(sha256);
    expect(await preview(bot.id)).not.toContain(local.components.skills[0].content);
    expect(await preview(other.id)).not.toContain(sha256);
    const slash = async (botId: string) => (await call("/api/bots/"+botId+"/skills")).pluginSkills;
    expect(await slash(bot.id)).toContainEqual(expect.objectContaining({name:"research-brief",pluginId:id,sha256}));
    expect(await slash(other.id)).not.toContainEqual(expect.objectContaining({name:"research-brief"}));
    const token = grantPluginAccess(dir,"review",[ {id,sha256,kind:"skills",name:"research-brief"} ]);
    const provider = {command:process.execPath,args:[resolve(harness ? "dist-server/hybrid-plugin-gateway.js" : "server/hybrid-plugin-gateway.ts"),"serve",dir,"review"],env:{LIMIX_PLUGIN_GATEWAY_TOKEN:token}};
    const found = await discoverMcpSkills("local-share",provider,{dataDir:dir});
    const skill = found.skills[0]!;
    expect(found.skills).toHaveLength(1);
    expect((await previewMcpSkill("local-share",provider,skill.uri,skill.revision!,{dataDir:dir})).text).toBe(local.components.skills[0].content);
    const gateway = pluginGateway(dir,"review",token);
    expect(()=>gateway("resources/read",{uri:"limix-resource://"+id+"/evidence-checklist"})).toThrow();
    unlinkSync(join(dir,"plugin-gateway","review.json"));
    expect(()=>gateway("resources/list",{})).toThrow();

    await call("/api/mcp/servers",{name:"research-mcp",command:process.execPath,args:[join(source,"research-server.mjs")],env:{}},{status:201});
    await call("/api/mcp/servers/research-mcp",{enabled:true},{method:"PATCH"});
    const discover = await call(endpoint+"/mcp",{action:"discover",server:"research-mcp"});
    expect(discover.capabilities.skills).toBe(true);
    expect((await call(endpoint+"/mcp",{action:"inventory",kind:"tools",server:"research-mcp"})).items).toEqual(expect.arrayContaining([expect.objectContaining({name:"lookup_note"})]));
    const held = discover.skills.find((item:{name:string})=>item.name === "research-notes");
    const ref = {server:"research-mcp",uri:held.uri,revision:held.revision};
    const remote = (await call(endpoint+"/mcp",{action:"stage",...ref})).pending.find((row:{manifest:{source?:unknown}})=>row.manifest.source);
    await call(endpoint,{action:"approve",id:remote.id,sha256:remote.sha256,allowHostExecution:true});
    await call(endpoint,{action:"assign",id:remote.id,sha256:remote.sha256,target:"bot",key:bot.id,enabled:true});
    for (const file of ["remote-research.json","hybrid-customer-support.json"]) {
      const manifest = read(file);
      const row = (await call(endpoint,{action:"import",manifest})).pending.find((item:{id:string})=>item.id === manifest.id);
      await call(endpoint,{action:"approve",id:row.id,sha256:row.sha256});
      await call(endpoint,{action:"assign",id:row.id,sha256:row.sha256,target:"bot",key:bot.id,enabled:true});
    }
    await call("/api/bots/"+bot.id+"/messages",{threadId:bot.threadId,text:"/research-brief review the support and research references",sendId:"hybrid-plugin-e2e-0001"},{status:202});
    let mounted: Record<string,string> = {};
    await expect.poll(()=>{
      try { mounted=JSON.parse(readFileSync(fixture.fixtureDumpPath,"utf8")).mcpConfig.mcpServers.agents.env; } catch {return false;}
      return Boolean(mounted.OMB_COMMS_TOKEN);
    },{timeout:25000}).toBe(true);
    expect(mounted.OMB_PLUGIN_READ).toBe("1");
    const dispatch = JSON.parse(readFileSync(fixture.fixtureDumpPath,"utf8"));
    expect(JSON.stringify(dispatch.prompt)).toContain("The user explicitly ran assigned plugin skills");
    expect(JSON.stringify(dispatch.prompt)).toContain("research-brief");
    const options={token:mounted.OMB_COMMS_TOKEN};
    const args={plugin_id:id,sha256,kind:"resources",name:"evidence-checklist"};
    const readResult = await callTool("plugin_read", args, toolCallContextFromEnv(mounted));
    expect(readResult.text).toBe(local.components.resources[0].content);
    const skillArgs = { plugin_id: id, sha256, kind:"skill", name:"research-brief" };
    expect((await callTool("plugin_read", skillArgs, toolCallContextFromEnv(mounted))).text).toBe(local.components.skills[0].content);
    expect((await callTool("plugin_read", {...args,kind:"resource"}, toolCallContextFromEnv(mounted))).text).toBe(local.components.resources[0].content);
    const wrongDigest = await callTool("plugin_read", {...skillArgs,sha256:"not-a-digest"}, toolCallContextFromEnv(mounted));
    expect(wrongDigest.isError).toBe(true);
    expect(wrongDigest.text).toContain(JSON.stringify({...skillArgs,kind:"skills"}));
    expect(wrongDigest.text).not.toContain(local.components.skills[0].content);
    const wrongName = await callTool("plugin_read", {...skillArgs,name:"not-a-skill"}, toolCallContextFromEnv(mounted));
    expect(wrongName.isError).toBe(true);
    expect(wrongName.text).toContain("research-brief");
    const snippet = await callTool("plugin_read", {...args,query:"observation"}, toolCallContextFromEnv(mounted));
    expect(JSON.parse(snippet.text)[0].line).toBe(1);
    const remoteArgs = {plugin_id:remote.id,sha256:remote.sha256,kind:"skills",name:"research-notes"};
    expect(JSON.parse((await call("/api/internal/plugin-read",remoteArgs,options)).text)).toMatchObject({type:"external_skill_reference",origin:"research-mcp",skill:ref.uri});
    await call(endpoint,{action:"set-host-execution",id:remote.id,sha256:remote.sha256,enabled:false});
    await call("/api/internal/plugin-read",remoteArgs,{...options,status:403});
    await call(endpoint,{action:"assign",id,sha256,target:"bot",key:bot.id,enabled:false});
    await call("/api/internal/plugin-read",args,{...options,status:403});
    const revoked = await callTool("plugin_read", {...skillArgs,sha256:"not-a-digest"}, toolCallContextFromEnv(mounted));
    expect(revoked.isError).toBe(true);
    expect(revoked.text).not.toContain(sha256);
    expect(revoked.text).not.toContain("research-brief");
    expect(await slash(bot.id)).not.toContainEqual(expect.objectContaining({name:"research-brief",pluginId:id}));
  } finally { await fixture.close(); rmSync(scratch,{recursive:true,force:true}); }
},150000);
