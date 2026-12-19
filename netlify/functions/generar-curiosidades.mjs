export default async function handler(request) {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método no permitido' }), { status: 405, headers: { 'content-type': 'application/json' } });
  }
  const key = process.env.GEMINI_API_KEY || process.env.Gemini_API_Key;
  if (!key) {
    return new Response(JSON.stringify({ error: 'Falta GEMINI_API_KEY en Netlify' }), { status: 503, headers: { 'content-type': 'application/json' } });
  }
  try {
    const { count = 7 } = await request.json();
    const prompt = 'Genera ' + Math.min(7, Math.max(1, count)) + ' curiosidades científicas breves en español. Devuelve SOLO JSON {"items":[{"emoji":"🔬","category":"Ciencia","title":"Título","body":"Explicación precisa de 40 a 65 palabras","source":"Institución confiable","source_url":"URL pública"}]}. Prioriza NASA, NOAA, Smithsonian, universidades y museos. No inventes fuentes ni cifras; deja URL vacía si no puedes verificarla. Evita consejos médicos.';
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + key, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.4 } })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || 'Gemini error');
    const raw = result.candidates?.[0]?.content?.parts?.map(x => x.text || '').join('') || '{}';
    return new Response(JSON.stringify(JSON.parse(raw)), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { 'content-type': 'application/json' } });
  }
}
export const config = { path: '/.netlify/functions/generar-curiosidades' };
