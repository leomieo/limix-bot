import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { accountStorageOverrides } from "./working-storage-accounts.mjs";

test("separates private mounts and grants shared folders per account", async () => {
  const root = await mkdtemp(join(tmpdir(), "limix-account-drive-"));
  const first = "00000000-0000-0000-0000-000000000001";
  const second = "00000000-0000-0000-0000-000000000002";
  const third = "00000000-0000-0000-0000-000000000003";
  const manifest = {
    roots: { cloudDrive: join(root, "vm"), googleDrive: join(root, "google") },
    accounts: [{ id: "a", homes: [first] }, { id: "b", homes: [second] }, { id: "c", homes: [third] }],
    shared: [
      { id: "source", source: "cloudDrive", access: { a: "write", b: "read" } },
      { id: "docs", source: "googleDrive", access: { b: "write" } },
    ],
  };
  try {
    for (const drive of Object.values(manifest.roots)) {
      for (const account of manifest.accounts) await mkdir(join(drive, "accounts", account.id), { recursive: true });
    }
    await mkdir(join(manifest.roots.cloudDrive, "shared", "source"), { recursive: true });
    await mkdir(join(manifest.roots.googleDrive, "shared", "docs"), { recursive: true });

    const configs = await accountStorageOverrides(manifest);
    const volumes = home => configs.get(home).services.home.volumes;
    assert.deepEqual(volumes(first).map(v => [v.target.split("/").at(-1), v.read_only]), [["Private", false], ["source", false], ["Private", false]]);
    assert.deepEqual(volumes(second).map(v => [v.target.split("/").at(-1), v.read_only]), [["Private", false], ["source", true], ["Private", false], ["docs", false]]);
    assert.equal(volumes(third).length, 2);
    assert.equal(volumes(second).filter(v => v.source.endsWith(join("accounts", "a"))).length, 0);
    assert.ok([...configs.values()].every(config => config.services.home.volumes.every(v => !v.bind.create_host_path)));
    await assert.rejects(accountStorageOverrides({ ...manifest, accounts: [...manifest.accounts, { id: "d", homes: [first] }] }), /workspace/);

    await rm(join(manifest.roots.cloudDrive, "accounts", "c"), { recursive: true });
    await symlink(join(manifest.roots.cloudDrive, "accounts", "a"), join(manifest.roots.cloudDrive, "accounts", "c"), "junction");
    await assert.rejects(accountStorageOverrides(manifest), /cannot be links/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
