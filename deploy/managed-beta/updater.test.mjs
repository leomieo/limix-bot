import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {scanUpdate,pullManagedImage,updateHome,recoverHome,homeVolume,newer,UPDATE_INTERVAL_MS} from './updater.mjs';
const old='sha256:'+'a'.repeat(64),target='sha256:'+'b'.repeat(64);
const store=()=>({state:{homes:{},checked:0},save(){}});
function fixture(fail=false){
 const id=randomUUID(),calls=[],state=store();let image=old;
 const command=async args=>{calls.push(args);if(args[0]==='inspect'&&args.length===2)return JSON.stringify([{Image:old,State:{Health:{Status:'healthy'}},Mounts:[{Type:'volume',Name:'limix-home-'+id+'_cloud',Destination:'/data'}]}]);if(args[0]==='inspect')return fail&&image===target?'unhealthy':'healthy';return '';};
 const compose=async(id,args,next)=>{calls.push(args);if(args[0]==='up')image=next;return args.includes('-q')?'fixture':'';};
 return {id,calls,store:state,command,compose,target,tag:'v0.3.57',prepare:async()=>true,pause:async()=>{}};
}
test('periodic check stores only metadata, once per three hours, independently of old install candidates',async()=>{
 const s=store(), now=42_000, scans=[];
 s.state.candidate={tag:'v0.3.99',image:target};
 assert.equal(UPDATE_INTERVAL_MS,3*60*60_000);
 const fetchImpl=async()=>{scans.push(1);return Response.json({tag_name:'v0.3.57',body:'Notes'});};
 await scanUpdate({store:s,fetchImpl,now});
 assert.deepEqual(s.state.discovery,{tag:'v0.3.57',notes:'Notes',checkedAt:now});
 await scanUpdate({store:s,fetchImpl:assert.fail,now:now+UPDATE_INTERVAL_MS-1});
 await scanUpdate({store:s,fetchImpl,now:now+UPDATE_INTERVAL_MS});
 assert.equal(scans.length,2);
 assert.equal(s.state.discovery.checkedAt,now+UPDATE_INTERVAL_MS);
 assert.deepEqual(s.state.homes,{});
});
test('a failed scan retains last useful discovery and retries after five minutes',async()=>{
 const s=store(),now=10_000;
 s.state.discovery={tag:'v0.3.57',notes:'Notes',checkedAt:now-1};
 await assert.rejects(scanUpdate({store:s,now,fetchImpl:async()=>new Response('',{status:502})}),/502/);
 assert.equal(s.state.discovery.tag,'v0.3.57');
 await scanUpdate({store:s,now:now+299999,fetchImpl:assert.fail});
 await scanUpdate({store:s,now:now+300000,fetchImpl:async()=>Response.json({tag_name:'v0.3.58'})});
 assert.equal(s.state.discovery.tag,'v0.3.58');
});
test('a manually downloaded image must match the official version and managed identity',async()=>{
 let pulled='';
 assert.equal(await pullManagedImage(async args=>{
   if(args[0]==='pull'){pulled=args[1];return '';}
   return JSON.stringify([{Id:target,Config:{Labels:{'com.limix.managed-update':'1','org.opencontainers.image.version':'0.3.57'}}}]);
 },'v0.3.57'),target);
 assert.equal(pulled,'ghcr.io/leomieo/limix-bot:managed-v0.3.57');
 await assert.rejects(pullManagedImage(async()=>JSON.stringify([{Id:target,Config:{Labels:{}}}]),'v0.3.57'),/identity mismatch/);
});
test('version comparison prevents candidate downgrade',()=>{assert.equal(newer('v0.3.57','v0.3.56'),true);assert.equal(newer('v0.3.55','v0.3.56'),false);});
test('updates a home only after a stopped-volume backup',async()=>{const f=fixture();await updateHome(f);assert.equal(f.store.state.homes[f.id].image,target);assert.equal(f.store.state.homes[f.id].pending,undefined);assert(f.calls.findIndex(a=>a.includes('-czf'))<f.calls.findIndex(a=>a.includes('--force-recreate')));assert(!f.calls.some(a=>a.includes('down')||a.includes('-v')));});
test('failed start restores snapshot and pins old image',async()=>{const f=fixture(true);await assert.rejects(updateHome(f),/health check/);const entry=f.store.state.homes[f.id];assert.equal(entry.image,old);assert.equal(entry.blocked,'v0.3.57');assert(f.calls.some(a=>a.some(s=>s.includes('tar -tzf'))));});
test('crash recovery before backup preserves original volume',async()=>{const f=fixture();f.store.state.homes[f.id]={pending:{old,target,backup:'limix-update-'+f.id,volume:'limix-home-'+f.id+'_cloud',stage:'stopping'}};await recoverHome(f);assert.equal(f.store.state.homes[f.id].image,old);assert(!f.calls.some(a=>a.some(s=>s.includes('tar -tzf'))));});
test('unknown mount layout is refused before stopping',()=>{assert.throws(()=>homeVolume(randomUUID(),{Image:old,Mounts:[{Type:'bind'}]}),/Unsupported/);});
test('busy home is deferred while preserving its currently installed image',async()=>{const f=fixture();f.prepare=async()=>false;await updateHome(f);assert(!f.calls.some(a=>a.includes('stop')||a.includes('-czf')));assert.equal(f.store.state.homes[f.id].image,old);});
test('failed restore retains journal and stops rollout',async()=>{const f=fixture(true),command=f.command;f.command=async args=>{if(args.some(a=>a.includes('tar -tzf')))throw new Error('restore failed');return command(args);};await assert.rejects(updateHome(f),/restore failed/);assert(f.store.state.homes[f.id].pending);});

test('the managed drive binds stay outside the volume updated or restored', () => {
  const id = randomUUID(), volume = 'limix-home-' + id + '_cloud';
  const workspace = { Type: 'volume', Name: volume, Destination: '/data' };
  const drive = { Type: 'bind', Destination: '/mnt/limix-cloud-drive' };
  assert.equal(homeVolume(id, { Image: old, Mounts: [drive, workspace] }), volume);
  assert.throws(() => homeVolume(id, { Image: old, Mounts: [workspace, drive, drive] }), /Unsupported/);
  assert.throws(() => homeVolume(id, { Image: old, Mounts: [workspace, { ...drive, Destination: '/data/private' }] }), /Unsupported/);
});
