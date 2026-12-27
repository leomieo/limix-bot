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
export const pluginServiceIcons = {
  "rea-video": { label: "REA Video", domain: "reavideo.ai" },
  "rea": { label: "REA", domain: "rea.tools" },
  youtube: { label: "YouTube", domain: "youtube.com" },
  github: { label: "GitHub", domain: "github.com" },
  notion: { label: "Notion", domain: "notion.so" },
  slack: { label: "Slack", domain: "slack.com" },
  supabase: { label: "Supabase", domain: "supabase.com" },
  googlecalendar: { label: "Google Calendar", domain: "calendar.google.com" },
  googlesheets: { label: "Google Sheets", domain: "sheets.google.com" },
  googledocs: { label: "Google Docs", domain: "docs.google.com" },
  googledrive: { label: "Google Drive", domain: "drive.google.com" },
  linear: { label: "Linear", domain: "linear.app" },
  outlook: { label: "Outlook", domain: "outlook.com" },
  hubspot: { label: "HubSpot", domain: "hubspot.com" },
  airtable: { label: "Airtable", domain: "airtable.com" },
  perplexity: { label: "Perplexity AI", domain: "perplexity.ai" },
  composio: { label: "Composio", domain: "composio.dev" },
} as const;

export type PluginServiceIcon = keyof typeof pluginServiceIcons;
const serviceIcons = Object.keys(pluginServiceIcons) as PluginServiceIcon[];
export const pluginIconKinds = [...serviceIcons, "video", "research", "support", "commerce", "data", "automation", "plugin"] as const;

export function isPluginServiceIcon(icon: string): icon is PluginServiceIcon {
  return Object.hasOwn(pluginServiceIcons, icon);
}

export function inferPluginServiceIcon(...labels: string[]): PluginServiceIcon | undefined {
  if (labels.includes("limix.rea-video")) return "rea-video";
  if (labels.includes("limix.rea")) return "rea";
  const services = new Set<PluginServiceIcon>();
  for (const label of labels) {
    const words = " " + label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
    for (const service of serviceIcons) {
      const name = pluginServiceIcons[service].label.toLowerCase();
      if (words.includes(" " + service + " ") || words.includes(" " + name + " ")) services.add(service);
    }
  }
  if (services.has("rea-video") && services.has("rea")) services.delete("rea");
  if (services.size === 1) return services.values().next().value;
}
export type PluginIconKind = typeof pluginIconKinds[number];

const pluginIconRules: ReadonlyArray<readonly [PluginIconKind, RegExp]> = [
  ["video", /\b(?:youtube|video|film|cinema|livestream|phim)\b|dựng phim|dựng clip/u],
  ["support", /\b(?:support|helpdesk)\b|hỗ trợ|chăm sóc/u],
  ["commerce", /\b(?:commerce|shop|store|sales|orders?)\b|bán hàng|đơn hàng|thương mại/u],
  ["data", /\b(?:analytics|database|dashboard|reporting|data)\b|dữ liệu|thống kê|báo cáo/u],
  ["research", /\b(?:research|search|lookup)\b|nghiên cứu|tìm kiếm|tra cứu/u],
  ["automation", /\b(?:automation|workflow|pipeline|scheduler)\b|tự động|quy trình|lập lịch/u],
];

export function inferPluginIcon(...labels: string[]): PluginIconKind {
  for (const label of labels) {
    const words = label.normalize("NFC").toLowerCase();
    const match = pluginIconRules.find(([, pattern]) => pattern.test(words));
    if (match) return match[0];
  }
  return "plugin";
}

export const PLUGIN_ICON_MAX_BYTES = 64 * 1024;
export const PLUGIN_ICON_MAX_EDGE = 256;
export type PluginIconImage = { mediaType: "image/png"; base64: string };
/** Only a small, self-contained PNG is allowed; no URL, SVG, or file access. */
export function pluginIconDataUri(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return;
  const image = value as Partial<PluginIconImage>;
  if (Object.keys(value).length !== 2 || image.mediaType !== "image/png" || typeof image.base64 !== "string") return;
  const s = image.base64;
  if (!s || s.length > Math.ceil(PLUGIN_ICON_MAX_BYTES / 3) * 4 || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return;
  try {
    const raw = atob(s);
    if (btoa(raw) !== s || raw.length > PLUGIN_ICON_MAX_BYTES || raw.length < 45) return;
    const b = Uint8Array.from(raw, c => c.charCodeAt(0));
    if (![137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)) return;
    const view = new DataView(b.buffer);
    let pos=8, seenHeader=false, seenData=false;
    while (pos+12<=b.length) {
      const len=view.getUint32(pos);
      if (len>b.length-pos-12) return;
      const type=String.fromCharCode(...b.subarray(pos+4,pos+8));
      if (!/^[A-Za-z]{4}$/.test(type)) return;
      if (!seenHeader) {
        if(type!=="IHDR" || len!==13) return;
        const width=view.getUint32(pos+8), height=view.getUint32(pos+12);
        if(!width || !height || width>PLUGIN_ICON_MAX_EDGE || height>PLUGIN_ICON_MAX_EDGE) return;
        if(b[pos+18]!==0 || b[pos+19]!==0 || b[pos+20]>1) return;
        seenHeader=true;
      } else if(type==="IHDR" || type==="acTL" || type==="fcTL" || type==="fdAT") return;
      let crc=0xffffffff;
      for(let i=pos+4;i<pos+8+len;i++){
        crc^=b[i];
        for(let j=0;j<8;j++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
      }
      if(((crc^0xffffffff)>>>0)!==view.getUint32(pos+8+len)) return;
      if(type==="IDAT" && len>0) seenData=true;
      if(type==="IEND") return len===0 && seenData && pos+12===b.length ? "data:image/png;base64,"+s : undefined;
      pos+=12+len;
    }
  } catch { /* Invalid or unsupported image. */ }
}

export interface PluginMaintenanceComponent {
  id: string;
  name: PluginMetadata["name"];
  version: string;
  repository: string;
  kind: "bundled" | "tool";
  toolId?: string;
}

export interface HybridPluginManifest {
  schemaVersion: "1.0.0";
  icon?: PluginIconKind;
  iconImage?: PluginIconImage;
  maintenance?: PluginMaintenanceComponent[];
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
  cliQuality?: CliQuality;
  evaluation?: HurdleEvaluation;
}
export interface CliQuality { testedAt:string; passedCases:number; elapsedMs:number; threshold:number; score:number; sha256:string }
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
  cliQuality?: CliQuality;
  allowHostExecution?: boolean;
}
export interface PluginLibrary {
  catalog: PluginIndexEntry[];
  installed: InstalledPlugin[];
  pending: PendingPlugin[];
  history?: PluginHistoryEntry[];
}
export const pluginEvents = ["cli-success", "cli-failure", "import", "approve", "reject", "install", "remove", "assign", "assign-pins", "invalidate", "attach-evaluation", "set-host-execution"] as const;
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
