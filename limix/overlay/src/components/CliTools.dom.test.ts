// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { officeContract } from "../../shared/cli-contract";
import CliTools from "./CliTools";
vi.mock("@/lib/hybrid-plugin-ui",()=>({pluginButton:"",pluginField:"",pluginText:(vi:string)=>vi}));
vi.mock("@/state/store",()=>({api:vi.fn()}));

it("distinguishes unreviewed discovery results from the pinned ODT command and submits only its contract",async()=>{
  const element = document.createElement("div");
  const root = createRoot(element);
  const build = vi.fn().mockResolvedValue(undefined);
  try {
    await act(async()=>root.render(createElement(CliTools,{bots:[],installed:[],busy:false,build})));
    const button = [...element.querySelectorAll("button")].find(node=>node.textContent?.includes("lệnh tạo tệp ODT"));
    expect(button).toBeDefined();
    const item = button!.closest("li")!;
    expect(item.textContent).toContain("LibreOffice");
    expect(item.textContent).toContain("Chưa kiểm duyệt");
    await act(async()=>button!.click());
    expect(build).toHaveBeenCalledWith(officeContract);
    expect(element.querySelectorAll("li button")).toHaveLength(1);
  } finally { await act(async()=>root.unmount()); }
});
