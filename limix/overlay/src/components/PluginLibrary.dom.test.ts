// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const { api, dispatch } = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/state/store", () => ({ api, useStore: () => ({ state: { pluginsOpen: false }, dispatch }) }));
vi.mock("@/lib/i18n", () => ({ activeLocale: () => "vi", t: () => "Đóng" }));
import { BotPlugins } from "./BotPlugins";
import type { Bot } from "@/state/store";
import { PluginLibrary, SidebarPluginButton } from "./PluginLibrary";

it("shows permissions before download and writes scope changes for the chosen team", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const name = { vi: "Gói thử", en: "Sample" };
  const row = { id: "sample", sha256: "abc", name, description: name, requiresMcp: ["github"], version: "1.0.0" };
  const model = { catalog: [row], installed: [], teams: ["Support"], bots: [{ id: "scout", name: "Scout", section: "Support" }] };
  api.mockResolvedValue(model);
  const button = (label: string) => [...host.querySelectorAll("button")].find(b => b.textContent?.includes(label))!;
  try {
    await act(async () => root.render(createElement(SidebarPluginButton)));
    await act(async () => button("Plugin").click());
    expect(dispatch).toHaveBeenLastCalledWith({ type: "togglePlugins", open: true, surface: "library" });
    await act(async () => root.render(createElement(PluginLibrary)));
    expect(host.querySelector('a[href*="limix-plugin-hub"]')).toBeNull();
    const sectionNames = [...host.querySelectorAll("nav button")].map(button => button.textContent);
    expect(sectionNames).toEqual(["Danh sách", "Kiểm duyệt", "Khám phá MCP"]);
    expect(button("Plugin Studio")).toBeUndefined();
    expect(button("CLI-Anything")).toBeUndefined();
    expect(button("Thêm plugin")).toBeUndefined();
    expect(button("Nhập plugin từ file")).toBeDefined();
    expect(button("Đồng bộ kho")).toBeDefined();
    expect(host.textContent).toContain("Kết nối MCP cần có · github");
    expect(host.querySelector("[data-plugin-icon=github] img")?.getAttribute("src")).toContain("domain=github.com");
    api.mockResolvedValue({ ...model, installed: [{ ...row, instructions: "Workflow", teams: [], bots: {} }] });
    await act(async () => button("Tải về").click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({ action: "install", id: row.id, sha256: row.sha256 });
    const select = async (field: HTMLSelectElement, value: string) => {
      await act(async () => { field.value = value; field.dispatchEvent(new Event("change", { bubbles: true })); });
    };
    await select(host.querySelector<HTMLSelectElement>('select[aria-label="Phạm vi áp dụng"]')!, "team:Support");
    await select(host.querySelector<HTMLSelectElement>('select[aria-label="Gói thử v1.0.0"]')!, "true");
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({ action: "assign", target: "team", key: "Support", enabled: true });
    await select(host.querySelector<HTMLSelectElement>('select[aria-label="Phạm vi áp dụng"]')!, "bot:scout");
    await select(host.querySelector<HTMLSelectElement>('select[aria-label="Gói thử v1.0.0"]')!, "false");
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({ action: "assign", target: "bot", key: "scout", enabled: false });
  } finally { await act(async () => root.unmount()); }
});
it("lists installed versions for the selected bot and pins the exact revision", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const labels = { en: "Research", vi: "Nghiên cứu" };
  const plugin = { id: "research", version: "2.0.0", sha256: "a".repeat(64), name: labels, description: labels, requiresMcp: [], teams: [], bots: {}, instructions: "Research" };
  api.mockResolvedValue({ catalog: [], pending: [], installed: [plugin] });
  try {
    await act(async () => root.render(createElement(BotPlugins, { bot: { id: "scout" } as Bot })));
    const choice = host.querySelector<HTMLSelectElement>("select")!;
    expect(choice.getAttribute("aria-label")).toBe("Nghiên cứu v2.0.0");
    api.mockResolvedValue({ catalog: [], pending: [], installed: [{ ...plugin, bots: { scout: true } }] });
    await act(async () => {
      choice.value = "true";
      choice.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(JSON.parse(api.mock.lastCall![1].body)).toEqual({ action: "assign", target: "bot", key: "scout", id: "research", sha256: plugin.sha256, enabled: true });
    expect(host.textContent).toContain("Đang gắn");
  } finally { await act(async () => root.unmount()); }
});
