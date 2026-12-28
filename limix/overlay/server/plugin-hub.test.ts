import { expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { RouteContext } from "./routes/table.ts";
import { createPluginHub } from "./plugin-hub.ts";

it("verifies package contents, requires an admin and preserves per-bot choices across restarts", async () => {
  const directory = mkdtempSync(join(tmpdir(), "limix-plugin-unit-"));
  try {
    const bot = { id: "alpha", name: "Alpha", section: "Team" };
    const targets = () => ({ bots: [bot], teams: ["Team"] });
    const name = { en: "Sample", vi: "Mẫu" };
    const metadata = { id: "sample", version: "1.0.0", name, description: name, requiresMcp: ["git"] };
    let data = Buffer.from(JSON.stringify({ ...metadata, instructions: "Approved workflow" }));
    let sha256 = createHash("sha256").update(data).digest("hex");
    const load = async (path: string) => path === "catalog.json" ? Buffer.from(JSON.stringify([{ ...metadata, sha256 }])) : data;
    let hub = createPluginHub(directory, targets, load);
    const call = async (body: object, admin = true) => {
      let status: number | undefined;
      const context = { path: "/api/limix/plugins", method: "POST", auth: { kind: "loopback", trust: admin ? undefined : "service" }, readBody: async () => body,
        json: (_res: unknown, code: number) => { status = code; } };
      await hub.route(context as unknown as RouteContext);
      return status;
    };
    expect(await call({ action: "sync" }, false)).toBe(403);
    expect(await call({ action: "sync" })).toBe(200);
    const install = () => call({ action: "install", id: metadata.id, sha256 });
    const assign = (target: string, key: string, enabled: boolean | null) => call({ action: "assign", id: metadata.id, sha256, target, key, enabled });
    const valid = data;
    data = Buffer.from("tampered");
    expect(await install()).toBe(422);
    data = valid;
    expect(await install()).toBe(200);
    expect(await assign("team", "Team", true)).toBe(200);
    expect(hub.instructions(bot, [])).toBe("");
    expect(hub.instructions(bot, ["git"])).toContain("Approved workflow");
    await assign("bot", bot.id, false);
    hub = createPluginHub(directory, targets, load);
    expect(hub.instructions(bot, ["git"])).toBe("");
    await assign("bot", bot.id, null);
    hub.renameTeam("Team", "New");
    expect(hub.instructions(bot, ["git"])).toBe("");
    expect(hub.instructions({ ...bot, section: "New" }, ["git"])).toContain("Approved workflow");
    await assign("bot", bot.id, true);
    data = Buffer.from(JSON.stringify({ ...metadata, instructions: "Updated workflow" }));
    sha256 = createHash("sha256").update(data).digest("hex");
    await call({ action: "sync" });
    await install();
    expect(hub.instructions(bot, ["git"])).toBe("");
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

it("lists reviewed inherited plugin skills without a missing local MCP and hides ambiguous or revoked names", async () => {
  const directory = mkdtempSync(join(tmpdir(), "limix-plugin-slash-"));
  try {
    const bot = { id: "alpha", name: "Alpha", section: "Team" };
    const outside = { id: "outside", name: "Outside" };
    const hub = createPluginHub(directory, () => ({bots:[bot,outside],teams:["Team"]}));
    const original = JSON.parse(readFileSync(new URL("../examples/hybrid-plugin/local-research.json", import.meta.url), "utf8"));
    const call = async (body: object) => {
      let status = 0, response: any;
      await hub.route({ path: "/api/limix/plugins", method: "POST", auth: {kind:"loopback"}, readBody: async () => body,
        json: (_res: unknown, code: number, result: unknown) => {status=code; response=result;} } as unknown as RouteContext);
      expect(status).toBe(200);
      return response;
    };
    const first = {...original, type:"hybrid", components:{...original.components,mcpServers:["not-installed"]}};
    const review = (await call({action:"import",manifest:first})).pending[0];
    expect(hub.slashSkills(bot, [])).toEqual([]);
    const {id,sha256} = review;
    await call({action:"approve",id,sha256});
    await call({action:"assign",id,sha256,target:"team",key:"Team",enabled:true});
    expect(hub.slashSkills(bot, [])).toEqual([expect.objectContaining({name:"research-brief",pluginId:id,sha256})]);
    expect(hub.slashSkills(outside, [])).toEqual([]);
    const second = (await call({action:"import",manifest:{...original,id:"limix.other-research"}})).pending[0];
    await call({action:"approve",id:second.id,sha256:second.sha256});
    await call({action:"assign",id:second.id,sha256:second.sha256,target:"team",key:"Team",enabled:true});
    expect(hub.slashSkills(bot, [])).toEqual([]);
    await call({action:"assign",id:second.id,sha256:second.sha256,target:"bot",key:bot.id,enabled:false});
    expect(hub.slashSkills(bot, [])).toEqual([expect.objectContaining({name:"research-brief",pluginId:id,sha256})]);
    await call({action:"assign",id,sha256,target:"bot",key:bot.id,enabled:false});
    expect(hub.slashSkills(bot, [])).toEqual([]);
  } finally { rmSync(directory,{recursive:true,force:true}); }
});
