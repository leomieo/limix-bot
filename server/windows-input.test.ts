import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createInterface } from "node:readline";
import { expect, it } from "vitest";
import { gatedLocalComputer } from "./local-computer.ts";
import { localComputerResultLine } from "./local-computer-guidance.ts";
import { windowsInputGuard } from "./windows-input.ts";

const driver = String.raw`
let writes = 0;
require("node:readline").createInterface({input:process.stdin}).on("line", line => {
  const {id,params:{name,arguments:args}}=JSON.parse(line);
  const result = name === "get_window_state"
    ? {structuredContent:{pid:42,window_id:7,elements:[
        {element_token:"label",actions:["invoke"]},
        {element_token:"editor",actions:["set_value"]},
        {element_token:"other",actions:["set_value"]}
      ]}}
    : name === "type_text"
      ? {isError:true,structuredContent:{code:"background_unavailable"},content:[{type:"text",text:"Background delivery is not available for target window class 'Chrome_WidgetWin_1' on this event kind (text_input)."}],writes:++writes}
      : {writes:++writes,args};
  process.stdout.write(JSON.stringify({jsonrpc:"2.0",id,result})+"\n");
});
`;

it("gates Windows clicks, checks editable actions and stops repeat typing through the real proxy", async () => {
  let gates = 0;
  const server = createServer((_req, res) => {
    gates++;
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({held:false,helpOpen:false}));
  });
  await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
  const connection = gatedLocalComputer(
    { command: process.execPath, args:["-e",driver],env:{},platform:"win32",scope:"local-computer" },
    { url:"http://127.0.0.1:"+(server.address() as AddressInfo).port+"/control",token:"isolated-fixture" },
  );
  const child=spawn(connection.command,connection.args,{env:{...process.env,...connection.env},windowsHide:true});
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let id=0;
  async function call(name:string,args:Record<string,unknown>) {
    child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:++id,method:"tools/call",params:{name,arguments:args}})+"\n");
    const frame=JSON.parse((await lines.next()).value as string);
    expect(frame.id).toBe(id);
    return frame.result;
  }
  try {
    await call("get_window_state",{pid:42,window_id:7});
    const click = await call("click",{element_token:"label",delivery:"background"});
    expect(click.args).toEqual({element_token:"label",delivery_mode:"background"});
    expect(click.writes).toBe(1);
    expect((await call("click",{delivery:"foreground"})).isError).toBe(true);
    expect((await call("click",{delivery:"background",delivery_mode:"foreground"})).isError).toBe(true);
    const invalid = await call("set_value",{element_token:"label",value:"private fixture value"});
    expect(invalid.isError).toBe(true);
    expect(JSON.stringify(invalid)).not.toContain("private fixture value");
    expect((await call("set_value",{element_token:"editor",value:"ok"})).writes).toBe(2);
    const refused = await call("type_text",{element_token:"editor",text:"hello"});
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain("Do not replay");
    expect(refused.structuredContent.code).toBe("background_unavailable");
    await call("get_window_state",{pid:42,window_id:7});
    expect((await call("type_text",{element_token:"other",text:"again"})).content[0].text).toContain("No input sent");
    expect((await call("type_text",{pid:42,window_id:8,text:"separate window"})).writes).toBe(4);
    expect(gates).toBe(id);
  } finally {
    child.kill();
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
},20_000);

it("reads the Windows 0.45.4 Markdown snapshot and scopes failures by window", () => {
  const guard = windowsInputGuard();
  guard.observe({ name: "get_window_state", arguments: {} })?.({ structuredContent: {
    pid: 42, window_id: 7, snapshot_id: "s0000000b",
    tree_markdown: '- Window "Studio"\n  - [102] Button "Save" [id=1 actions=[invoke]]\n  - [103] Edit [value="old" id=2 actions=[invoke,set_value]]',
  } });
  for (const name of ["type_text", "set_value"]) {
    expect(guard.refuse({ name, arguments: { element_token: "s0000000b:102" } })?.isError).toBe(true);
    expect(guard.refuse({ name, arguments: { element_token: "s0000000b:103" } })).toBeUndefined();
  }
});

it("learns a driver refusal without assuming every control lacks ValuePattern", () => {
  const result={isError:true,content:[{type:"text",text:"set_value: element [102] does not implement ValuePattern or RangeValuePattern."}]};
  const frame=JSON.parse(localComputerResultLine(JSON.stringify({id:1,result})));
  expect(frame.result.content[0].text).toContain("fresh editable");
  const guard=windowsInputGuard();
  const call={name:"set_value",arguments:{element_token:"s1-e102"}};
  guard.observe(call)?.(result);
  expect(guard.refuse(call)?.isError).toBe(true);
  expect(guard.refuse({name:"set_value",arguments:{element_token:"s1-e103"}})).toBeUndefined();
  guard.reset();
  expect(guard.refuse(call)).toBeUndefined();
});
