import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PENDING = "Windows and Linux are available first. macOS is pending verification and will be added from this exact revision.";
const COMPLETE = "Windows, Linux and both macOS architectures have been verified and published.";
const SHA = /^[0-9a-f]{40}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
export function plannedAssets(dir, mode) {
  if (!["core", "macos"].includes(mode)) throw new Error("Unknown release lane");
  const allowed = mode === "core"
    ? /^(?:latest(?:-linux)?\.yml|[^/]+\.(?:exe|AppImage|deb)(?:\.blockmap)?)$/
    : /^(?:latest-mac\.yml|[^/]+\.(?:dmg|zip)(?:\.blockmap)?)$/;
  const names = readdirSync(dir).filter(n => allowed.test(n) && statSync(join(dir, n)).isFile()).sort();
  const required = mode === "core"
    ? ["LimixBot-setup.exe", "LimixBot-Linux-x64.AppImage", "LimixBot-Linux-x64.deb", "latest.yml", "latest-linux.yml"]
    : ["LimixBot-Apple-Silicon.dmg", "LimixBot-Intel.dmg", "latest-mac.yml"];
  if (required.some(n => !names.includes(n))) throw new Error("Incomplete verified platform artifacts");
  return names;
}
export function compareVersion(a, b) {
  if (!VERSION.test(a) || !VERSION.test(b)) throw new Error("Expected a stable numeric version");
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return Math.sign(x[i] - y[i]);
  return 0;
}
export function checkReleaseTarget(release, tagCommit, sha) {
  if (!SHA.test(sha)) throw new Error("Expected an exact commit");
  if (release.prerelease) throw new Error("Refusing a prerelease");
  if (tagCommit !== null) {
    if (tagCommit !== sha) throw new Error("Release tag points to a different revision");
  } else if (!release.draft || release.target_commitish !== sha) {
    throw new Error("No tag and draft target is not the exact revision");
  }
}
export function assetDigest(file) {
  return "sha256:" + createHash("sha256").update(readFileSync(file)).digest("hex");
}
export function uploadPlan(assets, dir, names, stableCore = false) {
  const missing = [];
  for (const name of names) {
    const entry = assets.find(a => a.name === name);
    if (!entry) {
      if (stableCore) throw new Error("Refusing to change an already published core release: " + name);
      missing.push(name);
    } else if (!entry.digest || entry.digest !== assetDigest(join(dir, name))) {
      throw new Error("Existing asset differs or has no digest: " + name);
    }
  }
  return missing;
}

function gh(args, { optional404 = false } = {}) {
  try { return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 }); }
  catch (error) {
    if (optional404 && /HTTP 404\b|Not Found/i.test(String(error.stderr))) return null;
    throw error;
  }
}
function api(repo, path, optional404 = false) {
  const result = gh(["api", "repos/" + repo + "/" + path], { optional404 });
  return result === null ? null : JSON.parse(result);
}
function findRelease(repo, tag) {
  return api(repo, "releases/tags/" + tag, true) ?? api(repo, "releases?per_page=100").find(r => r.tag_name === tag) ?? null;
}
// GitHub may take a short time to expose a newly created draft through the
// release lookup APIs. Never create a second draft as a retry.
export function waitForRelease(lookup, pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)) {
  for (let attempt = 0; attempt < 7; attempt++) {
    const release = lookup();
    if (release) return release;
    if (attempt < 6) pause(5000);
  }
  return null;
}
function tagCommit(repo, tag) {
  const ref = api(repo, "git/ref/tags/" + tag, true);
  if (!ref) return null;
  let object = ref.object;
  for (let depth = 0; object.type === "tag" && depth < 4; depth++) {
    object = api(repo, "git/tags/" + object.sha).object;
  }
  if (object.type !== "commit") throw new Error("Tag does not reference a commit");
  return object.sha;
}

export function publish(mode, dir, sha, repo = process.env.GITHUB_REPOSITORY) {
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !SHA.test(sha)) throw new Error("Expected repository and revision");
  const names = plannedAssets(dir, mode);
  const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version;
  if (!VERSION.test(version)) throw new Error("Stable numeric version required");
  const tag = "v" + version;
  let release = findRelease(repo, tag);
  const scratch = mkdtempSync(join(tmpdir(), "limix-release-notes-"));
  try {
    if (mode === "core") {
      const latest = api(repo, "releases/latest", true);
      if (latest && /^v\d+\.\d+\.\d+$/.test(latest.tag_name) && compareVersion(latest.tag_name.slice(1), version) > 0) {
        throw new Error("Refusing to publish an older version");
      }
      if (!release) {
        const existingTag = tagCommit(repo, tag);
        if (existingTag !== null && existingTag !== sha) throw new Error("Version tag already exists on a different revision");
        const notes = execFileSync(process.execPath, [fileURLToPath(new URL("./limix-release-body.mjs", import.meta.url)), version], { encoding: "utf8" });
        const noteFile = join(scratch, "notes.md");
        writeFileSync(noteFile, notes + "\n\n" + PENDING + "\n");
        gh(["release", "create", tag, "--repo", repo, "--draft", "--title", "Limix Bot " + version, "--notes-file", noteFile, "--target", sha]);
        release = waitForRelease(() => findRelease(repo, tag));
        if (!release) throw new Error("Release could not be found after draft creation; retry the publish job without creating another release");
      }
    } else if (!release || release.draft || release.prerelease) {
      throw new Error("The matching stable core release must exist first");
    }
    checkReleaseTarget(release, tagCommit(repo, tag), sha);
    const missing = uploadPlan(release.assets, dir, names, mode === "core" && !release.draft);
    if (missing.length) gh(["release", "upload", tag, "--repo", repo, ...missing.map(name => join(dir, name))]);
    // Confirm every asset by digest after an interrupted upload or a retry.
    release = findRelease(repo, tag);
    if (!release) throw new Error("Release vanished");
    if (uploadPlan(release.assets, dir, names, false).length) throw new Error("Uploaded assets not complete");
    checkReleaseTarget(release, tagCommit(repo, tag), sha);
    if (mode === "core" && release.draft) {
      const latest = api(repo, "releases/latest", true);
      if (latest && /^v\d+\.\d+\.\d+$/.test(latest.tag_name) && compareVersion(latest.tag_name.slice(1), version) > 0) throw new Error("Newer stable release appeared");
      gh(["release", "edit", tag, "--repo", repo, "--draft=false", "--latest"]);
    } else if (mode === "macos" && (release.body ?? "").includes(PENDING)) {
      const file = join(scratch, "notes.md");
      writeFileSync(file, release.body.replace(PENDING, COMPLETE));
      gh(["release", "edit", tag, "--repo", repo, "--notes-file", file]);
    }
    console.log("Verified and published " + tag + " " + mode + " from " + sha);
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  publish(process.argv[2], process.argv[3], process.argv[4]);
}
