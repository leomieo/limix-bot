import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
const { loadSculta } = await import(pathToFileURL(join(process.argv[2], "lib/edge.mjs")).href);

let input = "";
for await (const chunk of process.stdin) input += chunk;
const { script, unit, formats, size, asset } = JSON.parse(input);
try {
  const module = await WebAssembly.compile(await readFile(join(process.argv[2], "wasm/sculta.wasm")));
  if (WebAssembly.Module.imports(module).length) throw Error("Unexpected engine host imports");
  const session = (await loadSculta(module)).createSession();
  if (asset) {
    const bytes = Buffer.from(asset.bytes, "base64");
    const ext = asset.filename.split(".").at(-1);
    if (ext === "glb" && (bytes.length < 20 || bytes.toString("ascii",0,4) !== "glTF" ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length)) throw Error("GLB không hợp lệ.");
    if (ext === "obj" && !/^v[ \t]+[-+0-9.]/m.test(bytes.toString("utf8"))) throw Error("OBJ không hợp lệ.");
    if (ext === "stl" && !(bytes.length >= 84 && bytes.length === 84 + bytes.readUInt32LE(80)*50) && !/^solid\s/i.test(bytes.toString("utf8",0,100))) throw Error("STL không hợp lệ.");
    session.insertAsset(asset.filename, bytes);
  }
  const evaluated = session.eval(script, { strict: true, unit });
  if (!evaluated.ok) throw Error(evaluated.text);
  const { parts } = session.inspect();
  const entries = Object.entries(parts);
  if (!entries.length || entries.some(([, p]) => !p.watertight || p.non_manifold_edges || p.boundary_edges || p.degenerate_faces || p.nan_verts || !p.consistent_winding)) {
    throw Error("Mô hình trống hoặc có lỗi hình học.");
  }
  const report = { unit: session.features(entries[0][0]).unit, parts, lint: session.lint(), warnings: evaluated.warnings };
  const files = {};
  let total = 0;
  for (const format of formats) {
    const bytes = format === "png" ? session.exportScenePngBytes(size, "quad") : session.exportSceneBytes(format);
    total += bytes.length;
    if (!bytes.length || total > 8 * 1024 * 1024) throw Error("Tệp xuất vượt giới hạn 8 MiB hoặc rỗng.");
    files[format] = Buffer.from(bytes).toString("base64");
  }
  console.log(JSON.stringify({ report, files }));
} catch (error) {
  console.error(String(error.message).slice(0, 1500));
  process.exitCode = 1;
}
