import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { adapter, defaultEngine, runEngine } from "../../skills/sculta-modeling/modeling.mjs";

const root = await mkdtemp(join(tmpdir(),"limix-3d-acceptance-"));
console.log("Artifact directory",root);
const model = adapter(join(root,"bot-a"));
const cube = await model("sculta_create_model",{description:"Tạo khối lập phương cạnh 20 mm"});
const inspect = revision => model("sculta_inspect_model",{revision});
const examples = {
  gear: "teeth = 16\nwheel = gear(teeth,module=2,h=5,bore=4)",
  enclosure: "casebody = box(60,40,20,z0=0) | shell(2,open_top=true) | cut(cyl(2,6),at=[(-22,-12,0),(22,-12,0),(-22,12,0),(22,12,0)])",
  table: "top = box(60,40,3,z0=27)\nleg1 = box(3,3,27,at=(-26,-16,0),z0=0)\nleg2 = box(3,3,27,at=(-26,16,0),z0=0)\nleg3 = box(3,3,27,at=(26,-16,0),z0=0)\nleg4 = box(3,3,27,at=(26,16,0),z0=0)",
  vase: "vase = cyl(14,35,segs=12,z0=0) | shell(1.5,open_top=true) | mat(\"jade\",color=(0.12,0.66,0.54),metallic=0.2,roughness=0.35,alpha=0.85)",
};

