const CACHE='chispa-nica-v32';
const CORE=['/','/index.html','/styles.css','/app.js','/config.js','/manifest.json','/cursos.html','/cursos.css','/cursos.js','/cursos-admin.html','/cursos-admin.css','/cursos-admin.js'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE);await Promise.allSettled(CORE.map(path=>cache.add(path)));await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)));await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 const isPage=request.mode==='navigate'||url.pathname.endsWith('.html');
 event.respondWith((async()=>{
  try{
   const response=await fetch(request);
   if(response.ok){const cache=await caches.open(CACHE);cache.put(request,response.clone())}
   return response;
  }catch(error){
   const cached=await caches.match(request);
   if(cached)return cached;
   if(isPage)return caches.match('/index.html');
   throw error;
  }
 })());
});