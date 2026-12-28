// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
const { api, dispatch } = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/state/store", () => ({ api, useStore: () => ({ state: { pluginsOpen: false }, dispatch }) }));
vi.mock("@/lib/i18n", () => ({ activeLocale: () => "vi", t: () => "Đóng" }));
import { BotPlugins, TeamPlugins } from "./BotPlugins";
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
it("bot plugin panel hides unattached revisions and pins only the selected revision from the picker", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const labels = { en: "Research", vi: "Nghiên cứu" };
  const plugin = { id: "research", version: "2.0.0", sha256: "a".repeat(64), name: labels, description: labels, requiresMcp: [], teams: [], bots: {}, instructions: "Research" };
  const old = { ...plugin, sha256: "b".repeat(64), version: "1.0.0" };
  const unrelated = {...plugin,id:"other",sha256:"c".repeat(64),name:{vi:"Khác",en:"Other"}};
  const library = { catalog: [], pending: [], installed: [plugin,old,unrelated] };
  api.mockResolvedValue(library);
  const button = (label: string) => [...host.querySelectorAll("button")].find(b => b.textContent?.trim() === label)!;
  try {
    await act(async () => root.render(createElement(BotPlugins, { bot: { id: "scout" } as Bot })));
    expect(host.querySelector("[data-plugin-attached]")).toBeNull();
    expect(host.querySelector("[data-plugin-picker]")).toBeNull();
    expect(host.textContent).not.toContain("Nghiên cứu");
    await act(async () => button("Gắn plugin").click());
    expect(host.querySelectorAll("[data-plugin-candidate]")).toHaveLength(3);
    const field = host.querySelector<HTMLInputElement>('input[aria-label="Tìm plugin"]')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "2.0.0"); field.dispatchEvent(new Event("input", { bubbles:true })); });
    expect(host.querySelectorAll("[data-plugin-candidate]")).toHaveLength(2);
    api.mockResolvedValue({ ...library, installed: [{ ...plugin, bots: { scout: true } }, old, unrelated] });
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Gắn Nghiên cứu v2.0.0"]')!.click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toEqual({ action:"assign", target:"bot", key:"scout", id:"research", sha256:plugin.sha256, enabled:true });
    expect(host.querySelectorAll("[data-plugin-attached]")).toHaveLength(1);
    expect(host.querySelector("[data-plugin-attached]")?.textContent).toContain("Gắn trực tiếp");
    await act(async () => button("Đóng").click());
    expect(host.querySelector("[data-plugin-picker]")).toBeNull();
    expect(host.textContent).not.toContain("Khác");
    api.mockResolvedValue(library);
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Tắt Nghiên cứu v2.0.0"]')!.click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({action:"assign",target:"bot",enabled:false,sha256:plugin.sha256});
    expect(host.querySelector("[data-plugin-attached]")).toBeNull();
  } finally { await act(async () => root.unmount()); }
});

