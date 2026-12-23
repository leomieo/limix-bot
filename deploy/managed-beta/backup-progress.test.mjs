import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { backupWithProgress } from "./backup-progress.mjs";

test("the backup worker saves a restorable archive and reports completion", async () => {
  const root = await mkdtemp(join(tmpdir(), "limix-backup-progress-"));
  try {
    const source = join(root, "data"), restored = join(root, "restore");
    const archive = join(root, "data.tgz"), status = join(root, "status.json"), ticket = randomUUID();
    await mkdir(source); await mkdir(restored);
    const fixture = Buffer.alloc(4 * 1024 * 1024, 119);
    await writeFile(join(source, "fixture.bin"), fixture);
    const script = "await (" + backupWithProgress.toString() + ")(...process.argv.slice(1))";
    execFileSync(process.execPath, ["--input-type=module", "-e", script, "--", source, archive, status, ticket]);
    const p = JSON.parse(await readFile(status, "utf8"));
    assert.equal(p.ticket, ticket);
    assert.equal(p.phase, "complete");
    assert.equal(p.percent, 100);
    await assert.rejects(stat(archive + ".partial"), { code: "ENOENT" });
    execFileSync("tar", ["-xzf", archive, "-C", restored]);
    assert.deepEqual(await readFile(join(restored, "fixture.bin")), fixture);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("failed archive creation never reports 100 or leaves a final archive", async () => {
  const root = await mkdtemp(join(tmpdir(), "limix-backup-progress-"));
  try {
    const archive = join(root, "data.tgz"), status = join(root, "status.json"), ticket = randomUUID();
    await assert.rejects(backupWithProgress(join(root,"missing-source"), archive, status, ticket), /tar failed/);
    const p = JSON.parse(await readFile(status, "utf8"));
    assert.deepEqual({ phase:p.phase, percent:p.percent }, { phase:"error", percent:null });
    await assert.rejects(stat(archive), { code: "ENOENT" });
  } finally { await rm(root, { recursive: true, force: true }); }
});
