const key='krik-offline-v2';
self.addEventListener('install',e=>e.waitUntil(caches.open(key).then(c=>c.addAll(['/offline.html','/icon.svg','/manifest.webmanifest'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(Promise.all([self.clients.claim(),caches.delete('krik-offline-v1')])));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(u.origin===location.origin&&u.pathname==='/'&&e.request.mode==='navigate')
    e.respondWith(fetch(e.request).catch(()=>caches.match('/offline.html')));
});

self.addEventListener('push',event=>{
  const message=event.data?.json();
  if(!message?.body)return;
  event.waitUntil(self.registration.showNotification('Wicket! · Krikbuzz Live',{
    body:message.body,icon:'/icon.svg',tag:'wicket-'+message.seq
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const tab=tabs.find(t=>new URL(t.url).origin===self.location.origin);
    return tab?tab.focus():self.clients.openWindow('/');
  })());
});
