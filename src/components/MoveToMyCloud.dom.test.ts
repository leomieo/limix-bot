// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { activeLocale, loadLocale, setLocale } from "@/lib/i18n";
import { CloudAgentSettings } from "./CloudAgentTransfer";

const fixture = vi.hoisted(() => ({ bots: [] as Array<{ id: string; name: string }> }));
import { BotMoveLine, MoveChooser, MovedToMyCloudRow, ReturnMovedBots, useMoveToMyCloud } from "./MoveToMyCloud";

let container: HTMLDivElement, root: Root;
const page = { botChoices: vi.fn(async () => ({ bots: fixture.bots })), moveBots: vi.fn(async () => ({ available: true, moving: [] })), moveEverything: vi.fn(async () => ({ available: true, moving: [] })), botMoveState: vi.fn(async () => ({ available: true, moving: ["moving-one"] })),
  openMyCloud: vi.fn(async () => {}), botMoveRetry: vi.fn(async () => null), dismiss: vi.fn(async () => ({})) };
const onClose = vi.fn();
const named = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `b${i}`, name: i % 2 ? `Sales ${i}` : `Ops ${i}` }));
const q = (selector: string) => document.body.querySelector<HTMLElement>(selector);
const all = (selector: string) => [...document.body.querySelectorAll<HTMLElement>(selector)];
const click = async (element: HTMLElement | null) => { expect(element).toBeTruthy(); await act(async () => element!.click()); };
const render = async (bots: Array<{ id: string; name: string }>) => { fixture.bots = bots; await act(async () => root.render(createElement(MoveChooser, { onClose }))); await act(async () => {}); };
it("renders all three move levels in Vietnamese after the language pack loads", async () => {
  const previous = activeLocale();
  try {
    await loadLocale("vi");
    await render(named(1));
    expect(all("[data-move-level]").map(button => button.textContent)).toEqual([
      "Chỉ botBộ nhớ, kỹ năng riêng, chỉ dẫn và cài đặt của bot. Nhanh nhất.",
      "Bot và đoạn chat văn bảnNhư trên, kèm toàn bộ nội dung trò chuyện, không kèm tệp đính kèm.",
      "Đầy đủBot, đoạn chat, tệp đính kèm và thư mục làm việc của bot. Tối đa 10 GB.",
    ]);
  } finally {
    setLocale(previous);
  }
});

async function type(value: string) {
  const field = q("[data-move-search]") as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("confirms all 13 recorded bots together", async () => {
  const copied = named(13).map(bot => bot.id);
  const botBringBack = vi.fn(async () => ({}));
  window.ogb = { cloudSendPage: { ...page, botBringBack, botMoveState: async () => ({ available: true, moving: [], copied }) } } as never;
  await act(async () => root.render(createElement(ReturnMovedBots)));
  await click(all("button").find(button => button.textContent?.includes("13 bots")) ?? null);
  expect(botBringBack).not.toHaveBeenCalled();
  await click(all("button").find(button => button.textContent === "Bring back") ?? null);
  expect(botBringBack).toHaveBeenCalledExactlyOnceWith(copied);
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.ogb = { cloudSendPage: page } as never;
  for (const fn of [page.moveBots, page.moveEverything, onClose]) fn.mockClear();
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); delete (window as { ogb?: unknown }).ogb; });

