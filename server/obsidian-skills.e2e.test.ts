import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { launchVerificationServer } from "../scripts/control-omb.ts";
import { hostTimeout } from "./testing/host-timeout.ts";

const requests: Record<string, string> = {
  "obsidian-markdown": "Soạn ghi chú Obsidian cho cuộc họp.",
  "obsidian-bases": "Lập bảng Obsidian theo trạng thái.",
  "json-canvas": "Tạo sơ đồ Obsidian gồm ba thẻ.",
  "obsidian-cli": "Tìm trong vault bằng Obsidian CLI.",
  "obsidian-headless": "Kiểm tra cách đồng bộ vault trên Cloud.",
  defuddle: "Chuyển bài viết sang Markdown.",
  knap: "Tạo ghi chú hàng loạt từ mẫu.",
};

type Bot = { id: string; threadId: string; busy?: boolean };
type Catalog = { skills: Array<{ name: string; description: string; added: boolean; core: boolean }> };

it("delivers the assigned Obsidian skill and its local references to the bot that asked for it", async () => {
  const fixture = await launchVerificationServer({});
  const api = async <T>(path: string, body?: object): Promise<T> => {
    const response = await fetch(fixture.info.url + path, body ? {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    } : {});
    expect(response.ok, path).toBe(true);
    return await response.json() as T;
  };
  try {
    const bot = (await api<{ bot: Bot }>("/api/bots", { name: "Vault editor" })).bot;
    const other = (await api<{ bot: Bot }>("/api/bots", { name: "Reviewer" })).bot;
    const store = "/api/limix/skill-store/";
    for (const [id, text] of Object.entries(requests)) {
      const { skills } = await api<Catalog>(store + bot.id, { name: id, kind: "bundled", add: true });
      expect(skills).toContainEqual(expect.objectContaining({ name: id, added: true, core: false }));
      await api(`/api/bots/${bot.id}/messages`, { text, threadId: bot.threadId });
      await expect.poll(() => {
        try {
          const dump = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8"));
          return String(dump.systemPrompt).match(new RegExp(`<openmaus-skill id="${id}"[^>]*>[\\s\\S]*?</openmaus-skill>`))?.[0] ?? "";
        } catch { return ""; }
      }, { timeout: hostTimeout(30_000) }).toContain("Hướng dẫn tiếng Việt");
      const prompt = JSON.parse(readFileSync(fixture.fixtureDumpPath, "utf8")).systemPrompt as string;
      const root = prompt.match(new RegExp(`<openmaus-skill id="${id}"[^>]* root=(".*?")>`))?.[1];
      expect(root).toBeTruthy();
      const directory = JSON.parse(root!) as string;
      const instructions = readFileSync(join(directory, "SKILL.md"), "utf8");
      for (const link of instructions.matchAll(/\]\((references\/[\w./-]+)\)/g)) {
        expect(readFileSync(join(directory, link[1]!), "utf8").trim().length).toBeGreaterThan(0);
      }
      await expect.poll(async () => (await api<{ bots: Bot[] }>("/api/bots?messages=0")).bots.find(b => b.id === bot.id)?.busy,
        { timeout: hostTimeout(30_000) }).toBeFalsy();
    }
    const { skills } = await api<Catalog>(store + other.id);
    for (const name of Object.keys(requests)) {
      const item = skills.find(row => row.name === name);
      expect(item).toMatchObject({ name, added: false });
      expect((name + " " + item?.description).toLowerCase()).toContain("obsidian");
    }
  } finally { await fixture.close(); }
}, hostTimeout(240_000));
