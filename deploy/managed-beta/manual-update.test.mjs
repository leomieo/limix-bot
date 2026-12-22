import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createManualUpdateStager, serviceManualUpdate } from './manual-update.mjs';

function fixture(){
 const id=randomUUID(),req=randomUUID(),calls=[],image='sha256:'+'a'.repeat(64),store={state:{homes:{}},save(){}};
 return {id,store,calls,req,image,
 intent:{mode:'check',current:'0.3.183',id:req},
 latest:async()=>({tag:'v0.3.184',notes:'9Router'}),
 pull:async tag=>{calls.push(['pull',tag]);return image},
 report:async status=>{calls.push(['report',status.phase]);return true},
 apply:async update=>{calls.push(['apply',update]);store.state.homes[id].version=update.tag;}};
}
test('stages one official image and never applies before receiving the matching install ticket',async()=>{
 const f=fixture();
 await serviceManualUpdate(f);
 assert.deepEqual(f.calls,[['report','downloading'],['pull','v0.3.184'],['report','ready']]);
 assert.deepEqual(Object.keys(f.store.state.homes),[f.id]);
 f.calls.length=0;
 await serviceManualUpdate({...f,intent:{...f.intent,mode:'hold',target:'0.3.184'}});
 assert.deepEqual(f.calls,[]);
 await serviceManualUpdate({...f,intent:{...f.intent,mode:'install',target:'0.3.185'}});
 assert.deepEqual(f.calls,[['report','install-failed']]);
 f.calls.length=0;
 await serviceManualUpdate({...f,intent:{...f.intent,mode:'install',target:'0.3.184'}});
 assert.deepEqual(f.calls,[['apply',{id:f.id,target:f.image,tag:'v0.3.184',requestId:f.req}]]);
});
test('missing image retries without telling the browser it is ready',async()=>{
 const f=fixture(),bad={...f,pull:async()=>{f.calls.push(['pull']);throw new Error('manifest unavailable')}};
 await serviceManualUpdate({...bad,now:100});
 await serviceManualUpdate({...bad,now:200});
 assert.deepEqual(f.calls,[['report','downloading'],['pull']]);
 assert.equal(f.store.state.homes[f.id].manual.image,undefined);
});
test('a rolled-back install is reported to the old home instead of silently retrying it',async()=>{
 const f=fixture(); await serviceManualUpdate(f); f.calls.length=0;
 await serviceManualUpdate({...f,intent:{...f.intent,mode:'install',target:'0.3.184'},apply:async()=>{f.store.state.homes[f.id].blocked='v0.3.184';throw new Error('health check')}});
 assert.deepEqual(f.calls,[['report','rolled-back']]);
});

test('a slow pull is deduplicated and does not prevent another home from being checked',async()=>{
 const slow=fixture(),fast=fixture(),stage=createManualUpdateStager();
 let finish,started;
 const pulling=new Promise(resolve=>{started=resolve;});
 slow.pull=()=>{started();return new Promise(resolve=>{finish=resolve;});};
 const wait=stage(slow);
 await pulling;
 assert.equal(stage(slow),wait);
 assert.deepEqual(slow.calls,[['report','downloading']]);
 await stage(fast);
 assert.deepEqual(fast.calls,[['report','downloading'],['pull','v0.3.184'],['report','ready']]);
 finish(slow.image);
 await wait;
 assert.deepEqual(slow.calls,[['report','downloading'],['report','ready']]);
});
test('persistent registry failures finish with a retryable error instead of waiting indefinitely',async()=>{
 const f=fixture();
 f.pull=async()=>{throw new Error("registry timeout");};
 await serviceManualUpdate({...f,now:100});
 await serviceManualUpdate({...f,now:60_100});
 assert.deepEqual(f.calls,[['report','downloading'],['report','downloading'],['report','error']]);
 assert.equal(f.store.state.homes[f.id].manual.image,undefined);
 assert.equal(f.calls.some(([operation])=>operation==='apply'),false);
});
