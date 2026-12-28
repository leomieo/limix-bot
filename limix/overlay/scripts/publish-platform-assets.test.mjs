import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plannedAssets, compareVersion, checkReleaseTarget, uploadPlan, assetDigest, waitForRelease } from "./publish-platform-assets.mjs";

const sha = "a".repeat(40), other = "b".repeat(40);
test("core assets do not include Mac and Mac assets do not include core", () => {
  const dir = mkdtempSync(join(tmpdir(), "limix-pub-"));
  const core = ["LimixBot-setup.exe", "LimixBot-Linux-x64.AppImage", "LimixBot-Linux-x64.deb", "latest.yml", "latest-linux.yml"];
  const mac = ["LimixBot-Apple-Silicon.dmg", "LimixBot-Intel.dmg", "latest-mac.yml"];
  try {
    for (const name of [...core, ...mac]) writeFileSync(join(dir, name), name);
    assert.deepEqual(plannedAssets(dir, "core"), core.sort());
    assert.deepEqual(plannedAssets(dir, "macos"), mac.sort());
    assert.throws(() => plannedAssets(dir, "all"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("partial platform set fails; an older version sorts lower", () => {
  const dir = mkdtempSync(join(tmpdir(), "limix-pub-"));
  try { writeFileSync(join(dir, "latest.yml"), ""); assert.throws(() => plannedAssets(dir, "core")); }
  finally { rmSync(dir, { recursive: true, force: true }); }
  assert.equal(compareVersion("0.3.192", "0.3.193"), -1);
  assert.equal(compareVersion("0.3.193", "0.3.193"), 0);
  assert.throws(() => compareVersion("0.3.193-preview", "0.3.192"));
});
test("requires an exact revision and never accepts untagged stable or prerelease", () => {
  assert.doesNotThrow(() => checkReleaseTarget({ draft: true, target_commitish: sha }, null, sha));
  assert.doesNotThrow(() => checkReleaseTarget({ draft: false }, sha, sha));
  assert.throws(() => checkReleaseTarget({ draft: false }, null, sha));
  assert.throws(() => checkReleaseTarget({ draft: false }, other, sha));
  assert.throws(() => checkReleaseTarget({ draft: true, target_commitish: other }, null, sha));
  assert.throws(() => checkReleaseTarget({ prerelease: true }, sha, sha));
});
test("retries only missing assets; never clobbers different or unverifiable bytes", () => {
  const dir = mkdtempSync(join(tmpdir(), "limix-pub-"));
  try {
    writeFileSync(join(dir, "a.exe"), "a");
    writeFileSync(join(dir, "b.exe"), "b");
    const assets = [{ name: "a.exe", digest: assetDigest(join(dir, "a.exe")) }];
    assert.deepEqual(uploadPlan(assets, dir, ["a.exe", "b.exe"]), ["b.exe"]);
    assert.throws(() => uploadPlan(assets, dir, ["a.exe", "b.exe"], true));
    assert.throws(() => uploadPlan([{ name: "a.exe", digest: "sha256:wrong" }], dir, ["a.exe"]));
    assert.throws(() => uploadPlan([{ name: "a.exe" }], dir, ["a.exe"]));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("reconciles a delayed draft with bounded read-only retries", () => {
  let calls = 0; const delays = []; const draft = { draft: true, target_commitish: sha };
  assert.equal(waitForRelease(() => ++calls === 3 ? draft : null, ms => delays.push(ms)), draft);
  assert.deepEqual(delays, [5000, 5000]);
  checkReleaseTarget(draft, null, sha);
  assert.throws(() => checkReleaseTarget({ ...draft, target_commitish: other }, null, sha));
  calls = 0; delays.length = 0;
  assert.equal(waitForRelease(() => { calls++; return null; }, ms => delays.push(ms)), null);
  assert.equal(calls, 7); assert.equal(delays.length, 6);
});
