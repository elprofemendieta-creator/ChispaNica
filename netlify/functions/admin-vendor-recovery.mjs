const reply=(body,status,origin='')=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization, content-type'}});
const isAllowedOrigin = (origin, allowed) => {
  if (allowed.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'https:' && /^[a-f0-9]{24}--chispanica\.netlify\.app$/i.test(parsed.hostname);
  } catch {
    return false;
  }
};

export default async function handler(request){
 const origin=request.headers.get('origin')||'',site=(process.env.SITE_URL||'https://chispanica.netlify.app').replace(/\/$/,'');
 const allowed=new Set([site,'https://marketplace-foundation--chispanica.netlify.app','http://localhost:8888','http://127.0.0.1:8888','http://localhost:5500','http://127.0.0.1:5500']);
 if(!isAllowedOrigin(origin,allowed))return reply({error:'Origen no autorizado'},403);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'access-control-allow-origin':origin,'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'authorization, content-type','access-control-max-age':'600'}});
 if(request.method!=='POST')return reply({error:'Método no permitido'},405,origin);
 const url=(process.env.SUPABASE_URL||process.env.PRODUCTION_SUPABASE_URL||'https://vrfdvythxysbhugrermx.supabase.co').replace(/\/$/,''),anon=process.env.SUPABASE_ANON_KEY || process.env.PRODUCTION_SUPABASE_ANON_KEY || '',service=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY||'';
 if(!url||!anon||!service)return reply({error:'Faltan variables de Supabase en Netlify.'},503,origin);
 const auth=request.headers.get('authorization')||'',token=auth.startsWith('Bearer ')?auth.slice(7).trim():'';
 if(!token)return reply({error:'Inicia sesión como dueño administrador.'},401,origin);
 try{
  const who=await fetch(url+'/auth/v1/user',{headers:{apikey:anon,authorization:'Bearer '+token}}),caller=await who.json().catch(()=>({}));
  if(!who.ok||!caller.id)return reply({error:'Sesión inválida o vencida.'},401,origin);
  if(caller.app_metadata?.role!=='admin')return reply({error:'Solo el dueño puede generar recuperación de acceso.'},403,origin);
  let body;try{body=await request.json()}catch{return reply({error:'Solicitud inválida.'},400,origin)}
  const id=String(body.vendor_id||'');
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return reply({error:'Identificador de vendedor inválido.'},400,origin);
  const lookup=await fetch(url+'/rest/v1/vendors?select=id,user_id&id=eq.'+encodeURIComponent(id),{headers:{apikey:service,authorization:'Bearer '+service}});
  const rows=await lookup.json().catch(()=>[]);
  if(!lookup.ok||!rows[0]?.user_id)return reply({error:'No se encontró la cuenta del vendedor.'},404,origin);
  const userResponse=await fetch(url+'/auth/v1/admin/users/'+encodeURIComponent(rows[0].user_id),{headers:{apikey:service,authorization:'Bearer '+service}});
  const user=await userResponse.json().catch(()=>({}));
  if(!userResponse.ok||!user.email)return reply({error:'No se pudo recuperar el correo de acceso.'},502,origin);
  const generated=await fetch(url+'/auth/v1/admin/generate_link',{method:'POST',headers:{apikey:service,authorization:'Bearer '+service,'content-type':'application/json'},body:JSON.stringify({type:'recovery',email:user.email,options:{redirectTo:site+'/seller-admin.html'}})});
  const result=await generated.json().catch(()=>({}));
  const link=result.action_link||result.properties?.action_link;
  if(!generated.ok||!link)return reply({error:result.msg||result.message||'Supabase no pudo generar el enlace de recuperación. Revisa la configuración de Auth y las URLs permitidas.'},502,origin);
  return reply({success:true,email:user.email,action_link:link,message:'Enlace de recuperación generado. Compártelo directamente con el vendedor; es de uso personal y temporal.'},200,origin);
 }catch(error){return reply({error:error?.message||'Error interno al generar recuperación.'},500,origin)}
}
export const config={path:'/.netlify/functions/admin-vendor-recovery'};
