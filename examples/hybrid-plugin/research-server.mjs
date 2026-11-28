import { createHash } from "node:crypto";
import { createInterface } from "node:readline";

const skill = "skill://research-notes/SKILL.md";
const reference = "skill://research-notes/references/note.md";
const vietnamese = "skill://research-notes/README.vi.md";
const frontmatter = { name: "research-notes", description: "Look up demonstration research notes and cite their source.", license: "Apache-2.0" };
const notes = { delivery: "Delivery usually takes three business days.", returns: "Return requests are accepted within 14 days." };
const files = new Map([
  [skill, "---\nname: research-notes\ndescription: Look up demonstration research notes and cite their source.\nlicense: Apache-2.0\n---\n\nUse lookup_note to find the requested fact. Cite the matching note and ask for clarification when none matches.\n"],
  [reference, Object.values(notes).join("\n") + "\n"],
  [vietnamese, "# Tra cứu ghi chú nghiên cứu\n\nChọn lookup_note để tra ví dụ về giao hàng hoặc đổi trả. Tham số topic nhận delivery hoặc returns. Dữ liệu minh họa được lưu cục bộ.\n"],
]);
const manifest = { uri: skill, frontmatter, resources: [...files].map(([uri, bytes]) => ({
  uri, size: Buffer.byteLength(bytes), digest: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
})) };
const extension = { "io.modelcontextprotocol/skills": { directoryRead: true } };
const info = { name: "research-mcp", version: "1.0.0" };
const tool = { name: "lookup_note", description: "Look up a sample delivery or returns policy.", inputSchema: {
  type: "object", properties: { topic: { type: "string", enum: Object.keys(notes) } }, required: ["topic"], additionalProperties: false,
} };

function answer(method, params) {
  if (method === "initialize") return { protocolVersion: "2025-06-18", serverInfo: info, capabilities: { tools: {}, resources: {} } };
  if (method === "server/discover") return { supportedVersions: ["2026-07-28"], capabilities: { resources: {}, tools: {}, extensions: extension },
    _meta: { "io.modelcontextprotocol/serverInfo": info } };
  if (method === "skills/list") return { skills: [manifest] };
  if (method === "skills/get" && params.uri === skill) return { skill: manifest };
  if (method === "tools/list") return { tools: [tool] };
  if (method === "tools/call" && params.name === tool.name && Object.hasOwn(notes, params.arguments?.topic)) {
    return { content: [{ type: "text", text: notes[params.arguments.topic] }] };
  }
  if (method === "resources/list") return { resources: [...files.keys()].map(uri => ({ uri, name: uri.split("/").at(-1), mimeType: "text/markdown" })) };
  if (method === "resources/read" && files.has(params.uri)) return { contents: [{ uri: params.uri, text: files.get(params.uri), mimeType: "text/markdown" }] };
  if (method === "resources/directory/read" && params.uri === "skill://research-notes") return { resources: [
    { name: "SKILL.md", uri: skill, mimeType: "text/markdown" }, { name: "README.vi.md", uri: vietnamese, mimeType: "text/markdown" },
    { name: "references", uri: "skill://research-notes/references", mimeType: "inode/directory" },
  ] };
  if (method === "resources/directory/read" && params.uri === "skill://research-notes/references") {
    return { resources: [{ name: "note.md", uri: reference, mimeType: "text/markdown" }] };
  }
  throw new Error(["skills/get", "tools/call", "resources/read", "resources/directory/read"].includes(method) ? "Invalid params" : "Method not found");
}

for await (const line of createInterface({ input: process.stdin })) {
  let frame;
  try { frame = JSON.parse(line); } catch { continue; }
  if (frame?.id === undefined) continue;
  const { id, method, params = {} } = frame;
  let reply;
  try {
    const result = answer(method, params);
    if (params._meta?.["io.modelcontextprotocol/protocolVersion"] === "2026-07-28") result.resultType = "complete";
    reply = { jsonrpc: "2.0", id, result };
  } catch (error) {
    reply = { jsonrpc: "2.0", id, error: { code: error.message === "Invalid params" ? -32602 : -32601, message: error.message } };
  }
  process.stdout.write(JSON.stringify(reply) + "\n");
}
