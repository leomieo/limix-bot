// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LimixResponsibilityPanel } from "./LimixResponsibilityPanel";
import type { ResponsibilityView } from "../../shared/limix-responsibilities";

const mock = vi.hoisted(() => ({ view: null as ResponsibilityView | null, calls: [] as Array<{ path: string; method: string }>, dispatch: vi.fn() }));
vi.mock("@/state/store", () => ({
  useStore: () => ({ dispatch: mock.dispatch }),
  ApiError: class extends Error { status = 404 },
  api: async (path: string, init?: RequestInit) => { mock.calls.push({ path, method: init?.method ?? "GET" }); return mock.view; },
}));
vi.mock("@/lib/live-events", () => ({ listenLiveFrames: () => () => {} }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
beforeEach(() => {
  mock.calls.length = 0;
  mock.view = { records: [{ id: "record", botId: "main", goal: "Retire synthetic server", scope: "Read only", status: "active", revision: 2, createdAt: 1, updatedAt: 2, steps: [{ id: "1", label: "Copy verified", evidence: { by: "owner", note: "Manifest", at: 1 } }, { id: "2", label: "Valid login" }, { id: "3", label: "Retirement" }], routineId: "watch" }],
    routines: [{ id: "watch", name: "Check migration", enabled: true, scheduleType: "interval", nextRunAt: 100, lastRun: { id: "r1", status: "completed", at: 50 } }],
    suggestions: ["Check release changes"] };
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

it("renders partial evidence separately from successful automation and lets the owner review a dream suggestion without creating it", async () => {
  await act(async () => { root.render(createElement(LimixResponsibilityPanel, { botId: "main", threadId: "thread" })); });
  expect(document.body.textContent).toContain("Retire synthetic server");
  expect(document.body.textContent).toContain("A successful run is not verification of the goal");
  expect(document.body.textContent).toContain("Check release changes");
  expect(document.body.textContent).not.toContain("Owner verified");
  const review = [...document.querySelectorAll("button")].find(b => b.textContent === "Review");
  expect(review).toBeTruthy();
  await act(async () => { review!.click(); });
  expect(document.querySelector("form input")?.getAttribute("value")).toBe("Check release changes");
  expect(mock.calls.every(c => c.method === "GET")).toBe(true);
});
