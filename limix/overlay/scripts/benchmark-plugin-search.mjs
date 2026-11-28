import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { searchPluginResource } from "../server/plugin-passages.ts";
import { nativePassages } from "../server/mcp-native-response.ts";

assert.deepEqual(nativePassages("backend-check", () => "a\nb", "b"), [1], "Build the Rust WASM artifact first");
const corpus = Array.from({length:3600}, (_,line) => line % 9 === 0
  ? "Chi phí đổi vé " + line : "Reference entry for case " + line + " includes date and source").join("\n");
const queries = ["chi phí", "REFERENCE source", "đổi vé", "absent"];
for (const q of queries) assert.deepEqual(searchPluginResource("parity",corpus,q,true),searchPluginResource("parity",corpus,q,false));
const now = performance.now.bind(performance);
function time(queries, key, native) {
  const start = now();
  for (const query of queries) searchPluginResource(key,corpus,query,native);
  return now() - start;
}
const samples = {scan:[], indexed:[], firstRust:[], firstTs:[]};
for (let round=0;round<40;round++) {
  const key = "revision-" + round;
  samples.firstRust.push(time(queries.slice(0,1),key,true));
  samples.firstTs.push(time(queries.slice(0,1),key,false));
  for (const name of round % 2 ? ["scan","indexed"] : ["indexed","scan"]) {
    samples[name].push(time(queries,key,name === "indexed"));
  }
}
function median(raw) {
  const sorted = raw.toSorted((a,b)=>a-b);
  return Number(((sorted[19]+sorted[20])/2).toFixed(3));
}
console.log(JSON.stringify({platform:process.platform,arch:process.arch,node:process.version,bytes:Buffer.byteLength(corpus),
  rounds:40,queriesPerWarmBatch:queries.length,medianMs:Object.fromEntries(Object.entries(samples).map(([name,times])=>[name,median(times)]))},null,2));
