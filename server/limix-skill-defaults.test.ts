import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { loadBundledSkills } from "./skill-library.ts";
import { handleLimixSkillStore, limixBundledFor, limixBundledSwitch, LIMIX_CORE_SKILLS, type StoreBots } from "./limix-skill-store.ts";

const nativeIds = ["create-verification-skill", "data-dashboards", "phone-connection", "phone-harness", "social-posts"];
const ids = (bot: string, helper = false) => limixBundledFor(bot, loadBundledSkills(), helper).map(s => s.manifest.id).sort();

it("starts ordinary and main bots only with the existing native OpenMausBot skills", () => {
  const bot = randomUUID();
  expect([...LIMIX_CORE_SKILLS].sort()).toEqual(nativeIds);
  expect(ids(bot)).toEqual(nativeIds);
  expect(ids(bot, true)).toEqual(nativeIds);
});

it("does not advertise old Limix bundles for a new bot", () => {
  const bot = randomUUID();
  const bots = { bot: () => ({ id: bot, defaultBot: true }), patchBot: () => {} } as unknown as StoreBots;
  const result = handleLimixSkillStore(bots, "GET", `/api/limix/skill-store/${bot}`, undefined);
  expect(result?.status).toBe(200);
  const rows = (result?.body as {skills: {kind:string; name:string}[]}).skills;
  expect(rows.filter(s => s.kind === "bundled").map(s => s.name).sort()).toEqual(nativeIds);
  expect(rows.some(s => s.name === "limix-bot-factory" && s.kind === "bundled")).toBe(false);
});

it("preserves deliberate legacy picks for that bot only and lets them be removed", () => {
  const bot = randomUUID(), other = randomUUID();
  expect(limixBundledSwitch(bot, "superpowers", true)?.status).toBe(200);
  expect(ids(bot)).toEqual([...nativeIds, "superpowers"].sort());
  expect(ids(other)).toEqual(nativeIds);
  expect(limixBundledSwitch(bot, "superpowers", false)?.status).toBe(200);
  expect(ids(bot)).toEqual(nativeIds);
});
