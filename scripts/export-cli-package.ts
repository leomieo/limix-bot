import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cliExample, officeContract } from "../shared/cli-contract.ts";
import { cliManifest } from "../server/cli-package.ts";
import { contractSchema, pythonHarness, runSandbox } from "../server/cli-sandbox.ts";

const [input, destination] = process.argv.slice(2);
if (!input || !destination) throw Error("Usage: export-cli-package.ts example|office|CONTRACT.json OUTPUT_DIRECTORY");
const contract = contractSchema.parse(input === "example" ? cliExample : input === "office" ? officeContract : JSON.parse(readFileSync(input,"utf8")));
const manifest = cliManifest(contract);
const checks = await runSandbox(contract);
mkdirSync(destination,{recursive:true});
const dir = mkdtempSync(join(resolve(destination),manifest.id+"-"));
const skill = join(dir,"skills",contract.slug);
for (const part of ["references","assets"]) mkdirSync(join(skill,part),{recursive:true});
writeFileSync(join(dir,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
writeFileSync(join(dir,"contract.json"),JSON.stringify(contract,null,2)+"\n");
writeFileSync(join(skill,"SKILL.md"),manifest.components.skills[0]!.content+"\n");
for (const [id,path] of [["vi-guide","references/vi.md"],["hybrid-policy","assets/hybrid-policy.json"]]) {
  writeFileSync(join(skill,path!),manifest.components.resources.find(item=>item.name===id)!.content+"\n");
}
if (contract.slug !== officeContract.slug) writeFileSync(join(dir,"cli.py"),pythonHarness.replace('package = payload["package"]', 'package = json.loads(bytes.fromhex("' + Buffer.from(JSON.stringify(contract)).toString("hex") + '"))'));
console.log(JSON.stringify({directory:dir,checks,status:"pending-human-review"}));
