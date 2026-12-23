import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { wakeProxy, workspaceFromHost } from './wake-proxy.mjs';
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
const id = '12345678-1234-4123-8123-123456789abc';
const host = 'lc-' + id.replaceAll('-', '') + '.fixture.invalid';
test('wake proxy validates tenant host and forwards the original request after wake', async () => {
    assert.equal(workspaceFromHost(host, 'fixture.invalid'), id);
    assert.equal(workspaceFromHost(host + '.evil', 'fixture.invalid'), null);
    let healthReads = 0, sends = 0;
    const backend = createServer((req, res) => {
        if (req.url === '/api/health') {
            res.writeHead(++healthReads === 1 ? 502 : 200);
            return res.end();
        }
        if (req.url === '/send') sends++;
        let text = ''; req.on('data', c => text += c); req.on('end', () => res.end(JSON.stringify({ host: req.headers.host, body: text }))); });
    await new Promise(r => backend.listen(0, '127.0.0.1', r));
    const wakes = [];
    const proxy = wakeProxy({ suffix: 'fixture.invalid', wake: async (...args) => { wakes.push(args); return true; }, dial: () => connect({ host: '127.0.0.1', port: backend.address().port }) });
    await new Promise(r => proxy.listen(0, '127.0.0.1', r));
    try {
        const url = 'http://127.0.0.1:' + proxy.address().port;
        const fetch = (url, options = {}) => new Promise((resolve, reject) => { const r = request(url, { method: options.method, headers: options.headers }, res => { let text = ''; res.on('data', c => text += c); res.on('end', () => resolve({ status: res.statusCode, json: () => JSON.parse(text) })); }); r.on('error', reject); r.end(options.body); });
        assert.equal((await fetch(url, { headers: { host: 'evil.invalid' } })).status, 404);
        assert.equal(wakes.length, 0);
        const reply = await fetch(url + '/send', { method: 'POST', headers: { host }, body: 'media-fixture' });
        assert.equal(reply.status, 200);
        assert.deepEqual(await reply.json(), { host, body: 'media-fixture' });
        assert.equal(sends, 1);
        assert.equal(healthReads, 2);
        assert.deepEqual(wakes[0], [id, true]);
        await fetch(url + '/api/cloud/power', { headers: { host } });
        assert.deepEqual(wakes[1], [id, false]);
    }
    finally {
        proxy.closeAllConnections();
        backend.closeAllConnections();
        await Promise.all([new Promise(r => proxy.close(r)), new Promise(r => backend.close(r))]);
    }
});

test("backup status stays readable while the home is stopped, and rejects other workspaces and tickets", async () => {
  const dir=await mkdtemp(join(tmpdir(),"limix-backup-status-"));
  let woke=0;
  const proxy=wakeProxy({suffix:"fixture.invalid", progressDir:dir, wake:async()=>{ woke++; return false; }});
  await new Promise(r=>proxy.listen(0,"127.0.0.1",r));
  try {
    const ticket=randomUUID();
    const file=join(dir,id+".json");
    await writeFile(file,JSON.stringify({ticket, phase:"backing-up", percent:32, at:Date.now(), internal:"not returned"}));
    const ask=(selectedHost, key, method="GET")=>new Promise((resolve,reject)=>{
      const req=request({host:"127.0.0.1",port:proxy.address().port,path:"/api/updates/managed/backup",method,
        headers:{host:selectedHost,...(key?{"x-limix-update-ticket":key}:{})}},res=>{
        let body="";res.on("data",c=>body+=c);res.on("end",()=>resolve({code:res.statusCode, body, cache:res.headers["cache-control"]}));
      });
      req.on("error",reject);req.end();
    });
    const good=await ask(host,ticket);
    assert.equal(good.code,200);assert.equal(good.cache,"no-store");
    assert.deepEqual(JSON.parse(good.body),{phase:"backing-up",percent:32});
    assert.equal((await ask(host,randomUUID())).code,404);
    assert.equal((await ask(host)).code,404);
    assert.equal((await ask(host,ticket,"POST")).code,404);
    assert.equal((await ask("lc-"+randomUUID().replaceAll("-","")+".fixture.invalid",ticket)).code,404);
    await writeFile(file,JSON.stringify({ticket,phase:"complete",percent:100,at:Date.now()-36*60_000}));
    assert.equal((await ask(host,ticket)).code,404);
    assert.equal(woke,0);
  } finally {
    proxy.closeAllConnections();
    await new Promise(r=>proxy.close(r));
    await rm(dir,{recursive:true,force:true});
  }
});
