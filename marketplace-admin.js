(()=> {
'use strict';
const C=window.CHISPA_CONFIG||{}, $=id=>document.getElementById(id);
let db=null, session=null, vendors=[];
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(id,text,type='')=>{const el=$(id);el.textContent=text;el.className='market-msg '+type};
async function init(){
 if(!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY||!window.supabase){$('market-login-msg').textContent='No se pudo inicializar Supabase. Revisa config.js y la conexión.';return false}
 db=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);
 const r=await db.auth.getSession();session=r.data.session;
 db.auth.onAuthStateChange((_event,s)=>{session=s});
 if(session?.user?.app_metadata?.role==='admin'){await show();return true}
 if(session){await db.auth.signOut();session=null}
 return true;
}
async function show(){
 if(session?.user?.app_metadata?.role!=='admin'){ $('market-login').hidden=false;$('market-app').hidden=true;return}
 $('market-login').hidden=true;$('market-app').hidden=false;await loadVendors();
}
async function token(){const r=await db.auth.getSession();session=r.data.session;if(!session||session.user.app_metadata?.role!=='admin')throw Error('Tu sesión administrativa venció. Vuelve a entrar.');return session.access_token}
async function api(path,method='GET',body){
 const t=await token(),r=await fetch('/.netlify/functions/'+path,{method,headers:{authorization:'Bearer '+t,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(data.error||'No se pudo completar la solicitud ('+r.status+').');
 return data;
}
function render(){
 const active=vendors.filter(v=>v.status==='active').length,suspended=vendors.length-active;
 $('vendor-summary').innerHTML='<article><b>'+vendors.length+'</b><span>Vendedores totales</span></article><article><b>'+active+'</b><span>Activos</span></article><article><b>'+suspended+'</b><span>Suspendidos</span></article>';
 $('vendor-list').innerHTML=vendors.map(v=>{
 const date=v.joined_at?new Date(v.joined_at).toLocaleDateString('es-NI',{year:'numeric',month:'short',day:'numeric'}):'—';
 const label=v.status==='active'?'Activo':'Suspendido';
 return '<article class="vendor-card"><div><h3>'+safe(v.store_name||v.display_name)+'</h3><p><strong>Responsable:</strong> '+safe(v.display_name)+'</p><p><strong>Correo:</strong> '+safe(v.email||'No disponible')+' · <strong>WhatsApp:</strong> '+safe(v.whatsapp)+'</p><p><strong>Ingreso:</strong> '+safe(date)+'</p><span class="vendor-status '+(v.status==='active'?'active':'suspended')+'">'+label+'</span></div><div class="vendor-actions"><button class="btn '+(v.status==='active'?'btn-danger':'btn-primary')+'" data-vendor-id="'+safe(v.id)+'" data-next-status="'+(v.status==='active'?'suspended':'active')+'">'+(v.status==='active'?'Suspender':'Reactivar')+'</button></div></article>';
 }).join('')||'<div class="vendor-empty">Todavía no hay vendedores registrados. Puedes crear el primero desde el formulario.</div>';
}

async function refreshPaymentVendors(){
 const select=$('payment-vendor'),old=select.value;
 select.innerHTML='<option value="">Selecciona vendedor</option>'+vendors.map(v=>'<option value="'+safe(v.id)+'">'+safe(v.store_name||v.display_name)+'</option>').join('');
 if(vendors.some(v=>v.id===old))select.value=old;
 if(select.value)await loadPayments();else $('payment-history').innerHTML='<div class="vendor-empty">Selecciona un vendedor para consultar su historial.</div>';
}
function monthLabel(value){const d=new Date(value+'T12:00:00');return d.toLocaleDateString('es-NI',{month:'long',year:'numeric'})}
function monthEnd(start,count){const [y,m]=start.split('-').map(Number);const d=new Date(y,m-1+count,0);return d.toLocaleDateString('es-NI',{month:'long',year:'numeric'})}
async function loadPayments(){
 const vendorId=$('payment-vendor').value;if(!vendorId)return;
 $('payment-history').innerHTML='<div class="vendor-empty">Cargando historial…</div>';
 try{
  const {data,error}=await db.from('vendor_subscription_payments').select('id,period_start,months_paid,amount_received,paid_at,note').eq('vendor_id',vendorId).order('period_start',{ascending:false});
  if(error)throw error;
  $('payment-history').innerHTML=(data||[]).map(p=>{
   const start=String(p.period_start).slice(0,7),end=monthEnd(start,Number(p.months_paid));
   return '<article class="vendor-card"><div><strong>'+safe(monthLabel(start))+'</strong><p>Cubre '+safe(p.months_paid)+' mes(es), hasta '+safe(end)+'</p><p><strong>Recibido:</strong> C$ '+Number(p.amount_received).toLocaleString('es-NI',{minimumFractionDigits:2})+' · <strong>Fecha:</strong> '+safe(p.paid_at)+'</p>'+(p.note?'<p>'+safe(p.note)+'</p>':'')+'</div></article>';
  }).join('')||'<div class="vendor-empty">Este vendedor todavía no tiene pagos registrados.</div>';
 }catch(e){$('payment-history').innerHTML='<div class="vendor-empty">No se pudo leer el historial.</div>';msg('payment-msg',e.message,'error')}
}
$('payment-vendor').addEventListener('change',loadPayments);
$('payment-form').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('payment-submit');button.disabled=true;msg('payment-msg','Guardando pago…');
 try{
  const vendorId=$('payment-vendor').value,period=$('payment-period').value;
  if(!vendorId||!/^\\d{4}-\\d{2}$/.test(period))throw Error('Selecciona vendedor y primer mes cubierto.');
  const t=await token();
  const {data:{user},error:userError}=await db.auth.getUser(t);if(userError||!user)throw Error('No se pudo validar la sesión del dueño.');
  const row={vendor_id:vendorId,period_start:period+'-01',months_paid:Number($('payment-months').value),amount_received:Number($('payment-amount').value),paid_at:$('payment-date').value, note:$('payment-note').value.trim()||null,created_by:user.id};
  const {error}=await db.from('vendor_subscription_payments').insert(row);if(error)throw error;
  msg('payment-msg','Pago registrado correctamente.','ok');$('payment-note').value='';await loadPayments();
 }catch(err){msg('payment-msg',err.message,'error')}
 finally{button.disabled=false}
});

async function loadVendors(){
 $('vendor-list').innerHTML='<div class="vendor-empty">Cargando vendedores…</div>';msg('vendor-list-msg','');
 try{const r=await api('admin-list-vendors');vendors=Array.isArray(r.vendors)?r.vendors:[];render();await refreshPaymentVendors()}
 catch(e){$('vendor-list').innerHTML='<div class="vendor-empty">No se pudo cargar la lista.</div>';msg('vendor-list-msg',e.message,'error')}
}
$('market-login-form').addEventListener('submit',async e=>{
 e.preventDefault();$('market-login-msg').textContent='Verificando acceso…';
 try{if(!db){if(!await init())return}const r=await db.auth.signInWithPassword({email:$('market-email').value.trim(),password:$('market-password').value});if(r.error)throw r.error;session=r.data.session;if(session?.user?.app_metadata?.role!=='admin'){await db.auth.signOut();throw Error('Esta cuenta no tiene permisos de dueño administrador.')} $('market-password').value='';await show()}
 catch(err){$('market-login-msg').textContent=err.message||'No se pudo iniciar sesión.'}
});
$('vendor-form').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('v-submit');button.disabled=true;button.textContent='Creando…';msg('vendor-form-msg','Creando cuenta y perfil de vendedor…');
 const payload={display_name:$('v-name').value.trim(),email:$('v-email').value.trim(),password:$('v-password').value,whatsapp:$('v-whatsapp').value.trim(),store_name:$('v-store').value.trim(),logo_url:$('v-logo').value.trim(),description:$('v-description').value.trim()};
 try{const r=await api('admin-create-vendor','POST',payload);$('vendor-form').reset();msg('vendor-form-msg','Vendedor creado correctamente. La contraseña ya no se conserva en el formulario. Comparte sus credenciales de forma privada.','ok');await loadVendors()}
 catch(err){msg('vendor-form-msg',err.message,'error')}
 finally{button.disabled=false;button.textContent='Crear vendedor'}
});
$('vendor-list').addEventListener('click',async e=>{
 const b=e.target.closest('[data-vendor-id]');if(!b)return;
 const id=b.dataset.vendorId,next=b.dataset.nextStatus,v=vendors.find(x=>x.id===id);
 const action=next==='suspended'?'suspender':'reactivar';
 if(!confirm('¿Confirmas '+action+' a '+(v?.store_name||v?.display_name||'este vendedor')+'?'))return;
 b.disabled=true;b.textContent='Procesando…';
 try{await api('admin-set-vendor-status','POST',{vendor_id:id,status:next});msg('vendor-list-msg','Estado actualizado correctamente.','ok');await loadVendors()}
 catch(err){msg('vendor-list-msg',err.message,'error');b.disabled=false;b.textContent=next==='suspended'?'Suspender':'Reactivar'}
});
$('vendor-refresh').addEventListener('click',loadVendors);
$('market-logout').addEventListener('click',async()=>{if(db)await db.auth.signOut();session=null;$('market-app').hidden=true;$('market-login').hidden=false});
init().catch(e=>$('market-login-msg').textContent=e.message);
})();