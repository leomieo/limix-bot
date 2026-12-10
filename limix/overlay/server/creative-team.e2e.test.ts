import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { request } from "../scripts/mcp-server.ts";
import { CREATIVE_BOTS, CREATIVE_GROUP, CREATIVE_OPERATIONS, creativeRole, creativeSettings } from "../shared/creative-templates.ts";
import { creativeRevision } from "./creative-plugins.ts";

it("adds the built-in Creative Stack room and seven independent specialists with their scoped tools", async () => {
  const fixture = await launchVerificationServer({
    FAKE_CLAUDE_VERSION: "2.1.284",
    FAKE_CLAUDE_TOOL_CALLS: JSON.stringify([{ server: "agents", name: "creative_artifact",
      input: { operation: "design", title: "Nhà sách" } }]),
    FAKE_CLAUDE_REPLIES: JSON.stringify(["Đã tạo hệ thiết kế."]),
  });
  try {
    const get = (path: string) => request(path, {}, fixture.info.url);
    const post = (path: string, body: unknown) => request(path, { method: "POST", body: JSON.stringify(body) }, fixture.info.url);
    const slug = CREATIVE_GROUP.id;
    const catalog = await get("/api/team-library/catalog");
    expect(catalog.teams).toContainEqual(expect.objectContaining({ slug, members: 7, builtIn: true }));
    const preview = await get("/api/team-library/teams/" + slug + "?locale=vi");
    expect(preview.package.team.name).toBe(CREATIVE_GROUP.vi);
    const target = "/api/teams/import?mode=add&builtInTeam=" + slug + "&locale=vi";
    const initial = await get("/api/bots");
    const changed = structuredClone(preview);
    changed.package.agents[0].soul = "Changed";
    await expect(post(target, changed)).rejects.toThrow("differs from this preview");
    expect(await get("/api/bots")).toEqual(initial);
    const imported = await post(target, preview);
    expect(imported.bots.map((bot: { name: string }) => bot.name)).toEqual(CREATIVE_BOTS.map(({ name }) => name));
    expect(imported.groups).toHaveLength(1);
    expect(imported.routines).toEqual([]);
    const room = imported.groups[0];
    expect(room).toMatchObject({
      name: CREATIVE_GROUP.vi,
      memberIds: imported.bots.map((bot: { id: string }) => bot.id),
      defaultResponder: { kind: "member", botId: imported.bots[0].id },
    });
    const plugins = await get("/api/limix/plugins");
    for (const [index, role] of CREATIVE_BOTS.entries()) {
      const bot = imported.bots[index];
      expect(bot).toMatchObject(creativeSettings(role.id));
      expect(bot.chiefOfStaff).not.toBe(true);
      for (const operation of CREATIVE_OPERATIONS) {
        const installed = plugins.installed.find((entry: { sha256: string }) => entry.sha256 === creativeRevision(operation).sha256);
        expect(Boolean(installed?.bots[bot.id])).toBe(creativeRole(role.id)!.operations.includes(operation));
      }
    }
    await post("/api/groups/" + room.id + "/messages", { text: "Tạo hệ thiết kế cho nhà sách.", threadId: room.threadId });
    await expect.poll(async () => (await get("/api/threads/" + room.threadId + "/messages")).messages, { timeout: 25_000 })
      .toContainEqual(expect.objectContaining({
        from: expect.objectContaining({ botId: imported.bots[0].id }),
        attachments: [expect.objectContaining({ name: "design-system.json" })],
      }));
    const fileImport = await post("/api/teams/import?mode=add", preview);
    expect(fileImport.section).not.toBe(imported.section);
    const after = await get("/api/limix/plugins");
    expect(after.installed.every((entry: { bots: Record<string, boolean> }) =>
      fileImport.bots.every((bot: { id: string }) => entry.bots[bot.id] === undefined))).toBe(true);
  } finally { await fixture.close(); }
}, 75_000);

it("adds all seven specialists to one room with the existing Codex default", async () => {
  const fixture = await launchVerificationServer({}, undefined, undefined, undefined, undefined, undefined, ["codex"]);
  try {
    const call = (path: string, method = "GET", body?: unknown) =>
      request(path, { method, body: JSON.stringify(body) }, fixture.info.url);
    const selection = { instanceId: "codex", model: "gpt-fake-default" };
    await call("/api/config", "PATCH", { defaultModelSelection: selection });
    const preview = await call("/api/team-library/teams/" + CREATIVE_GROUP.id);
    const team = await call("/api/teams/import?mode=add&builtInTeam=" + CREATIVE_GROUP.id, "POST", preview);
    expect(team.bots).toHaveLength(7);
    expect(team.groups).toHaveLength(1);
    expect(team.groups[0].memberIds).toEqual(team.bots.map((bot: { id: string }) => bot.id));
    for (const [index, bot] of team.bots.entries()) {
      expect(bot).toMatchObject({ ...creativeSettings(CREATIVE_BOTS[index].id, true), modelSelection: selection });
    }
  } finally { await fixture.close(); }
}, 75_000);
