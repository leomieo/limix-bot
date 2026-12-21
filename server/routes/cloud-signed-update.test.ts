import type { IncomingMessage, ServerResponse } from "node:http";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import { cloudRequestSignature } from "../cloud-home.ts";
import { CLOUD_POWER_PATH, CLOUD_POWER_SLEEP_PATH, type CloudPower } from "../cloud-power.ts";
import { createManagedUpdate, MANAGED_UPDATE_STATUS_PATH } from "../managed-update.ts";
import type { SessionRegistry } from "../sessions.ts";
import { createCloudSignedRoutes } from "./cloud-signed.ts";

it("uses the signed host for download status and respects queued, busy and approved installs", async () => {
  const now=()=>1_800_000_000_000, secret="fixture-managed-home-secret".repeat(2);
  const update=createManagedUpdate("0.3.183",now);
  const prepareSleep=vi.fn<CloudPower["prepareSleep"]>().mockReturnValueOnce({ok:false,busy:["turn"]}).mockReturnValueOnce({ok:true,nextDueAt:null});
  const handle=createCloudSignedRoutes({
    secret, now, managedUpdate:update, sessions:{} as SessionRegistry,
    health:{report:vi.fn()}, power:()=>({report:()=>({v:1} as ReturnType<CloudPower["report"]>),prepareSleep}),
  });
  let n=0;
  async function request(method:string,target:string,payload?:unknown,key=secret){
    const timestamp=String(now()/1000), nonce="managed-fixture-"+String(++n).padStart(8,"0");
    const body=payload===undefined?"":JSON.stringify(payload), url=new URL(target,"https://test.invalid");
    const req=Object.assign(new PassThrough(),{headers:{
      "content-type":"application/json","x-omb-cloud-timestamp":timestamp,"x-omb-cloud-nonce":nonce,
      "x-omb-cloud-signature":"v1="+cloudRequestSignature(key,timestamp,nonce,method,target,body),
    },socket:{remoteAddress:"127.0.0.1"}}) as unknown as IncomingMessage;
    let status=0, text="";
    const res={setHeader(){},writeHead(code:number){status=code;},end(body:string){text=body;}} as unknown as ServerResponse;
    const done=handle({req,res,url,path:url.pathname,method});
    (req as unknown as PassThrough).end(body);
    expect(await done).toBe(true);
    return {status,body:JSON.parse(text)};
  }
  expect((await request("GET",CLOUD_POWER_PATH+"?updates=1")).body.managed.mode).toBe("idle");
  const scan={phase:"scan",checkedAt:now(),target:"0.3.184"};
  expect((await request("POST",MANAGED_UPDATE_STATUS_PATH,scan,"incorrect-fixture-key")).status).toBe(401);
  expect((await request("POST",MANAGED_UPDATE_STATUS_PATH,scan)).status).toBe(200);
  expect(update.view().phase).toBe("available");
  expect((await request("POST",CLOUD_POWER_SLEEP_PATH,{automaticUpdate:true})).status).toBe(409);
  expect(prepareSleep).not.toHaveBeenCalled();
  expect(update.requestCheck()).toBe(true);
  const intent=(await request("GET",CLOUD_POWER_PATH+"?updates=1")).body.managed;
  const ready={id:intent.id,phase:"ready",target:"0.3.184"};
  expect((await request("POST",MANAGED_UPDATE_STATUS_PATH,ready,"incorrect-fixture-key")).status).toBe(401);
  expect(update.view().phase).toBe("checking");
  expect((await request("POST",MANAGED_UPDATE_STATUS_PATH,ready)).status).toBe(200);
  const manual={manualUpdateId:intent.id,version:"0.3.184"};
  expect((await request("POST",CLOUD_POWER_SLEEP_PATH,manual)).status).toBe(409);
  expect((await request("POST",CLOUD_POWER_SLEEP_PATH,{automaticUpdate:true})).status).toBe(409);
  expect(prepareSleep).not.toHaveBeenCalled();
  expect(update.requestInstall("0.3.184")).toBe(true);
  expect((await request("POST",CLOUD_POWER_SLEEP_PATH,manual)).body).toEqual({ok:false,busy:["turn"]});
  expect(update.view().phase).toBe("queued");
  expect((await request("POST",CLOUD_POWER_SLEEP_PATH,manual)).status).toBe(200);
  expect(update.view().phase).toBe("updating");
  expect(prepareSleep.mock.calls).toEqual([[0],[0]]);
});
