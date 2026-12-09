import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { cp, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { it, expect } from "vitest";
import { launchVerificationServer, runControlOmb } from "../scripts/control-omb.ts";

it.skipIf(!process.env.SCULTA_TEST_INFERENCE)("uses local model inference on the Vietnamese request and delivers the measured part through host approval", async () => {
  const runtime = process.env.SCULTA_TEST_PACKAGE;
  const cache = process.env.SCULTA_TEST_HF_CACHE;
  if (!runtime || !cache) throw Error("Set SCULTA_TEST_PACKAGE and SCULTA_TEST_HF_CACHE for the offline fixture.");
  const question = "Tạo một tấm chữ nhật dài 32 mm, rộng 18 mm và dày 6 mm.";
  const replies: string[] = [];
  const provider = createServer(async (req,res) => {
    if (req.url === "/v1/models") { res.setHeader("content-type","application/json"); res.end(JSON.stringify({data:[{id:"local-sculta-probe"}]})); return; }
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") { res.writeHead(404); res.end(); return; }
    let body = "";
    for await (const chunk of req) body += chunk;
    const {messages,tools} = JSON.parse(body);
    const toolResult = messages.findLast((m: {role:string}) => m.role === "tool");
    const turn = messages.findLast((m:{role:string}) => m.role === "user")?.content?.trim().split("\n").at(-1);
    const name = tools?.find((t:{function:{name:string}}) => t.function.name.endsWith("sculta_create_model"))?.function.name;
    const frame = (delta: unknown, reason: string) => "data: "+JSON.stringify({choices:[{index:0,delta,finish_reason:reason}]})+"\n\ndata: [DONE]\n\n";
    res.setHeader("content-type","text/event-stream");
    if (toolResult) {
      const envelope = JSON.parse(toolResult.content);
      const text = JSON.parse(envelope.result);
      const output = Array.isArray(text) ? JSON.parse(text[0].text) : text;
      res.end(frame({content:"Kết quả Sculta\n\n"+output.markdown},"stop"));
      return;
    }
    if (!name || turn !== question) { res.end(frame({content:"Thiếu công cụ hoặc yêu cầu hình học."},"stop")); return; }
    const output = spawnSync("python",["scripts/testing/sculta-local-inference.py"],{
      input:turn, windowsHide:true, encoding:"utf8", timeout:90000, env:{...process.env,HF_HUB_OFFLINE:"1",PYTHONUTF8:"1",HF_HUB_CACHE:cache},
    });
    if (output.status !== 0) { res.end(frame({content:"Local inference failed: "+output.stderr.slice(-800)},"stop")); return; }
    const script = output.stdout.trim().replace(/^`{3}(?:sculta)?\s*|\s*`{3}$/g,"");
    replies.push(script);
    res.end(frame({tool_calls:[{index:0,id:"sculta-case",type:"function",function:{name,arguments:JSON.stringify({script})}}]},"tool_calls"));
  });
  await new Promise<void>(resolve=>provider.listen(0,"127.0.0.1",resolve));
  const fixture = await launchVerificationServer();
  try {
    const address = provider.address();
    if (!address || typeof address === "string") throw Error("Fixture port missing");
    const api = async (method:string,path:string,body?:unknown) => {
      const res = await fetch(fixture.info.url+path,{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
      const data = await res.json() as {bot:{id:string;threadId:string}; bots:Array<{id:string;messages:Array<{card?:{requestId:string;answered?:boolean}}>}>}; expect(res.ok,JSON.stringify(data)).toBe(true); return data;
    };
    const control = (...args:string[]) => runControlOmb([...args,"--url",fixture.info.url]) as Promise<Record<string,unknown>>;
    await cp(runtime,join(fixture.info.dataDir,".limix-engines/sculta/0.4.6/node_modules/sculta-3d"),{recursive:true});
    await api("PATCH","/api/config",{openaiCompat:{key:"fixture-only",url:`http://127.0.0.1:${address.port}/v1`,model:"local-sculta-probe"}});
    await api("POST","/api/instances/openaiCompat/refresh-models",{});
    const {bot} = await api("POST","/api/bots",{creativeTemplate:"limix-3d-sculta",modelSelection:{instanceId:"openaiCompat",model:"local-sculta-probe"}});
    await control("send","--bot",bot.id,"--task",bot.threadId,"--text",question);
    await expect.poll(async () => {
      const state = await api("GET","/api/bots");
      return state.bots.find((b:{id:string})=>b.id===bot.id)?.messages?.find((m:{card?:{requestId?:string;answered?:boolean}})=>m.card?.requestId && !m.card.answered)?.card?.requestId;
    },{timeout:100000}).toBeTruthy();
    const {bots} = await api("GET","/api/bots");
    const card = bots.find((b:{id:string})=>b.id===bot.id)!.messages.find((m:{card?:{requestId:string;answered?:boolean}})=>m.card?.requestId && !m.card.answered)!.card!;
    await api("POST",`/api/bots/${bot.id}/respond`,{threadId:bot.threadId,requestId:card.requestId,behavior:"allow"});
    const settled = await control("wait","--bot",bot.id,"--task",bot.threadId,"--timeout","30");
    expect(settled.status,JSON.stringify({settled,replies})).toBe("settled");
    const root=join(fixture.info.dataDir,"workspaces",bot.id,"sculta");
    const [revision] = await readdir(root);
    const report=JSON.parse(await readFile(join(root,revision!,"report.json"),"utf8"));
    expect(Object.values(report.parts)).toContainEqual(expect.objectContaining({size:[32,18,6],watertight:true}));
    expect(await readFile(join(root,revision!,"model.sculta"),"utf8")).toBe(replies[0]);
    const messages = await control("messages","--bot",bot.id,"--task",bot.threadId,"--limit","20");
    const reply = (messages.messages as Array<{id:string;text?:string}>).find(message => message.text?.includes("[model.glb](file:"));
    expect(reply?.id, JSON.stringify(messages.messages).slice(-2000)).toBeTruthy();
    const download = await fetch(fixture.info.url+`/api/threads/${bot.threadId}/messages/${reply!.id}/file`,{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({path:join(root,revision!,"model.glb")}),
    });
    expect(download.status).toBe(200);
    expect(Buffer.from(await download.arrayBuffer()).toString("ascii",0,4)).toBe("glTF");
    console.log("Local inference:",replies[0]);
  } finally { provider.closeAllConnections(); provider.close(); await fixture.close(); }
},150000);
