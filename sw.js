const CACHE='everyday-living-v4-5-0-preview';
const ASSETS=['./','./index.html','./everyday-v2.css','./push-client.js','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',e=>{if(new URL(e.request.url).pathname.startsWith('/api/'))return;if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
 e.respondWith(fetch(e.request).then(res=>{if(res.ok&&ASSETS.some(a=>new URL(a,self.registration.scope).pathname===new URL(e.request.url).pathname)&&!res.headers.get('Cache-Control')?.includes('no-store')){const copy=res.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return res}) .catch(()=>caches.match(e.request).then(m=>m||(e.request.mode==='navigate'?caches.match('./index.html'):Response.error()))))});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const id=event.notification.data?.id||'';
 const url=new URL('./',self.registration.scope);
 if(id)url.searchParams.set(event.action==='snooze'?'snooze':event.action==='done'?'done':'reminder',id);
 event.waitUntil((async()=>{const cs=await clients.matchAll({type:'window',includeUncontrolled:true});const visible=cs.find(c=>c.url.startsWith(self.registration.scope));if(visible&&visible.navigate){await visible.navigate(url.href);return visible.focus()}return clients.openWindow(url.href)})());
});
self.addEventListener('push',event=>{
 let data={};try{data=event.data?.json()||{}}catch{}
 const id=typeof data.id==='string'&&/^[a-f0-9-]{36}$/i.test(data.id)?data.id:'';
 const test=data.kind==='test';
 event.waitUntil(self.registration.showNotification(test?'Everyday test alert':'Everyday reminder',{
  body:test?'This device can receive background notifications.':'Something you saved needs your attention.',icon:'./icon-192.png',badge:'./icon-192.png',tag:(test?'everyday-push-test':'everyday-push-'+id),
  data:{id},actions:[{action:'open',title:'Open'},{action:'snooze',title:'10-min snooze'},{action:'done',title:'Done'}]
 }));
});
