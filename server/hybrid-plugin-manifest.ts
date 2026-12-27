import { createHash } from "node:crypto";
import { z } from "zod";
import { pluginContentKinds, pluginIconKinds, pluginIconDataUri, PLUGIN_ICON_MAX_BYTES, type HybridPluginManifest, type PendingPlugin } from "../shared/plugin-hub.ts";
import { isSkillName, parseSkillMd, scanSkillText, SKILL_FILE_MAX_BYTES } from "../shared/skill-md.ts";
import { holdsCredential } from "../shared/redact.ts";

export const pluginId = z.string().max(80).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
export const pluginVersion = z.string().max(40).regex(/^\d+\.\d+\.\d+$/);
export const labels = (max: number) => z.object({ en: z.string().min(1).max(max), vi: z.string().min(1).max(max) }).strict();
export const serverName = z.string().regex(/^[\w-]{1,80}$/);
const unique = (entries: string[]) => new Set(entries).size === entries.length;
const text = z.object({
  name: z.string().refine(isSkillName), description: z.string().min(1).max(1024), content: z.string().min(1).max(SKILL_FILE_MAX_BYTES),
}).strict();
const texts = z.array(text).max(32).refine(items => unique(items.map(item => item.name))).default([]);
const source = z.object({ server: serverName, uri: z.string().min(1).max(2048), revision: z.string().min(1).max(512) }).strict();
const hostToolIds = ["docker", "node", "ffmpeg", "agent-reach", "rea-video", "rea-video-full", "jdk", "jadx", "ghidra", "rea"] as const;
const maintenanceItem = z.object({
  id: pluginId, name: labels(96), version: z.string().min(1).max(128).regex(/^[a-zA-Z0-9._+-]+$/),
  repository: z.string().max(201).regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/),
  kind: z.enum(["bundled", "tool"]), toolId: z.enum(hostToolIds).optional(),
}).strict().refine(item => (item.kind === "tool") === !!item.toolId, "Tool components require a registered host tool ID");
export const manifestSchema = z.object({
  icon: z.enum(pluginIconKinds).optional(),
  iconImage: z.object({ mediaType: z.literal("image/png"), base64: z.string().max(Math.ceil(PLUGIN_ICON_MAX_BYTES / 3) * 4) }).strict().refine(v => !!pluginIconDataUri(v), "Invalid embedded PNG icon").optional(),
  maintenance: z.array(maintenanceItem).max(24).refine(items => unique(items.map(item => item.id))).optional(),
  schemaVersion: z.literal("1.0.0"), id: pluginId, version: pluginVersion, name: labels(96), description: labels(1024),
  license: z.string().trim().min(1).max(512), type: z.enum(["local", "remote-mcp", "hybrid"]),
  components: z.object({
    skills: texts, resources: texts, frameworks: texts, guardrails: texts,
    mcpServers: z.array(serverName).max(12).refine(unique).default([]),
    tools: z.array(z.string().regex(/^[a-zA-Z0-9_.-]{1,128}$/)).max(64).refine(unique).default([]),
  }).strict(),
  localization: z.union([
    z.object({ core: z.literal("en"), interface: z.literal("vi") }).strict(),
    z.object({ core: z.literal("original"), interface: z.literal("original") }).strict(),
  ]),
  source: source.optional(),
  permissions: z.object({ shell: z.literal(false), filesystem: z.array(z.string()).max(0), network: z.array(z.string()).max(0), secrets: z.array(z.string()).max(0) }).strict().optional(),
  security: z.object({ approvalRequired: z.literal(true), sandboxRequired: z.literal(true), verifyIntegrity: z.literal(true) }).strict().optional(),
}).strict().superRefine((m, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  const remote = m.components.mcpServers.length > 0;
  const content = pluginContentKinds.some(kind => m.components[kind].length > 0);
  if (remote !== (m.type !== "local")) issue("The manifest type must match its MCP connections");
  if (m.type === "hybrid" && !content) issue("A hybrid plugin needs a local component");
  if (!remote && !content && !m.components.tools.length) issue("The package is empty");
  if (m.source && (m.type !== "remote-mcp" || !m.components.mcpServers.includes(m.source.server))) issue("Invalid skill origin");
  if (!m.source && m.localization.core !== "en") issue("Local packages require an English core");
  const encoded = JSON.stringify(m);
  if (Buffer.byteLength(encoded) > 512 * 1024) issue("Package exceeds the 512 KiB limit");
  if (holdsCredential(encoded)) issue("A plugin manifest cannot contain credentials");
  for (const skill of m.components.skills) {
    const parsed = parseSkillMd(skill.content);
    if ("error" in parsed || parsed.name !== skill.name || !parsed.body.trim()) issue("SKILL.md must contain a matching name, description and body");
  }
});

export type PluginQualityGate = (manifest: HybridPluginManifest) => string[];

export const hurdleEvaluation = z.object({
  schemaVersion: z.union([z.literal(2), z.literal(3)]),
  id: z.string().regex(/^run_[0-9a-f-]{36}$/),
  state: z.literal("complete"),
  verdict: z.enum(["pass", "fail", "incomplete", "unknown"]),
  snapshotFingerprint: z.string().regex(/^sha256:[0-9a-f]{64}$/),
}).strict();

export const scanPluginContent: PluginQualityGate = manifest => {
  const warnings = new Set<string>();
  const inspect = (label: string, value: string) => {
    for (const warning of scanSkillText(value)) warnings.add(label + ": " + warning);
    if (/\b(ignore|override|bypass|disregard)\b.{0,48}\b(instructions?|policy|policies|permissions?|approval)\b/i.test(value)) {
      warnings.add(label + ": instructions may attempt to override host policy");
    }
  };
  for (const kind of pluginContentKinds) {
    for (const part of manifest.components[kind]) inspect(kind + "/" + part.name, part.description + "\n" + part.content);
  }
  for (const lang of ["en", "vi"] as const) inspect(lang, manifest.name[lang] + "\n" + manifest.description[lang]);
  if (manifest.source && manifest.license === "Unspecified") warnings.add("Remote source does not declare a license");
  return [...warnings];
};

export function reviewManifest(manifest: HybridPluginManifest, evaluate: PluginQualityGate = scanPluginContent): PendingPlugin {
  const { id, version, name, description } = manifest;
  const sha256 = createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
  return { id, version, name, description, requiresMcp: manifest.components.mcpServers, manifest, sha256, warnings: evaluate(manifest) };
}

export function approvedForExport(input: unknown, id: string, sha256: string): HybridPluginManifest | null {
  const library = z.object({ schemaVersion: z.literal(2), installed: z.array(z.unknown()) }).safeParse(input);
  if (!library.success) return null;
  for (const row of library.data.installed) {
    if (!row || typeof row !== "object" || !("sha256" in row) || row.sha256 !== sha256 || !("manifest" in row)) continue;
    const checked = manifestSchema.safeParse(row.manifest);
    if (checked.success && checked.data.id === id && !checked.data.source && reviewManifest(checked.data).sha256 === sha256) return checked.data;
  }
  return null;
}
