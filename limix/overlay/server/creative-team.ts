import { CREATIVE_BOTS, CREATIVE_GROUP, CREATIVE_PLUGIN_IDS, creativeTeamLabel, creativeTemplate } from "../shared/creative-templates.ts";
import { parsePackageDocument } from "../shared/package-format.ts";
import type { TeamCatalogEntry } from "./team-library.ts";

export const creativeTeamCatalog: TeamCatalogEntry = {
  slug: CREATIVE_GROUP.id, ...creativeTeamLabel(), members: CREATIVE_BOTS.length, skills: [...CREATIVE_PLUGIN_IDS],
  requires: { apps: [] }, manifest: "/api/team-library/teams/" + CREATIVE_GROUP.id, builtIn: true,
};

export function creativeTeam(slug: string, locale = "en") {
  if (slug !== CREATIVE_GROUP.id) return;
  const label = creativeTeamLabel(locale);
  const workflow = [
    "Confirm the requested deliverable, audience, format, and authorized source assets.",
    "The UI Designer picks only the specialists needed. Mention a room member by their current name or use the existing handoff tools with an exact brief.",
    "Ask the Design Auditor for an evidence-based review when it helps. Share the output and record any check that still requires the person.",
    "Each specialist can work alone. Do not assign unrelated members, disclose private paths, or publish without approval.",
  ].join("\n");
  const agents = CREATIVE_BOTS.map(({ id }) => {
    const bot = creativeTemplate(id, locale)!;
    return { key: id, name: bot.name, title: bot.title, description: bot.description,
      soul: bot.soul, appearance: bot.look, approval: "ask", playbooks: ["creative-workflow"] };
  });
  return parsePackageDocument({
    format: "openmaus.package", version: 2,
    package: {
      id: slug, release: "1.0.0", ...label, tagline: label.summary,
      author: { name: "Limix Bot" }, license: "Apache-2.0",
      outcomes: [label.summary], setupMinutes: 1,
      requirements: { apps: [], capabilities: [] },
      team: { name: label.name, brief: workflow },
      agents,
      rooms: [{ key: "creative-room", name: label.name, members: agents.map(({ key }) => key),
        bulletin: workflow, defaultResponder: { kind: "agent", agent: "limix-ui-designer" } }],
      playbooks: [{ key: "creative-workflow", name: locale === "vi" ? "Quy trình sáng tạo" : "Creative workflow",
        summary: label.summary, triggers: ["creative brief", "design review"], instructions: workflow }],
    },
  });
}
