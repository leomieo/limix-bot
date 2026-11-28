import { nativePassages } from "./mcp-native-response.ts";

const words = (line: string) => line.match(/[\p{L}\p{N}]+/gu) ?? [];

export function searchPluginResource(key: string, text: string, query: string, native = process.env.LIMIX_PLUGIN_SEARCH !== "typescript") {
  const lines = text.split(/\r?\n/);
  const normalize = (line: string) => line.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  const normalizedQuery = normalize(query);
  let hits = native && text.length >= 8192 ? nativePassages(key, () => lines.map(normalize).join("\n"), normalizedQuery) : undefined;
  if (!hits) {
    const terms = new Set(words(normalizedQuery));
    hits = lines.map((line, index) => {
      const matched = new Set(words(normalize(line)).filter(word => terms.has(word)));
      return { index, score: matched.size };
    }).filter(hit => hit.score).sort((a,b) => b.score - a.score || a.index - b.index).slice(0,3).map(hit => hit.index);
  }
  return hits.map(index => ({line:index+1, text:Array.from(lines[index]!).slice(0,1600).join("")}));
}
