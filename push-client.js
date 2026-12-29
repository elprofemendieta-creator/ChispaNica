(()=>{'use strict';
const button=document.getElementById('push-toggle'),C=window.CHISPA_CONFIG||{};
if(!button)return;
const endpoint=(C.SUPABASE_URL||'').replace(/\/$/,'')+'/functions/v1/chispa-push';
const supported='serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const decode=s=>{const p='='.repeat((4-s.length%4)%4);return Uint8Array.from(atob((s+p).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))};
async function call(body){const r=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'No se pudo completar la solicitud.');return data}
async function paint(){if(!supported){button.textContent='🔔';button.title='Notificaciones no disponibles en este navegador';button.disabled=true;return}try{const reg=await navigator.serviceWorker.ready;const sub=await reg.pushManager.getSubscription();button.textContent=sub?'🔔✓':'🔔';button.title=sub?'Desactivar notificaciones':'Activar notificaciones';}catch(_){button.textContent='🔔'}}
button.addEventListener('click',async()=>{if(!supported){alert('Este navegador no admite notificaciones push. En iPhone, instala primero ChispaNica en la pantalla de inicio.');return}button.disabled=true;try{
 const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();
 if(sub){await call({action:'unsubscribe',endpoint:sub.endpoint});await sub.unsubscribe();button.textContent='🔔';button.title='Activar notificaciones';return}
 if(!window.isSecureContext)throw Error('Las notificaciones requieren una conexión segura HTTPS.');
 if(Notification.permission==='denied')throw Error('Las notificaciones están bloqueadas en el navegador. Actívalas desde los ajustes del sitio.');
 const permission=await Notification.requestPermission();if(permission!=='granted')throw Error('No diste permiso para recibir notificaciones.');
 const {publicKey}=await call({action:'public-key'});if(!publicKey)throw Error('No se pudo preparar la clave de notificaciones.');
 sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(publicKey)});
 try{await call({action:'subscribe',subscription:sub.toJSON()})}catch(error){await sub.unsubscribe();throw error}
 button.textContent='🔔✓';button.title='Desactivar notificaciones';alert('¡Listo! Recibirás avisos de nueva mercancía y subastas de ChispaNica.');
 }catch(error){alert(error.message||'No se pudo activar las notificaciones.')}finally{button.disabled=false;await paint()}});
paint();
})();