it("bot plugin panel distinguishes inheritance, allows explicit override and restores group membership on demand", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const labels = { en:"Research",vi:"Nghiên cứu" };
  const inherited = { id:"research",version:"1.0.0",sha256:"d".repeat(64),name:labels,description:labels,requiresMcp:[],teams:["Support"],bots:{},instructions:"x" };
  const denied = { ...inherited, bots:{scout:false} };
  const unreviewed = { ...inherited, id:"remote.foo",sha256:"e".repeat(64),name:{vi:"Từ xa",en:"Remote"},teams:[],manifest:{source:{server:"source"}} };
  const lib = {catalog:[],pending:[],installed:[inherited,unreviewed]};
  api.mockResolvedValue(lib);
  const button = (label: string) => [...host.querySelectorAll("button")].find(b=>b.textContent?.trim()===label)!;
  try {
    await act(async()=>root.render(createElement(BotPlugins,{bot:{id:"scout",section:"Support"} as Bot})));
    expect(host.querySelector("[data-plugin-attached]")?.textContent).toContain("Kế thừa từ nhóm");
    expect(host.textContent).not.toContain("Từ xa");
    api.mockResolvedValue({...lib,installed:[denied,unreviewed]});
    await act(async()=>button("Tắt trên bot").click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({enabled:false,target:"bot",key:"scout"});
    expect(host.querySelector("[data-plugin-attached]")).toBeNull();
    await act(async()=>button("Gắn plugin").click());
    expect(host.textContent).toContain("Đã tắt riêng trên bot");
    expect(host.querySelector<HTMLButtonElement>('button[aria-label="Gắn Từ xa v1.0.0"]')?.disabled).toBe(true);
    api.mockResolvedValue(lib);
    await act(async()=>button("Theo nhóm").click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({enabled:null,target:"bot",key:"scout",sha256:inherited.sha256});
    expect(host.querySelector("[data-plugin-attached]")?.textContent).toContain("Kế thừa từ nhóm");
  } finally { await act(async()=>root.unmount()); }
});

it("group plugin panel scopes assignment to the group or an explicitly selected bot", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const labels = {en:"Research",vi:"Nghiên cứu"};
  const plugin = { id:"research",version:"2.0.0",sha256:"f".repeat(64),name:labels,description:labels,requiresMcp:[],teams:[],bots:{},instructions:"x" };
  const lib = {catalog:[],pending:[],installed:[plugin]};
  api.mockResolvedValue(lib);
  const button = (label: string) => [...host.querySelectorAll("button")].find(b=>b.textContent?.trim()===label)!;
  try {
    await act(async()=>root.render(createElement(TeamPlugins,{team:"Support",bots:[{id:"scout",name:"Scout",section:"Support"} as Bot],onOpenLibrary:vi.fn()})));
    await act(async()=>button("Gắn plugin").click());
    api.mockResolvedValue({...lib,installed:[{...plugin,teams:["Support"]}]});
    await act(async()=>host.querySelector<HTMLButtonElement>('button[aria-label="Gắn Nghiên cứu v2.0.0"]')!.click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({target:"team",key:"Support",enabled:true});
    expect(host.querySelector("[data-plugin-attached]")?.textContent).toContain("Gắn cho cả nhóm");
    const select = host.querySelector<HTMLSelectElement>("select")!;
    await act(async()=>{select.value="scout";select.dispatchEvent(new Event("change",{bubbles:true}));});
    expect(host.querySelector("[data-plugin-attached]")?.textContent).toContain("Kế thừa từ nhóm");
    api.mockResolvedValue({...lib,installed:[{...plugin,teams:["Support"],bots:{scout:false}}]});
    await act(async()=>button("Tắt trên bot").click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({target:"bot",key:"scout",enabled:false});
  } finally { await act(async()=>root.unmount()); }
});


it("shows each group member's effective plugin state and saves individual enable, disable and inheritance without changing teammates", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const labels = {en:"Research",vi:"Nghiên cứu"};
  const plugin = {id:"research",version:"2.0.0",sha256:"1".repeat(64),name:labels,description:labels,requiresMcp:[],teams:["Support"],bots:{scout:false,other:true} as Record<string,boolean>,instructions:"x"};
  const sibling = {...plugin,version:"1.0.0",sha256:"2".repeat(64),teams:[],bots:{guard:true}};
  const remote = {...plugin,id:"remote.review",sha256:"3".repeat(64),bots:{},manifest:{source:{server:"remote"}}};
  const lib = {catalog:[],pending:[],installed:[plugin,sibling,remote]};
  const members = [
    {id:"scout",name:"Scout",section:"Support"},
    {id:"guard",name:"Guard",section:"Support"},
    {id:"helper",name:"Helper",section:"Support"},
    {id:"other",name:"Outside",section:"Other"},
  ] as Bot[];
  api.mockClear();
  api.mockResolvedValue(lib);
  const article = (sha:string) => host.querySelector<HTMLElement>('[data-plugin-attached="'+sha+'"]')!;
  const member = (id:string, sha=plugin.sha256) => article(sha).querySelector<HTMLElement>('[data-plugin-member="'+id+'"]')!;
  const field = (id:string, sha=plugin.sha256) => member(id,sha).querySelector<HTMLSelectElement>("select")!;
  const choose = async (id:string, value:string) => {
    await act(async()=>{const select=field(id);select.value=value;select.dispatchEvent(new Event("change",{bubbles:true}));});
  };
  try {
    await act(async()=>root.render(createElement(TeamPlugins,{team:"Support",bots:members,onOpenLibrary:vi.fn()})));
    const summary = article(plugin.sha256).querySelector("summary")!;
    expect(summary.textContent).toContain("1/3");
    await act(async()=>summary.click());
    expect(article(plugin.sha256).querySelectorAll("[data-plugin-member]")).toHaveLength(3);
    expect(member("other")).toBeNull();
    expect(field("scout").value).toBe("false");
    expect(field("guard").value).toBe("inherit");
    expect(member("guard").textContent).toContain("Phiên bản khác đang bật");
    expect(field("helper").value).toBe("inherit");
    expect(member("helper").textContent).toContain("Đang bật");
    expect(field("helper",remote.sha256).querySelector<HTMLOptionElement>('option[value="true"]')!.disabled).toBe(true);

    api.mockResolvedValue({...lib,installed:[{...plugin,bots:{...plugin.bots,helper:false}},sibling,remote]});
    await choose("helper","false");
    expect(JSON.parse(api.mock.lastCall![1].body)).toEqual({action:"assign",target:"bot",key:"helper",id:plugin.id,sha256:plugin.sha256,enabled:false});
    expect(field("scout").value).toBe("false");
    expect(field("helper").value).toBe("false");

    api.mockResolvedValue({...lib,installed:[{...plugin,bots:{...plugin.bots,helper:false,scout:true}},sibling,remote]});
    await choose("scout","true");
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({target:"bot",key:"scout",enabled:true});
    expect(field("helper").value).toBe("false");
    expect(field("scout").value).toBe("true");

    api.mockResolvedValue({...lib,installed:[{...plugin,bots:{...plugin.bots,scout:true}},sibling,remote]});
    await choose("helper","inherit");
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({target:"bot",key:"helper",enabled:null});
    expect(field("helper").value).toBe("inherit");

    api.mockResolvedValue({...lib,installed:[{...plugin,teams:[],bots:{...plugin.bots,scout:true}},sibling,remote]});
    await act(async()=>article(plugin.sha256).querySelector<HTMLButtonElement>('button[aria-label="Tắt Nghiên cứu v2.0.0"]')!.click());
    expect(JSON.parse(api.mock.lastCall![1].body)).toMatchObject({target:"team",key:"Support",enabled:false});
    expect(field("scout").value).toBe("true");
    expect(member("scout").textContent).toContain("Đang bật");
    expect(member("helper").textContent).toContain("Đang tắt");
    expect(article(plugin.sha256).textContent).toContain("Chỉ áp dụng lựa chọn riêng");
  } finally { await act(async()=>root.unmount()); }
});
