// Bundled into /sw.js. Notifications never accept a destination URL from a payload.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data.json() || {}; } catch {}
  event.waitUntil(self.registration.showNotification('SSI Training', {
    body: typeof data.body === 'string' ? data.body : 'Bạn có thông báo mới.',
    icon: '/icons/ssi-192.png',
    tag: 'ssi-' + (data.tag || 'inbox'),
    data: {android: data.android === true},
  }).then(async()=>{
    const clients=await self.clients.matchAll({type:'window'});
    for(const client of clients) client.postMessage({type:'SSI_PUSH_SHOWN',test:data.tag==='test'});
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    if (event.notification.data?.android) {
      return self.clients.openWindow('/mo-ung-dung?inbox=1');
    }
    const clients = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const app = clients.find(c => !/^\/(android|ket-noi|mo-ung-dung)/.test(new URL(c.url).pathname));
    if (app) {
      app.postMessage({type:'OPEN_SSI_INBOX'});
      return app.focus();
    }
    return self.clients.openWindow('/?inbox=1');
  })());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='SSI_PUSH_READY') event.ports[0]?.postMessage(true);
});
