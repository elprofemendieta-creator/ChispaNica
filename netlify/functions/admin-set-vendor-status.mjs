const reply = (body, status, origin) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type'
  }
});

const isAllowedOrigin = (origin, allowed) => {
  if (allowed.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'https:' && /^[a-f0-9]{24}--chispanica\.netlify\.app$/i.test(parsed.hostname);
  } catch {
    return false;
  }
};

export default async function handler(request) {
  const origin = request.headers.get('origin') || '';
  const site = (process.env.SITE_URL || 'https://chispanica.netlify.app').replace(/\/$/, '');
  const allowed = new Set([site, 'https://marketplace-foundation--chispanica.netlify.app', 'http://localhost:8888', 'http://127.0.0.1:8888', 'http://localhost:5500', 'http://127.0.0.1:5500']);
  if (!isAllowedOrigin(origin, allowed)) return reply({ error: 'Origen no autorizado' }, 403, '');
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'POST, OPTIONS',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-max-age': '600'
    }});
  }
  if (request.method !== 'POST') return reply({ error: 'Método no permitido' }, 405, origin);

  const url = (process.env.SUPABASE_URL || process.env.PRODUCTION_SUPABASE_URL || 'https://vrfdvythxysbhugrermx.supabase.co').replace(/\/$/, '');
  const anon = process.env.SUPABASE_ANON_KEY || process.env.PRODUCTION_SUPABASE_ANON_KEY || '';
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !anon || !service) return reply({ error: 'Faltan variables secretas de Supabase en Netlify.' }, 503, origin);

  const authorization = request.headers.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return reply({ error: 'Inicia sesión como administrador.' }, 401, origin);

  try {
    const authResult = await fetch(url + '/auth/v1/user', { headers: { apikey: anon, authorization: 'Bearer ' + token } });
    const caller = await authResult.json().catch(() => ({}));
    if (!authResult.ok || !caller.id) return reply({ error: 'Sesión inválida o vencida.' }, 401, origin);
    if (caller.app_metadata?.role !== 'admin') return reply({ error: 'Solo el dueño puede suspender o reactivar vendedores.' }, 403, origin);

    let body;
    try { body = await request.json(); }
    catch { return reply({ error: 'Solicitud inválida.' }, 400, origin); }
    const vendorId = String(body.vendor_id || '');
    const status = String(body.status || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(vendorId)) {
      return reply({ error: 'Identificador de vendedor inválido.' }, 400, origin);
    }
    if (!['active', 'suspended'].includes(status)) return reply({ error: 'Estado inválido.' }, 400, origin);

    const result = await fetch(url + '/rest/v1/rpc/marketplace_set_vendor_status', {
      method: 'POST',
      headers: {
        apikey: service,
        authorization: 'Bearer ' + service,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ p_vendor_id: vendorId, p_status: status })
    });
    if (!result.ok) {
      const detail = await result.json().catch(() => ({}));
      return reply({ error: detail.message || detail.details || 'No se pudo cambiar el estado del vendedor.' }, 500, origin);
    }
    return reply({ success: true, vendor_id: vendorId, status }, 200, origin);
  } catch (error) {
    return reply({ error: error?.message || 'Error interno al cambiar el estado.' }, 500, origin);
  }
}

export const config = { path: '/.netlify/functions/admin-set-vendor-status' };
