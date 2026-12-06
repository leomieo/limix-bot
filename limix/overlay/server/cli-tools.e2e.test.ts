import { expect, it } from "vitest";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { readdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { officeContract, cliExample } from "../shared/cli-contract.ts";
import { callTool, toolCallContextFromEnv } from "./drivers/agents-call.ts";

it.skipIf(!process.env.LIMIX_CLI_DOCKER)("builds, reviews, assigns, executes and revokes a tested CLI in an isolated bot chat", async () => {
  const scratch = mkdtempSync(join(tmpdir(),"limix-cli-e2e-"));
  const routes = join(scratch,"generation.json");
  writeFileSync(routes,JSON.stringify({"Design a text transformation CLI":JSON.stringify(cliExample)}));
  const fixture = await launchVerificationServer({FAKE_CLAUDE_MODE:"slow", FAKE_CLAUDE_TEXT_ROUTES:routes,
    FAKE_CLAUDE_SLOW_FINISH_GATE:join(scratch,"finish")},undefined,undefined,undefined,undefined,undefined,[],undefined,undefined,process.env.LIMIX_VERIFY_PLUGIN_BUNDLE === "1" ? resolve("dist-server/index.js") : undefined,resolve(process.env.LIMIX_CLI_DOCKER!));
  const base = fixture.info.url;
  async function api(path:string, body?:unknown, status=200, token?:string) {
    const res = await fetch(base+path,{method:body ? "POST":"GET",headers:{origin:base,"content-type":"application/json",
      ...(token ? {authorization:"Bearer "+token}:{})},body:body ? JSON.stringify(body):undefined});
    const reply = await res.json() as {bot:{id:string;threadId:string}; contract:typeof cliExample; pending:{id:string;sha256:string}[]; installed:unknown[]; history:unknown[]};
    expect(res.status,JSON.stringify(reply).slice(0,300)).toBe(status);
    return reply;
  }
  const endpoint = "/api/limix/plugins";
  try {
    const {bot} = await api("/api/bots",{name:"CLI fixture"},201);
    const {bot:other} = await api("/api/bots",{name:"Separate bot"},201);
    await api("/api/limix/skill-store/"+bot.id,{name:"cli-tool-builder",add:true});
    const draft = await api(endpoint+"/cli-draft",{botId:bot.id,description:"Normalize a label."});
    expect(draft.contract).toEqual(cliExample);
    await api(endpoint,{action:"build-cli",contract:{...cliExample,source:"import os"}},422);
    await api(endpoint,{action:"build-cli",contract:{...cliExample,cases:[{text:"x",expected:"wrong"},...cliExample.cases]}},422);
    expect((await api(endpoint)).pending).toHaveLength(0);
    const built = await api(endpoint,{action:"build-cli",contract:draft.contract});
    const {id,sha256} = built.pending[0]!;
    expect(built.installed).toHaveLength(0);
    const assign = (botId:string,enabled:boolean) => api(endpoint,{action:"assign",id,sha256,target:"bot",key:botId,enabled});
    await api(endpoint,{action:"approve",id,sha256});
    await assign(bot.id,true);
    const upstream = await api(endpoint,{action:"build-cli",contract:officeContract});
    const office = upstream.pending.find(row=>row.id === "cli.libreoffice-writer")!;
    const pin = {id:office.id,sha256:office.sha256};
    await api(endpoint,{action:"approve",...pin});
    await api(endpoint,{action:"assign",...pin,target:"bot",key:bot.id,enabled:true});
    expect(JSON.stringify(await api("/api/bots/"+other.id+"/system-prompt"))).not.toContain(sha256);
    await api("/api/bots/"+bot.id+"/messages",{threadId:bot.threadId,text:"Normalize this label",sendId:"cli-tools-fixture-001"},202);
    let env:Record<string,string>={};
    await expect.poll(()=>{
      try {env=JSON.parse(readFileSync(fixture.fixtureDumpPath,"utf8")).mcpConfig.mcpServers.agents.env;} catch {return false;}
      return env.LIMIX_CLI_TRANSFORM === "1" && !!env.OMB_COMMS_TOKEN;
    },{timeout:25000}).toBe(true);
    const discovery = await callTool("cli_discover",{query:"libreoffice"},toolCallContextFromEnv(env));
    expect(JSON.parse(discovery.text).assigned[0].sha256).toBe(office.sha256);
    const submission = { ...cliExample, slug:"fixture-label", source:cliExample.source.replace("normalize_label","fixture_label") };
    expect(env.LIMIX_CLI_BUILDER).toBe("1");
    {
      const submit = await callTool("cli_submit",submission,toolCallContextFromEnv(env));
      expect(JSON.parse(submit.text)).toMatchObject({id:"cli.fixture-label",status:"pending-approval"});
    }
    const args = {plugin_id:id,sha256,text:"  Straẞe  "};
    const out = await callTool("cli_transform",args,toolCallContextFromEnv(env));
    expect(JSON.parse(out.text)).toEqual({result:"strasse"});
    const state = await api(endpoint);
    expect(state.history.at(-1)).toMatchObject({action:"cli-success",id,sha256});
    expect(JSON.stringify(state.history)).not.toContain("Straẞe");
    const document = await callTool("cli_transform",{plugin_id:office.id,sha256:office.sha256,text:"Fixture <document> & tiếng Việt."},toolCallContextFromEnv(env));
    const receipt = JSON.parse(document.text);
    const repeated = await callTool("cli_transform",{plugin_id:office.id,sha256:office.sha256,text:"Fixture <document> & tiếng Việt."},toolCallContextFromEnv(env));
    expect(JSON.parse(repeated.text)).toEqual(receipt);
    expect(receipt).toMatchObject({artifact:"document.odt",sha256:expect.stringMatching(/^[a-f0-9]{64}$/)});
    const folder = join(fixture.info.dataDir,"attachments");
    const documents = readdirSync(folder).filter(name=>name.endsWith(".odt"));
    expect(documents).toHaveLength(1);
    const artifact = readFileSync(join(folder,documents[0]!));
    expect(artifact.subarray(0,2).toString()).toBe("PK");
    expect(createHash("sha256").update(artifact).digest("hex")).toBe(receipt.sha256);
    const upgrade = { ...cliExample,version:"1.0.1",source:"def normalize_label(text):\n    return text.strip().upper()",cases:[{text:" a ",expected:"A"},{text:"b",expected:"B"}] };
    const next = (await api(endpoint,{action:"build-cli",contract:upgrade})).pending.find(row=>row.id===id)!;
    await api(endpoint,{action:"approve",id,sha256:next.sha256});
    const newArgs = {...args,sha256:next.sha256,text:" a "};
    await api("/api/internal/cli-transform",newArgs,403,env.OMB_COMMS_TOKEN);
    await api(endpoint,{action:"assign-pins",botId:bot.id,plugins:[{id,sha256:next.sha256}]});
    await api("/api/internal/cli-transform",args,403,env.OMB_COMMS_TOKEN);
    expect(JSON.parse((await callTool("cli_transform",newArgs,toolCallContextFromEnv(env))).text)).toEqual({result:"A"});
    await assign(bot.id,true);
    expect(JSON.parse((await callTool("cli_transform",args,toolCallContextFromEnv(env))).text)).toEqual({result:"strasse"});
    await assign(bot.id,false);
    await api("/api/internal/cli-transform",args,403,env.OMB_COMMS_TOKEN);
  } finally { await fixture.close(); rmSync(scratch,{recursive:true,force:true}); }
},150000);
