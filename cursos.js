(function(){
 const cfg=window.CHISPA_CONFIG||{},base=String(cfg.SUPABASE_URL||'').replace(/\/$/,''),key=cfg.SUPABASE_ANON_KEY||'',wa=String(cfg.WHATSAPP_NUMBER||'').replace(/\D/g,'');
 const grid=document.getElementById('courses-grid'),empty=document.getElementById('courses-empty'),count=document.getElementById('course-count');
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const safeUrl=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
 function videoMarkup(value){
  const url=safeUrl(value);if(!url)return '';
  let embed='';
  try{const u=new URL(url),host=u.hostname.replace(/^www\./,'');if(host==='youtu.be')embed='https://www.youtube-nocookie.com/embed/'+u.pathname.slice(1);else if(host.endsWith('youtube.com')){const id=u.searchParams.get('v')||u.pathname.split('/').filter(Boolean).pop();if(id)embed='https://www.youtube-nocookie.com/embed/'+id}else if(host.endsWith('vimeo.com')){const id=u.pathname.split('/').filter(Boolean).pop();if(id)embed='https://player.vimeo.com/video/'+id}}catch{}
  if(embed)return '<details class="course-video"><summary>▶ Ver presentación del curso</summary><iframe src="'+esc(embed)+'" title="Video del curso" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></details>';
  if(/\.(mp4|webm|ogg)(\?|$)/i.test(url))return '<details class="course-video"><summary>▶ Ver presentación del curso</summary><video controls preload="none" src="'+esc(url)+'"></video></details>';
  return '<a class="course-video-link" href="'+esc(url)+'" target="_blank" rel="noopener">▶ Ver presentación del curso ↗</a>';
 }
 function card(c){
  const image=safeUrl(c.image_url),price=Number(c.price||0)>0?'C$ '+Number(c.price).toLocaleString('es-NI'):'Consultar precio';
  const outcomes=String(c.outcomes||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const message='Hola, vi el curso "'+c.title+'" en Chispa Nica y quiero información sobre contenido, precio e inscripción.';
  const waUrl=wa?'https://wa.me/'+wa+'?text='+encodeURIComponent(message):'mailto:elprofemendieta@gmail.com?subject='+encodeURIComponent('Información del curso '+c.title);
  const enroll=safeUrl(c.enrollment_url);
  return '<article class="course-card"><div class="course-image">'+(image?'<img src="'+esc(image)+'" alt="'+esc(c.title)+'" loading="lazy">':'<span class="course-image-placeholder">🎓</span>')+'</div><div class="course-content"><span class="course-category">'+esc(c.category||'Curso')+'</span><h2>'+esc(c.title)+'</h2><p class="course-short">'+esc(c.short_description||'Aprende nuevas habilidades con Chispa Nica.')+'</p>'+(c.description?'<p class="course-description">'+esc(c.description)+'</p>':'')+(outcomes.length?'<div class="course-benefits"><strong>✨ ¿Qué aprenderás?</strong><ul>'+outcomes.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'')+'<div class="course-meta"><div><small>Dirigido a</small><strong>'+esc(c.audience||'Consulta por WhatsApp')+'</strong></div><div><small>Modalidad</small><strong>'+esc(c.modality||'En línea')+'</strong></div></div><div class="course-price">'+price+'</div>'+videoMarkup(c.video_url)+'<div class="course-actions"><a class="course-btn" href="'+esc(waUrl)+'" target="_blank" rel="noopener">💬 Quiero información por WhatsApp</a>'+(enroll?'<a class="course-btn secondary" href="'+esc(enroll)+'" target="_blank" rel="noopener">📚 Ver aula o inscripción ↗</a>':'')+'</div></div></article>';
 }
 async function load(){
  if(!base||!key){count.textContent='';grid.innerHTML='<div class="catalog-error">No se pudo conectar con el catálogo. Intenta nuevamente más tarde.</div>';return}
  try{
   const url=new URL(base+'/rest/v1/courses');url.searchParams.set('select','id,title,category,short_description,description,audience,outcomes,modality,price,image_url,video_url,enrollment_url,sort_order,created_at');url.searchParams.set('status','eq.published');url.searchParams.set('order','sort_order.asc,created_at.desc');
   const response=await fetch(url,{headers:{apikey:key,Authorization:'Bearer '+key,Accept:'application/json','Cache-Control':'no-cache'}});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const rows=await response.json();count.textContent=rows.length+' '+(rows.length===1?'curso':'cursos');
   grid.innerHTML=rows.map(card).join('');empty.hidden=rows.length>0;
  }catch(error){console.error('Catálogo de cursos:',error);count.textContent='';grid.innerHTML='<div class="catalog-error">No pudimos cargar los cursos en este momento. Por favor, vuelve a intentarlo.</div>'}
 }
 load();
})();