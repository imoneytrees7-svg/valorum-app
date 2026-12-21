import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
// VALORUM_APP_PATH: onde o app é servido. "/" (padrão) = site só com o app, como a produção de 25/10.
// "/login" = página de vendas na raiz e app em /login: o service worker guarda e atende só o app;
// a página de vendas vem sempre da rede. SW_OUT_DIR: pasta de saída (padrão dist; os testes usam outra).
const APP=process.env.VALORUM_APP_PATH||'/';
const OUT=process.env.SW_OUT_DIR||'dist';
if(!/^\/([a-z0-9-]+)?$/.test(APP))throw Error('VALORUM_APP_PATH inválido: '+APP);
const paths=fs.readdirSync('dist/assets').map(p=>'/assets/'+p);
const version=crypto.createHash('sha256').update((APP==='/'?'':APP)+paths.join()).digest('hex').slice(0,12);
const shell=APP==='/'?['/','/index.html']:[APP];
const offline=APP==='/'?'/index.html':APP;
const files=[...shell,'/manifest.webmanifest','/valorum-mark.svg','/valorum-symbol-v2.svg','/brand/symbol.svg','/brand/lockup.svg','/icon-192.png','/icon-512.png',...paths];
fs.mkdirSync(OUT,{recursive:true});
fs.writeFileSync(path.join(OUT,'sw.js'),`const CACHE='3-degraus-${version}';const FILES=${JSON.stringify(files)};const APP=${JSON.stringify(APP)};
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('3-degraus-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
 if(event.request.mode==='navigate'){if(APP!=='/'&&url.pathname!==APP)return;event.respondWith(fetch(event.request).catch(()=>caches.match(${JSON.stringify(offline)})));return;}
 if(FILES.includes(url.pathname))event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
});`);
// O app instalado na tela inicial abre direto no app, não na página de vendas.
if(APP!=='/'){
  const manifest=JSON.parse(fs.readFileSync('dist/manifest.webmanifest','utf8'));
  fs.writeFileSync(path.join(OUT,'manifest.webmanifest'),JSON.stringify({...manifest,start_url:APP}));
}
