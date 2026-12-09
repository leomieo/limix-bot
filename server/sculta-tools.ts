import { homedir } from "node:os";
import { ATTACHMENTS_DIR } from "./attachments.ts";
import { messageAttachments } from "./message-file.ts";
import { DATA_DIR } from "./config.ts";
import { writeFileAtomic } from "./atomic.ts";
import { parseScultaOptions, scultaDefaults, type ScultaPreferences } from "../shared/sculta-options.ts";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { SCULTA_SERVER, SCULTA_SKILL, SCULTA_TOOLS } from "../shared/sculta-template.ts";
import { allowsTool, type ToolScope } from "../shared/tool-scope.ts";
import type { McpServerSpec } from "./contracts.ts";
import { bundledPicks, limixBundledSwitch } from "./limix-skill-store.ts";
import { workspaceDir } from "./workspace.ts";

const entry = () => resolve(process.env.OMB_SKILLS_DIR || "skills", SCULTA_SKILL, "mcp.mjs");

const runtime = () => join(homedir(), ".limix-engines", "sculta", "0.4.6", "node_modules", "sculta-3d");
export function scultaInstalled() {
  try { return JSON.parse(readFileSync(join(runtime(),"package.json"),"utf8")).version === "0.4.6" && existsSync(join(runtime(),"wasm/sculta.wasm")); }
  catch { return false; }
}
const optionsDir = (id: string) => join(DATA_DIR, "skill-state", id);
export function enableSculta(botId: string, options: ScultaPreferences) {
  mkdirSync(optionsDir(botId),{recursive:true});
  writeFileAtomic(join(optionsDir(botId),"sculta.json"), JSON.stringify(options));
  if (!existsSync(entry()) || limixBundledSwitch(botId, SCULTA_SKILL, true)?.status !== 200) throw Error("Thiếu kỹ năng thiết kế 3D.");
}

type Servers = Record<string, McpServerSpec>;
export function withScultaMcp(bot: {id: string; toolScope?: ToolScope}, custom: Servers, policy: (s: Servers) => Servers, boxed: boolean, personMessage?: string): Servers {
  const enabled = bundledPicks(bot.id).has(SCULTA_SKILL);
  if (!enabled && !bot.toolScope?.allow?.some(s => s.startsWith("mcp:sculta-3d:"))) return custom;
  const mounts = { ...custom };
  delete mounts[SCULTA_SERVER];
  const allowed = SCULTA_TOOLS.filter(name => allowsTool(bot.toolScope, {kind: "mcp", server: SCULTA_SERVER, name}));
  if (boxed || !allowed.length || !enabled || !existsSync(entry())) return mounts;
  let options;
  try { options = parseScultaOptions(JSON.parse(readFileSync(join(optionsDir(bot.id),"sculta.json"),"utf8"))); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") return mounts; options = scultaDefaults; }
  if (!options) return mounts;
  const attachments = personMessage ? messageAttachments(personMessage).flatMap(({ kind, path, name }) => {
    const stored = basename(path);
    const type = /\.(glb|stl|obj)$/i.exec(name)?.[1]?.toLowerCase();
    return kind === "file" && type && /^[0-9a-f-]{36}\.(glb|stl|obj)$/i.test(stored)
      && stored.toLowerCase().endsWith("." + type) && resolve(path) === join(ATTACHMENTS_DIR, stored)
      ? [{ name, stored, type }] : [];
  }).slice(0, 8) : [];
  return { ...mounts, ...policy({ [SCULTA_SERVER]: {
    command: process.execPath, args: [entry(), workspaceDir(bot.id), runtime(), JSON.stringify(options), ATTACHMENTS_DIR, JSON.stringify(attachments), ...allowed],
    env: { ELECTRON_RUN_AS_NODE: "1" },
  } }) };
}