test("Vietnamese exact cube and real GLB, STL, PNG",async () => {
  const report = await inspect(cube.revision);
  assert.deepEqual(report.parts.cube.size,[20,20,20]);
  assert.equal(report.unit,"mm");
  const file = ext => readFile(cube.artifacts.find(p => p.endsWith(ext)));
  const glb = await file(".glb"), stl = await file(".stl"), png = await file(".png");
  assert.equal(glb.toString("ascii",0,4),"glTF");
  assert.equal(glb.readUInt32LE(8),glb.length);
  assert.equal(stl.length,84+50*stl.readUInt32LE(80));
  assert.equal(png.readUInt32BE(0),0x89504e47);
});
for (const [name,script] of Object.entries(examples)) test(name,async () => {
  const result = await model("sculta_create_model",{script});
  const {parts} = await inspect(result.revision);
  assert.ok(Object.values(parts).every(p => p.watertight && p.boundary_edges === 0 && p.non_manifold_edges === 0));
  if(name === "table") assert.equal(Object.keys(parts).length,5);
  if(name === "enclosure") assert.equal(parts.casebody.genus,4);
  if(name === "gear") assert.equal(parts.wheel.genus,1);
  console.log(name,result.artifacts.find(p=>p.endsWith(".png")));
});
test("imports attached GLB, STL and OBJ and preserves the source mesh during edits", async () => {
  const uploads = join(root,"uploads");
  await mkdir(uploads);
  const exported = await model("sculta_export_model",{revision:cube.revision,format:"obj"});
  for (const [ext, files] of [["glb",cube.artifacts],["stl",cube.artifacts],["obj",exported.artifacts]]) {
    const original = files.find(path => path.endsWith("." + ext));
    await writeFile(join(uploads,"shape." + ext),await readFile(original));
    const imported = adapter(join(root,"import-" + ext),defaultEngine,{}, {root:uploads,files:[{name:"shape." + ext,stored:"shape." + ext,type:ext}]});
    const result = await imported("sculta_create_model",{attachment:"shape." + ext,unit:"mm"});
    const report = await imported("sculta_inspect_model",{revision:result.revision});
    assert.ok(Object.values(report.parts).every(part => part.size.every(side => Math.abs(side - 20) < 0.001)));
    if (ext === "glb") {
      const edited = await imported("sculta_edit_model",{revision:result.revision,script:'mesh = load("input.glb") | scale(2,1,1)'});
      const next = await imported("sculta_validate_model",{revision:edited.revision});
      assert.ok(Math.abs(next.parts.mesh.size[0] - 40) < 0.001);
    }
    await assert.rejects(imported("sculta_create_model",{attachment:"../other." + ext}),/tin nhắn hiện tại/);
  }
  await writeFile(join(uploads,"bad.glb"),"fake mesh");
  const invalid = adapter(join(root,"bad-import"),defaultEngine,{}, {root:uploads,files:[{name:"bad.glb",stored:"bad.glb",type:"glb"}]});
  await assert.rejects(invalid("sculta_create_model",{attachment:"bad.glb"}),/GLB không hợp lệ/);
});
test("immutable edit and validated exports",async () => {
  const edited = await model("sculta_edit_model",{revision:cube.revision,description:"Đổi thành khối lập phương cạnh 25 mm"});
  assert.deepEqual((await inspect(edited.revision)).parts.cube.size,[25,25,25]);
  assert.deepEqual((await inspect(cube.revision)).parts.cube.size,[20,20,20]);
  assert.equal((await model("sculta_validate_model",{revision:edited.revision})).parts.cube.volume,15625);
  for (const [format,signature] of [["step","ISO-10303"],["obj","v "],["3mf","PK"],["svg","<svg"]]) {
    const exported = await model(format==="svg"?"sculta_generate_blueprint":"sculta_export_model",format==="svg"?{revision:cube.revision}:{revision:cube.revision,format});
    const file = await readFile(exported.artifacts.find(path=>path.endsWith("."+format)));
    assert.ok(file.includes(Buffer.from(signature)),format);
  }
  const preview = await model("sculta_render_preview",{revision:cube.revision,size:256});
  const png = await readFile(preview.artifacts.find(path=>path.endsWith("png")));
  assert.equal(png.readUInt32BE(16),256);
});
test("invalid code, bounded repair and immutable last good version",async () => {
  const attempt = adapter(join(root,"repair"));
  const call = script => attempt("sculta_create_model",{script});
  await assert.rejects(call("broken = unknown()"));
  await assert.rejects(call("broken = unknown()"),/dừng tự sửa/);
  await call("fixed = box(1,1,1)");
  for(let i=0;i<4;i++) await assert.rejects(call("broken"+i+" = unknown()"));
  await assert.rejects(call("another = unknown()"),/dừng tự sửa/);
  assert.equal((await readdir(join(root,"repair","sculta"))).length,1);
});
test("time, cancellation and WASM memory ceilings",async () => {
  const request = {script:"x = box(2,2,2)",unit:"mm",size:256,formats:[]};
  await assert.rejects(runEngine(request,undefined,1),/thời gian/);
  await assert.rejects(runEngine(request,AbortSignal.abort()),/hủy/);
  await assert.rejects(runEngine(request,undefined,5000,defaultEngine,1));
});
test("independent bots and denied path/asset access",async () => {
  const b = adapter(join(root,"bot-b"));
  const [first,second] = await Promise.all([model("sculta_create_model",{script:"a=box(1,1,1)"}),b("sculta_create_model",{script:"b=box(2,2,2)"})]);
  assert.notEqual(first.revision,second.revision);
  await assert.rejects(b("sculta_inspect_model",{revision:first.revision}));
  await assert.rejects(b("sculta_inspect_model",{revision:"../../outside"}));
  await assert.rejects(b("sculta_create_model",{script:'x=load("../outside.glb")'}));
  const external = join(root,"outside"),linked = join(root,"linked");
  await mkdir(external); await mkdir(linked);
  await symlink(external,join(linked,"sculta"),process.platform==="win32"?"junction":"dir");
  await assert.rejects(adapter(linked)("sculta_create_model",{script:"x=box(1,1,1)"}));
  assert.deepEqual(await readdir(external),[]);
});
test("offline kernel has no host imports and no network capability",async () => {
  const wasm = await WebAssembly.compile(await readFile(join(defaultEngine,"wasm/sculta.wasm")));
  assert.deepEqual(WebAssembly.Module.imports(wasm),[]);
  const status = await model("sculta_engine_status",{topic:"workflow"});
  assert.equal(status.installed,true); assert.match(status.reference,/Sculta-Pipe/);
});
test("pinned official CLI and upstream MCP schema discovery",async () => {
  const cli = join(defaultEngine,"bin/sculta.mjs");
  const run = (args,input) => spawnSync(process.execPath,[cli,...args],{input,encoding:"utf8",cwd:root,timeout:10000});
  for(const args of [["spec"],["eval","--strict"],["lint","--json"],["render","--out","cli.png"],["draw","--out","cli.svg"]]) assert.equal(run(args,"part=box(2,3,4)").status,0,args[0]);
  assert.notEqual(run(["inspect","cli.glb"]).status,0);
  const rpc = (id, method, params) => JSON.stringify({jsonrpc:"2.0",id,method,params});
  const response = spawnSync(process.execPath,[join(defaultEngine,"bin/sculta-mcp.mjs")],{cwd:root,encoding:"utf8",input:[rpc(1,"initialize",{}),rpc(2,"tools/list",{}),rpc(3,"tools/call",{name:"eval",arguments:{code:"sample=box(1,2,3)",strict:true}}),rpc(4,"tools/call",{name:"inspect",arguments:{}})].join("\n")+"\n"});
  const frames = response.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.deepEqual(frames[1].result.tools.map(t=>t.name).sort(),["eval","export","inspect","tx"]);
  for(const frame of frames.slice(2)) assert.match(frame.result.content[0].text,/WT=ok/);
  await writeFile(join(root,"official-mcp.json"),JSON.stringify(frames,null,2));
  console.log("cube",cube.artifacts.map(path=>basename(path)),cube.artifacts[0]);
});
