// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { PluginBadge } from "./PluginBadge";
import { inferPluginServiceIcon } from "../../shared/plugin-hub";
import reaIcon from "../assets/rea-official.png";
it("keeps REA and REA Video separate and uses the local official REA icon", async () => {
  expect(inferPluginServiceIcon("limix.rea","REA")).toBe("rea");
  expect(inferPluginServiceIcon("limix.rea-video","REA Video")).toBe("rea-video");
  const host=document.createElement("div");
  const root=createRoot(host);
  try{
    await act(async () => root.render(createElement(PluginBadge,{icon:"rea"})));
    expect(host.querySelector('[data-plugin-icon="rea"] img')?.getAttribute("src")).toBe(reaIcon);
    expect(host.innerHTML).not.toContain("google.com/s2/favicons");
  } finally {await act(async()=>root.unmount());}
});
