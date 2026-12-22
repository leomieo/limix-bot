// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CloudUpdatesRow } from "./CloudUpdatesRow";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store", () => ({ api: fixture.api }));
vi.mock("@/lib/app-links", () => ({ appVersion: () => "0.3.183" }));

it("shows release notes while prefetching and sends install only after the explicit click", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const current = { current: "0.3.183", hostReady: true };
  const download = { ...current, phase: "downloading", latest: "0.3.184", notes: "New Cloud update controls" };
  const get = () => fixture.api.mock.calls.filter(c => !c[1]?.method);
  const posts = () => fixture.api.mock.calls.filter(c => c[1]?.method === "POST").map(c => JSON.parse(c[1].body));
  fixture.api.mockResolvedValueOnce({ ...download, phase: "available" })
    .mockResolvedValueOnce(download)
    .mockResolvedValueOnce({ ...download, phase: "ready" })
    .mockResolvedValueOnce({ ...download, phase: "queued" })
    .mockResolvedValueOnce({ current: "0.3.184", hostReady: true, phase: "idle" });
  try {
    await act(async () => root.render(createElement(CloudUpdatesRow)));
    expect(get()).toHaveLength(1);
    expect(posts()).toEqual([]);
    expect(host.textContent).toContain("A new version is available");
    expect(host.querySelector("button")?.textContent).toBe("Check for updates");
    await act(async () => host.querySelector("button")!.click());
    expect(posts()).toEqual([{ action: "check" }]);
    expect(host.textContent).toContain("Version 0.3.184");
    expect(host.textContent).toContain("New Cloud update controls");
    expect(host.querySelector("button")?.disabled).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(get().at(-1)?.[1]).toMatchObject({ background: true });
    expect(host.querySelector("button")?.textContent).toBe("Install update");
    expect(posts()).toEqual([{ action: "check" }]);
    await act(async () => host.querySelector("button")!.click());
    expect(posts()).toEqual([{ action: "check" }, { action: "install", version: "0.3.184" }]);
    expect(host.textContent).toContain("Waiting for this Cloud to be idle");
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(host.textContent).toContain("Version 0.3.184 is running");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("re-enables checking after a stalled download and never sends an install automatically", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  fixture.api.mockReset();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const current = { current: "0.3.183", hostReady: true };
  fixture.api.mockResolvedValueOnce({ ...current, phase: "available" })
    .mockResolvedValueOnce({ ...current, phase: "downloading", latest: "0.3.191" })
    .mockResolvedValueOnce({ ...current, phase: "error", latest: "0.3.191" })
    .mockResolvedValueOnce({ ...current, phase: "checking" });
  try {
    await act(async () => root.render(createElement(CloudUpdatesRow)));
    await act(async () => host.querySelector("button")!.click());
    expect(host.querySelector("[role=status]")?.textContent).toContain("Downloading");
    expect(host.querySelector("button")?.disabled).toBe(true);
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(host.querySelector("button")?.disabled).toBe(false);
    expect(host.querySelector("button")?.textContent).toBe("Check for updates");
    await act(async () => host.querySelector("button")!.click());
    const posts = fixture.api.mock.calls.filter(c => c[1]?.method === "POST").map(c => JSON.parse(c[1].body));
    expect(posts).toEqual([{ action: "check" }, { action: "check" }]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it("renders measured backup progress even while the app status request fails", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  fixture.api.mockReset();
  const ticket="12345678-1234-4123-8123-123456789abc";
  const readProgress=vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({phase:"preparing",percent:null})))
    .mockResolvedValueOnce(new Response(JSON.stringify({phase:"backing-up",percent:37})))
    .mockResolvedValueOnce(new Response(JSON.stringify({phase:"complete",percent:100})));
  vi.stubGlobal("fetch",readProgress);
  const host=document.createElement("div");
  document.body.append(host);
  const root=createRoot(host);
  const current={current:"0.3.183",hostReady:true,latest:"0.3.184"};
  fixture.api.mockResolvedValueOnce({...current,phase:"ready"})
    .mockResolvedValueOnce({...current,phase:"queued",backupTicket:ticket})
    .mockRejectedValueOnce(new Error("Cloud is stopped"));
  try {
    await act(async()=>root.render(createElement(CloudUpdatesRow)));
    await act(async()=>host.querySelector("button")!.click());
    expect(host.querySelector("[role=status]")?.textContent).toContain("Measuring");
    expect(readProgress).toHaveBeenCalledWith("/api/updates/managed/backup",
      expect.objectContaining({cache:"no-store",headers:{"x-limix-update-ticket":ticket}}));
    await act(async()=>vi.advanceTimersByTimeAsync(3000));
    expect(host.querySelector("[role=status]")?.textContent).toContain("37%");
    await act(async()=>vi.advanceTimersByTimeAsync(3000));
    expect(host.querySelector("[role=status]")?.textContent).toContain("100%");
    expect(host.querySelector("[role=status]")?.textContent).toContain("Starting");
  } finally {
    await act(async()=>root.unmount());
    host.remove();vi.useRealTimers();vi.unstubAllGlobals();
  }
});
