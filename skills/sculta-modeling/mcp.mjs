import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { adapter, tools } from "./modeling.mjs";

const [workspace, pkg, settings, attachmentRoot, attached, ...allowed] = process.argv.slice(2);
if (!workspace) throw Error("Missing host workspace");
const offered = tools.filter(t => allowed.includes(t.name));
const call = adapter(workspace, pkg, JSON.parse(settings), { root: attachmentRoot, files: JSON.parse(attached) });
const send = message => process.stdout.write(JSON.stringify({jsonrpc:"2.0", ...message}) + "\n");
const error = (id, code, message) => send({id, error:{code,message}});
const active = new Map();
let initialized = false, upstream = [];

function discover() {
  const requests = ["initialize","tools/list"].map((method,index) => JSON.stringify({jsonrpc:"2.0",id:index+1,method,params:{}})).join("\n") + "\n";
  const probe = spawnSync(process.execPath,[join(pkg,"bin/sculta-mcp.mjs")],{
    windowsHide:true, input:requests, encoding:"utf8", timeout:3000, maxBuffer:128*1024, env:{ELECTRON_RUN_AS_NODE:"1",SystemRoot:process.env.SystemRoot || ""},
  });
  if (probe.status !== 0) return [];
  return JSON.parse(probe.stdout.trim().split("\n").at(-1)).result.tools.map(({name,inputSchema}) => ({name,inputSchema}));
}

async function handle({id,method,params}) {
  if (method === "notifications/cancelled") { active.get(params?.requestId)?.abort(); return; }
  if (id === undefined) return;
  if (method === "initialize") {
    upstream = discover();
    initialized = true;
    send({id,result:{protocolVersion:["2025-11-25","2025-06-18","2025-03-26","2024-11-05"].includes(params?.protocolVersion) ? params.protocolVersion : "2024-11-05",capabilities:{tools:{}},serverInfo:{name:"limix.sculta-3d",version:"1.0.0"}}});
  } else if (method === "ping") send({id,result:{}});
  else if (!initialized) error(id,-32002,"Initialization required");
  else if (method === "tools/list") send({id,result:{tools:offered}});
  else if (method === "tools/call" && offered.some(t => t.name === params?.name)) {
    if (active.size) return error(id,-32000,"Engine đang xử lý.");
    const started = Date.now();
    let ok = false;
    const controller = new AbortController();
    active.set(id,controller);
    try {
      const data = await call(params.name,params.arguments ?? {},controller.signal);
      if (params.name === "sculta_engine_status") data.upstreamTools = upstream.map(tool => tool.name);
      ok = true;
      send({id,result:{content:[{type:"text",text:JSON.stringify(data)}]}});
    } catch (e) {
      send({id,result:{isError:true,content:[{type:"text",text:String(e.message).slice(0,1600)}]}});
    } finally {
      active.delete(id);
      console.error(JSON.stringify({plugin:"limix.sculta-3d", tool:params.name, ok, elapsedMs:Date.now()-started}));
    }
  } else error(id,-32601,"Unknown method or tool");
}
const stop = () => { for (const task of active.values()) task.abort(); };
process.on("SIGTERM", () => { stop(); process.exit(); });
process.on("SIGINT", () => { stop(); process.exit(); });
let pending = Buffer.alloc(0);
for await (const chunk of process.stdin) {
  let offset = 0;
  while (offset < chunk.length) {
    const newline = chunk.indexOf(10,offset);
    const fragment = chunk.subarray(offset,newline < 0 ? chunk.length : newline);
    if (pending.length + fragment.length > 96*1024) { stop(); throw Error("Frame too large"); }
    pending = Buffer.concat([pending,fragment]);
    if (newline < 0) break;
    try { void handle(JSON.parse(pending.toString())).catch(() => error(null,-32603,"Invalid request")); }
    catch { error(null,-32700,"Invalid JSON"); }
    pending = Buffer.alloc(0);
    offset = newline + 1;
  }
}
stop();
