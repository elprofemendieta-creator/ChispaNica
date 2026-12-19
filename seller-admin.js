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
 await loadProducts();await Promise.all([loadAuctions(),loadSales(),loadCommerce()]);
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
 $('seller-sales-list').innerHTML=(data||[]).map(s=>'<article class="seller-row"><div><strong>'+money(s.total)+' · '+(s.payment_method==='cash'?'Contado':'Crédito')+'</strong><p>'+new Date(s.created_at).toLocaleString('es-NI')+' · Ganancia '+money(s.profit_total)+' · Pendiente '+money(s.balance_due)+'</p><p>'+((s.sale_items||[]).map(i=>esc(i.product_name)+' × '+i.quantity).join(', '))+'</p></div></article>').join('')||'<div class="vendor-empty">No hay ventas registradas.</div>';
}

async function loadCommerce(){
 const [costRes,customerRes,paymentRes]=await Promise.all([
  db.from('product_costs').select('product_id,cost_price'),
  db.from('credit_customers').select('id,name,phone,balance').eq('vendor_id',vendor.id).order('name'),
  db.from('credit_payments').select('amount,note,created_at,credit_customers(name)').eq('vendor_id',vendor.id).order('created_at',{ascending:false}).limit(40),
  db.from('purchases').select('id,total,notes,created_at,purchase_items(quantity,unit_cost,products(name))').eq('vendor_id',vendor.id).order('created_at',{ascending:false}).limit(30)
 ]);
 if(costRes.error)throw costRes.error;if(customerRes.error)throw customerRes.error;if(paymentRes.error)throw paymentRes.error;if(arguments.length===0){}
 const purchaseRes=arguments;\n const costs=Object.fromEntries((costRes.data||[]).map(x=>[x.product_id,Number(x.cost_price||0)]));
 const opts=products.map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · stock '+p.stock+'</option>').join('');
 $('seller-buy-product').innerHTML=opts||'<option value="">Sin productos</option>';
 $('seller-sale-product').innerHTML=products.filter(p=>p.stock>0).map(p=>'<option value="'+p.id+'">'+esc(p.name)+' · stock '+p.stock+'</option>').join('')||'<option value="">Sin existencias</option>';
 $('seller-inventory-list').innerHTML=products.map(p=>'<article class="seller-row"><div><strong>'+esc(p.name)+'</strong><p>Existencias: '+p.stock+' · Costo promedio: '+money(costs[p.id]||0)+' · Precio: '+money(p.price)+'</p></div></article>').join('')||'Sin productos';
 const customers=customerRes.data||[];
 $('seller-credit-list').innerHTML=customers.map(c=>'<article class="seller-row"><div><strong>'+esc(c.name)+'</strong><p>'+esc(c.phone)+' · Saldo pendiente: '+money(c.balance)+'</p></div></article>').join('')||'No tienes clientes con crédito';
 $('seller-pay-customer').innerHTML=customers.map(c=>'<option value="'+c.id+'">'+esc(c.name)+' · '+money(c.balance)+'</option>').join('');
 $('seller-pay-history').innerHTML=(paymentRes.data||[]).map(p=>'<article class="seller-row"><div><strong>'+money(p.amount)+' · '+esc(p.credit_customers?.name||'Cliente')+'</strong><p>'+new Date(p.created_at).toLocaleString('es-NI')+' · '+esc(p.note||'Abono')+'</p></div></article>').join('')||'Sin abonos registrados';
 const salesRes=await db.from('sales').select('total,cost_total,profit_total').eq('vendor_id',vendor.id);
 if(salesRes.error)throw salesRes.error;
 const sum=k=>(salesRes.data||[]).reduce((n,s)=>n+Number(s[k]||0),0);
 $('seller-revenue').textContent=money(sum('total'));$('seller-cost').textContent=money(sum('cost_total'));$('seller-profit').textContent=money(sum('profit_total'));
}
$('seller-purchase-form').addEventListener('submit',async e=>{e.preventDefault();if(vendor.status!=='active')return msg('seller-buy-msg','La tienda está suspendida. No puedes registrar compras.','error');const b=e.submitter;b.disabled=true;try{const {data,error}=await db.rpc('seller_register_purchase',{p_product_id:$('seller-buy-product').value,p_quantity:Number($('seller-buy-qty').value),p_unit_cost:Number($('seller-buy-cost').value),p_notes:$('seller-buy-note').value||null});if(error)throw error;$('seller-purchase-form').reset();msg('seller-buy-msg','Compra registrada: '+money(data.investment)+' · Nuevo stock: '+data.new_stock,'ok');await loadProducts();await loadCommerce()}catch(err){msg('seller-buy-msg',err.message,'error')}finally{b.disabled=false}});
$('seller-sale-method').addEventListener('change',()=>{const credit=$('seller-sale-method').value==='credit';$('seller-sale-name-wrap').hidden=!credit;$('seller-sale-phone-wrap').hidden=!credit;$('seller-sale-due-wrap').hidden=!credit;$('seller-sale-name').required=credit;$('seller-sale-phone').required=credit});
$('seller-sale-product').addEventListener('change',()=>{const p=products.find(x=>x.id===$('seller-sale-product').value);if(p)$('seller-sale-price').value=p.price});
$('seller-sale-form').addEventListener('submit',async e=>{e.preventDefault();if(vendor.status!=='active')return msg('seller-sale-msg','La tienda está suspendida. No puedes registrar ventas.','error');const b=e.submitter;b.disabled=true;try{const credit=$('seller-sale-method').value==='credit';const {data,error}=await db.rpc('seller_register_sale',{p_product_id:$('seller-sale-product').value,p_quantity:Number($('seller-sale-qty').value),p_unit_price:Number($('seller-sale-price').value),p_payment_method:credit?'credit':'cash',p_customer_name:credit?$('seller-sale-name').value:null,p_customer_phone:credit?$('seller-sale-phone').value:null,p_due_date:credit?($('seller-sale-due').value||null):null});if(error)throw error;$('seller-sale-form').reset();$('seller-sale-method').dispatchEvent(new Event('change'));msg('seller-sale-msg','Venta registrada: '+money(data.total)+' · Ganancia: '+money(data.profit)+' · Stock restante: '+data.new_stock+(credit?' · Saldo: '+money(data.balance_due):' · Contado'),'ok');await Promise.all([loadProducts(),loadSales(),loadCommerce()])}catch(err){msg('seller-sale-msg',err.message,'error')}finally{b.disabled=false}});
$('seller-payment-form').addEventListener('submit',async e=>{e.preventDefault();if(vendor.status!=='active')return msg('seller-pay-msg','La tienda está suspendida. No puedes registrar abonos.','error');const b=e.submitter;b.disabled=true;try{const {data,error}=await db.rpc('seller_register_credit_payment',{p_customer_id:$('seller-pay-customer').value,p_amount:Number($('seller-pay-amount').value),p_sale_id:null,p_note:$('seller-pay-note').value||null});if(error)throw error;$('seller-payment-form').reset();msg('seller-pay-msg','Abono registrado. Saldo restante: '+money(data.remaining_balance),'ok');await loadCommerce()}catch(err){msg('seller-pay-msg',err.message,'error')}finally{b.disabled=false}});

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