import { createLucideIcon } from "lucide-react";

export const PluginIcon = createLucideIcon("LimixPlugin", [
  ["rect", { width: "24", height: "24", rx: "5", fill: "#252525", stroke: "none", key: "background" }],
  ["rect", { x: "3.5", y: "9.5", width: "6.5", height: "6.5", rx: "1.5", stroke: "#fff", key: "left" }],
  ["rect", { x: "14", y: "3.5", width: "6.5", height: "6.5", rx: "1.5", stroke: "#fff", key: "top" }],
  ["rect", { x: "14", y: "14", width: "6.5", height: "6.5", rx: "1.5", stroke: "#fff", key: "bottom" }],
  ["path", { d: "M10 12.75h2a2 2 0 0 0 2-2V9m-2 3.75a2 2 0 0 1 2 2V15", stroke: "#fff", key: "join" }],
]);
