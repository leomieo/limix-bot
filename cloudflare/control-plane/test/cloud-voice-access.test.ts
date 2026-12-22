import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";
import { cloudVoiceOwner, VOICE_HOME_ACCESS, VOICE_OWNER_ACCESS } from "../src/cloud-voice-access";
import { homeBootstrapSecret, homeRequestHeaders, limixCloudAdminRoute } from "../src/limix-cloud-admin";

const token = "fixture-host-token".repeat(4);
const bind = {...env, LIMIX_ACCOUNT_URL:"https://accounts.test",LIMIX_BETA_HOST_TOKEN:token};
const workspace = crypto.randomUUID();
const owner = (name: string, value?: string) => new Request("https://cloud.test"+VOICE_OWNER_ACCESS,{
  method:value?"POST":"GET",headers:{authorization:"Bearer limix."+btoa("one")+".test-token-"+name,"content-type":"application/json"},
  body:value?JSON.stringify({principal:"limix:voice-account",access_class:value}):undefined,
});
afterEach(async()=>{
  vi.restoreAllMocks();
  await env.DB.batch(["limix_voice_access_audit","limix_voice_access","managed_cloud_beta"].map(t=>env.DB.prepare("DELETE FROM "+t)));
});
it("classifies a signed Cloud workspace, defaults to customer, and accepts only owner changes",async()=>{
  vi.spyOn(globalThis,"fetch").mockImplementation(async (_url,init)=>Response.json({valid:true,username:JSON.parse(String(init?.body)).token.slice(11)}));
  await env.DB.prepare("INSERT INTO managed_cloud_beta(principal,workspace_id,requested_at) VALUES('limix:voice-account',?,'now')").bind(workspace).run();
  const body='{"v":1}';
  const query=async (id:string, valid:boolean)=>{
    const auth=await homeRequestHeaders(await homeBootstrapSecret(token,valid?id:crypto.randomUUID()),"POST",VOICE_HOME_ACCESS,body);
    return limixCloudAdminRoute(VOICE_HOME_ACCESS,new Request("https://cloud.test"+VOICE_HOME_ACCESS,{method:"POST",headers:{...auth,"x-omb-cloud-machine":id},body}),bind);
  };
  await expect(query(workspace,false)).rejects.toMatchObject({status:401});
  expect(await (await query(workspace,true))!.json()).toEqual({access:"customer"});
  await expect(cloudVoiceOwner(owner("outsider","internal"),bind)).rejects.toMatchObject({status:403});
  await expect(cloudVoiceOwner(owner("leox","owner"),bind)).rejects.toMatchObject({status:400});
  expect((await cloudVoiceOwner(owner("leox","internal"),bind)).status).toBe(200);
  expect(await (await query(workspace,true))!.json()).toEqual({access:"internal"});
  expect(await (await cloudVoiceOwner(owner("leox"),bind)).json()).toMatchObject({accounts:[{principal:"limix:voice-account",access_class:"internal"}]});
  await expect(query(crypto.randomUUID(),true)).rejects.toMatchObject({status:403});
  expect((await cloudVoiceOwner(owner("leox","customer"),bind)).status).toBe(200);
  expect(await (await query(workspace,true))!.json()).toEqual({access:"customer"});
});
