import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { removeTempDir } from "./testing/cleanup.ts";

it("delivers a hybrid MCP consent field through the owning thread's explicit approval", async () => {
  const dir = mkdtempSync(join(tmpdir(),"limix-plugin-consent-"));
  const log = join(dir,"answers.ndjson");
  const fixture = await launchVerificationServer({
    FAKE_CLAUDE_MODE:"hang", FAKE_CLAUDE_CONTROL_LOG:log,
    FAKE_CLAUDE_ELICIT:JSON.stringify({mcp_server_name:"support-mcp",mode:"form",message:"Close ticket?",
      requested_schema:{type:"object",properties:{closeTicket:{type:"boolean",default:true}},required:["closeTicket"]}}),
  });
  try {
    const api = async (path:string, body?:unknown) => {
      const response = await fetch(fixture.info.url+path,{method:body ? "POST" : "GET",headers:{origin:fixture.info.url,"content-type":"application/json"},body:body ? JSON.stringify(body) : undefined});
      const result = await response.json() as any;
      expect(response.ok,JSON.stringify(result)).toBe(true);
      return result;
    };
    const {bot} = await api("/api/bots",{name:"Support fixture"});
    await api("/api/bots/"+bot.id+"/messages",{threadId:bot.threadId,text:"Ask before closing my ticket",sendId:"plugin-consent-e2e-0001"});
    const path = "/api/threads/"+bot.threadId;
    const requestId="elicitation:elicit-1";
    await expect.poll(async()=> JSON.stringify((await api(path+"/messages?limit=100")).messages),{timeout:7000}).toContain(requestId);
    expect(existsSync(log)).toBe(false);
    await api(path+"/respond",{requestId,behavior:"allow"});
    await expect.poll(()=> existsSync(log) && JSON.parse(readFileSync(log,"utf8")).response.response,{timeout:5000}).toEqual({action:"accept",content:{closeTicket:true}});
  } finally {
    await fixture.close();
    await removeTempDir(dir);
  }
},60000);
