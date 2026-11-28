import { z } from "zod";
import { inferPluginIcon, inferPluginServiceIcon } from "../../shared/plugin-hub.ts";
import { manifestSchema } from "../hybrid-plugin-manifest.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { PASS, type RouteHandler } from "./table.ts";

const input = z.object({botId:z.string().min(1).max(128),description:z.string().trim().min(1).max(4000),
  servers:z.array(z.string().regex(/^[\w-]{1,80}$/)).max(12).default([])}).strict();

export function createPluginStudio(generate: (botId:string,prompt:string,signal:AbortSignal)=>Promise<string | null | undefined>):RouteHandler {
  const busy = new Set<string>();
  return async ({req,res,method,path,auth,json,readBody}) => {
    if (path !== "/api/limix/plugins/draft") return PASS;
    if (!ownerOrAdmin(auth) || (auth.kind === "loopback" && auth.companionDevice)) return json(res,403,{error:"Admin access required"});
    if (method !== "POST") return json(res,405,{error:"POST required"});
    const body=input.safeParse(await readBody(req));
    if (!body.success) return json(res,400,{error:"Invalid draft request"});
    const {botId,description,servers}=body.data;
    if (busy.has(botId) || busy.size >= 3) return json(res,429,{error:"Draft generation is busy"});
    busy.add(botId);
    const abort = new AbortController();
    res.once("close",()=>abort.abort());
    try {
      const prompt = [
        "Draft a Limix Bot plugin manifest. Return one JSON object. Produce text components only. Never include shell code, credentials or new permissions.",
        'Schema: {schemaVersion:"1.0.0",id:"kebab-case",version:"1.0.0",type:"local"|"hybrid",license:"UNLICENSED",name:{en,vi},description:{en,vi},localization:{core:"en",interface:"vi"},components:{skills:[{name,description,content}],resources:[],frameworks:[],guardrails:[],mcpServers:[],tools:[]}}.',
        "Each skill content is an English SKILL.md beginning with YAML frontmatter with its exact name and English description, then workflow instructions. Include its Vietnamese display name and description in the package labels. Only reference servers selected below. Do not invent tool identifiers.",
        "Leave the icon field unset. Limix Bot assigns it locally.",
        JSON.stringify({description,allowedServers:servers}),
      ].join("\n");
      const raw = await generate(botId,prompt,abort.signal);
      if (!raw) return json(res,503,{error:"No text-generation engine is available for this bot"});
      const candidate = raw.trim().replace(/^\x60\x60\x60(?:json)?\s*\n/i,"").replace(/\n\x60\x60\x60$/,"");
      if (Buffer.byteLength(candidate)>512*1024) throw Error();
      const draft: unknown = JSON.parse(candidate);
      if (!draft || typeof draft !== "object" || Array.isArray(draft)) throw Error();
      const { icon: _generatedIcon, ...fields } = draft as Record<string, unknown>;
      const manifest = manifestSchema.parse(fields);
      if (manifest.source || manifest.components.mcpServers.some(s=>!servers.includes(s))) throw Error();
      const icon = inferPluginServiceIcon(manifest.name.vi, manifest.name.en, manifest.id)
        ?? inferPluginServiceIcon(description, ...manifest.components.mcpServers)
        ?? inferPluginIcon(description, manifest.name.vi, manifest.name.en, manifest.id);
      return json(res,200,{manifest:{...manifest,icon}});
    } catch { return json(res,422,{error:"The engine could not produce a valid draft"}); }
    finally {busy.delete(botId);}
  };
}
