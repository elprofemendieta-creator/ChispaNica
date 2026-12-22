const C=window.CHISPA_CONFIG||{};let db=null,courses=[];
const $=s=>document.querySelector(s);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function initDb(){
 if(!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY)throw new Error('Falta configurar Supabase.');
 if(!window.supabase)throw new Error('No se pudo cargar el cliente de Supabase.');
 if(!db)db=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY);
 return db;
}
function message(text,error=false){const el=$('#course-form-message');el.textContent=text;el.style.color=error?'#a33':''}
function resetForm(){ $('#course-form').reset();$('#course-id').value='';$('#course-price').value='0';$('#course-order').value='0';$('#course-modality').value='En línea y a tu ritmo';$('#course-status').value='draft';$('#course-form-title').textContent='➕ Añadir un curso';$('#course-save-button').textContent='Guardar curso';$('#course-image-file').value='';$('#course-image-preview').innerHTML='<span>🖼️ Vista previa de la imagen</span>';message('');}
async function uploadImage(file){
 if(!file)return null;if(!file.type.startsWith('image/'))throw new Error('Selecciona un archivo de imagen válido.');if(file.size>8*1024*1024)throw new Error('La imagen no puede superar 8 MB.');
 const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
 const path='courses/images/'+crypto.randomUUID()+'.'+ext;
 const {error}=await db.storage.from('product-media').upload(path,file,{contentType:file.type,upsert:false});
 if(error)throw error;return db.storage.from('product-media').getPublicUrl(path).data.publicUrl;
}
function validUrl(value,label){if(!value)return null;let u;try{u=new URL(value)}catch{throw new Error('El enlace de '+label+' no es válido.')}if(!['https:','http:'].includes(u.protocol))throw new Error('El enlace de '+label+' debe comenzar con http:// o https://');return u.href}
function editCourse(c){
 $('#course-id').value=c.id;$('#course-title').value=c.title||'';$('#course-category').value=c.category||'General';$('#course-short').value=c.short_description||'';$('#course-description').value=c.description||'';$('#course-audience').value=c.audience||'';$('#course-modality').value=c.modality||'En línea';$('#course-outcomes').value=c.outcomes||'';$('#course-price').value=c.price??0;$('#course-order').value=c.sort_order??0;$('#course-image-url').value=c.image_url||'';$('#course-video-url').value=c.video_url||'';$('#course-enrollment-url').value=c.enrollment_url||'';$('#course-status').value=c.status||'draft';$('#course-image-file').value='';
 $('#course-image-preview').innerHTML=c.image_url?'<img src="'+safe(c.image_url)+'" alt="Vista previa">':'<span>🖼️ Vista previa de la imagen</span>';
 $('#course-form-title').textContent='✏️ Editar curso';$('#course-save-button').textContent='Guardar cambios';message('Editando: '+c.title);window.scrollTo({top:0,behavior:'smooth'});
}
async function loadCourses(){
 const {data,error}=await db.from('courses').select('*').order('sort_order',{ascending:true}).order('created_at',{ascending:false});
 if(error)throw error;courses=data||[];$('#course-admin-count').textContent=courses.length+' cursos';
 $('#course-admin-list').innerHTML=courses.map(c=>'<div class="admin-row"><div><b>'+safe(c.title)+'</b><p>'+safe(c.category)+' · C$ '+Number(c.price||0).toLocaleString('es-NI')+' · '+(c.status==='published'?'Publicado':c.status==='hidden'?'Oculto':'Borrador')+'</p></div><div class="admin-actions"><button type="button" data-course-edit="'+c.id+'">Editar</button><button type="button" data-course-publish="'+c.id+'">'+(c.status==='published'?'Ocultar':'Publicar')+'</button><button type="button" class="btn btn-danger" data-course-delete="'+c.id+'">Eliminar</button></div></div>').join('')||'<p class="empty-note">Todavía no has añadido cursos. Crea el primero con el formulario.</p>';
}
async function boot(){
 await initDb();const {data:{session}}=await db.auth.getSession();
 if(session?.user?.app_metadata?.role==='admin'){ $('#course-admin-login').hidden=true;$('#course-admin-app').hidden=false;await loadCourses();}
 else if(session){$('#course-login-message').textContent='Esta cuenta no tiene rol administrativo.';await db.auth.signOut();}
}
$('#course-login-form').addEventListener('submit',async e=>{e.preventDefault();$('#course-login-message').textContent='Verificando acceso…';try{await initDb();const {error}=await db.auth.signInWithPassword({email:$('#course-admin-email').value.trim(),password:$('#course-admin-password').value});if(error)throw error;await boot();}catch(error){$('#course-login-message').textContent=error.message||'No se pudo iniciar sesión.';}});
$('#course-admin-logout').addEventListener('click',async()=>{if(db)await db.auth.signOut();location.reload()});
$('#course-form-reset').addEventListener('click',resetForm);
$('#course-image-file').addEventListener('change',()=>{const file=$('#course-image-file').files[0];if(file){const url=URL.createObjectURL(file);$('#course-image-preview').innerHTML='<img src="'+url+'" alt="Vista previa">';}else{$('#course-image-preview').innerHTML=$('#course-image-url').value?'<img src="'+safe($('#course-image-url').value)+'" alt="Vista previa">':'<span>🖼️ Vista previa de la imagen</span>'}});
$('#course-image-url').addEventListener('input',()=>{if(!$('#course-image-file').files[0])$('#course-image-preview').innerHTML=$('#course-image-url').value?'<img src="'+safe($('#course-image-url').value)+'" alt="Vista previa">':'<span>🖼️ Vista previa de la imagen</span>'});
$('#course-form').addEventListener('submit',async e=>{
 e.preventDefault();const button=$('#course-save-button');button.disabled=true;message('Guardando curso…');
 try{
  const id=$('#course-id').value,file=$('#course-image-file').files[0];
  const image=file?await uploadImage(file):validUrl($('#course-image-url').value.trim(),'imagen');
  const payload={title:$('#course-title').value.trim(),category:$('#course-category').value.trim(),short_description:$('#course-short').value.trim(),description:$('#course-description').value.trim(),audience:$('#course-audience').value.trim(),modality:$('#course-modality').value.trim()||'En línea',outcomes:$('#course-outcomes').value.trim(),price:Number($('#course-price').value||0),sort_order:Number($('#course-order').value||0),image_url:image,video_url:validUrl($('#course-video-url').value.trim(),'video'),enrollment_url:validUrl($('#course-enrollment-url').value.trim(),'inscripción'),status:$('#course-status').value,updated_at:new Date().toISOString()};
  const result=id?await db.from('courses').update(payload).eq('id',id):await db.from('courses').insert(payload);
  if(result.error)throw result.error;resetForm();await loadCourses();message('Curso guardado correctamente.');
 }catch(error){message(error.message||'No se pudo guardar el curso.',true)}
 finally{button.disabled=false;}
});
$('#course-admin-list').addEventListener('click',async e=>{
 const edit=e.target.closest('[data-course-edit]');if(edit){const c=courses.find(x=>x.id===edit.dataset.courseEdit);if(c)editCourse(c);return}
 const pub=e.target.closest('[data-course-publish]');if(pub){const c=courses.find(x=>x.id===pub.dataset.coursePublish);if(!c)return;const status=c.status==='published'?'hidden':'published';const {error}=await db.from('courses').update({status,updated_at:new Date().toISOString()}).eq('id',c.id);if(error){alert(error.message);return}await loadCourses();return}
 const del=e.target.closest('[data-course-delete]');if(del){const c=courses.find(x=>x.id===del.dataset.courseDelete);if(!c||!confirm('¿Eliminar el curso «'+c.title+'»? Esta acción no se puede deshacer.'))return;const {error}=await db.from('courses').delete().eq('id',c.id);if(error){alert(error.message);return}if($('#course-id').value===c.id)resetForm();await loadCourses();}
});
boot().catch(error=>{$('#course-login-message').textContent=error.message||'No se pudo conectar con Supabase.';});
