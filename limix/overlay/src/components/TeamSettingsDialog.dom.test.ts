// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bot } from "@/state/store";
import { TeamSettingsDialog } from "./TeamSettingsDialog";

const fixture = vi.hoisted(() => ({
  bots: [] as Bot[],
  persist: vi.fn(),
}));
vi.mock("@/state/store", async (original) => ({
  ...await original<typeof import("@/state/store")>(),
  useStore: () => ({ state: { bots: fixture.bots, instances: [] }, dispatch: vi.fn() }),
  persistBotUpdate: fixture.persist,
}));

it("reuses a working folder for one new bot without applying it to the team", async () => {
  fixture.bots = [
    { id: "new", name: "Echo", section: "Delivery" } as Bot,
    { id: "engineer", name: "Engineer", section: "Delivery", cwd: "/project" } as Bot,
    { id: "reviewer", name: "Reviewer", section: "Delivery", cwd: "/review" } as Bot,
  ];
  fixture.persist.mockResolvedValue({ ...fixture.bots[0], cwd: "/project" });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    sources: { local: true, cloud: false, googleDrive: false, cloudDrive: false },
  })));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const dialog = () => document.querySelector<HTMLElement>('[data-testid="team-settings-dialog"]')!;
  const button = (text: string) => [...dialog().querySelectorAll("button")].find(item => item.textContent?.startsWith(text))!;
  try {
    await act(async () => root.render(createElement(TeamSettingsDialog, { team: "Delivery", onClose: vi.fn() })));
    expect([...dialog().querySelectorAll("button")].filter(item => item.textContent === "Choose a folder for the bot")).toHaveLength(1);
    await act(async () => button("Echo").click());
    expect(button("Echo").getAttribute("aria-pressed")).toBe("true");
    for (let attempt = 0; attempt < 3; attempt++) {
      await act(async () => button("Choose a folder for the bot").click());
      expect([...dialog().querySelectorAll("button")].filter(item => item.textContent === "Close picker")).toHaveLength(1);
      await act(async () => button("Close picker").click());
    }
    expect([...dialog().querySelectorAll("button")].filter(item => item.textContent === "Choose a folder for the bot")).toHaveLength(1);
    const reuse = () => dialog().querySelector<HTMLSelectElement>("select")!;
    const select = async (value: string) => act(async () => {
      reuse().value = value;
      reuse().dispatchEvent(new Event("change", { bubbles: true }));
    });
    await select("/project");
    expect(dialog().querySelector("input")?.value).toBe("/project");
    await act(async () => button("All team members").click());
    expect(dialog().querySelector("input")?.value).toBe("");
    expect([...dialog().querySelectorAll("button")].filter(item => item.textContent === "Choose a folder for the bot")).toHaveLength(1);
    await act(async () => button("Echo").click());
    await select("/project");
    expect(dialog().querySelector('[data-testid="team-settings-rows"]')?.textContent).toContain("Echo");
    expect(dialog().querySelector('[data-testid="team-settings-rows"]')?.textContent).not.toContain("Reviewer");
    await act(async () => button("Apply to 1 bot").click());
    expect(fixture.persist.mock.calls.map(([id, patch]) => [id, patch])).toEqual([["new", { cwd: "/project" }]]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("adds an account drive to all selected bots without changing their command folders", async () => {
  fixture.bots = [
    { id: "one", name: "Echo", section: "Delivery", cwd: "D:\\" } as Bot,
    { id: "two", name: "Engineer", section: "Delivery", cwd: "D:\\" } as Bot,
  ];
  fixture.persist.mockClear();
  fixture.persist.mockImplementation(async (id, patch) => ({ ...fixture.bots.find(bot => bot.id === id), ...patch }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    sources: { local: true, cloud: false, googleDrive: false, cloudDrive: false },
  })));
  const remoteList = vi.fn(async (_source: string, folder: string) => ({
    path: "/mnt/cloud/" + folder, directories: folder ? [] : ["Projects"], truncated: false, account: "limix:fixture",
  }));
  vi.stubGlobal("ogb", { cloudAccount: { files: {
    driveSources: async () => ({ cloudDrive: true, googleDrive: true }),
    driveFolders: remoteList,
  } } });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('[data-testid="team-settings-dialog"] button')]
    .find(element => element.textContent?.trim() === label)!;
  try {
    await act(async () => root.render(createElement(TeamSettingsDialog, { team: "Delivery", onClose: vi.fn() })));
    await act(async () => button("Choose a folder for the bot").click());
    expect(remoteList).toHaveBeenCalledWith("cloudDrive", "", true);
    await act(async () => button("Projects").click());
    expect(remoteList).toHaveBeenCalledWith("cloudDrive", "Projects", true);
    await act(async () => button("Add to list").click());
    await act(async () => button("Apply to 2 bots").click());
    const workingFolders = [{ source: "cloudDrive", path: "Projects", account: "limix:fixture" }];
    expect(fixture.persist.mock.calls.map(([id, patch]) => [id, patch])).toEqual([
      ["one", { workingFolders }],
      ["two", { workingFolders }],
    ]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});


it("sets a plugin default for the group and an independent override for one member", async () => {
  fixture.bots = [
    { id: "one", name: "Echo", section: "Delivery" } as Bot,
    { id: "two", name: "Engineer", section: "Delivery" } as Bot,
    { id: "outside", name: "Outside", section: "Other" } as Bot,
  ];
  const plugin = { id: "sample", sha256: "a".repeat(64), version: "1.0.0", name: { en: "Sample", vi: "Sample" },
    description: { en: "Example", vi: "Example" }, requiresMcp: [], teams: [] as string[], bots: {} as Record<string, boolean>, instructions: "Example" };
  const posts: unknown[] = [];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async (_url, init) => {
    if (init?.method === "POST" && init.body) {
      const data = JSON.parse(String(init.body));
      posts.push(data);
      if (data.target === "team") plugin.teams = data.enabled ? [data.key] : [];
      else if (data.enabled === null) delete plugin.bots[data.key];
      else plugin.bots[data.key] = data.enabled;
    }
    return Response.json({ sources: { local: true }, installed: [plugin], catalog: [], pending: [] });
  }));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const dialog = () => document.querySelector<HTMLElement>('[data-testid="team-settings-dialog"]')!;
  const set = async (field: HTMLSelectElement, value: string) => act(async () => {
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const scope = () => dialog().querySelector<HTMLSelectElement>("select")!;
  const click = async (label: string) => act(async () => {
    const button = [...dialog().querySelectorAll("button")].find(item => item.getAttribute("aria-label") === label || item.textContent?.trim() === label);
    expect(button, label).toBeDefined();
    button!.click();
  });
  const attached = () => dialog().querySelectorAll("[data-plugin-attached]").length;
  try {
    await act(async () => root.render(createElement(TeamSettingsDialog, { team: "Delivery", onClose: vi.fn() })));
    await click("Plugin");
    expect([...scope().options].map(option => option.value)).toEqual(["", "one", "two"]);
    expect(attached()).toBe(0);
    await click("Attach plugin");
    await click("Attach Sample v1.0.0");
    expect(posts.at(-1)).toMatchObject({ action: "assign", target: "team", key: "Delivery", id: "sample", enabled: true });
    expect(attached()).toBe(1);
    await set(scope(), "one");
    expect(dialog().textContent).toContain("Inherited from group");
    await click("Disable Sample v1.0.0");
    expect(posts.at(-1)).toMatchObject({ action: "assign", target: "bot", key: "one", enabled: false });
    expect(attached()).toBe(0);
    await set(scope(), "two");
    expect(dialog().textContent).toContain("Inherited from group");
    expect(attached()).toBe(1);
    await set(scope(), "one");
    expect(attached()).toBe(0);
    await click("Attach plugin");
    expect(dialog().textContent).toContain("Disabled for this bot");
    await click("Inherit from group");
    expect(posts.at(-1)).toMatchObject({ target: "bot", key: "one", enabled: null });
    expect(attached()).toBe(1);
    expect(dialog().textContent).toContain("Inherited from group");
    expect(plugin.teams).toEqual(["Delivery"]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
