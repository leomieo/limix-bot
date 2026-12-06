import offline from "../shared/cli-hub-index.json" with {type:"json"};
import { access, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { z } from "zod";

const row = z.object({name:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/), display_name:z.string().max(200),
  description:z.string().max(8192), version:z.string().max(80), category:z.string().max(128),
  requires:z.string().max(2048).nullish().transform(value=>value ?? "")});
const registry = z.object({clis:z.array(z.unknown()).max(20000)});
async function json(url:string) {
  const response = await fetch(url,{redirect:"error",signal:AbortSignal.timeout(10000),headers:{"User-Agent":"Limix-Bot"}});
  if (!response.ok || !response.body) throw Error("CLI_CATALOG_UNAVAILABLE");
  const chunks:Uint8Array[] = [];
  const stream = response.body.getReader();
  let bytes = 0;
  for (;;) {
    const {value,done} = await stream.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 4*1024*1024) { await stream.cancel(); throw Error("CLI_CATALOG_LIMIT"); }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

export async function githubCandidates(query:string) {
  const q = z.string().trim().min(2).max(96).parse(query);
  const params = new URLSearchParams({q:q+" cli in:name,description",per_page:"10"});
  const result = z.object({items:z.array(z.object({full_name:z.string().regex(/^[\w.-]+\/[\w.-]+$/),description:z.string().nullable(),stargazers_count:z.number()})).max(10)}).parse(await json("https://api.github.com/search/repositories?"+params));
  return result.items.map(item=>({name:item.full_name,description:item.description?.slice(0,400) ?? "",stars:item.stargazers_count}));
}
export async function localCliNames() {
  const dirs = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute).slice(0,64);
  const names = ["cli-hub","cli-anything-libreoffice","cli-anything-blender","cli-anything-inkscape","cli-anything-gimp","soffice","blender","inkscape","gimp"];
  const suffixes = process.platform === "win32" ? [".exe",".cmd",".bat"] : [""];
  const found = await Promise.all(names.map(async name=>{
    for (const dir of dirs) {
      for (const ext of suffixes) {
        const path = join(dir,name+ext);
        try { await access(path,constants.X_OK); if ((await stat(path)).isFile()) return name; } catch { continue; }
      }
    }
    return null;
  }));
  return found.filter(name=>name !== null);
}

export function matchOfflineCli(query:string) {
  const phrases:Record<string,string> = {"tài liệu":"office","văn bản":"office","video":"video","đồ họa vector":"inkscape","chỉnh sửa ảnh":"image","mô hình 3d":"blender"};
  const q = query.toLowerCase();
  const words = [...new Set([...q.split(/\s+/),...Object.entries(phrases).filter(([phrase])=>q.includes(phrase)).map(([,alias])=>alias)])].filter(w=>w.length>2);
  return offline.map(row=>{
    const text = [row.name,row.category,row.description].join(" ").toLowerCase();
    const score = words.reduce((sum,word)=>sum+(row.name===word ? 8 : text.includes(word) ? 1 : 0),0);
    return {row,score};
  }).filter(item=>item.score>0).sort((a,b)=>b.score-a.score).slice(0,5).map(({row})=>({id:row.name,version:row.version,description:row.description.slice(0,220),status:"discovered"}));
}

async function refresh() {
  const commit = z.object({sha:z.string().regex(/^[a-f0-9]{40}$/)}).parse(await json("https://api.github.com/repos/HKUDS/CLI-Anything/commits/main"));
  const registryUrl = "https://raw.githubusercontent.com/HKUDS/CLI-Anything/"+commit.sha+"/registry.json";
  const parsed = registry.parse(await json(registryUrl));
  const tools = parsed.clis.flatMap(item=>{ const result = row.safeParse(item); return result.success ? [result.data] : []; });
  if (!tools.length) throw Error("CLI_CATALOG_UNAVAILABLE");
  return {commit:commit.sha,tools};
}
let cached: {expires:number;value:ReturnType<typeof refresh>} | undefined;
export function discoverCliHub() {
  if (!cached || cached.expires <= Date.now()) {
    const value = refresh().catch(error=>{cached=undefined;throw error;});
    cached = {expires:Date.now()+3600000,value};
  }
  return cached.value;
}
