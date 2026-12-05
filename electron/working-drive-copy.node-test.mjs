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

test("uses the selected Limix account for remote operations and rejects account changes", async () => {
  const origin = "https://cloud.test";
  let account = "limix:alice";
  const requests = [];
  const drive = cloudDriveCopy({
    cloudOrigin: () => origin,
    cloudAccount: () => ({
      state: () => ({ account: { id: account } }),
      homeTarget: () => ({ origin }),
      pairHome: async () => ({ origin, code: "fixture-code" }),
    }),
    async fetch(input, init) {
      requests.push(input);
      if (input.endsWith("/api/auth/pair")) return Response.json({ token: "fixture-session" });
      assert.equal(init.headers.authorization, "Bearer fixture-session");
      return Response.json({ result: { content: [] } });
    },
  });
  const folder = { account, source: "cloudDrive", path: "Private" };
  const operation = { action: "list_files" };
  await drive.runWorkingDrive(folder, operation, new AbortController().signal);
  account = "limix:bob";
  await assert.rejects(drive.runWorkingDrive(folder, operation, new AbortController().signal), /Sign in/);
  account = folder.account;
  await assert.rejects(drive.runWorkingDrive(folder, operation, AbortSignal.abort()));
  assert.deepEqual(requests.map(url => new URL(url).pathname), ["/api/auth/pair", "/api/working-drive-file"]);
});

test("sends one file in ordered segments with its original filename", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "limix-segmented-copy-"));
  try {
    const archive = join(fixture, "source.zip");
    await writeFile(archive, "abcdefg");
    const chunks = [];
    const actions = cloudDriveCopy({
      cloudOrigin: () => "https://cloud.test",
      cloudAccount: () => ({ state: () => ({ account: { id: "owner" } }) }),
      dialog: { showOpenDialog: async () => ({ filePaths: [archive] }) },
      async fetch(input, options) {
        const url = new URL(input);
        if (url.pathname === "/api/working-folders") return Response.json({ directories: [], writable: true });
        if (url.pathname === "/api/working-drive-import") return Response.json({ id: "copy", chunkBytes: 3 });
        if (options.method === "PUT") {
          assert.equal(url.searchParams.get("path"), "source.zip");
          assert.equal(options.headers["x-limix-file-total"], "7");
          const offset = Number(options.headers["x-limix-file-offset"]);
          assert.equal(offset, chunks.join("").length);
          chunks.push(options.body.toString());
          return Response.json({ nextOffset: offset + options.body.length });
        }
        assert.deepEqual(chunks, ["abc", "def", "g"]);
        return Response.json({ path: "/mnt/cloud/Private/Files-copy", files: 1 });
      },
    });
    assert.equal((await actions.copy("cloudDrive", "Private", "files")).files, 1);
  } finally {
    await rm(fixture, { force: true, recursive: true });
  }
});
