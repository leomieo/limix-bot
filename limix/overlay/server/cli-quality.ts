import { z } from "zod";
import type { CliContract } from "../shared/cli-contract.ts";
import { officeContract } from "../shared/cli-contract.ts";
import { cliManifest } from "./cli-package.ts";
import { invocationSchema, runSandbox } from "./cli-sandbox.ts";
import { reviewManifest } from "./hybrid-plugin-manifest.ts";

export const qualitySchema = z.object({
  testedAt:z.string().datetime(), passedCases:z.number().int().min(2).max(12), elapsedMs:z.number().int().nonnegative(),
  threshold:z.number().min(0).max(100), score:z.number().min(0).max(100), sha256:z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export function reviewedCliDigest(contract:CliContract) {
  return reviewManifest(cliManifest(contract)).sha256;
}
export async function evaluateCli(contract:CliContract, signal?:AbortSignal) {
  const start = performance.now();
  const manifest = cliManifest(contract);
  const revision = reviewManifest(manifest);
  if (revision.warnings.length) throw Error("CLI_SECURITY_FAILED");
  const suite = await runSandbox(contract,undefined,signal);
  if (!("passed" in suite)) throw Error("CLI_TEST_FAILED");
  const sample = contract.cases[0]!;
  invocationSchema.parse({plugin_id:manifest.id,sha256:revision.sha256,text:sample.text});
  const actual = await runSandbox(contract,sample.text,signal);
  if (contract.slug === officeContract.slug ? !("odt" in actual) : !("result" in actual) || actual.result !== sample.expected) throw Error("CLI_CONTRACT_FAILED");
  const elapsedMs = Math.round(performance.now()-start);
  const hasDocs = ["vi-guide","hybrid-policy","cli-contract"].every(name=>manifest.components.resources.some(r=>r.name===name))
    && manifest.components.skills.some(skill=>skill.content.includes("## Verification"));
  const points = {sandboxAndScan:25, verifiedCases:25, repeatedSample:15, agentContract:15, latency:elapsedMs <= 10000 ? 10 : 0, hybridDocs:hasDocs ? 10 : 0};
  const score = Object.values(points).reduce((sum,value)=>sum+value,0);
  const threshold = z.coerce.number().int().min(0).max(100).parse(process.env.LIMIX_CLI_MIN_SCORE ?? 85);
  if (score < threshold) throw Error("CLI_SCORE_BELOW_THRESHOLD");
  const quality = qualitySchema.parse({testedAt:new Date().toISOString(),passedCases:suite.passed,sha256:revision.sha256,elapsedMs,threshold,score});
  return {manifest,quality};
}
