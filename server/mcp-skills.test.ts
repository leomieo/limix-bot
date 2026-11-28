import { createHash } from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { discoverMcpSkills, listMcpInventory, listMcpSkillDirectory, previewMcpSkill, readMcpSkillResource } from "./mcp-skills.ts";
import type { RemoteMcpSpec } from "./contracts.ts";

const root = "skill://research-notes";
const uri = root + "/SKILL.md";
const text = "---\nname: research-notes\ndescription: Search notes\n---\nSmall guide.";
const frontmatter = { name: "research-notes", description: "Search notes" };
const file = { uri, digest: "sha256:" + createHash("sha256").update(text).digest("hex"), size: Buffer.byteLength(text) };
const entry = { uri, frontmatter, resources: [file] };
const caps = { tools: {}, resources: {}, extensions: { "io.modelcontextprotocol/skills": { directoryRead: true } } };
type Call = { id?: number; method: string; params: { uri?: string; cursor?: string; _meta?: Record<string, unknown> } };
type Response = { result?: unknown; error?: { code: number; message: string }; status?: number };
const closing: (() => Promise<void>)[] = [];
afterEach(async () => { await Promise.all(closing.splice(0).map(close => close())); });
async function fixture(reply: (call: Call) => Response) {
  const calls: { frame: Call; headers: IncomingHttpHeaders }[] = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const frame = JSON.parse(Buffer.concat(chunks).toString()) as Call;
    calls.push({ frame, headers: req.headers });
    const { status, ...body } = reply(frame);
    res.writeHead(status ?? 200, { "content-type": "application/json" });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: frame.id, ...body }));
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  closing.push(async () => { const done = once(server, "close"); server.close(); server.closeAllConnections(); await done; });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No TCP fixture");
  const spec: RemoteMcpSpec = { type: "http", url: "http://127.0.0.1:" + address.port, headers: {} };
  return { calls, spec };
}
function complete(extra: Record<string, unknown>) { return { result: { resultType: "complete", ...extra } }; }
function discovery(capabilities = caps) { return complete({ supportedVersions: ["2026-07-28"], capabilities }); }

it("discovers a real stdio peer, verifies its root and support files, and constrains directory reads", async () => {
  const spec = { command: process.execPath, args: [resolve("examples/hybrid-plugin/research-server.mjs")], env: {} };
  const listing = await discoverMcpSkills("research-mcp", spec);
  expect(listing.capabilities).toMatchObject({ tools: true, skills: true, resources: true, directoryRead: true });
  expect((await listMcpInventory("research-mcp", spec, "tools")).items).toMatchObject([{ name: "lookup_note" }]);
  expect((await listMcpInventory("research-mcp", spec, "resources")).items).toHaveLength(3);
  await expect(listMcpInventory("research-mcp", spec, "prompts")).rejects.toThrow(/Capability unavailable/);
  const revision = listing.skills[0]!.revision!;
  expect(await previewMcpSkill("research-mcp", spec, uri, revision)).toMatchObject({ name: "research-notes", license: "Apache-2.0" });
  await expect(readMcpSkillResource("research-mcp", spec, uri, revision, root + "/unlisted")).rejects.toThrow(/listed supporting file/);
  const directory = await listMcpSkillDirectory("research-mcp", spec, uri, revision, root + "/references");
  expect(directory.resources).toEqual([{ uri: root + "/references/note.md" }]);
  const resource = await readMcpSkillResource("research-mcp", spec, uri, revision, directory.resources[0]!.uri);
  expect(Buffer.from(resource.blob, "base64").toString()).toContain("Delivery");
});

