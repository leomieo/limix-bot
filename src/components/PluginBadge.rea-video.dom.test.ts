// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { PluginBadge } from "./PluginBadge";
import { inferPluginServiceIcon } from "../../shared/plugin-hub";
import reaVideoIcon from "../assets/rea-video-official.svg";

it("uses the bundled official REA Video mark without a remote favicon", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    expect(inferPluginServiceIcon("limix.rea-video", "REA Video Local Analysis")).toBe("rea-video");
    await act(async () => root.render(createElement(PluginBadge, { icon: "rea-video" })));
    expect(host.querySelector('[data-plugin-icon="rea-video"] img')?.getAttribute("src")).toBe(reaVideoIcon);
    expect(host.innerHTML).not.toContain("google.com/s2/favicons");
  } finally { await act(async () => root.unmount()); }
});