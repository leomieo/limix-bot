import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const parent = join(homedir(), ".limix-engines", "sculta");
const target = join(parent, "0.4.6");
const mode = process.argv[2];
const lockfile = new URL("package-lock.json", import.meta.url);
async function verify(directory) {
  const check = spawnSync(process.execPath, [join(directory, "node_modules/sculta-3d/bin/sculta.mjs"), "--version"], {
    encoding: "utf8", timeout: 5000, windowsHide: true,
  });
  if (check.status !== 0 || check.stdout.trim() !== "sculta 0.4.6") throw Error("Version probe failed");
}
async function existingInstallation() {
  try {
    if (await readFile(join(target, "package-lock.json"), "utf8") !== await readFile(lockfile, "utf8")) {
      throw Error("Existing installation differs");
    }
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
  await verify(target);
  return true;
}
if (mode === "remove") {
  const meta = JSON.parse(await readFile(join(target,"package.json"), "utf8"));
  if (meta.name !== "limix-sculta-runtime") throw Error("Unexpected installation");
  await rm(target,{recursive:true});
} else if (mode === "setup") {
  if (await existingInstallation()) { console.log(target); process.exit(0); }
  await mkdir(parent,{recursive:true});
  const stage = await mkdtemp(join(parent,".install-"));
  try {
    for (const file of ["package.json","package-lock.json"]) await copyFile(new URL(file,import.meta.url),join(stage,file));
    const npm = process.env.npm_execpath;
    if (!npm) throw Error("Run through npm run setup.");
    const install = spawnSync(process.execPath,[npm,"ci","--ignore-scripts","--no-fund","--no-audit","--workspaces=false"],{cwd:stage,stdio:"inherit",windowsHide:true});
    if (install.status !== 0) throw Error("Installation failed");
    await verify(stage);
    try { await rename(stage,target); }
    catch (e) {
      if (!["EEXIST","ENOTEMPTY","EPERM"].includes(e.code)) throw e;
      const installed = await readFile(join(target,"package-lock.json"),"utf8");
      if (installed !== await readFile(join(stage,"package-lock.json"),"utf8")) throw Error("Existing installation differs");
    }
    console.log(target);
  } finally { await rm(stage,{recursive:true,force:true}); }
} else throw Error("Choose setup or remove.");
