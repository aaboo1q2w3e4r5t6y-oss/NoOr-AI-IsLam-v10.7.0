/* نور الإسلام — عامل الخدمة v19: عمل بدون إنترنت + إشعارات + قابلية التثبيت */
const VER='noor-v19';
const SHELL=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
const API_HOSTS=['api.alquran.cloud','www.mp3quran.net','api.aladhan.com','api.quran.com'];
const IMG_HOSTS=['upload.wikimedia.org','commons.wikimedia.org'];
self.addEventListener('install',e=>{
  e.waitUntil((async()=>{const c=await caches.open(VER);
    await Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})));self.skipWaiting()})())});
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==VER)await caches.delete(k);await self.clients.claim()})())});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(r.headers.has('range')||/\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(u.pathname)||r.destination==='audio'||r.destination==='video')return; // الصوت يُبثّ مباشرة ولا يُخزَّن
  if(u.origin===location.origin){
    // ملفات التطبيق: الكاش أولاً (يعمل بلا نت) ثم الشبكة
    e.respondWith((async()=>{const c=await caches.open(VER);
      const hit=await c.match(r,{ignoreSearch:true})||(r.mode==='navigate'?await c.match('./index.html'):null);
      if(hit)return hit;
      try{const res=await fetch(r);if(res&&res.ok)c.put(r,res.clone());return res}
      catch{return r.mode==='navigate'?(await c.match('./index.html'))||Response.error():Response.error()}})());
    return}
  if(API_HOSTS.includes(u.hostname)){
    // بيانات الواجهات: الشبكة أولاً، وإن فشلت فآخر نسخة محفوظة
    e.respondWith((async()=>{const c=await caches.open(VER);
      try{const res=await fetch(r);if(res&&res.ok)c.put(r,res.clone());return res}
      catch{return (await c.match(r))||Response.error()}})());
    return}
  if(IMG_HOSTS.includes(u.hostname)||r.destination==='image'){
    e.respondWith((async()=>{const c=await caches.open(VER);const hit=await c.match(r);
      const net=fetch(r).then(res=>{if(res&&(res.ok||res.type==='opaque'))c.put(r,res.clone());return res}).catch(()=>null);
      return hit||(await net)||Response.error()})());}
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{
    for(const c of l){if('focus' in c)return c.focus()}
    return self.clients.openWindow('./')}))});
