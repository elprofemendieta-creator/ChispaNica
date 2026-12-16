import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
export default async () => {
 const key=process.env.GEMINI_API_KEY,url=process.env.SUPABASE_URL,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!key||!url||!service)throw new Error('Configura GEMINI_API_KEY, SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY');
 const prompt='Genera 7 curiosidades científicas breves en español, para público general. Devuelve SOLO JSON {"items":[{"emoji":"🔬","category":"Ciencia","title":"Título","body":"Texto de 40-65 palabras, preciso","source_url":"URL pública verificable"}]}. Prioriza NASA, NOAA, Smithsonian, universidades y museos. No inventes fuentes ni cifras.';
 const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key='+key,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',temperature:.35}})});
 const result=await response.json();if(!response.ok)throw new Error(result.error?.message||'Gemini no respondió');
 const raw=result.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'{}';const parsed=JSON.parse(raw);
 const db=createClient(url,service);
 const rows=(parsed.items||[]).slice(0,7).map(x=>({emoji:x.emoji||'💡',category:x.category||'Ciencia',title:x.title,body:x.body,source_url:x.source_url||null,status:'draft'}));
 const {error}=await db.from('curiosities').insert(rows);if(error)throw error;
 return {publishedAsDrafts:rows.length};
};
export const config={schedule:'0 13 * * 1'};