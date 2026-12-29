(()=> {
'use strict';
const C=window.CHISPA_CONFIG||{}, $=id=>document.getElementById(id);
let db=null, session=null, vendors=[];
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(id,text,type='')=>{const el=$(id);el.textContent=text;el.className='market-msg '+type};
function friendlyAuthError(error){
 const raw=String(error?.message||error||'No se pudo iniciar sesión.');
 if(/email logins are disabled/i.test(raw))return 'El proveedor Email está deshabilitado en Supabase Nica. Actívalo en Authentication → Sign In / Providers → Email y vuelve a intentarlo.';
 if(/invalid login credentials/i.test(raw))return 'Correo o contraseña incorrectos. Verifica que la cuenta exista en el proyecto Nica y que tenga el rol correcto.';
 if(/failed to fetch|networkerror|load failed/i.test(raw))return 'No se pudo conectar con Supabase. Comprueba internet, la URL de Nica y que el proyecto esté activo.';
 return raw;
}
async function init(){
 $('calendar-year').value=String(new Date().getFullYear());
 const today=new Date().toISOString().slice(0,10);$('report-from').value=today.slice(0,4)+'-01-01';$('report-to').value=today;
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
 const t=await token();let r;
 try{
  r=await fetch('/.netlify/functions/'+path,{method,headers:{authorization:'Bearer '+t,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 }catch{
  throw Error('No se pudo conectar con Netlify Functions. Mini Web solo sirve archivos estáticos; para administrar vendedores ejecuta este proyecto con «npx netlify dev» y abre http://localhost:8888.');
 }
 const data=await r.json().catch(()=>({}));
 if(!r.ok){
  if(r.status===404)throw Error('No se encontró la función administrativa. Estás usando un servidor estático (Mini Web); ejecuta «npx netlify dev» y abre http://localhost:8888.');
  throw Error(data.error||'No se pudo completar la solicitud ('+r.status+').');
 }
 return data;
}
function render(){
 const active=vendors.filter(v=>v.status==='active').length,suspended=vendors.length-active;
 $('vendor-summary').innerHTML='<article><b>'+vendors.length+'</b><span>Vendedores totales</span></article><article><b>'+active+'</b><span>Activos</span></article><article><b>'+suspended+'</b><span>Suspendidos</span></article>';
 $('vendor-list').innerHTML=vendors.map(v=>{
 const date=v.joined_at?new Date(v.joined_at).toLocaleDateString('es-NI',{year:'numeric',month:'short',day:'numeric'}):'—';
 const label=v.status==='active'?'Activo':'Suspendido';
 return '<article class="vendor-card"><div><h3>'+safe(v.store_name||v.display_name)+'</h3><p><strong>Responsable:</strong> '+safe(v.display_name)+'</p><p><strong>Correo:</strong> '+safe(v.email||'No disponible')+' · <strong>WhatsApp:</strong> '+safe(v.whatsapp)+'</p><p><strong>Ingreso:</strong> '+safe(date)+'</p><span class="vendor-status '+(v.status==='active'?'active':'suspended')+'">'+label+'</span></div><div class="vendor-actions"><button class="btn btn-outline" data-vendor-catalog-id="'+safe(v.id)+'">Ver catálogo</button><button class="btn btn-outline" data-recovery-vendor-id="'+safe(v.id)+'">Recuperar contraseña</button><button class="btn '+(v.status==='active'?'btn-danger':'btn-primary')+'" data-vendor-id="'+safe(v.id)+'" data-next-status="'+(v.status==='active'?'suspended':'active')+'">'+(v.status==='active'?'Suspender':'Reactivar')+'</button><button class="btn btn-outline" data-delete-vendor-id="'+safe(v.id)+'">Eliminar vendedor</button></div><div class="vendor-products-preview" data-vendor-products-container="'+safe(v.id)+'" style="grid-column:1/-1" hidden></div></article>';
 }).join('')||'<div class="vendor-empty">Todavía no hay vendedores registrados. Puedes crear el primero desde el formulario.</div>';
}

async function showVendorCatalog(vendorId,button){
 const box=document.querySelector('[data-vendor-products-container="'+CSS.escape(vendorId)+'"]');
 if(!box)return;
 if(!box.hidden){box.hidden=true;button.textContent='Ver catálogo';return}
 box.hidden=false;box.innerHTML='<div class="vendor-empty">Cargando productos del vendedor…</div>';button.textContent='Ocultar catálogo';
 try{
  const {data,error}=await db.from('products').select('id,name,category,description,price,stock,image_url,active,created_at').eq('vendor_id',vendorId).order('created_at',{ascending:false});
  if(error)throw error;
  box.innerHTML=(data||[]).map(p=>'<article class="vendor-card" style="grid-template-columns:1fr auto;margin-top:10px"><div style="display:flex;gap:12px;align-items:center">'+(p.image_url?'<img src="'+safe(p.image_url)+'" alt="" style="width:64px;height:64px;object-fit:cover;border-radius:9px">':'<span>📦</span>')+'<div><strong>'+safe(p.name)+'</strong><p>'+safe(p.category)+' · C$ '+Number(p.price).toLocaleString('es-NI')+' · Stock '+p.stock+'</p><p>'+safe(p.description||'')+'</p><span class="vendor-status '+(p.active?'active':'suspended')+'">'+(p.active?'Publicado':'Oculto')+'</span></div></div><button class="btn '+(p.active?'btn-danger':'btn-primary')+'" data-owner-product-toggle="'+safe(p.id)+'" data-next-active="'+(!p.active)+'">'+(p.active?'Ocultar artículo':'Publicar artículo')+'</button></article>').join('')||'<div class="vendor-empty">Este vendedor todavía no tiene productos.</div>';
 }catch(error){box.innerHTML='<div class="vendor-empty">No se pudo cargar el catálogo: '+safe(error.message)+'</div>'}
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
  const {data,error}=await db.from('vendor_subscription_payments').select('id,period_start,months_paid,amount_received,paid_at,concept,payment_method,reference,proof_url,note').eq('vendor_id',vendorId).order('period_start',{ascending:false});
  if(error)throw error;
  $('payment-history').innerHTML=(data||[]).map(p=>{
   const start=String(p.period_start).slice(0,7),end=monthEnd(start,Number(p.months_paid));
   const methods={cash:'Efectivo',transfer:'Transferencia',deposit:'Depósito',card:'Tarjeta',other:'Otro'};
   const proof=/^https?:\/\//i.test(String(p.proof_url||''))?'<p><a href="'+safe(p.proof_url)+'" target="_blank" rel="noopener noreferrer">Ver comprobante</a></p>':'';
   return '<article class="vendor-card"><div><strong>'+safe(p.concept||'Mensualidad de tienda')+'</strong><p>'+safe(monthLabel(start))+' · Cubre '+safe(p.months_paid)+' mes(es), hasta '+safe(end)+'</p><p><strong>Recibido:</strong> C$ '+Number(p.amount_received).toLocaleString('es-NI',{minimumFractionDigits:2})+' · <strong>Fecha:</strong> '+safe(p.paid_at)+'</p><p><strong>Forma:</strong> '+safe(methods[p.payment_method]||p.payment_method||'No indicada')+(p.reference?' · <strong>Referencia:</strong> '+safe(p.reference):'')+'</p>'+proof+(p.note?'<p>'+safe(p.note)+'</p>':'')+'</div></article>';
  }).join('')||'<div class="vendor-empty">Este vendedor todavía no tiene pagos registrados.</div>';
 }catch(e){$('payment-history').innerHTML='<div class="vendor-empty">No se pudo leer el historial.</div>';msg('payment-msg',e.message,'error')}
}
$('payment-vendor').addEventListener('change',loadPayments);
$('payment-form').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('payment-submit');button.disabled=true;msg('payment-msg','Guardando pago…');
 try{
  const vendorId=$('payment-vendor').value,period=$('payment-period').value;
  if(!vendorId||!/^\d{4}-\d{2}$/.test(period))throw Error('Selecciona vendedor y primer mes cubierto.');
  const t=await token();
  const {data:{user},error:userError}=await db.auth.getUser(t);if(userError||!user)throw Error('No se pudo validar la sesión del dueño.');
  const proof=$('payment-proof').value.trim();if(proof&&!/^https?:\/\//i.test(proof))throw Error('El enlace del comprobante debe comenzar con https:// o http://.');
  const row={vendor_id:vendorId,period_start:period+'-01',months_paid:Number($('payment-months').value),amount_received:Number($('payment-amount').value),paid_at:$('payment-date').value,concept:$('payment-concept').value.trim(),payment_method:$('payment-method').value,reference:$('payment-reference').value.trim()||null,proof_url:proof||null,note:$('payment-note').value.trim()||null,created_by:user.id};
  const {error}=await db.from('vendor_subscription_payments').insert(row);if(error)throw error;
  msg('payment-msg','Pago registrado correctamente.','ok');$('payment-note').value='';$('payment-reference').value='';$('payment-proof').value='';await loadPayments();
 }catch(err){msg('payment-msg',err.message,'error')}
 finally{button.disabled=false}
});


async function loadDashboard(){
 const from=$('report-from').value,to=$('report-to').value;
 if(from&&to&&from>to){msg('market-kpi-msg','La fecha inicial no puede ser posterior a la fecha final.','error');return}
 const [productsRes,auctionsRes]=await Promise.all([
  db.from('products').select('id',{count:'exact',head:true}).eq('active',true).gt('stock',0),
  db.from('auctions').select('id',{count:'exact',head:true}).eq('status','active')
 ]);
 let salesQuery=db.from('sales').select('vendor_id,total,cost_total,profit_total,created_at');
 let paymentsQuery=db.from('vendor_subscription_payments').select('vendor_id,amount_received,paid_at');
 if(from){
  const startAt=new Date(from+'T00:00:00-06:00').toISOString();
  salesQuery=salesQuery.gte('created_at',startAt);
  paymentsQuery=paymentsQuery.gte('paid_at',from);
 }
 if(to){
  const next=new Date(to+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);
  const endAt=next.toISOString().slice(0,10)+'T00:00:00-06:00';
  salesQuery=salesQuery.lt('created_at',new Date(endAt).toISOString());
  paymentsQuery=paymentsQuery.lte('paid_at',to);
 }
 const [salesRes,paymentsRes]=await Promise.all([salesQuery,paymentsQuery]);
 const error=productsRes.error||auctionsRes.error||salesRes.error||paymentsRes.error;
 if(error){msg('market-kpi-msg','No se pudo cargar el informe: '+error.message,'error');return}
 const rows=salesRes.data||[],payments=paymentsRes.data||[];
 const total=rows.reduce((n,s)=>n+Number(s.total||0),0),cost=rows.reduce((n,s)=>n+Number(s.cost_total||0),0),profit=rows.reduce((n,s)=>n+Number(s.profit_total||0),0);
 $('market-kpis').innerHTML='<article><b>'+vendors.filter(v=>v.status==='active').length+'</b><span>Vendedores activos (actual)</span></article><article><b>'+Number(productsRes.count||0)+'</b><span>Productos públicos (actual)</span></article><article><b>'+Number(auctionsRes.count||0)+'</b><span>Subastas activas (actual)</span></article><article><b>C$ '+total.toLocaleString('es-NI',{minimumFractionDigits:2,maximumFractionDigits:2})+'</b><span>Ventas del período</span></article>';
 const period=(from||'Inicio')+' al '+(to||'Hoy');
 const money=n=>'C$ '+Number(n||0).toLocaleString('es-NI',{minimumFractionDigits:2,maximumFractionDigits:2});
 const detail=vendors.map(v=>{
  const vs=rows.filter(s=>s.vendor_id===v.id),vp=payments.filter(p=>p.vendor_id===v.id);
  const sold=vs.reduce((n,s)=>n+Number(s.total||0),0),vcost=vs.reduce((n,s)=>n+Number(s.cost_total||0),0),vprofit=vs.reduce((n,s)=>n+Number(s.profit_total||0),0),received=vp.reduce((n,p)=>n+Number(p.amount_received||0),0);
  return {name:v.store_name||v.display_name||'Vendedor',status:v.status==='active'?'Activo':'Suspendido',count:vs.length,sold,vcost,vprofit,received,payments:vp.length};
 }).sort((a,b)=>b.sold-a.sold);
 $('vendor-report').innerHTML=detail.length?'<div style="overflow-x:auto"><table class="admin-table" style="width:100%;border-collapse:collapse;min-width:760px"><thead><tr><th>Vendedor</th><th>Estado</th><th>Ventas</th><th>Ingresos por ventas</th><th>Costos</th><th>Ganancia</th><th>Pagos recibidos</th></tr></thead><tbody>'+detail.map(v=>'<tr><td>'+safe(v.name)+'</td><td>'+safe(v.status)+'</td><td>'+v.count+'</td><td>'+money(v.sold)+'</td><td>'+money(v.vcost)+'</td><td>'+money(v.vprofit)+'</td><td>'+money(v.received)+' ('+v.payments+')</td></tr>').join('')+'</tbody></table></div><p><strong>Totales del período:</strong> '+rows.length+' ventas · '+money(total)+' en ventas · '+money(cost)+' en costos · '+money(profit)+' de ganancia · '+money(payments.reduce((n,p)=>n+Number(p.amount_received||0),0))+' en mensualidades recibidas.</p>':'<div class="vendor-empty">No hay vendedores registrados para mostrar.</div>';
 msg('market-kpi-msg','Período: '+period+'. Ventas y pagos se filtran por fecha. Los indicadores de vendedores activos, productos y subastas muestran el estado actual.');
}
function fillCalendarVendors(){
 const select=$('calendar-vendor'),old=select.value;
 select.innerHTML='<option value="">Selecciona vendedor</option>'+vendors.map(v=>'<option value="'+safe(v.id)+'">'+safe(v.store_name||v.display_name)+'</option>').join('');
 if(vendors.some(v=>v.id===old))select.value=old;
}
async function loadCalendar(){
 const vendorId=$('calendar-vendor').value,year=Number($('calendar-year').value);
 if(!vendorId||!Number.isInteger(year)||year<2020||year>2100){$('vendor-calendar').innerHTML='<div class="vendor-empty">Selecciona vendedor y año válido.</div>';return}
 $('vendor-calendar').innerHTML='<div class="vendor-empty">Calculando meses cubiertos…</div>';
 const {data,error}=await db.from('vendor_subscription_payments').select('period_start,months_paid,amount_received,paid_at,note').eq('vendor_id',vendorId);
 if(error){$('vendor-calendar').innerHTML='<div class="vendor-empty">'+safe(error.message)+'</div>';return}
 const paid=new Map();
 (data||[]).forEach(p=>{
  const [sy,sm]=String(p.period_start).slice(0,10).split('-').map(Number);
  for(let i=0;i<Number(p.months_paid);i++){
   const d=new Date(Date.UTC(sy,sm-1+i,1)),key=d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');
   if(!paid.has(key))paid.set(key,[]);paid.get(key).push(p);
  }
 });
 const months=Array.from({length:12},(_,i)=>{const key=year+'-'+String(i+1).padStart(2,'0'),rows=paid.get(key)||[];return '<article class="vendor-card"><div><strong>'+safe(new Date(Date.UTC(year,i,1)).toLocaleDateString('es-NI',{month:'long',year:'numeric',timeZone:'UTC'}))+'</strong><p>'+(rows.length?'Cubierto por '+rows.length+' registro(s) de pago':'Sin pago registrado')+'</p></div><span class="vendor-status '+(rows.length?'active':'suspended')+'">'+(rows.length?'Pagado':'Pendiente')+'</span></article>'}).join('');
 const annual=(data||[]).filter(p=>{const [sy,sm]=String(p.period_start).slice(0,10).split('-').map(Number);return sy<=year&&sy+Math.floor((sm-1+Number(p.months_paid)-1)/12)>=year});
 $('vendor-calendar').innerHTML='<p><strong>'+Array.from({length:12},(_,i)=>paid.has(year+'-'+String(i+1).padStart(2,'0'))?1:0).reduce((a,b)=>a+b,0)+'/12 meses cubiertos en '+year+'</strong></p>'+months+'<h3>Registros de pago que abarcan este año</h3>'+(annual.map(p=>'<p>'+safe(p.period_start)+' · '+safe(p.months_paid)+' mes(es) · C$ '+Number(p.amount_received).toLocaleString('es-NI',{minimumFractionDigits:2})+' recibido(s) · '+safe(p.paid_at)+(p.note?' · '+safe(p.note):'')+'</p>').join('')||'<p>No hay pagos que cubran este año.</p>');
}
$('calendar-vendor').addEventListener('change',loadCalendar);
$('calendar-year').addEventListener('change',loadCalendar);

async function loadVendors(){
 $('vendor-list').innerHTML='<div class="vendor-empty">Cargando vendedores…</div>';msg('vendor-list-msg','');
 try{const r=await api('admin-list-vendors');vendors=Array.isArray(r.vendors)?r.vendors:[];render();fillCalendarVendors();await loadDashboard();await refreshPaymentVendors();await loadCalendar()}
 catch(e){$('vendor-list').innerHTML='<div class="vendor-empty">No se pudo cargar la lista.</div>';msg('vendor-list-msg',e.message,'error')}
}
$('market-login-form').addEventListener('submit',async e=>{
 e.preventDefault();$('market-login-msg').textContent='Verificando acceso…';
 try{if(!db){if(!await init())return}const r=await db.auth.signInWithPassword({email:$('market-email').value.trim(),password:$('market-password').value});if(r.error)throw r.error;session=r.data.session;if(session?.user?.app_metadata?.role!=='admin'){await db.auth.signOut();throw Error('Esta cuenta no tiene permisos de dueño administrador.')} $('market-password').value='';await show()}
 catch(err){$('market-login-msg').textContent=friendlyAuthError(err)}
});
$('vendor-form').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('v-submit');button.disabled=true;button.textContent='Creando…';msg('vendor-form-msg','Creando cuenta y perfil de vendedor…');
 const payload={display_name:$('v-name').value.trim(),email:$('v-email').value.trim(),password:$('v-password').value,whatsapp:$('v-whatsapp').value.trim(),store_name:$('v-store').value.trim(),logo_url:$('v-logo').value.trim(),description:$('v-description').value.trim()};
 try{const r=await api('admin-create-vendor','POST',payload);$('vendor-form').reset();msg('vendor-form-msg','Vendedor creado correctamente. La contraseña ya no se conserva en el formulario. Comparte sus credenciales de forma privada.','ok');await loadVendors()}
 catch(err){msg('vendor-form-msg',err.message,'error')}
 finally{button.disabled=false;button.textContent='Crear vendedor'}
});
 $('vendor-list').addEventListener('click',async e=>{
 const catalog=e.target.closest('[data-vendor-catalog-id]');
 if(catalog){await showVendorCatalog(catalog.dataset.vendorCatalogId,catalog);return}
 const productToggle=e.target.closest('[data-owner-product-toggle]');
 if(productToggle){productToggle.disabled=true;try{const {error}=await db.from('products').update({active:productToggle.dataset.nextActive==='true',updated_at:new Date().toISOString()}).eq('id',productToggle.dataset.ownerProductToggle);if(error)throw error;const catalogBox=productToggle.closest('[data-vendor-products-container]');const vCard=catalogBox?.closest('.vendor-card');const catalogButton=vCard?.querySelector('[data-vendor-catalog-id]');if(catalogButton){if(catalogBox)catalogBox.hidden=true;await showVendorCatalog(catalogButton.dataset.vendorCatalogId,catalogButton);}msg('vendor-list-msg','Estado del artículo actualizado.','ok')}catch(error){msg('vendor-list-msg',error.message,'error');productToggle.disabled=false}return}
 const recovery=e.target.closest('[data-recovery-vendor-id]');
 if(recovery){const v=vendors.find(x=>x.id===recovery.dataset.recoveryVendorId);if(!v)return;if(!confirm('Generar un enlace temporal para restablecer la contraseña de '+(v.email||v.display_name)+'?'))return;recovery.disabled=true;recovery.textContent='Generando…';try{const result=await api('admin-vendor-recovery','POST',{vendor_id:v.id});window.prompt('Copia y comparte este enlace privado con '+(result.email||v.email)+'. No lo publiques:',result.action_link);msg('vendor-list-msg','Enlace temporal generado. Comparte el enlace directamente con el vendedor.','ok')}catch(err){msg('vendor-list-msg',err.message,'error')}finally{recovery.disabled=false;recovery.textContent='Recuperar contraseña'}return}
 const del=e.target.closest('[data-delete-vendor-id]');
 if(del){
  const v=vendors.find(x=>x.id===del.dataset.deleteVendorId);if(!v)return;
  const name=String(v.store_name||v.display_name||'').trim();
  if(!confirm('ATENCIÓN: se eliminarán permanentemente la tienda y sus datos comerciales. La cuenta de acceso también se eliminará solo si no conserva pujas, adjudicaciones u otras referencias en operaciones ajenas. Si existen, el sistema cancelará toda la eliminación para proteger el historial de compradores y otras tiendas. Esta acción no se puede deshacer.'))return;
  const typed=prompt('Para confirmar, escribe exactamente el nombre de la tienda: '+name);
  if(typed===null)return;
  if(typed.trim()!==name){msg('vendor-list-msg','El nombre no coincide. No se eliminó nada.','error');return}
  del.disabled=true;del.textContent='Eliminando…';
  try{const result=await api('admin-delete-vendor','POST',{vendor_id:v.id,confirm_name:typed.trim()});msg('vendor-list-msg',result.message||'Vendedor eliminado.','ok');await loadVendors()}
  catch(err){msg('vendor-list-msg',err.message,'error');del.disabled=false;del.textContent='Eliminar vendedor'}
  return;
 }
 const b=e.target.closest('[data-vendor-id]');if(!b)return;
 const id=b.dataset.vendorId,next=b.dataset.nextStatus,v=vendors.find(x=>x.id===id);
 const action=next==='suspended'?'suspender':'reactivar';
 if(!confirm('¿Confirmas '+action+' a '+(v?.store_name||v?.display_name||'este vendedor')+'?'))return;
 b.disabled=true;b.textContent='Procesando…';
 try{await api('admin-set-vendor-status','POST',{vendor_id:id,status:next});msg('vendor-list-msg','Estado actualizado correctamente.','ok');await loadVendors()}
 catch(err){msg('vendor-list-msg',err.message,'error');b.disabled=false;b.textContent=next==='suspended'?'Suspender':'Reactivar'}
});
$('report-refresh').addEventListener('click',loadDashboard);
$('vendor-refresh').addEventListener('click',loadVendors);
$('market-logout').addEventListener('click',async()=>{if(db)await db.auth.signOut();session=null;$('market-app').hidden=true;$('market-login').hidden=false});

$('push-campaign-type').addEventListener('change',()=>{
 const presets={new:['⚡ ¡Nueva mercancía!','Ya llegaron productos nuevos a ChispaNica. ¡Ven a descubrirlos!','/index.html#catalogo'],auction:['🔨 ¡Nueva subasta!','Hay una nueva subasta esperándote. ¡Participa!','/index.html#subastas'],promo:['🏷️ ¡Promoción en ChispaNica!','Aprovecha los nuevos descuentos disponibles.','/index.html#catalogo'],general:['📣 Novedades de ChispaNica','Tenemos novedades para ti. ¡Visítanos!','/index.html']};
 const p=presets[$('push-campaign-type').value];$('push-campaign-title').value=p[0];$('push-campaign-body').value=p[1];$('push-campaign-destination').value=p[2];
});
$('push-campaign-form').addEventListener('submit',async e=>{
 e.preventDefault();const b=$('push-campaign-send');b.disabled=true;msg('push-campaign-msg','Enviando notificaciones…');
 try{const {data:{session:current}}=await db.auth.getSession();if(!current)throw Error('Tu sesión venció. Vuelve a entrar.');
 const response=await fetch(C.SUPABASE_URL.replace(/\/$/,'')+'/functions/v1/chispa-push',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+current.access_token},body:JSON.stringify({action:'send',title:$('push-campaign-title').value,body:$('push-campaign-body').value,url:$('push-campaign-destination').value})});
 const result=await response.json().catch(()=>({}));if(!response.ok)throw Error(result.error||'No se pudo enviar el aviso.');
 msg('push-campaign-msg','Aviso enviado: '+result.sent+' dispositivos. '+(result.expired?'Suscripciones vencidas retiradas: '+result.expired+'.':'')+(result.failed?' Fallos: '+result.failed+'.':''),'ok');
 }catch(error){msg('push-campaign-msg',error.message,'error')}finally{b.disabled=false}
});
init().catch(e=>$('market-login-msg').textContent=e.message);
})();