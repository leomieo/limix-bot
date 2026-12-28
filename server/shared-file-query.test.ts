import { describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { sharedComputerOperation } from "./shared-computers.ts";
import { sharedTextQuery } from "./shared-file-query.ts";

const ids = { computer_id: randomUUID(), folder_id: randomUUID() };
const result = (value: unknown) => ({ content: [{type:"text",text:JSON.stringify(value)}] });
const bytes = (s: string) => result({content:Buffer.from(s).toString("base64"),encoding:"base64",sha256:"hash"});
const data = (r: Awaited<ReturnType<typeof sharedTextQuery>>) => JSON.parse(r.content[0]!.text);
describe("queries through an already-granted folder", () => {
  it("returns numbered requested lines and the original hash, without sending query fields to old clients", async () => {
    const execute = vi.fn(async () => bytes("one\r\ntwo\r\nthree"));
    const op = sharedComputerOperation.parse({...ids,action:"read_file",path:"a.txt",start_line:2,end_line:3});
    expect(data(await sharedTextQuery(op,execute,()=>true))).toMatchObject({content:"L2: two\nL3: three",sha256:"hash",total_lines:3});
    expect(execute).toHaveBeenCalledWith({...ids,action:"read_file",path:"a.txt",encoding:"base64"},expect.any(Function));
  });
  it("searches only allowed entries, skipping protected, linked, vendor and invalid names", async () => {
    const execute = vi.fn(async (op: {action:string;path?:string}) => op.action === "list_files"
      ? result({entries:[{name:"ok.txt",type:"file"},{name:".git",type:"directory"},{name:"node_modules",type:"directory"},
        {name:"protected",type:"protected"},{name:"outside",type:"blocked-link"},{name:"../escape.txt",type:"file"}]})
      : bytes("line 1\nNeedle here"));
    const op = sharedComputerOperation.parse({...ids,action:"search_text",pattern:"needle",search_scope:"folder"});
    expect(data(await sharedTextQuery(op,execute,()=>true))).toMatchObject({matches:[{path:"ok.txt",line:2,excerpt:"Needle here"}],scanned_files:1});
    expect(execute.mock.calls.map(([x])=>x.path)).toEqual(["","ok.txt"]);
  });
  it("reports refused access and never substitutes a different folder", async () => {
    const execute = vi.fn(async()=>({isError:true,content:[{type:"text",text:"This folder is not shared."}]}));
    const op = sharedComputerOperation.parse({...ids,action:"search_text",pattern:"needle",path:"hidden.txt"});
    await expect(sharedTextQuery(op,execute,()=>true)).rejects.toThrow(/refused/);
    expect(execute).toHaveBeenCalledTimes(1);
  });
  it("does not reinterpret base64 or binary data as UTF-8 and clamps output", async () => {
    const op = sharedComputerOperation.parse({...ids,action:"read_file",path:"a.txt",start_line:1,end_line:1000});
    const execute = vi.fn(async()=>bytes(Array.from({length:1000},(_,i)=>String(i)).join("\n")));
    const r = data(await sharedTextQuery(op,execute,()=>true));
    expect(r).toMatchObject({end_line:400,total_lines:1000,truncated:true});
    await expect(sharedTextQuery(op,async()=>result({content:"/wA=",encoding:"base64"}),()=>true)).rejects.toThrow();
  });
});diff --git a/server/shared-computers.ts b/server/shared-computers.ts
