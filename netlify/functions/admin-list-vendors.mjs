const response = (body, status, origin) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type'
  }
});

const isAllowedOrigin = (origin, allowed) => {
  if (allowed.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'https:' && (parsed.hostname === 'chispanica.netlify.app' || parsed.hostname.endsWith('--chispanica.netlify.app'));
  } catch {
    return false;
  }
};

export default async function handler(request) {
  // Production auth uses the production Supabase publishable key from Netlify env.
  // Same-origin GET requests may omit the Origin header. In that case, derive
  // the origin from the request URL; the hostname is still checked below
  // against the official Chispa Nica domains before any data is returned.
  const requestOrigin = new URL(request.url).origin;
  const origin = request.headers.get('origin') || requestOrigin;
  const site = (process.env.SITE_URL || 'https://chispanica.netlify.app').replace(/\/$/, '');
  const allowed = new Set([site, 'https://marketplace-foundation--chispanica.netlify.app', 'http://localhost:8888', 'http://127.0.0.1:8888', 'http://localhost:5500', 'http://127.0.0.1:5500']);
  if (!isAllowedOrigin(origin, allowed)) return response({ error: 'Origen no autorizado' }, 403, '');
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-allow-headers': 'authorization, content-type',
      'access-control-max-age': '600'
    }});
  }
  if (request.method !== 'GET') return response({ error: 'Método no permitido' }, 405, origin);

  const url = (process.env.SUPABASE_URL || process.env.PRODUCTION_SUPABASE_URL || 'https://vrfdvythxysbhugrermx.supabase.co').replace(/\/$/, '');
  const anon = process.env.SUPABASE_ANON_KEY || process.env.PRODUCTION_SUPABASE_ANON_KEY || '';
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !anon || !service) return response({ error: 'Faltan variables secretas de Supabase en Netlify.' }, 503, origin);

  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return response({ error: 'Inicia sesión como administrador.' }, 401, origin);

  try {
    const check = await fetch(url + '/auth/v1/user', { headers: { apikey: anon, authorization: 'Bearer ' + token } });
    const user = await check.json().catch(() => ({}));
    if (!check.ok || !user.id) return response({ error: 'Sesión inválida o vencida.' }, 401, origin);
    if (user.app_metadata?.role !== 'admin') return response({ error: 'No tienes permisos para consultar vendedores.' }, 403, origin);

    const result = await fetch(url + '/rest/v1/vendors?select=id,user_id,display_name,store_name,whatsapp,description,logo_url,status,joined_at,created_at,updated_at&order=joined_at.desc', {
      headers: { apikey: service, authorization: 'Bearer ' + service }
    });
    const rows = await result.json().catch(() => ({}));
    if (!result.ok) return response({ error: rows.message || rows.details || 'No se pudo consultar la lista de vendedores.' }, 500, origin);

    // Email is kept in Supabase Auth, not duplicated in the public vendor profile.
    // Retrieve it server-side so only the authenticated owner endpoint can see it.
    const authUsersResponse = await fetch(url + '/auth/v1/admin/users?per_page=1000', {
      headers: { apikey: service, authorization: 'Bearer ' + service }
    });
    const authUsers = await authUsersResponse.json().catch(() => ({}));
    // The vendor directory must remain available even if Auth's admin-user
    // listing is temporarily unavailable or paginated. Email is supplementary;
    // never hide successfully stored vendor profiles because email lookup failed.
    const users = authUsersResponse.ok && Array.isArray(authUsers.users) ? authUsers.users : [];
    const emailById = new Map(users.map(user => [user.id, user.email || '']));
    const enriched = (Array.isArray(rows) ? rows : []).map(vendor => ({
      ...vendor,
      email: emailById.get(vendor.user_id) || ''
    }));
    return response({ vendors: enriched, email_lookup_available: authUsersResponse.ok }, 200, origin);
  } catch (error) {
    return response({ error: error?.message || 'Error interno al consultar vendedores.' }, 500, origin);
  }
}

export const config = { path: '/.netlify/functions/admin-list-vendors' };
