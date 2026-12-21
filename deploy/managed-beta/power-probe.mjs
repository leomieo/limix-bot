import { createHash, createHmac, randomUUID } from 'node:crypto';
import { request } from 'node:http';
const secret = process.env.LIMIX_PROBE_SECRET, host = process.env.LIMIX_PROBE_HOST;
const prepare = process.argv.includes('--prepare-update');
const intent = process.argv.includes('--update-intent'), report = process.argv.includes('--update-status');
const path = report ? '/api/cloud/managed-update/status' : prepare ? '/api/cloud/power/sleep' : intent ? '/api/cloud/power?updates=1' : '/api/cloud/power';
const method = prepare || report ? 'POST' : 'GET', body = method === 'POST' ? process.env.LIMIX_UPDATE_PROBE || '{}' : '';
const timestamp = String(Math.floor(Date.now()/1000)), nonce = randomUUID();
const hash = createHash('sha256').update(body).digest('base64url');
const mac = createHmac('sha256',secret).update(`v1\n${timestamp}\n${nonce}\n${method}\n${path}\n${hash}`).digest('base64url');
const req = request({host:'127.0.0.1',port:8080,path,method,headers:{host,'content-type':'application/json','x-omb-cloud-timestamp':timestamp,'x-omb-cloud-nonce':nonce,'x-omb-cloud-signature':'v1='+mac}},res=>{
  let text='';res.on('data',c=>{text+=c;if(text.length>16_384) req.destroy();});res.on('end',()=>{try{
    const value=JSON.parse(text);
    if(intent) process.stdout.write(res.statusCode===200 && value.v===1 ? JSON.stringify(value.managed ?? {mode:'legacy'}) : 'unknown');
    else if(report) process.stdout.write(res.statusCode===200 && value.ok===true ? 'reported' : 'unknown');
    else process.stdout.write(res.statusCode===200&&(prepare?value.ok===true:value.sleeping===true)?'prepared':'awake');
  }catch{process.stdout.write('unknown');}});
});
req.setTimeout(5000,()=>req.destroy());req.on('error',()=>{process.stdout.write('unknown')});req.end(body);
