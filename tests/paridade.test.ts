import {test} from 'node:test';
import assert from 'node:assert/strict';
import {signupRedirectFor,PUBLIC_SITE} from '../src/auth/signupRedirect';
import {registerServiceWorker} from '../src/pwa/registerServiceWorker';

test('redirect do cadastro usa a origem atual na web e o domínio público no app nativo',()=>{
 assert.equal(signupRedirectFor('https://www.valorumdash.com.br',false),'https://www.valorumdash.com.br');
 assert.equal(signupRedirectFor('http://localhost:5173',false),'http://localhost:5173');
 assert.equal(signupRedirectFor('https://localhost',true),PUBLIC_SITE);
 assert.equal(signupRedirectFor('capacitor://localhost',false),PUBLIC_SITE);
 assert.equal(signupRedirectFor('null',false),PUBLIC_SITE);
});

test('service worker é registrado só na web, no load, e falha vira aviso',async()=>{
 const calls:string[]=[];let load:(()=>void)|undefined;
 const env=(native:boolean,has=true)=>({native,hasServiceWorker:has,addLoad:(fn:()=>void)=>{load=fn;},register:(url:string)=>{calls.push(url);return Promise.reject(new Error('x'));},warn:(m:string)=>calls.push('warn:'+m)});
 assert.equal(registerServiceWorker(env(true)),false);assert.equal(load,undefined);
 assert.equal(registerServiceWorker(env(false,false)),false);assert.equal(load,undefined);
 assert.equal(registerServiceWorker(env(false)),true);assert.deepEqual(calls,[]);
 load!();await new Promise(r=>setTimeout(r,0));
 assert.deepEqual(calls,['/sw.js','warn:Cache offline indisponível; mantenha o servidor local aberto.']);
});
