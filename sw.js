importScripts('./vendor-assets.js');
const CACHE = 'turtlewatch-shell-0.1.0-dev.4';
const ASSETS = ['./','./sw.js','./index.html','./style.css','./main.js','./manifest.webmanifest','./core/contracts.js','./core/vault.js','./core/crypto.js','./core/repository-contracts.js','./core/repository-crypto.js','./core/repository.js','./lab/recognition.js','./lab/xlsx.js','./lab/adapters.js','./lab/ui.js','./vendor-assets.js','./assets/icon-192.png','./assets/icon-512.png'];
const URLS = [...ASSETS,...self.TW_VENDOR_ASSETS].map(x=>new URL(x,self.registration.scope).href);
self.addEventListener('install', event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(URLS.map(url=>new Request(url,{cache:'reload'})));
})()));
// Activation waits by default until old clients close; no forced update during editing.
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name.startsWith('turtlewatch-shell-') && name!==CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  // A fragment selects an in-app route; it is not part of a static resource.
  // Never strip queries or relax the same-origin asset allowlist.
  const resource=new URL(req.url);resource.hash='';
  if(req.method!=='GET'||!URLS.includes(resource.href)){event.respondWith(Response.error());return;}
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(resource.href)||Response.error();})());
});
self.addEventListener('message',event=>{
  if(event.data!=='verify-shell'||!event.ports[0])return;
  event.waitUntil((async()=>{const c=await caches.open(CACHE);const ok=(await Promise.all(URLS.map(u=>c.match(u)))).every(Boolean);event.ports[0].postMessage({ok,cache:CACHE,assets:URLS.length});})());
});
