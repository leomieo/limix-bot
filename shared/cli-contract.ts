export const cliImage = "python@sha256:c5ba3deef00c7758561a0f03c26f44f10589263d40e732b8748e0d1f38f6dd89";
export const cliExample = {
  slug: "normalize-label", version: "1.0.0",
  source: "def normalize_label(text):\n    return text.strip().casefold()\n",
  cases: [{ text: "  Limix Bot  ", expected: "limix bot" }, { text: "ĐỒ HỌA", expected: "đồ họa" }],
};
export const officeRevision = "34f519533bc175d2fe287ab8316b0dd99bb9cc43";
export const officeChecksum = "8efb952445992bd0e5718dc9fec2188dc7863f268c6ebd81f21f3e0b86c3b20c";
export const officeContract = {
  slug: "libreoffice-writer", version: "1.0.1",
  source: "https://github.com/HKUDS/CLI-Anything/tree/" + officeRevision + "/libreoffice/agent-harness",
  cases: [{text:"Chào Limix",expected:"Chào Limix"}, {text:"<text> & report",expected:"<text> & report"}],
};
export type CliContract = typeof cliExample;
export const cliToolSchema = {
  type: "object", additionalProperties: false,
  properties: {
    plugin_id: { type: "string", pattern: "^cli[.][a-z][a-z0-9-]{0,47}$" },
    sha256: { type: "string", pattern: "^[0-9a-f]{64}$" },
    text: { type: "string", maxLength: 8192 },
  },
  required: ["plugin_id", "sha256", "text"],
};
