// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import type { WorkingFolder } from "../../shared/working-folders";
import { WorkingFolders } from "./WorkingFolders";

it("adds a folder from each connected drive and removes a saved folder", async () => {
  const routes = new Map([
    ["/api/working-folders", { sources: { local: true, cloud: false, googleDrive: true, cloudDrive: true } }],
    ["/api/working-folders?source=googleDrive&folder=", { path: "/google", directories: ["Projects"] }],
    ["/api/working-folders?source=googleDrive&folder=Projects", { path: "/google/Projects", directories: [] }],
    ["/api/working-folders?source=cloudDrive&folder=", { path: "/vm106", directories: [] }],
  ]);
  vi.stubGlobal("fetch", vi.fn(async (path: string) => Response.json(routes.get(path) ?? {}, { status: routes.has(path) ? 200 : 404 })));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const button = (label: string) => [...host.querySelectorAll("button")].find(item => item.textContent === label)!;
  const choose = (source: string) => act(async () => {
    const select = host.querySelector("select")!;
    select.value = source;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  function Editor() {
    const [folders, setFolders] = useState<WorkingFolder[]>([]);
    return createElement(WorkingFolders, { folders, onChange: setFolders, allowRemote: true });
  }
  try {
    await act(async () => root.render(createElement(Editor)));
    await act(async () => button("Choose a folder for the bot").click());
    expect([...host.querySelectorAll("option")].map(option => option.textContent)).toEqual([
      "Local computer", "Cloud machine", "Google Drive", "Mini LT VM106",
    ]);
    expect(host.querySelector("select")?.value).toBe("cloudDrive");
    await choose("googleDrive");
    await act(async () => button("Projects").click());
    await act(async () => button("Use this folder").click());
    await act(async () => button("Choose a folder for the bot").click());
    expect(host.querySelector("select")?.value).toBe("cloudDrive");
    await act(async () => button("Use this folder").click());
    expect([...host.querySelectorAll("li [title]")].map(item => item.textContent)).toEqual(["/google/Projects", "/vm106"]);
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Remove /google/Projects"]')!.click());
    expect([...host.querySelectorAll("li [title]")].map(item => item.textContent)).toEqual(["/vm106"]);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
