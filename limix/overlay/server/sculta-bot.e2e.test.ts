import { cp, readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { SCULTA_BOT, scultaSettings } from "../shared/sculta-template.ts";

const runtime = join(".limix-engines","sculta","0.4.6","node_modules","sculta-3d");

const source = process.env.SCULTA_TEST_PACKAGE || join(homedir(),runtime);
it.skipIf(!existsSync(source))("creates an independent modeling bot and runs its Vietnamese cube request through the real scoped MCP gate", async () => {
  const text = "Tạo khối lập phương cạnh 20 mm";
  const fixture = await launchVerificationServer({
    FAKE_CLAUDE_MCP_STDIO_HANDSHAKE:"1", FAKE_CLAUDE_VERSION:"2.1.284",
    FAKE_CLAUDE_TOOL_CALLS:JSON.stringify([{server:"sculta-3d",name:"sculta_create_model",input:{description:text}}]),
    FAKE_CLAUDE_REPLIES:JSON.stringify(["Đã xử lý yêu cầu."]),
  });
  const request = async (path: string, body?: unknown) => {
    const response = await fetch(fixture.info.url+path, body ? {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)} : {});
    const data = await response.json() as {installed?: boolean; bot: {id:string;threadId:string}; skills?: Array<{name:string;added:boolean}>};
    expect(response.ok,JSON.stringify(data)).toBe(true);
    return data;
  };
  try {
    expect((await request("/api/limix/sculta/status")).installed).toBe(false);
    await cp(source,join(fixture.info.dataDir,runtime),{recursive:true});
    expect((await request("/api/limix/sculta/status")).installed).toBe(true);
    const {bot} = await request("/api/bots",{creativeTemplate:SCULTA_BOT.id,scultaOptions:{folder:"models"}});
    expect(bot).toMatchObject({name:SCULTA_BOT.name,...scultaSettings()});
    await request(`/api/bots/${bot.id}/messages`,{threadId:bot.threadId,text,sendId:"sculta-fixture-0001"});
    const root = join(fixture.info.dataDir,"workspaces",bot.id,"models");
    await expect.poll(async () => (await readdir(root).catch(() => [])).filter(name => !name.startsWith("." )).length,{timeout:35000}).toBe(1);
    const dir = join(root,(await readdir(root))[0]!);
    expect(JSON.parse(await readFile(join(dir,"report.json"),"utf8")).parts.cube.size).toEqual([20,20,20]);
    expect((await readFile(join(dir,"model.glb"))).subarray(0,4).toString()).toBe("glTF");
    expect((await readFile(join(dir,"model.png"))).readUInt32BE()).toBe(0x89504e47);
    const {bot:other} = await request("/api/bots",{creativeTemplate:SCULTA_BOT.id});
    expect(existsSync(join(fixture.info.dataDir,"workspaces",other.id,"models"))).toBe(false);
    const switchSkill = (add: boolean) => request("/api/limix/skill-store/"+bot.id,{name:"sculta-modeling",add});
    await switchSkill(false);
    expect((await request("/api/limix/skill-store/"+bot.id)).skills).toContainEqual(expect.objectContaining({name:"sculta-modeling",added:false}));
    await switchSkill(true);
    expect((await request("/api/limix/skill-store/"+bot.id)).skills).toContainEqual(expect.objectContaining({name:"sculta-modeling",added:true}));
  } finally { await fixture.close(); }
},90000);
