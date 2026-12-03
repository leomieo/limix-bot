import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const fixture = mkdtempSync(join(tmpdir(), "limix-knowledge-bench-"));
process.env.OMB_DATA_DIR = fixture;
const { KnowledgeVault } = await import("./core.ts");
const vault = new KnowledgeVault(fixture);
const scope = { workspaceId: "bench", ownerId: "person", botId: "one" };
const count = 200;
try {
  const begin = performance.now();
  for (let n = 0; n < count; n++) vault.execute(scope, "create", {
    title: "Research " + n, body: "Limix Knowledge Engine\n" + ("Nghiên cứu quy trình giao hàng. ".repeat(40)) + "\nFact for reference" + n,
  });
  const writeMs = performance.now() - begin;
  vault.execute(scope, "search", { query: "reference199" });
  const durations: number[] = [];
  let topOne = 0;
  for (let n = 0; n < count; n++) {
    const start = performance.now();
    const results = vault.search(scope, { query: "reference" + n, token_budget: 128 }).results;
    durations.push(performance.now() - start);
    if (results[0]?.title === "Research " + n) topOne++;
  }
  durations.sort((a, b) => a - b);
  console.log(JSON.stringify({ node: process.version, platform: process.platform, documents: count, queries: count, top_one_correct: topOne,
    note_bytes: vault.stats(scope).bytes, total_create_ms: Math.round(writeMs), bm25_p50_ms: +durations[Math.floor(count * 0.5)].toFixed(2),
    bm25_p95_ms: +durations[Math.floor(count * 0.95)].toFixed(2), workload: "Warm FTS5, exact unique reference per note" }));
} finally { vault.close(); rmSync(fixture, { recursive: true, force: true }); }