it("paginates without reading files, lazily verifies and caches within one origin", async () => {
  let content = { ...entry };
  const { spec, calls } = await fixture(({method,params}) => {
    switch (method) {
      case "server/discover": return discovery();
      case "skills/list": return complete(params.cursor ? { skills: [entry] } : { skills: [], nextCursor: "next" });
      case "skills/get": return complete({ skill: content });
      default: return complete({ contents: [{ uri, text }], ttlMs: 60_000 });
    }
  });
  const list = await discoverMcpSkills("trusted-label", spec);
  expect(calls.map(c => c.frame.method)).toEqual(["server/discover","skills/list","skills/list"]);
  const revision = list.skills[0]!.revision!;
  await expect(previewMcpSkill("trusted-label", spec, uri, revision)).resolves.toMatchObject({ text, origin: "trusted-label" });
  await previewMcpSkill("trusted-label", spec, uri, revision);
  expect(calls.filter(c => c.frame.method === "resources/read")).toHaveLength(1);
  for (const { frame, headers } of calls) {
    expect(headers["mcp-method"]).toBe(frame.method);
    expect(headers["mcp-protocol-version"]).toBe(frame.params._meta?.["io.modelcontextprotocol/protocolVersion"]);
    if (frame.method === "resources/read") expect(headers["mcp-name"]).toBe(uri);
  }
  await expect(previewMcpSkill("other-label", spec, uri, revision)).rejects.toThrow(/changed/);
  await expect(previewMcpSkill("trusted-label", { ...spec, headers: { authorization: "fixture" } }, uri, revision)).rejects.toThrow(/changed/);
  content = { ...entry, resources: [file, { ...file, uri: root + "/notes.txt" }] };
  await expect(previewMcpSkill("trusted-label", spec, uri, revision)).rejects.toThrow(/changed/);
  expect(calls.filter(c => c.frame.method === "resources/read")).toHaveLength(1);
});

it.each([["wrong bytes", { ...entry }, text.replace("Small", "Large"), /integrity/], ["wrong frontmatter", { ...entry, frontmatter: { ...frontmatter, description:"Spoof" } }, text, /frontmatter/]] as const)(
  "rejects %s", async (_reason, skill, returnedText, error) => {
    const { spec } = await fixture(({method}) => method === "server/discover" ? discovery() : method === "skills/list" ? complete({skills:[skill]})
      : method === "skills/get" ? complete({skill}) : complete({contents:[{uri, text:returnedText}]}));
    const list = await discoverMcpSkills("provider", spec);
    await expect(previewMcpSkill("provider", spec, uri, list.skills[0]!.revision!)).rejects.toThrow(error);
  });

it("legacy initialization retains tools and resources even when it falsely offers the modern extension", async () => {
  const { spec, calls } = await fixture(({method}) => method === "server/discover" ? { status: 400, error:{code:-32601,message:"Unknown method"} } :
    { result:{ capabilities:caps, protocolVersion:"2025-06-18" } });
  expect(await discoverMcpSkills("old", spec)).toMatchObject({ skills: [], capabilities: { skills:false, tools:true, resources:true } });
  expect(calls.map(c => c.frame.method)).toEqual(["server/discover","initialize","notifications/initialized"]);
});

it.each([400,401,403,404,405])("does not downgrade a recognized version error or an HTTP refusal (%s)", async (status) => {
  const { spec,calls } = await fixture(() => ({ status, error: { code:-32022, message:"Version refused" } }));
  await expect(discoverMcpSkills("provider",spec)).rejects.toThrow();
  expect(calls).toHaveLength(1);
});

it("rejects a cursor loop, directory access without the capability, and an unlisted resource", async () => {
  const { spec, calls } = await fixture(({method}) => method === "server/discover" ? discovery({...caps,extensions:{"io.modelcontextprotocol/skills":{directoryRead:false}}})
    : method === "skills/get" ? complete({skill:entry}) : complete({skills:[],nextCursor:"loop"}));
  await expect(discoverMcpSkills("provider",spec)).rejects.toThrow(/cursor/);
  await expect(listMcpSkillDirectory("provider",spec,uri,"0".repeat(64),root)).rejects.toThrow(/directory reads/);
  expect(calls.some(c => c.frame.method === "resources/directory/read")).toBe(false);
  await expect(readMcpSkillResource("provider",spec,uri,"0".repeat(64),root+"/not-listed")).rejects.toThrow();
  expect(calls.some(c => c.frame.method === "resources/read")).toBe(false);
});
