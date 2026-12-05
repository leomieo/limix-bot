import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { cloudDriveCopy } from "./working-drive-copy.mjs";

test("copies a picked project into My Cloud without deleting the original", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "limix-local-copy-"));
  try {
    const project = join(fixture, "Project");
    await mkdir(join(project, "src"), { recursive: true });
    await mkdir(join(project, "node_modules"));
    await writeFile(join(project, "src", "main.txt"), "abc");
    await writeFile(join(project, "node_modules", "dependency.txt"), "ignored");
    const requests = [];
    let account = "owner";
    const actions = cloudDriveCopy({
      cloudOrigin: () => "https://cloud.test",
      cloudAccount: () => ({ state: () => ({ account: { id: account } }) }),
      dialog: { showOpenDialog: async () => ({ filePaths: [project] }) },
      checkFolder: async () => ({ refusal: null }),
      async fetch(input, options) {
        const url = new URL(input);
        assert.equal(url.origin, "https://cloud.test");
        assert.equal(options.credentials, "include");
        assert.equal(options.redirect, "error");
        requests.push([options.method, url.pathname, url.searchParams.get("path")]);
        if (url.pathname === "/api/working-folders") return Response.json({ directories: [], writable: true });
        if (url.pathname === "/api/working-drive-import") {
          assert.deepEqual(JSON.parse(options.body), { source: "cloudDrive", folder: "Private", name: "Project" });
          return Response.json({ id: "copy" });
        }
        if (options.method === "PUT") {
          assert.equal(options.body.toString(), "abc");
          assert.equal(options.headers["x-limix-file-size"], "3");
          return Response.json({ ok: true });
        }
        return Response.json({ path: "/mnt/cloud/Private/Project-copy", files: 1 });
      },
    });
    const result = await actions.copy("cloudDrive", "Private", "directory");
    assert.equal(result.skipped, 1);
    assert.equal(result.files, 1);
    assert.equal(await readFile(join(project, "src", "main.txt"), "utf8"), "abc");
    assert.deepEqual(requests.map(([method, , path]) => [method, path]), [["GET", null], ["POST", null], ["PUT", "src/main.txt"], ["POST", null]]);
    account = "";
    await assert.rejects(actions.copy("cloudDrive", "Private", "directory"), /Sign in/);
  } finally {
    await rm(fixture, { force: true, recursive: true });
  }
});
