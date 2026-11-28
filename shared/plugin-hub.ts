export interface PluginMetadata {
  id: string;
  version: string;
  name: { vi: string; en: string };
  description: { vi: string; en: string };
  requiresMcp: string[];
}
export interface PluginIndexEntry extends PluginMetadata {
  sha256: string;
  schemaVersion?: "1.0.0";
  type?: HybridPluginManifest["type"];
}
export const pluginContentKinds = ["skills", "resources", "frameworks", "guardrails"] as const;
export type PluginContentKind = typeof pluginContentKinds[number];
export interface PluginContent {
  name: string;
  description: string;
  content: string;
}
export interface HybridPluginManifest {
  schemaVersion: "1.0.0";
  id: string;
  version: string;
  name: PluginMetadata["name"];
  description: PluginMetadata["description"];
  type: "local" | "remote-mcp" | "hybrid";
  license: string;
  components: Record<PluginContentKind, PluginContent[]> & { mcpServers: string[]; tools: string[] };
  localization: { core: "en"; interface: "vi" } | { core: "original"; interface: "original" };
  source?: { server: string; uri: string; revision: string };
  permissions?: { shell: false; filesystem: string[]; network: string[]; secrets: string[] };
  security?: { approvalRequired: true; sandboxRequired: true; verifyIntegrity: true };
}
export interface PendingPlugin extends PluginIndexEntry {
  manifest: HybridPluginManifest;
  catalogSha256?: string;
  warnings: string[];
  evaluation?: HurdleEvaluation;
}
export interface HurdleEvaluation {
  schemaVersion: 2 | 3;
  id: string;
  state: "complete";
  verdict: "pass" | "fail" | "incomplete" | "unknown";
  snapshotFingerprint: string;
}
export interface InstalledPlugin extends PluginIndexEntry {
  instructions: string;
  teams: string[];
  bots: Record<string, boolean>;
  manifest?: HybridPluginManifest;
  catalogSha256?: string;
  evaluation?: HurdleEvaluation;
  allowHostExecution?: boolean;
}
export interface PluginLibrary {
  catalog: PluginIndexEntry[];
  installed: InstalledPlugin[];
  pending: PendingPlugin[];
  history?: PluginHistoryEntry[];
}
export const pluginEvents = ["import", "approve", "reject", "install", "remove", "assign", "assign-pins", "invalidate", "attach-evaluation", "set-host-execution"] as const;
export interface PluginHistoryEntry {
  at: string;
  action: typeof pluginEvents[number];
  id: string;
  sha256: string;
  actor: string;
  target?: string;
  enabled?: boolean | null;
}
export function pluginEnabled(plugin: InstalledPlugin, bot: { id: string; section?: string }, siblings: InstalledPlugin[] = []) {
  if (Object.hasOwn(plugin.bots, bot.id)) return plugin.bots[bot.id];
  return plugin.teams.includes(bot.section ?? "") && !siblings.some(p => p.id === plugin.id && p.bots[bot.id] === true);
}
