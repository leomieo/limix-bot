import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CREATIVE_PLUGIN_FOR_OPERATION, type CreativeOperation } from "../shared/creative-templates.ts";
import { manifestSchema, reviewManifest } from "./hybrid-plugin-manifest.ts";

const revisions = new Map<CreativeOperation, ReturnType<typeof reviewManifest>>();

const labels: Record<CreativeOperation, readonly [string, string]> = {
  design: ["Design intelligence", "Định hướng và hệ thiết kế"],
  website: ["UI development", "Phát triển giao diện"],
  video: ["Motion and video", "Chuyển động và video"],
  scene: ["3D rendering", "Kết xuất 3D"],
  diagram: ["Canvas and diagrams", "Sơ đồ và canvas"],
  graphic: ["Image processing", "Xử lý đồ họa"],
  audit: ["Quality assurance", "Kiểm định chất lượng"],
};

export function creativeRevision(operation: CreativeOperation) {
  const existing = revisions.get(operation);
  if (existing) return existing;
  const id = CREATIVE_PLUGIN_FOR_OPERATION[operation];
  const [en, vi] = labels[operation];
  const skills = process.env.OMB_SKILLS_DIR || join(process.cwd(), "skills");
  const root = join(skills, id);
  const palette = operation === "design" ? {
    name: "palette-reference", description: "Search palette suggestions by product type. See palette-license for provenance.",
    content: readFileSync(join(skills, "ui-ux-pro-max", "data", "colors.csv"), "utf8").replace(/\r\n/g, "\n"),
  } : null;
  const read = (...path: string[]) => readFileSync(join(root, ...path), "utf8").replace(/\r\n/g, "\n");
  const revision = reviewManifest(manifestSchema.parse({
    schemaVersion: "1.0.0", id, version: "1.1.0", name: { en, vi }, description: { en, vi },
    license: palette ? "Apache-2.0 AND MIT" : "Apache-2.0", type: "local",
    components: {
      skills: [{ name: id, description: en, content: read("SKILL.md") }],
      resources: [
        ...(palette ? [palette, {
          name: "palette-license", description: "Origin and MIT license of the palette reference",
          content: "nextlevelbuilder/ui-ux-pro-max-skill @ 6ae86f61f520d6ca229d2f40e070410638c908c5\n\n"
            + readFileSync(join(skills, "ui-ux-pro-max", "LICENSE"), "utf8").replace(/\r\n/g, "\n"),
        }] : []),
        { name: "vi-guide", description: vi, content: read("references", "vi.md") },
        { name: "hybrid-policy", description: "Hybrid Skills language and authorization policy", content: JSON.stringify(JSON.parse(read("assets", "hybrid-policy.json"))) },
      ],
      tools: ["creative_artifact"],
    },
    localization: { core: "en", interface: "vi" },
    permissions: { shell: false, filesystem: [], network: [], secrets: [] },
    security: { approvalRequired: true, sandboxRequired: true, verifyIntegrity: true },
  }));
  if (revision.warnings.length) throw new Error("Creative plugin failed content review: " + id);
  revisions.set(operation, revision);
  return revision;
}
