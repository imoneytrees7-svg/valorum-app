// Service worker com a página de vendas na raiz e o app em /login (VALORUM_APP_PATH=/login).
// Rodar depois do build: node --test tests/worker-login.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
const out=fs.mkdtempSync(path.join(os.tmpdir(),'sw-login-'));
const r=spawnSync(process.execPath,['scripts/build-sw.mjs'],{env:{...process.env,VALORUM_APP_PATH:'/login',SW_OUT_DIR:out},encoding:'utf8'});
assert.equal(r.status,0,r.stderr);
const events={};let installed=[];
const context={self:{skipWaiting:async()=>{},location:{origin:'https://www.valorumdash.com.br'},clients:{claim:async()=>{}},addEventListener:(name,fn)=>events[name]=fn},URL,Promise,
  caches:{open:async()=>({addAll:async files=>installed=files}),keys:async()=>[],match:async key=>({offline:key})},fetch:async()=>{throw Error('sem rede');}};
vm.runInNewContext(fs.readFileSync(path.join(out,'sw.js'),'utf8'),context);
const nav=url=>{let response=null;events.fetch({request:{url,method:'GET',mode:'navigate'},respondWith:p=>response=p});return response;};
await test('guarda o app em /login e não guarda a página de vendas',async()=>{let pending;events.install({waitUntil:p=>pending=p});await pending;assert.ok(installed.includes('/login'));assert.ok(!installed.includes('/'));assert.ok(!installed.includes('/index.html'));assert.ok(installed.some(p=>p.endsWith('.js')));});
await test('sem rede, /login abre o app do cache',async()=>{assert.deepEqual(await nav('https://www.valorumdash.com.br/login'),{offline:'/login'});});
await test('a página de vendas não passa pelo service worker',()=>{assert.equal(nav('https://www.valorumdash.com.br/'),null);});
await test('o app instalado abre em /login',()=>{const m=JSON.parse(fs.readFileSync(path.join(out,'manifest.webmanifest'),'utf8'));assert.equal(m.start_url,'/login');assert.equal(m.id,'/');});
