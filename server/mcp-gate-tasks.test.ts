import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { expect, it, vi } from "vitest";
import { createGateTasks } from "./mcp-gate-tasks.ts";
import { removeTempDir } from "./testing/cleanup.ts";

const extension = "io.modelcontextprotocol/tasks";
const meta = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {extensions:{[extension]:{}}} };
const provider = `
const {createInterface}=require("node:readline");
createInterface({input:process.stdin}).on("line",line=>{
 const {id,method,params}=JSON.parse(line);
 const date = new Date().toISOString();
 let result;
 if(method==="server/discover") result = {resultType:"complete",supportedVersions:["2026-07-28"],capabilities:{extensions:{"io.modelcontextprotocol/tasks":{}}}};
 if(method==="tools/call") result = params._meta["io.modelcontextprotocol/clientCapabilities"].extensions["io.modelcontextprotocol/tasks"]
  ? {resultType:"task",taskId:"shared-upstream-id",status:"working",createdAt:date,lastUpdatedAt:date,ttlMs:60000}
  : {resultType:"complete",content:[{type:"text",text:"sync"}]};
 if(method==="tasks/get" && params.taskId==="shared-upstream-id") result = {resultType:"complete",taskId:params.taskId,status:"completed",createdAt:date,lastUpdatedAt:date,ttlMs:60000,result:{content:[{type:"text",text:"Job result"}]}};
 if(method==="tasks/cancel" && params.taskId==="shared-upstream-id") result = {resultType:"complete"};
 console.log(JSON.stringify({jsonrpc:"2.0",id,result}));
});`;

it("negotiates tasks and restricts poll and cancel to a tool's originating MCP connection", async () => {
  const dir = mkdtempSync(join(tmpdir(),"limix-gate-tasks-"));
  const script = join(dir,"provider.cjs");
  writeFileSync(script,provider);
  const start = () => {
    const child = spawn(process.execPath,[resolve("server/mcp-gate.ts")],{stdio:["pipe","pipe","ignore"],env:{...process.env,OMB_GATE_NAME:"research",OMB_GATE_BUDGET:"8000",OMB_GATE_UPSTREAM:JSON.stringify({command:process.execPath,args:[script]})}});
    const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
    let id=0;
    const call = async(method:string, params:Record<string,unknown>={})=>{
      child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:++id,method,params:{_meta:meta,...params}})+"\n");
      return JSON.parse((await lines.next()).value as string);
    };
    return {call, close:async()=>{const closed=once(child,"close");child.stdin.end();await closed;}};
  };
  const a=start(), b=start();
  try {
    expect((await a.call("tools/call",{name:"lookup"})).result.resultType).toBe("complete");
    await a.call("server/discover");
    await b.call("server/discover");
    const started = (await a.call("tools/call",{name:"lookup"})).result;
    expect(started).toMatchObject({resultType:"task",status:"working"});
    expect(started.taskId).not.toBe("shared-upstream-id");
    for (const method of ["tasks/get","tasks/cancel"]) {
      expect((await b.call(method,{taskId:started.taskId})).error).toBeTruthy();
      expect((await a.call(method,{taskId:"shared-upstream-id"})).error).toBeTruthy();
    }
    expect((await a.call("tasks/get",{taskId:started.taskId})).result).toMatchObject({taskId:started.taskId,status:"completed",result:{content:[{text:"Job result"}]}});
    expect((await a.call("tasks/update",{taskId:started.taskId,inputResponses:{approval:{action:"accept"}}})).error).toBeTruthy();
    expect((await a.call("tasks/list")).error).toBeTruthy();
    expect((await a.call("tasks/cancel",{taskId:started.taskId})).result).toMatchObject({resultType:"complete"});
  } finally {
    await Promise.all([a.close(),b.close()]);
    await removeTempDir(dir);
  }
},25000);

it("invalidates expired, malformed and disconnected tasks and enforces the server's polling interval", () => {
  vi.useFakeTimers();
  try {
    const tasks = createGateTasks();
    tasks.discover({ resultType: "complete", supportedVersions: ["2026-07-28"], capabilities: { extensions: { [extension]: {} } } });
    const now = new Date().toISOString();
    const state = { taskId: "remote", status: "working", createdAt: now, lastUpdatedAt: now, ttlMs: 100, pollIntervalMs: 50 };
    const handle = tasks.issue(state, "lookup");
    expect(handle).toBeTruthy();
    expect(tasks.resolve(handle, true)).toBeNull();
    vi.advanceTimersByTime(50);
    const held = tasks.resolve(handle, true)!;
    expect(held.tool).toBe("lookup");
    expect(tasks.resolve(handle, true)).toBeNull();
    expect(tasks.polled(held, {...state, resultType: "complete", taskId: "foreign"})).toBe(false);
    vi.advanceTimersByTime(50);
    expect(tasks.resolve(handle, false)).toBeNull();
    expect(tasks.issue({...state, ttlMs: -1}, "lookup")).toBeNull();
    tasks.discover({});
    expect(tasks.issue(state, "lookup")).toBeNull();
  } finally { vi.useRealTimers(); }
});
