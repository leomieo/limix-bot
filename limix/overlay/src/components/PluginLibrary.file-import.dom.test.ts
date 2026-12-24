// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import manifest from "../../examples/hybrid-plugin/rea-video.json";
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store", () => ({ api, useStore: () => ({ state: { pluginsOpen: false }, dispatch: vi.fn() }) }));
vi.mock("@/lib/i18n", () => ({ activeLocale: () => "vi", t: () => "Đóng" }));
import { PluginLibrary } from "./PluginLibrary";

it("imports a JSON file directly from the catalog into review without installing, and rejects bad files", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const model = { catalog: [], installed: [], pending: [], history: [], teams: [], bots: [] };
  api.mockReset();
  api.mockResolvedValue(model);
  try {
    await act(async () => root.render(createElement(PluginLibrary)));
    const button = [...host.querySelectorAll("button")].find(b => b.textContent?.includes("Nhập plugin từ file"))!;
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(button).toBeDefined();
    expect(button.disabled).toBe(false);
    expect(input.accept).toContain(".json");
    const picker = vi.spyOn(input, "click").mockImplementation(() => {});
    await act(async () => button.click());
    expect(picker).toHaveBeenCalledTimes(1);
    const selectFile = async (file: File) => {
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    };
    await selectFile(new File(["not-json"], "invalid.json"));
    expect(host.querySelector('[role=alert]')?.textContent).toContain("JSON không hợp lệ");
    await selectFile(new File(["[]"], "array.json"));
    expect(host.querySelector('[role=alert]')?.textContent).toContain("manifest plugin JSON");
    await selectFile(new File(["x".repeat(1024 * 1024 + 1)], "large.json"));
    expect(host.querySelector('[role=alert]')?.textContent).toContain("1 MiB");
    expect(api.mock.calls.filter(([, opts]) => opts?.method === "POST")).toHaveLength(0);
    const pending = { ...manifest, manifest, warnings: [], sha256: "a".repeat(64), requiresMcp: manifest.components.mcpServers };
    api.mockResolvedValue({ ...model, pending: [pending] });
    await selectFile(new File(["\uFEFF" + JSON.stringify(manifest)], "rea-video.json", { type: "application/json" }));
    expect(api.mock.calls.filter(([, opts]) => opts?.method === "POST").map(([url, opts]) => [url, JSON.parse(opts.body)])).toEqual([
      ["/api/limix/plugins", { action: "import", manifest }],
    ]);
    expect(host.querySelector('button[aria-pressed=true]')?.textContent).toContain("Kiểm duyệt");
    expect(host.textContent).toContain("REA Video");
    expect(host.querySelector('[role=alert]')).toBeNull();
  } finally { await act(async () => root.unmount()); }
});
