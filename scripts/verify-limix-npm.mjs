import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const directory = process.argv[2];
assert(directory, "Pass the unpacked npm package directory");
const expectedVersion = process.argv[3];
const root = "https://github.com/leomieo/limix-bot";
const manifest = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
const readme = readFileSync(join(directory, "README.md"), "utf8");

assert.equal(manifest.name, "limixbot");
if (expectedVersion) assert.equal(manifest.version, expectedVersion);
assert.equal(manifest.repository.url, root + ".git");
assert.equal(manifest.homepage, root + "#readme");
assert.equal(manifest.bugs.url, root + "/issues");
assert.equal(manifest.bin.limixbot, "cli.js");
assert.equal(manifest.license, "Apache-2.0");
assert(readFileSync(join(directory, "LICENSE"), "utf8").includes("Apache License"));
assert(readFileSync(join(directory, "NOTICE"), "utf8").trim());

const urls = [...readme.matchAll(/\[[^\]\n]+\]\(([^)\n]+)\)/g)].map(match => match[1]);
const guides = ["cli-onboarding", "headless-cli", "self-hosting"].map(name => root + "/blob/main/docs/" + name + ".md");
for (const guide of guides) assert(urls.includes(guide), "Missing npm guide " + guide);
for (const url of urls) {
  assert(!/\s/.test(url), "Whitespace in npm README link");
  assert(url.startsWith(root + "/"), "Unexpected npm README repository: " + url);
}
console.log("PASS npm package " + manifest.version + ": metadata, licenses and " + urls.length + " README links");
