(()=>{'use strict';
const C=window.CHISPA_CONFIG||{},$=id=>document.getElementById(id);let db=null,session=null,vendor=null,products=[],auctions=[];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const msg=(id,s,t='')=>{$(id).textContent=s;$(id).className='seller-msg '+t};
const money=n=>'C$ '+Number(n||0).toLocaleString('es-NI',{minimumFractionDigits:2,maximumFractionDigits:2});
function makeDb(){if(!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY||!window.supabase)throw Error('No se pudo inicializar Supabase. Revisa config.js.');if(!db)db=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);return db}
async function start(){makeDb();const r=await db.auth.getSession();session=r.data.session;if(session){if(session.user.app_metadata?.role!=='seller'){await db.auth.signOut();return}await openPanel()}}
async function openPanel(){
 if(!session||session.user.app_metadata?.role!=='seller')throw Error('Esta cuenta no tiene rol de vendedor.');
 const {data,error}=await db.from('vendors').select('id,display_name,store_name,description,logo_url,status,whatsapp').eq('user_id',session.user.id).single();
 if(error)throw error;vendor=data;
 $('seller-login').hidden=true;$('seller-app').hidden=false;
 $('seller-title').textContent=vendor.store_name||vendor.display_name;
 $('seller-subtitle').textContent=vendor.display_name+' · WhatsApp '+vendor.whatsapp;
 const suspended=vendor.status!=='active';$('seller-suspended-note').hidden=!suspended;
 $('seller-product-save').disabled=false;$('seller-product-save').textContent=suspended?'Guardar cambios de producto':'Guardar producto';$('seller-auction-save').disabled=suspended;
 await Promise.all([loadProducts(),loadAuctions(),loadSales()]);
}
async function upload(file){if(!file)return null;if(file.size>8*1024*1024)throw Error('La imagen no puede superar 8 MB.');if(!file.type.startsWith('image/'))throw Error('Selecciona un archivo de imagen.');const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';const path='images/'+crypto.randomUUID()+'.'+ext;const {error}=await db.storage.from('product-media').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;return db.storage.from('product-media').getPublicUrl(path).data.publicUrl}
async function loadProducts(){
 const {data,error}=await db.from('products').select('id,name,category,description,price,stock,image_url,active,created_at').eq('vendor_id',vendor.id).order('created_at',{ascending:false});if(error)throw error;products=data||[];
 $('seller-products-count').textContent=products.length;
 $('seller-products-list').innerHTML=products.map(p=>'<article class="seller-row"><div><strong>'+esc(p.name)+'</strong><p>'+money(p.price)+' · Stock '+p.stock+' · '+esc(p.category)+' · '+(p.active?'Publicado':'Oculto')+'</p><p>'+esc(p.description||'')+'</p></div><div class="seller-actions"><button class="btn btn-outline" data-product-edit="'+p.id+'">Editar</button><button class="btn btn-outline" data-product-toggle="'+p.id+'" data-active="'+p.active+'" '+(vendor.status!=='active'&&!p.active?'disabled':'')+'>'+(p.active?'Ocultar':'Publicar')+'</button></div></article>').join('')||'<div class="vendor-empty">Todavía no has agregado productos.</div>';
 const opts=products.filter(p=>p.active&&p.stock>0).map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · stock '+p.stock+'</option>').join('');
 $('seller-auction-product').innerHTML='<option value="">Subasta independiente</option>'+opts;
}
async function loadAuctions(){
 const {data,error}=await db.from('auctions').select('id,title,description,starting_price,current_bid,min_increment,ends_at,status,created_at').eq('vendor_id',vendor.id).order('created_at',{ascending:false});if(error)throw error;auctions=data||[];
 $('seller-auctions-count').textContent=auctions.filter(a=>a.status==='active').length;
 $('seller-auctions-list').innerHTML=auctions.map(a=>'<article class="seller-row"><div><strong>'+esc(a.title)+'</strong><p>'+money(a.current_bid)+' · '+esc(a.status)+' · Finaliza '+new Date(a.ends_at).toLocaleString('es-NI')+'</p><p>'+esc(a.description||'')+'</p></div><span class="seller-state '+(a.status==='active'?'active':'suspended')+'">'+esc(a.status)+'</span></article>').join('')||'<div class="vendor-empty">Todavía no tienes subastas.</div>';
}
async function loadSales(){
 const {data,error}=await db.from('sales').select('id,total,profit_total,payment_method,balance_due,created_at,sale_items(product_name,quantity)').eq('vendor_id',vendor.id).order('created_at',{ascending:false}).limit(50);
 if(error){$('seller-sales-list').textContent='No se pudieron consultar las ventas: '+error.message;return}
 $('seller-sales-count').textContent=(data||[]).length;
 $('seller-sales-list').innerHTML=(data||[]).map(s=>'<article class="seller-row"><div><strong>'+money(s.total)+' · '+(s.payment_method==='cash'?'Contado':'Crédito')+'</strong><p>'+new Date(s.created_at).toLocaleString('es-NI')+' · Pendiente '+money(s.balance_due)+'</p><p>'+((s.sale_items||[]).map(i=>esc(i.product_name)+' × '+i.quantity).join(', '))+'</p></div></article>').join('')||'<div class="vendor-empty">No hay ventas registradas.</div>';
}
$('seller-login-form').addEventListener('submit',async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('seller-login-msg').textContent='Verificando cuenta…';try{makeDb();const {data,error}=await db.auth.signInWithPassword({email:$('seller-email').value.trim(),password:$('seller-password').value});if(error)throw error;session=data.session;if(session.user.app_metadata?.role!=='seller'){await db.auth.signOut();throw Error('Esta cuenta no está registrada como vendedor.')} $('seller-password').value='';await openPanel()}catch(err){$('seller-login-msg').textContent=err.message||'No se pudo iniciar sesión.'}finally{b.disabled=false}});
$('seller-logout').addEventListener('click',async()=>{await db.auth.signOut();session=null;vendor=null;$('seller-app').hidden=true;$('seller-login').hidden=false});
$('seller-product-form').addEventListener('submit',async e=>{e.preventDefault();const b=$('seller-product-save');b.disabled=true;msg('seller-product-msg','Guardando producto…');try{const id=$('seller-product-id').value;if(vendor.status!=='active'&&!id)throw Error('Tu tienda está suspendida. No puedes crear productos nuevos.');const file=$('seller-product-image').files[0],image=await upload(file),row={name:$('seller-product-name').value.trim(),category:$('seller-product-category').value.trim()||'Otros',price:Number($('seller-product-price').value),description:$('seller-product-description').value.trim(),updated_at:new Date().toISOString()};if(image)row.image_url=image;
 let result;if(id){result=await db.from('products').update(row).eq('id',id).eq('vendor_id',vendor.id)}else{result=await db.from('products').insert({...row,stock:0,active:false,vendor_id:vendor.id})}if(result.error)throw result.error;
 $('seller-product-form').reset();$('seller-product-id').value='';msg('seller-product-msg',id?'Producto actualizado.':'Producto creado como borrador oculto. Registra existencias y luego podrás publicarlo.','ok');await loadProducts();
 }catch(err){msg('seller-product-msg',err.message,'error')}finally{b.disabled=false;b.textContent=vendor?.status==='active'?'Guardar producto':'Guardar cambios de producto'}});
$('seller-products-list').addEventListener('click',async e=>{
 let b=e.target.closest('[data-product-edit]');if(b){const p=products.find(x=>x.id===b.dataset.productEdit);if(!p)return;$('seller-product-id').value=p.id;$('seller-product-name').value=p.name;$('seller-product-category').value=p.category;$('seller-product-price').value=p.price;$('seller-product-description').value=p.description||'';scrollTo({top:0,behavior:'smooth'});return}
 b=e.target.closest('[data-product-toggle]');if(!b)return;const p=products.find(x=>x.id===b.dataset.productToggle);if(!p)return;const active=b.dataset.active!=='true';if(active&&vendor.status!=='active')return;const {error}=await db.from('products').update({active,updated_at:new Date().toISOString()}).eq('id',p.id).eq('vendor_id',vendor.id);if(error){msg('seller-product-msg',error.message,'error');return}await loadProducts();
});
$('seller-auction-form').addEventListener('submit',async e=>{e.preventDefault();const b=$('seller-auction-save');b.disabled=true;msg('seller-auction-msg','Publicando subasta…');try{if(vendor.status!=='active')throw Error('Tu tienda está suspendida. No puedes abrir nuevas subastas.');const end=new Date($('seller-auction-end').value);if(!Number.isFinite(end.getTime())||end<=new Date())throw Error('Selecciona una fecha futura.');const start=Number($('seller-auction-start').value),inc=Number($('seller-auction-increment').value);if(start<=0||inc<=0)throw Error('Los precios deben ser mayores que cero.');const productId=$('seller-auction-product').value||null;const {error}=await db.from('auctions').insert({title:$('seller-auction-title').value.trim(),description:$('seller-auction-description').value.trim(),product_id:productId,starting_price:start,current_bid:start,min_increment:inc,ends_at:end.toISOString(),status:'active',vendor_id:vendor.id});if(error)throw error;$('seller-auction-form').reset();msg('seller-auction-msg','Subasta publicada correctamente.','ok');await loadAuctions()}catch(err){msg('seller-auction-msg',err.message,'error')}finally{b.disabled=vendor?.status!=='active'}});
start().catch(e=>{$('seller-login-msg').textContent=e.message||'No se pudo abrir el panel.'});
})();