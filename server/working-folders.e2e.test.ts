import { mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import type { WireBot, WireGroup } from "../shared/wire.ts";
import type { WorkingFolder, WorkingFolderListing } from "../shared/working-folders.ts";

it("keeps bot and room working folders separately and passes them to their real turn entry points", async () => {
  const fixture = await launchVerificationServer({ OMB_TEST_WORKING_FOLDERS: "1", FAKE_CLAUDE_VERSION: "2.1.284" });
  const { url, dataDir } = fixture.info;
  const request = (method: string, path: string, body?: unknown) => fetch(url + path, {
    method, headers: { origin: url, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const api = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const response = await request(method, path, body);
    const result = await response.json();
    expect(response.ok, JSON.stringify(result)).toBe(true);
    return result as T;
  };
  const dump = (): { argv: string[]; prompt: unknown; systemPrompt: string } => JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8"));
  const observe = async (name: string) => {
    await expect.poll(() => {
      try { return JSON.stringify(dump().prompt).includes(name); } catch { return false; }
    }, { timeout: 25_000 }).toBe(true);
    return dump();
  };
  const child = (source: string, folder: string) => "/api/working-folders?" + new URLSearchParams({ source, folder });
  try {
    expect(await api("GET", "/api/working-folders")).toEqual({
      sources: { local: true, cloud: false, googleDrive: true, cloudDrive: true },
    });
    const googleRoot = await api<WorkingFolderListing>("GET", child("googleDrive", ""));
    expect(googleRoot.directories).toEqual(["Drive project"]);
    const google = await api<WorkingFolderListing>("GET", child("googleDrive", "Drive project"));
    const cloud = await api<WorkingFolderListing>("GET", child("cloudDrive", "VM106 project"));
    expect((await request("GET", child("cloudDrive", "../workspace"))).status).toBe(400);
    symlinkSync(dataDir, join(googleRoot.path, "linked workspace"), "junction");
    expect((await request("GET", child("googleDrive", "linked workspace"))).status).toBe(404);
    const local = join(dirname(dataDir), "local project");
    mkdirSync(local);
    const botPaths: WorkingFolder[] = [{ source: "local", path: local }, { source: "googleDrive", path: google.path }];
    const groupPaths: WorkingFolder[] = [{ source: "cloudDrive", path: cloud.path }, { source: "googleDrive", path: google.path }];

    const { bot } = await api<{ bot: WireBot }>("POST", "/api/bots", { name: "Folder fixture" });
    const botRoute = `/api/bots/${bot.id}`;
    const savedBot = await api<{ bot: WireBot }>("PATCH", botRoute, { workingFolders: [...botPaths, botPaths[0]] });
    expect(savedBot.bot.workingFolders).toEqual(botPaths);
    expect((await request("PATCH", botRoute, { workingFolders: [{ source: "cloudDrive", path: dataDir }] })).status).toBe(400);

    await api("POST", botRoute + "/messages", { threadId: bot.threadId, text: "direct folder fixture" });
    const direct = await observe("direct folder fixture");
    expect(direct.argv).toContain(local);
    expect(direct.argv).toContain(google.path);
    expect(direct.argv).not.toContain(cloud.path);

    const { group } = await api<{ group: WireGroup }>("POST", "/api/groups", { name: "Folder room", memberIds: [bot.id] });
    const groupRoute = `/api/groups/${group.id}`;
    const savedGroup = await api<{ group: WireGroup }>("PATCH", groupRoute + "/setup", {
      action: "complete", bulletin: "", defaultResponder: { kind: "everyone" }, workingFolders: groupPaths,
    });
    expect(savedGroup.group.workingFolders).toEqual(groupPaths);
    await api("POST", groupRoute + "/messages", { threadId: group.threadId, text: "room folder fixture" });
    const room = await observe("room folder fixture");
    expect(room.argv).toContain(google.path);
    expect(room.argv).toContain(cloud.path);
    expect(room.argv).not.toContain(local);
    const updatedGroup = await api<{ group: WireGroup }>("PATCH", groupRoute, { workingFolders: [groupPaths[0]] });
    expect(updatedGroup.group.workingFolders).toEqual([groupPaths[0]]);
    const updatedBot = await api<{ bot: WireBot }>("PATCH", botRoute, { workingFolders: [] });
    expect(updatedBot.bot.workingFolders).toEqual([]);
  } finally {
    await fixture.close();
  }
}, 85_000);
