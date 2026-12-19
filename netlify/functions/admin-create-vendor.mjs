const json = (body, status = 200, origin = '') => new Response(JSON.stringify(body), {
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

const allowedOrigins = () => {
  const configured = (process.env.SITE_URL || 'https://chispanica.netlify.app').replace(/\/$/, '');
  return new Set([configured, 'https://marketplace-foundation--chispanica.netlify.app', 'http://localhost:8888', 'http://127.0.0.1:8888', 'http://localhost:5500', 'http://127.0.0.1:5500']);
};

export default async function handler(request) {
  const origin = request.headers.get('origin') || '';
  const allowed = allowedOrigins();
  const corsOrigin = isAllowedOrigin(origin, allowed) ? origin : '';

  if (request.method === 'OPTIONS') {
    if (!corsOrigin) return json({ error: 'Origen no autorizado' }, 403);
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': corsOrigin,
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-max-age': '600'
      }
    });
  }

  if (!corsOrigin) return json({ error: 'Origen no autorizado' }, 403);
  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405, corsOrigin);

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.PRODUCTION_SUPABASE_URL || 'https://vrfdvythxysbhugrermx.supabase.co').replace(/\/$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.PRODUCTION_SUPABASE_ANON_KEY || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.PRODUCTION_SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: 'Falta configurar SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY en el servidor.' }, 503, corsOrigin);
  }

  const authorization = request.headers.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return json({ error: 'Debes iniciar sesión como administrador.' }, 401, corsOrigin);

  try {
    // Validate the caller's access token with Supabase Auth. Never trust a
    // role supplied by the browser or stored in user_metadata.
    const authResponse = await fetch(supabaseUrl + '/auth/v1/user', {
      headers: { apikey: anonKey, authorization: 'Bearer ' + token }
    });
    const caller = await authResponse.json().catch(() => ({}));
    if (!authResponse.ok || !caller.id) return json({ error: 'Sesión inválida o vencida.' }, 401, corsOrigin);
    if (caller.app_metadata?.role !== 'admin') {
      return json({ error: 'Solo el dueño administrador puede crear vendedores.' }, 403, corsOrigin);
    }

    let body;
    try { body = await request.json(); }
    catch { return json({ error: 'El formulario no contiene JSON válido.' }, 400, corsOrigin); }

    const displayName = String(body.display_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const whatsapp = String(body.whatsapp || '').trim();
    const storeName = String(body.store_name || '').trim();
    const description = String(body.description || '').trim();
    const logoUrl = String(body.logo_url || '').trim();

    if (displayName.length < 2 || displayName.length > 100) {
      return json({ error: 'El nombre del vendedor debe tener entre 2 y 100 caracteres.' }, 400, corsOrigin);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return json({ error: 'Correo electrónico inválido.' }, 400, corsOrigin);
    }
    if (password.length < 10 || password.length > 128) {
      return json({ error: 'La contraseña debe tener entre 10 y 128 caracteres.' }, 400, corsOrigin);
    }
    const phoneDigits = whatsapp.replace(/[^0-9]/g, '');
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      return json({ error: 'El WhatsApp debe incluir un número válido con código de país.' }, 400, corsOrigin);
    }
    if (storeName.length > 120 || description.length > 1000 || logoUrl.length > 1000) {
      return json({ error: 'Uno de los datos comerciales supera la longitud permitida.' }, 400, corsOrigin);
    }
    if (logoUrl && !/^https:\/\//i.test(logoUrl)) {
      return json({ error: 'El logo debe usar una dirección HTTPS.' }, 400, corsOrigin);
    }

    // Create Auth identity first. Supabase stores only a password hash.
    const createResponse = await fetch(supabaseUrl + '/auth/v1/admin/users', {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        authorization: 'Bearer ' + serviceKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        app_metadata: { role: 'seller' },
        user_metadata: { nick: displayName }
      })
    });
    const created = await createResponse.json().catch(() => ({}));
    if (!createResponse.ok) {
      const message = created.msg || created.message || created.error_description || created.error || 'No se pudo crear la cuenta.';
      return json({ error: String(message) }, createResponse.status === 422 ? 409 : 400, corsOrigin);
    }

    const userId = created.id || created.user?.id;
    if (!userId) return json({ error: 'Supabase creó la cuenta, pero no devolvió su identificador. Revisa Auth antes de volver a intentarlo.' }, 502, corsOrigin);

    const vendorResponse = await fetch(supabaseUrl + '/rest/v1/vendors', {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        authorization: 'Bearer ' + serviceKey,
        'content-type': 'application/json',
        prefer: 'return=representation'
      },
      body: JSON.stringify({
        user_id: userId,
        display_name: displayName,
        store_name: storeName || null,
        whatsapp: phoneDigits,
        description: description || null,
        logo_url: logoUrl || null,
        status: 'active'
      })
    });
    const vendorRows = await vendorResponse.json().catch(() => ({}));
    if (!vendorResponse.ok) {
      // Roll back the Auth account so a failed vendor insert does not leave
      // an orphan login that the owner cannot manage from the marketplace.
      const rollback = await fetch(supabaseUrl + '/auth/v1/admin/users/' + encodeURIComponent(userId), {
        method: 'DELETE',
        headers: { apikey: serviceKey, authorization: 'Bearer ' + serviceKey }
      });
      const rollbackOk = rollback.ok;
      return json({
        error: 'La cuenta se creó, pero no se pudo guardar el perfil de vendedor. ' +
          (vendorRows.message || vendorRows.details || vendorRows.hint || 'Error de base de datos.') +
          (rollbackOk ? ' La cuenta incompleta fue revertida.' : ' Atención: la cuenta Auth no pudo revertirse; requiere revisión del dueño.')
      }, 500, corsOrigin);
    }

    const vendor = Array.isArray(vendorRows) ? vendorRows[0] : vendorRows;
    return json({
      success: true,
      vendor: {
        id: vendor.id,
        user_id: userId,
        display_name: vendor.display_name,
        store_name: vendor.store_name,
        whatsapp: vendor.whatsapp,
        status: vendor.status,
        joined_at: vendor.joined_at
      },
      admin_url: new URL('/seller-admin.html', allowed.has(origin) ? origin : 'https://chispanica.netlify.app').toString()
    }, 201, corsOrigin);
  } catch (error) {
    return json({ error: error?.message || 'Error interno al crear el vendedor.' }, 500, corsOrigin);
  }
}

export const config = { path: '/.netlify/functions/admin-create-vendor' };
