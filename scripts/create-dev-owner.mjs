// Provisiona o promueve el administrador del entorno DEV Nica.
 // Ejecutar localmente con Node 18+. Nunca guardar service_role en GitHub.
const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "DEV_OWNER_EMAIL"];
for (const key of required) {
  if (!process.env[key]?.trim()) {
    console.error(`Falta la variable ${key}.`);
    process.exit(1);
  }
}

const baseUrl = process.env.SUPABASE_URL.replace(/\/$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (serviceKey.startsWith("sb_publishable_")) {
  console.error("Se necesita la clave secreta de servidor (service_role), no la clave publishable.");
  process.exit(1);
}

const email = process.env.DEV_OWNER_EMAIL.trim().toLowerCase();
const password = process.env.DEV_OWNER_PASSWORD;
const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  "Content-Type": "application/json"
};

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.msg || body.message || body.error_description || body.error || `HTTP ${response.status}`;
    throw new Error(String(message));
  }
  return body;
}

try {
  const page = await request("/auth/v1/admin/users?page=1&per_page=1000");
  const users = Array.isArray(page.users) ? page.users : [];
  const existing = users.find(user => String(user.email || "").toLowerCase() === email);

  if (existing) {
    const metadata = { ...(existing.app_metadata || {}), role: "admin" };
    await request(`/auth/v1/admin/users/${existing.id}`, {
      method: "PUT",
      body: JSON.stringify({ app_metadata: metadata })
    });
    console.log(`Administrador DEV habilitado para ${email}. La contraseña existente no fue modificada.`);
  } else {
    if (!password || password.length < 12) {
      console.error("Para crear la cuenta nueva, define DEV_OWNER_PASSWORD con al menos 12 caracteres.");
      process.exit(1);
    }
    await request("/auth/v1/admin/users", {
      method: "POST",
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        app_metadata: { role: "admin" },
        user_metadata: { nick: "Dueño Chispa Nica" }
      })
    });
    console.log(`Cuenta administradora DEV creada para ${email}.`);
  }

  console.log("Listo. Inicia sesión desde la rama marketplace-foundation; esta cuenta pertenece solo al proyecto Nica.");
} catch (error) {
  console.error(`No se pudo preparar el administrador DEV: ${error.message}`);
  process.exit(1);
}
