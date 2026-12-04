import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { TeamSetupResult } from "../shared/team-setup.ts";
import { DATA_DIR } from "./config.ts";
import type { ModelSelection } from "./contracts.ts";
import { Store } from "./store.ts";

it("files an existing setup room by its recorded members once and preserves later manual moves", () => {
  const selection = (): ModelSelection => ({ instanceId: "claude", model: "claude-sonnet-5" });
  const store = new Store(selection);
  const proposer = store.createBot({ name: "Assistant" });
  const director = store.createBot({ name: "Director", section: "Video" });
  const editor = store.createBot({ name: "Editor", section: "Video" });
  const designer = store.createBot({ name: "Designer", section: "Design" });
  const selected = [director.id, editor.id];
  const roster = [proposer.id, ...selected];
  const room = store.createGroup("Daily sync", roster);
  const original = store.appendMessage(room.threadId, { role: "user", kind: "text", text: "Review the first cut" });
  const other = store.createGroup(room.name, roster);
  const filed = store.createGroup(room.name, roster, false, "Production");
  const changed = store.createGroup(room.name, [proposer.id, editor.id, designer.id]);
  const mixed = store.createGroup(room.name, [proposer.id, director.id, designer.id]);
  const denied = store.createGroup(room.name, roster);
  const dm = store.createGroup(room.name, [proposer.id, director.id], true);
  function record(roomId: string, botIds: string[], state: TeamSetupResult["state"] = "applied", threadId = proposer.threadId) {
    const requestId = `setup-${roomId}`;
    store.appendMessage(threadId, { role: "bot", kind: "options", card: {
      title: "Team setup", subtitle: "", options: [], answered: state === "applied" ? "allow" : "deny", tool: "set_up_team", requestId,
      teamSetupRequest: {
        version: 1, requestId, botId: proposer.id, threadId, reason: "Coordinate work",
        createdAt: Date.now(), requesterRevision: "revision", operations: [], newTeams: [],
        room: { name: room.name, botIds }, result: { state, bots: [], newTeams: [], room: { id: roomId, name: room.name } },
      },
    } });
  }
  record(room.id, selected);
  const fromGroup = store.createGroup("Shared planning", roster);
  record(fromGroup.id, selected, "applied", room.threadId);
  record(filed.id, selected);
  record(changed.id, selected);
  record(mixed.id, [director.id, designer.id]);
  record(denied.id, selected, "denied");
  record(dm.id, [director.id]);
  unlinkSync(join(DATA_DIR, "team-room-sections-filled"));

  const migrated = new Store(selection);
  expect(migrated.group(room.id)).toMatchObject({ section: "Video", threadId: room.threadId, memberIds: roster });
  expect(migrated.messagesFor(room.threadId)).toContainEqual(original);
  expect(migrated.group(filed.id)?.section).toBe("Production");
  expect(migrated.group(fromGroup.id)?.section).toBe("Video");
  for (const unfiled of [other, changed, mixed, denied, dm]) expect(migrated.group(unfiled.id)?.section).toBeUndefined();

  const restarted = new Store(selection);
  expect(restarted.group(room.id)?.section).toBe("Video");
  restarted.patchGroup(room.id, { section: undefined });
  expect(new Store(selection).group(room.id)?.section).toBeUndefined();
});
