import fs from 'node:fs';
import crypto from 'node:crypto';
const paths=fs.readdirSync('dist/assets').map(p=>'/assets/'+p);
const version=crypto.createHash('sha256').update(paths.join()).digest('hex').slice(0,12);
const files=['/','/index.html','/manifest.webmanifest','/valorum-mark.svg','/valorum-symbol-v2.svg','/brand/symbol.svg','/brand/lockup.svg','/icon-192.png','/icon-512.png',...paths];
fs.writeFileSync('dist/sw.js',`const CACHE='3-degraus-${version}';const FILES=${JSON.stringify(files)};
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('3-degraus-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match('/index.html')));return;}
 if(FILES.includes(url.pathname))event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));
});`);
