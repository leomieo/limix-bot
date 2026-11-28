// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FactoryPluginPins } from "./FactoryPluginPins";
import { HurdleReview } from "./HurdleReview";
import { PluginApproval } from "./PluginExecutionConsent";
import type { PendingPlugin } from "../../shared/plugin-hub";

async function selectJson(host: HTMLElement, content: object) {
  const input = host.querySelector("input")!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File([JSON.stringify(content)], "draft.json")] });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

it("previews exact BotSpec pins and requires a click, with unavailable revisions blocked", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const pin = { id: "example", sha256: "a".repeat(64) };
  const label = { en: "Example", vi: "Ví dụ" };
  const installed = [{ ...pin, version: "1.0.0", name: label, description: label, requiresMcp: [], instructions: "", bots: {}, teams: [] }];
  const spec = { schema_version: "1.1", lifecycle: { status: "draft" }, plugins: [pin] };
  const apply = vi.fn().mockResolvedValue(true);
  try {
    await act(async () => root.render(createElement(FactoryPluginPins, { bot: { id: "alpha", name: "Alpha" }, installed, apply, busy: false })));
    await selectJson(host, { ...spec, plugins: [{ ...pin, sha256: "b".repeat(64) }] });
    expect(host.querySelector("button")?.disabled).toBe(true);
    await selectJson(host, spec);
    expect(host.textContent).toContain(pin.sha256);
    expect(apply).not.toHaveBeenCalled();
    await act(async () => host.querySelector("button")!.click());
    expect(apply).toHaveBeenCalledWith([pin]);
  } finally { await act(async () => root.unmount()); }
});
it("sends only the projected Hurdle run summary", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const attach = vi.fn().mockResolvedValue(true);
  const summary = { schemaVersion: 2, state: "complete", id: "run_00000000-0000-4000-8000-000000000001", verdict: "pass", snapshotFingerprint: "sha256:" + "0".repeat(64) };
  try {
    await act(async () => root.render(createElement(HurdleReview, { pending: {} as PendingPlugin, attach, busy: false })));
    await selectJson(host, { ...summary, transcript: "private", snapshot: { label: "private" } });
    expect(attach).toHaveBeenCalledWith(summary);
  } finally { await act(async () => root.unmount()); }
});
it("approving a remote skill leaves host execution off until its separate checkbox is selected", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const approve = vi.fn().mockResolvedValue(true);
  const pending = { sha256: "b".repeat(64), manifest: { source: { server: "research", uri: "skill://research", revision: "rev1" } } } as PendingPlugin;
  try {
    await act(async () => root.render(createElement(PluginApproval, { pending, approve, busy: false })));
    expect(host.textContent).toContain(pending.sha256);
    expect(host.textContent).toContain("skill://research");
    expect(host.querySelector("input")!.checked).toBe(false);
    await act(async () => host.querySelector("button")!.click());
    expect(approve).toHaveBeenLastCalledWith(false);
    await act(async () => host.querySelector("input")!.click());
    await act(async () => host.querySelector("button")!.click());
    expect(approve).toHaveBeenLastCalledWith(true);
  } finally { await act(async () => root.unmount()); }
});
