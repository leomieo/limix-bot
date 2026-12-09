import { promisify } from "node:util";
import { homedir } from "node:os";
import { spawn, execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const formatList = ["glb", "stl", "obj", "step", "3mf", "svg", "png"];
const revision = { type: "string", pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" };
const attachment = { type: "string", maxLength: 180 };
const meshTypes = ["glb", "stl", "obj"];
const assetLimit = 4 * 1024 * 1024;
const design = { description: { type: "string", maxLength: 300 }, script: { type: "string", maxLength: 16000 }, unit: { enum: ["mm","cm","m"] }, format: { enum: formatList }, size: { enum: [256,512,768] } };
const definition = (verb, description, properties, required) => ({ name: "sculta_" + verb, description, inputSchema: { type: "object", properties, required, additionalProperties: false } });
export const tools = [
  definition("engine_status","Check installation and retrieve modeling references on demand.",{ topic: { enum: ["syntax","workflow","printing","materials"] } },[]),
  definition("create_model","Build a solid or import a GLB, STL or OBJ attached to the current message by exact filename. Returns validated exports.",{ ...design, attachment },[]),
  definition("edit_model","Build a new revision from a complete replacement script.",{ revision, ...design },["revision"]),
  definition("inspect_model","Read saved geometry invariants.",{ revision },["revision"]),
  definition("validate_model","Re-evaluate source and validate topology.",{ revision },["revision"]),
  definition("render_preview","Render a quad-view PNG.",{ revision, size: design.size },["revision"]),
  definition("generate_blueprint","Draw a dimensioned SVG.",{ revision },["revision"]),
  definition("export_model","Export a validated revision in the selected format.",{ revision, format: design.format },["revision","format"]),
];

export const defaultEngine = join(homedir(), ".limix-engines", "sculta", "0.4.6", "node_modules", "sculta-3d");
export async function runEngine(request, signal, timeout = 10000, pkg = defaultEngine, pages = 2048) {
  const child = spawn(process.execPath, ["--permission", "--allow-fs-read=" + pkg, "--allow-fs-read=" + join(here,"worker.mjs"), "--v8-pool-size=1", "--wasm-num-compilation-tasks=1", "--wasm-max-mem-pages=" + pages,"--max-old-space-size=64",join(here,"worker.mjs"),pkg], {
    env: { ELECTRON_RUN_AS_NODE: "1", SystemRoot: process.env.SystemRoot || "" }, stdio: ["pipe","pipe","pipe"], windowsHide: true,
  });
  const chunks = [];
  let count = 0, diagnostic = "", stopped;
  const stop = reason => { stopped = reason; child.kill("SIGKILL"); };
  const cancel = () => stop("Đã hủy tác vụ.");
  const timer = setTimeout(() => stop("Quá thời gian xử lý."), timeout);
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  child.stdout.on("data", chunk => {
    count += chunk.length;
    if (count > 12 * 1024 * 1024) stop("Dữ liệu vượt giới hạn.");
    else chunks.push(chunk);
  });
  child.stderr.on("data", chunk => { diagnostic = (diagnostic + chunk).slice(0, 1500); });
  child.stdin.on("error", () => {});
  try {
    const done = new Promise((ok, fail) => {
      child.once("error", fail);
      child.once("close", code => code === 0 && !stopped ? ok() : fail(Error(stopped || diagnostic || "Engine dừng xử lý.")));
    });
    child.stdin.end(JSON.stringify(request));
    await done;
    return JSON.parse(Buffer.concat(chunks).toString());
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

function validate(name, args) {
  const schema = tools.find(t => t.name === name)?.inputSchema;
  if (!schema || !args || typeof args !== "object" || Array.isArray(args) || schema.required.some(key => !Object.hasOwn(args,key))) throw Error("Thiếu tham số.");
  for (const [key, value] of Object.entries(args)) {
    const p = Object.hasOwn(schema.properties,key) && schema.properties[key];
    if (!p || (p.enum && !p.enum.includes(value)) || (p.type === "string" && (typeof value !== "string" || !value.trim() || value.length > (p.maxLength || 64))) || (p.pattern && !new RegExp(p.pattern).test(value))) throw Error("Tham số không hợp lệ: " + key);
  }
}

export function adapter(workspace, pkg = defaultEngine, preferences = {}, attached = { root: "", files: [] }) {
  const failed = new Set();
  let failures = 0;
  return async function call(name, args, signal) {
    validate(name, args);
    const execute = request => runEngine(request, signal, (preferences.seconds ?? 10)*1000, pkg, (preferences.memory ?? 128)*16);
    if (name === "sculta_engine_status") {
      try {
        const meta = JSON.parse(await readFile(join(pkg,"package.json"),"utf8"));
        if (meta.version !== "0.4.6") throw Error();
        await execute({script:"sample = box(1,1,1)", unit:"mm", formats:[], size:256});
        let reference;
        if (args.topic === "syntax") {
          const spec = await promisify(execFile)(process.execPath, [join(pkg,"bin/sculta.mjs"),"spec"], {
            windowsHide:true, timeout:3000, maxBuffer:64*1024, signal, env:{ELECTRON_RUN_AS_NODE:"1", SystemRoot:process.env.SystemRoot || ""},
          });
          reference = spec.stdout;
        } else if (args.topic) {
          reference = await readFile(args.topic === "workflow" ? join(pkg,"SKILL.md") : join(here,"references",args.topic+".md"),"utf8");
        }
        return { installed:true, version:meta.version, runtime:"WASM", reference };
      } catch { return { installed:false, message:"Kiểm tra cài đặt Sculta 0.4.6 trong thư mục engine của kỹ năng." }; }
    }
    const base = resolve(workspace);
    await mkdir(base,{recursive:true});
    if (await realpath(base) !== base) throw Error("Workspace không hợp lệ.");
    const root = join(base,preferences.folder ?? "sculta");
    await mkdir(root).catch(e => { if(e.code !== "EEXIST") throw e; });
    if (await realpath(root) !== root) throw Error("Thư mục mô hình không hợp lệ.");
    async function readBounded(path, limit) {
      const info = await lstat(path);
      if (!info.isFile() || info.nlink !== 1 || await realpath(path) !== path || info.size === 0 || info.size > limit) throw Error("Tệp mô hình không hợp lệ.");
      return readFile(path);
    }
    const get = async file => (await readBounded(join(root,args.revision,file), 1024 * 1024)).toString("utf8");
    const previous = args.revision ? JSON.parse(await get("report.json")) : null;
    if (name === "sculta_inspect_model") return previous;
    const model = name === "sculta_create_model" || name === "sculta_edit_model";
    let script = args.script;
    let filename;
    let asset;
    if (args.attachment) {
      const matches = attached.files.filter(file => file.name === args.attachment);
      if (matches.length !== 1 || script || args.description) throw Error("Chọn đúng một tệp đính kèm trong tin nhắn hiện tại.");
      const { stored, type } = matches[0];
      if (!meshTypes.includes(type) || basename(stored) !== stored) throw Error("Định dạng không hợp lệ.");
      filename = "input." + type;
      asset = await readBounded(join(await realpath(attached.root),stored), assetLimit);
      script = type === "glb" ? `load_scene("${filename}")` : `mesh = load("${filename}")`;
    } else if (previous?.asset && meshTypes.some(type => previous.asset === "input." + type)) {
      filename = previous.asset;
      asset = await readBounded(join(root,args.revision,filename), assetLimit);
    }
    if (model && args.description !== undefined) {
      if (script || args.unit) throw Error("Chọn mô tả có đơn vị hoặc mã nguồn.");
      const cube = /^(?:tạo |đổi thành )?(?:khối|hình) lập phương cạnh (\d+(?:[.,]\d+)?)\s*(mm|cm|m)[.!]?$/iu.exec(args.description.trim());
      if (!cube) throw Error("Hãy chuyển yêu cầu thành mã Sculta-Pipe đầy đủ.");
      const side = Number(cube[1].replace(",","."));
      if (!(side > 0 && side <= 100000)) throw Error("Kích thước không hợp lệ.");
      script = `units("${cube[2]}")\nside = ${side}\ncube = box(side,side,side)`;
    }
    if (model && !script) throw Error("Cần mã nguồn hoặc mô tả hình lập phương.");
    if (!model) script = await get("model.sculta");
    const unit = args.unit ?? previous?.unit ?? preferences.unit ?? "mm";
    const formats = model ? [...new Set(["glb","png",args.format ?? preferences.format ?? "stl"])] : name === "sculta_render_preview" ? ["png"] : name === "sculta_generate_blueprint" ? ["svg"] : args.format ? [args.format] : [];
    const request = { script, unit, formats, size:args.size ?? preferences.size ?? 512, ...(asset && { asset: { filename, bytes: asset.toString("base64") } }) };
    const fingerprint = createHash("sha256").update(JSON.stringify({script: script.trim(), unit, asset: request.asset?.bytes})).digest("hex");
    if (model && (failed.has(fingerprint) || failures >= 1 + (preferences.repairs ?? 3))) throw Error("Đã dừng tự sửa. Giữ phiên bản hợp lệ gần nhất.");
    let result;
    try { result = await execute(request); }
    catch (e) { if (model && !signal?.aborted) { failed.add(fingerprint); failures++; } throw e; }
    if (model) { failed.clear(); failures = 0; }
    if (!formats.length) return result.report;
    const id = randomUUID(), final = join(root,id), stage = join(root,".stage-" + id);
    await mkdir(stage,{mode:0o700});
    try {
      const files = {"model.sculta":script, "report.json":JSON.stringify({...result.report,parent:args.revision ?? null, asset:filename},null,2)};
      for (const [format, bytes] of Object.entries(result.files)) files["model." + format] = Buffer.from(bytes,"base64");
      if (asset) await writeFile(join(stage,filename),asset,{flag:"wx",mode:0o600});
      for (const [file,data] of Object.entries(files)) await writeFile(join(stage,file),data,{flag:"wx",mode:0o600});
      signal?.throwIfAborted();
      await rename(stage,final);
      const artifacts = Object.keys(files).map(file => join(final,file));
      const links = artifacts.map(path => {
        const url = pathToFileURL(path).href.replaceAll("(", "%28").replaceAll(")", "%29");
        const label = basename(path);
        return label.endsWith(".png") ? `![Xem trước mô hình](${url})` : `[${label}](${url})`;
      });
      return { revision:id, parent:args.revision, unit:result.report.unit, parts:Object.keys(result.report.parts), artifacts, markdown:links.join("\n\n") };
    } finally { await rm(stage,{recursive:true,force:true}); }
  };
}
