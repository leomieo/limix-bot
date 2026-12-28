// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useRevealOriginalMenu } from "./RevealOriginalMenu";
import { ChatMarkdown } from "./ChatMarkdown";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  document.body.innerHTML = "";
  delete (window as { ogb?: unknown }).ogb;
});

const ORIGINAL = "/home/me/Reports/q3.pdf";

function Attachment() {
  const reveal = useRevealOriginalMenu();
  return createElement("div", null, createElement("button", { type: "button", id: "attachment", ...reveal.targetProps(ORIGINAL) }, "q3.pdf"), reveal.menu);
}

async function mount(element: ReturnType<typeof createElement>) {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(element));
  return root;
}

const openMenu = (target: Element) => act(async () => {
  target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
});
const menuButton = () => document.querySelector<HTMLButtonElement>("[role=group] button");

it("gives focus back to the attachment when Escape closes the menu", async () => {
  (window as { ogb?: unknown }).ogb = { platform: "linux", revealInFolder: vi.fn(async () => "shown") };
  const root = await mount(createElement(Attachment));
  const attachment = document.getElementById("attachment")!;
  attachment.focus();
  await openMenu(attachment);
  expect(document.activeElement).toBe(menuButton());
  await act(async () => { menuButton()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
  expect(menuButton()).toBeNull();
  expect(document.activeElement).toBe(attachment);
  act(() => root.unmount());
});

it("gives focus back to the attachment after the original was shown", async () => {
  const revealInFolder = vi.fn(async () => "shown");
  (window as { ogb?: unknown }).ogb = { platform: "linux", revealInFolder };
  const root = await mount(createElement(Attachment));
  const attachment = document.getElementById("attachment")!;
  attachment.focus();
  await openMenu(attachment);
  await act(async () => { menuButton()!.click(); });
  expect(revealInFolder).toHaveBeenCalledWith(ORIGINAL);
  expect(menuButton()).toBeNull();
  expect(document.activeElement).toBe(attachment);
  act(() => root.unmount());
});

it("offers the original on a file the reply links inline instead of showing it in the gallery", async () => {
  const revealInFolder = vi.fn(async () => "shown");
  (window as { ogb?: unknown }).ogb = { platform: "linux", revealInFolder };
  const copy = "/data/bot/files/q3.pdf";
  const root = await mount(createElement(ChatMarkdown, {
    text: "Here it is: [q3.pdf](/home/me/Reports/q3.pdf)",
    message: { threadId: "t1", messageId: "m1" },
    delivered: { "q3.pdf": copy },
    originals: { [copy]: ORIGINAL },
  }));
  const link = [...document.querySelectorAll("span[dir=ltr]")].at(-1)!;
  await openMenu(link);
  expect(menuButton()?.textContent).toBe("Show in folder");
  await act(async () => { menuButton()!.click(); });
  expect(revealInFolder).toHaveBeenCalledWith(ORIGINAL);
  act(() => root.unmount());
});


const fileMenu = () => document.querySelector<HTMLElement>('[aria-label="File actions"]');
const buttonFor = (label: string) => [...fileMenu()!.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === label)!;
const fileLink = () => [...document.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("Run demo"))!;
const DEMO_LINK = "[Run demo](file:///F:/Demo%20Project/demo.exe)";

it("right-clicks a plain Windows executable link without ever launching it; copies the exact path", async () => {
  const revealInFolder = vi.fn(async () => "shown");
  const clipboard = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  (window as { ogb?: unknown }).ogb = { platform: "win32", revealInFolder };
  const root = await mount(createElement(ChatMarkdown, { text: DEMO_LINK, message: { threadId: "t1", messageId: "m1" } }));
  try {
    await openMenu(fileLink());
    expect(fileMenu()).not.toBeNull();
    expect(revealInFolder).not.toHaveBeenCalled();
    expect(buttonFor("Show in folder")).toBeDefined();
    expect(buttonFor("Save a copy")).toBeDefined();
    expect(fileMenu()!.textContent).not.toContain("Open file");
    await act(async () => buttonFor("Copy path").click());
    expect(clipboard).toHaveBeenCalledWith("F:/Demo Project/demo.exe");
    expect(fileMenu()).toBeNull();
    await openMenu(fileLink());
    await act(async () => buttonFor("Show in folder").click());
    expect(revealInFolder).toHaveBeenCalledWith("F:/Demo Project/demo.exe");
  } finally { act(() => root.unmount()); clipboard.mockRestore(); }
});

it("uses the original authorized file-save route from the context menu and does not reveal a remote path", async () => {
  const revealInFolder = vi.fn(async () => "shown");
  const fetch = vi.fn(async () => Response.json({ error: "forbidden" }, { status: 403 }));
  vi.stubGlobal("fetch", fetch);
  (window as { ogb?: unknown }).ogb = { platform: "win32", remoteClient: { active: true }, revealInFolder };
  const root = await mount(createElement(ChatMarkdown, { text: DEMO_LINK, message: { threadId: "t1", messageId: "m1" } }));
  try {
    await openMenu(fileLink());
    expect(fileMenu()!.textContent).not.toContain("Show in folder");
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => buttonFor("Save a copy").click());
    expect(fetch).toHaveBeenCalledWith("/api/threads/t1/messages/m1/file", expect.objectContaining({ method: "POST", body: JSON.stringify({ path: "F:/Demo Project/demo.exe", listFolder: true }) }));
    expect(revealInFolder).not.toHaveBeenCalled();
  } finally { act(() => root.unmount()); vi.unstubAllGlobals(); }
});

it("keeps missing-message legacy references inert", async () => {
  const root = await mount(createElement(ChatMarkdown, { text: DEMO_LINK }));
  try {
    const label = [...document.querySelectorAll("span")].find(x => x.textContent === "Run demo")!;
    await openMenu(label);
    expect(fileMenu()).toBeNull();
  } finally { act(() => root.unmount()); }
});


it("passes the original focused link to preview, not the removed menu button", async () => {
  const preview = vi.fn();
  function PreviewLink() {
    const menu = useRevealOriginalMenu({ path: ORIGINAL, save: vi.fn(), preview });
    return createElement("div", { onContextMenu: menu.targetProps(ORIGINAL).onContextMenu }, createElement("button", { id: "preview-link" }, "Preview report"), menu.menu);
  }
  const root = await mount(createElement(PreviewLink));
  try {
    const link = document.getElementById("preview-link")!;
    await openMenu(link);
    await act(async () => buttonFor("Preview file").click());
    expect(preview).toHaveBeenCalledWith({ currentTarget: link });
    expect(document.activeElement).toBe(link);
    expect(fileMenu()).toBeNull();
  } finally { act(() => root.unmount()); }
});


it.each([
  ["[Run demo](<F:\\Demo Project\\Portable Output>)", "F:\\Demo Project\\Portable Output"],
  ["[Run demo](F:/Demo%20Project/Portable%20Output)", "F:/Demo Project/Portable Output"],
  ["[Run demo](F:/Demo%20Project/B%E1%BA%A3n%20m%E1%BB%9Bi)", "F:/Demo Project/Bản mới"],
  ["[Run demo](file:///F:/Demo%20Project/literal%2520name)", "F:/Demo Project/literal%20name"],
  ["[Run demo](F:/Demo%20Project/literal%2520name)", "F:/Demo Project/literal%20name"],
])("uses the decoded native path once for %s, not the transport URL", async (markdown, nativePath) => {
  const revealInFolder = vi.fn(async () => "shown");
  const clipboard = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  (window as { ogb?: unknown }).ogb = { platform: "win32", revealInFolder };
  const root = await mount(createElement(ChatMarkdown, { text: markdown, message: { threadId: "t1", messageId: "m1" } }));
  try {
    await openMenu(fileLink());
    expect(buttonFor("Show in folder").title).toBe(nativePath);
    await act(async () => buttonFor("Copy path").click());
    expect(clipboard).toHaveBeenCalledWith(nativePath);
    await openMenu(fileLink());
    await act(async () => buttonFor("Show in folder").click());
    expect(revealInFolder).toHaveBeenCalledWith(nativePath);
  } finally { act(() => root.unmount()); clipboard.mockRestore(); }
});

it("opens a linked directory itself through the safe folder bridge rather than selecting it in the parent", async () => {
  const openFolder = vi.fn(async () => "opened");
  const revealInFolder = vi.fn(async () => "shown");
  (window as { ogb?: unknown }).ogb = { platform: "win32", openFolder, revealInFolder };
  const root = await mount(createElement(ChatMarkdown, { text: "[Run demo](F:/Demo%20Project/Portable%20Output)", message: { threadId: "t1", messageId: "m1" } }));
  try {
    await openMenu(fileLink());
    await act(async () => buttonFor("Show in folder").click());
    expect(openFolder).toHaveBeenCalledWith("F:/Demo Project/Portable Output");
    expect(revealInFolder).not.toHaveBeenCalled();
    expect(fileMenu()).toBeNull();
  } finally { act(() => root.unmount()); }
});

it("falls back to file reveal when the safe folder bridge says not-folder", async () => {
  const openFolder = vi.fn(async () => "not-folder");
  const revealInFolder = vi.fn(async () => "shown");
  (window as { ogb?: unknown }).ogb = { platform: "win32", openFolder, revealInFolder };
  const root = await mount(createElement(ChatMarkdown, { text: "[Run demo](F:/Demo%20Project/file.exe)", message: { threadId: "t1", messageId: "m1" } }));
  try {
    await openMenu(fileLink());
    await act(async () => buttonFor("Show in folder").click());
    expect(openFolder).toHaveBeenCalledWith("F:/Demo Project/file.exe");
    expect(revealInFolder).toHaveBeenCalledWith("F:/Demo Project/file.exe");
    expect(fileMenu()).toBeNull();
  } finally { act(() => root.unmount()); }
});

it("handles a Windows directory written in backticks, as in a bot's reply", async () => {
  const nativePath = "F:\\Demo Project\\Demo 1.4.4 Portable";
  const openFolder = vi.fn(async () => "opened");
  const revealInFolder = vi.fn(async () => "shown");
  (window as { ogb?: unknown }).ogb = { platform: "win32", openFolder, revealInFolder };
  const root = await mount(createElement(ChatMarkdown, { text: "`" + nativePath + "`", message: { threadId: "t1", messageId: "m1" } }));
  try {
    const code = [...document.querySelectorAll("code")].find(x => x.textContent === nativePath)!;
    expect(code).toBeDefined();
    await openMenu(code);
    expect(buttonFor("Show in folder").title).toBe(nativePath);
    await act(async () => buttonFor("Show in folder").click());
    expect(openFolder).toHaveBeenCalledWith(nativePath);
    expect(revealInFolder).not.toHaveBeenCalled();
  } finally { act(() => root.unmount()); }
});

it("does not decode a trusted attached original's literal percent escape", async () => {
  const original = "F:/Demo Project/literal%20report.pdf";
  const copy = "/data/bot/files/report.pdf";
  const revealInFolder = vi.fn(async () => "shown");
  (window as { ogb?: unknown }).ogb = { platform: "win32", revealInFolder };
  const root = await mount(createElement(ChatMarkdown, { text: "[Run demo](F:/Demo%20Project/report.pdf)", message: { threadId: "t1", messageId: "m1" }, delivered: { "report.pdf": copy }, originals: { [copy]: original } }));
  try {
    await openMenu(fileLink());
    expect(buttonFor("Show in folder").title).toBe(original);
    await act(async () => buttonFor("Show in folder").click());
    expect(revealInFolder).toHaveBeenCalledWith(original);
  } finally { act(() => root.unmount()); }
});
