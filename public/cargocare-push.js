self.addEventListener('push',event=>{
  let message={};
  try {message=event.data?.json()||{};} catch {}
  const title=typeof message.title==='string' ? message.title : 'CargoCare';
  const body=typeof message.body==='string' ? message.body : 'Tienes un mensaje nuevo';
  event.waitUntil(self.registration.showNotification(title,{body}));
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const root=new URL(self.registration.scope);
    const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=clients.find(client=>new URL(client.url).origin===root.origin);
    if(existing) return existing.focus();
    return self.clients.openWindow(root.href);
  })());
});