it("Move everything is one press, and closes the dialog", async () => {
  await render(named(4));
  await click(q("[data-move-everything]"));
  expect(page.moveEverything).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

function enableAgentTransfer() {
  const transfer = {
    ...page,
    moveBots: vi.fn(async (_ids: string[], _level: string, _withCodex?: boolean) => ({ available: true, moving: [], cancelled: false })),
    moveEverything: vi.fn(async (_withCodex?: boolean) => ({ available: true, moving: [], cancelled: false })),
    importCloudCodexSession: vi.fn(async (): Promise<"imported" | "exists" | "cancelled"> => "imported"),
    openCloudAgentSettings: vi.fn(async () => {}),
  };
  window.ogb = { cloudSendPage: transfer } as never;
  return transfer;
}

it("offers a Codex session only on a capable desktop and only with consent at submission", async () => {
  await render(named(2));
  expect(q("[data-move-codex]")).toBeNull();
  const transfer = enableAgentTransfer();
  await render(named(2));
  const option = q("[data-move-codex]") as HTMLInputElement;
  expect(option.checked).toBe(false);
  await click(option);
  expect(transfer.importCloudCodexSession).not.toHaveBeenCalled();
  expect(q("[data-move-chooser]")!.textContent).toContain("auth.json");
  transfer.moveEverything.mockResolvedValueOnce({ available: true, moving: [], cancelled: true });
  await click(q("[data-move-everything]"));
  expect(transfer.moveEverything).toHaveBeenCalledWith(true);
  expect(onClose).not.toHaveBeenCalled();
  expect(q('[role="alert"]')!.textContent).toContain("cancelled");
  await click(q('[data-move-bot="b1"]'));
  await click(q("[data-move-chosen]"));
  expect(transfer.moveBots).toHaveBeenCalledWith(["b1"], "bot", true);
  expect(onClose).toHaveBeenCalledOnce();
});

it("keeps the single-bot confirmation on import refusal and can retry the move without the session", async () => {
  const transfer = enableAgentTransfer();
  await menu({ id: "ada", name: "Ada" });
  await click(q("[data-item]"));
  const option = q("[data-move-codex]") as HTMLInputElement;
  await click(option);
  transfer.moveBots.mockRejectedValueOnce(new Error("This Cloud has a different Codex sign-in."));
  const confirm = () => all("button").find(button => button.textContent === "Move") ?? null;
  await click(confirm());
  expect(transfer.moveBots).toHaveBeenCalledWith(["ada"], "bot", true);
  expect(q('[data-bot-move-confirm] [role="alert"]')!.textContent).toContain("different Codex");
  await click(option);
  await click(confirm());
  expect(transfer.moveBots).toHaveBeenLastCalledWith(["ada"], "bot");
  expect(q("[data-bot-move-confirm]")).toBeNull();
});

it("supports agents for bots already on Cloud without submitting another move", async () => {
  const bridge = enableAgentTransfer();
  await act(async () => root.render(createElement(CloudAgentSettings, { bridge: window.ogb!.cloudSendPage! })));
  const action = (name: string) => all("button").find(button => button.textContent === name) ?? null;
  bridge.importCloudCodexSession.mockResolvedValueOnce("cancelled");
  await click(action("Choose Codex sign-in file…"));
  expect(q('[role="status"]')).toBeNull();
  await click(action("Choose Codex sign-in file…"));
  expect(q('[role="status"]')!.textContent).toContain("was imported");
  bridge.importCloudCodexSession.mockResolvedValueOnce("exists");
  await click(action("Choose Codex sign-in file…"));
  expect(q('[role="status"]')!.textContent).toContain("already has");
  await click(action("Open AI settings on Cloud"));
  expect(bridge.openCloudAgentSettings).toHaveBeenCalledOnce();
  expect(bridge.moveBots).not.toHaveBeenCalled();
  expect(bridge.moveEverything).not.toHaveBeenCalled();
});

it("moves only the bots ticked, and says how many", async () => {
  await render(named(4));
  expect((q("[data-move-chosen]") as HTMLButtonElement).disabled).toBe(true);
  await click(q('[data-move-bot="b1"]'));
  expect(q("[data-move-chosen]")!.textContent).toBe("Move 1 bot");
  await click(q('[data-move-bot="b3"]'));
  expect(q("[data-move-chosen]")!.textContent).toBe("Move 2 bots");
  expect(q('[data-move-bot="b3"]')!.getAttribute("aria-checked")).toBe("true");
  await click(q('[data-move-level="full"]'));
  expect(q('[data-move-level="full"]')!.getAttribute("aria-checked")).toBe("true");
  await click(q("[data-move-chosen]"));
  expect(page.moveBots).toHaveBeenCalledWith(["b1", "b3"], "full");
});

it("offers the bots main lists, whichever page asks: a page's own bots are never what is moved", async () => {
  await render([{ id: "a", name: "Ada" }]);
  expect(page.botChoices).toHaveBeenCalled();
  expect(all("[data-move-bot]").map((row) => row.dataset.moveBot)).toEqual(["a"]);
});

it("with thousands of bots, shows a page at a time, finds any by name, and Select all takes everything found, not only what shows", async () => {
  await render(named(5_000));
  expect(all("[data-move-bot]")).toHaveLength(200);
  expect(q("[data-move-more]")!.textContent).toBe("Show 4800 more");
  await click(q("[data-move-more]"));
  expect(all("[data-move-bot]")).toHaveLength(400);
  await type("sales");
  expect(all("[data-move-bot]")).toHaveLength(200);
  await click(q("[data-move-select-all]"));
  expect(q("[data-move-chosen]")!.textContent).toBe("Move 2500 bots");
  expect(q("[data-move-select-all]")!.textContent).toBe("Clear");
  await click(q("[data-move-select-all]"));
  expect((q("[data-move-chosen]") as HTMLButtonElement).disabled).toBe(true);
  await type("no such bot");
  expect(q('[data-move-bots]')!.textContent).toBe("No bots match.");
});

it("says why when the move could not start, and stays open", async () => {
  page.moveEverything.mockRejectedValueOnce(new Error("Error invoking remote method 'cloud-send:move-everything': Error: This computer has no My Cloud yet."));
  await render(named(2));
  await click(q("[data-move-everything]"));
  expect(q('[role="alert"]')!.textContent).toBe("This computer has no My Cloud yet.");
  expect(onClose).not.toHaveBeenCalled();
});

function Menu({ bot, localPage = true }: { bot: Record<string, unknown>; localPage?: boolean }) {
  const move = useMoveToMyCloud(localPage);
  const item = (_icon: unknown, label: string, onClick?: () => void, opts?: {disabled?: boolean;hint?:string}) => createElement("button", { key: label, "data-item": "", onClick, disabled:opts?.disabled, title:opts?.hint }, label);
  return createElement("div", null, ...move.items(bot as never, item as never), move.dialog);
}
const menu = async (bot: Record<string, unknown>) => { await act(async () => root.render(createElement(Menu, { bot }))); await act(async () => {}); };

it("does not offer a transfer on the destination even with an older desktop bridge", async () => {
  page.botMoveState.mockClear();
  await act(async () => root.render(createElement(Menu, { bot: { id: "ada", name: "Ada" }, localPage: false })));
  expect(q("[data-item]")).toBeNull();
  expect(page.botMoveState).not.toHaveBeenCalled();
});

it("a bot's menu offers Move to My Cloud, and it goes after one confirm", async () => {
  await menu({ id: "ada", name: "Ada" });
  await click(q("[data-item]"));
  expect(q("[data-bot-move-confirm]")!.textContent).toContain("Ada moves to My Cloud");
  expect(q('[data-move-level="bot"]')!.getAttribute("aria-checked")).toBe("true");
  await click(q('[data-move-level="chats"]'));
  await click(all("button").find((button) => button.textContent === "Move") ?? null);
  expect(page.moveBots).toHaveBeenCalledWith(["ada"], "chats");
});

it("a bot's menu hides the helper but explains unavailable transfers", async () => {
  await menu({ id: "maus", name: "Maus", defaultBot: { v: 1 } });
  expect(q("[data-item]")).toBeNull();
  await menu({ id: "moving-one", name: "Pip" });
  expect((q("[data-item]") as HTMLButtonElement).disabled).toBe(true);
  page.botMoveState.mockResolvedValueOnce({ available: false, moving: [] });
  await act(async () => root.unmount());
  root = createRoot(container);
  await menu({ id: "ada", name: "Ada" });
  expect((q("[data-item]") as HTMLButtonElement).disabled).toBe(true);
});

it("the sidebar lists each bot that moved to My Cloud by name with a cloud, and any of them opens My Cloud; a bot moved into a team is not on it", async () => {
  const moved = (id: string, team = "my-cloud") => ({ id, name: id, movedTo: { state: "moved", team: { id: team, name: team } } });
  await act(async () => root.render(createElement(MovedToMyCloudRow, { bots: [moved("a"), moved("b"), moved("c", "team-acme")] as never })));
  const row = q("[data-moved-to-my-cloud]");
  expect(row!.getAttribute("data-moved-to-my-cloud")).toBe("2");
  expect(row!.querySelector("p")!.textContent).toBe("2 bots live on My Cloud");
  expect([...row!.querySelectorAll("[data-moved-bot-name]")].map((item) => item.textContent)).toEqual(["a", "b"]);
  expect(row!.querySelectorAll("[data-moved-bot] [data-cloud-badge]")).toHaveLength(2);
  await click(q('[data-moved-bot="b"]'));
  expect(page.openMyCloud).toHaveBeenCalled();
});

it("the line says how the move goes, and Try again and Open My Cloud reach main", async () => {
  const move = (phase: "moving" | "failed" | "done") => ({ bot: { id: "bots-1", name: "Ada" }, team: { id: "my-cloud", name: "My Cloud" }, phase, bots: 12 });
  const onChange = vi.fn();
  await act(async () => root.render(createElement(BotMoveLine, { move: move("failed"), onChange })));
  expect(q("[data-cloud-send-strip-line]")!.textContent).toBe("12 bots couldn't move to My Cloud yet. They're still here, and it tries again by itself.");
  await click(all("button").find((button) => button.textContent === "Try again") ?? null);
  expect(page.botMoveRetry).toHaveBeenCalled();
  await act(async () => root.render(createElement(BotMoveLine, { move: move("done"), onChange })));
  await click(all("button").find((button) => button.textContent === "Open My Cloud") ?? null);
  expect(page.openMyCloud).toHaveBeenCalled();
});
it("returns the selected bot from its Cloud menu only after confirmation", async () => {
  const botBringBack = vi.fn(async () => ({ available: true, moving: [] }));
  window.ogb = { cloudSendPage: { ...page, botBringBack } } as never;
  function CloudMenu() {
    const move = useMoveToMyCloud(false, true);
    return createElement("div", null, ...move.items({ id: "return-me", name: "Ada" } as never,
      ((_icon: unknown, label: string, click: () => void) => createElement("button", { key: label, "data-return": "", onClick: click }, label)) as never), move.dialog);
  }
  await act(async () => root.render(createElement(CloudMenu)));
  await click(q("[data-return]"));
  expect(botBringBack).not.toHaveBeenCalled();
  await click(all("button").find(button => button.textContent === "Bring back") ?? null);
  expect(botBringBack).toHaveBeenCalledWith(["return-me"]);
});
