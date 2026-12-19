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
  if(caller.app_metadata?.role!=='admin')return reply({error:'Solo el dueño puede eliminar vendedores.'},403,origin);
  let body;try{body=await request.json()}catch{return reply({error:'Solicitud inválida.'},400,origin)}
  const id=String(body.vendor_id||''),confirm=String(body.confirm_name||'').trim();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)||!confirm)return reply({error:'Faltan datos de confirmación.'},400,origin);
  const lookup=await fetch(url+'/rest/v1/vendors?select=id,user_id,display_name,store_name&id=eq.'+encodeURIComponent(id),{headers:{apikey:service,authorization:'Bearer '+service}});
  const rows=await lookup.json().catch(()=>[]);
  if(!lookup.ok||!Array.isArray(rows)||!rows[0])return reply({error:'No se encontró el vendedor.'},404,origin);
  const vendor=rows[0],expected=String(vendor.store_name||vendor.display_name||'').trim();
  if(confirm!==expected)return reply({error:'El nombre escrito no coincide exactamente con la tienda. No se eliminó nada.'},400,origin);
  const deleted=await fetch(url+'/rest/v1/rpc/marketplace_delete_vendor',{method:'POST',headers:{apikey:service,authorization:'Bearer '+service,'content-type':'application/json'},body:JSON.stringify({p_vendor_id:id})});
  const result=await deleted.json().catch(()=>null);
  if(!deleted.ok||!result)return reply({error:result?.message||result?.details||'No se pudieron eliminar los datos comerciales. No se eliminó la cuenta Auth.'},500,origin);
  const userId=typeof result==='string'?result:result.user_id;
  if(!userId)return reply({error:'Los datos comerciales se eliminaron, pero Supabase no devolvió el usuario Auth. Requiere revisión administrativa.'},502,origin);
  const authDelete=await fetch(url+'/auth/v1/admin/users/'+encodeURIComponent(userId),{method:'DELETE',headers:{apikey:service,authorization:'Bearer '+service}});
  if(!authDelete.ok)return reply({success:false,partial:true,error:'Los datos de la tienda fueron eliminados, pero la cuenta de acceso Auth no pudo eliminarse. Revisa Auth y elimina esa cuenta manualmente.',vendor_id:id},502,origin);
  return reply({success:true,vendor_id:id,message:'Vendedor y cuenta de acceso eliminados.'},200,origin);
 }catch(error){return reply({error:error?.message||'Error interno al eliminar el vendedor.'},500,origin)}
}
export const config={path:'/.netlify/functions/admin-delete-vendor'};
