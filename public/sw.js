const key='krik-offline-v1';
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(['/offline.html','/icon.svg','/manifest.webmanifest']))));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(u.origin===location.origin&&u.pathname==='/'&&e.request.mode==='navigate')
    e.respondWith(fetch(e.request).catch(()=>caches.match('/offline.html')));
});
