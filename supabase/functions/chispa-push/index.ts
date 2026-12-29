import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import webpush from "npm:web-push@3.6.7";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(url, serviceKey, { auth: { persistSession: false } });
const json = (body: unknown, status = 200, origin = "") => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS", "vary": "Origin" } : {}) } });

async function vapid() {
  const { data, error } = await db.from("push_settings").select("*").eq("id", 1).maybeSingle();
  if (error) throw error;
  if (data) return data;
  const pair = webpush.generateVAPIDKeys();
  const { data: created, error: insertError } = await db.from("push_settings").insert({ id: 1, public_key: pair.publicKey, private_key: pair.privateKey, subject: "mailto:elprofemendieta@gmail.com" }).select("*").single();
  if (!insertError && created) return created;
  const { data: existing, error: readError } = await db.from("push_settings").select("*").eq("id", 1).single();
  if (readError) throw insertError || readError;
  return existing;
}

async function authorized(req: Request) {
  const header = req.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  const allowedOrigin = origin === "https://chispanica.netlify.app" || /^https:\/\/[a-z0-9-]+--chispanica\.netlify\.app$/i.test(origin);
  const reply = (body: unknown, status = 200) => json(body, status, allowedOrigin ? origin : "");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...(allowedOrigin ? { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS", "vary": "Origin" } : {}) } });
  if (req.method !== "POST" && req.method !== "GET") return reply({ error: "Método no permitido." }, 405);
  try {
    const body = req.method === "POST" ? await req.json() : {};
    const action = String(body.action || new URL(req.url).searchParams.get("action") || "");
    const settings = await vapid();

    if (action === "public-key") return reply({ publicKey: settings.public_key });

    if (action === "subscribe") {
      const sub = body.subscription;
      if (!sub?.endpoint || !String(sub.endpoint).startsWith("https://") || !sub?.keys?.p256dh || !sub?.keys?.auth) return reply({ error: "Suscripción inválida." }, 400);
      if (String(sub.endpoint).length > 2048) return reply({ error: "Endpoint demasiado largo." }, 400);
      const { error } = await db.from("push_subscriptions").upsert({ endpoint: sub.endpoint, keys: sub.keys, updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
      if (error) throw error;
      return reply({ ok: true });
    }

    if (action === "unsubscribe") {
      const endpoint = String(body.endpoint || "");
      if (!endpoint.startsWith("https://")) return reply({ error: "Endpoint inválido." }, 400);
      const { error } = await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
      if (error) throw error;
      return reply({ ok: true });
    }

    if (action !== "send") return reply({ error: "Acción desconocida." }, 400);
    const user = await authorized(req);
    if (!user) return reply({ error: "Inicia sesión para enviar notificaciones." }, 401);
    const role = user.app_metadata?.role;
    let payload: { title: string; body: string; url: string; tag: string };

    if (role === "admin") {
      const title = String(body.title || "").trim().slice(0, 70);
      const message = String(body.body || "").trim().slice(0, 180);
      if (!title || !message) return reply({ error: "Escribe un título y un mensaje." }, 400);
      const destination = String(body.url || "/index.html");
      payload = { title, body: message, url: destination.startsWith("/") ? destination : "/index.html", tag: "chispa-campana" };
    } else if (role === "seller") {
      const event = String(body.event || "");
      const id = String(body.id || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "Referencia inválida." }, 400);
      const { data: vendor, error: vendorError } = await db.from("vendors").select("id,status,store_name,display_name").eq("user_id", user.id).maybeSingle();
      if (vendorError || !vendor || vendor.status !== "active") return reply({ error: "Vendedor no autorizado o suspendido." }, 403);
      if (event === "product") {
        const { data: product, error } = await db.from("products").select("id,name,active,stock,vendor_id").eq("id", id).eq("vendor_id", vendor.id).maybeSingle();
        if (error || !product || !product.active || product.stock < 1) return reply({ error: "Producto no disponible para anunciar." }, 403);
        payload = { title: "⚡ ¡Nueva mercancía!", body: "Llegó " + product.name + " a ChispaNica. ¡Ven a descubrirlo!", url: "/index.html#catalogo", tag: "chispa-producto-" + product.id };
      } else if (event === "auction") {
        const { data: auction, error } = await db.from("auctions").select("id,title,status,vendor_id").eq("id", id).eq("vendor_id", vendor.id).maybeSingle();
        if (error || !auction || auction.status !== "active") return reply({ error: "Subasta no disponible para anunciar." }, 403);
        payload = { title: "🔨 ¡Nueva subasta!", body: auction.title + " ya está disponible. ¡Participa!", url: "/index.html#subastas", tag: "chispa-subasta-" + auction.id };
      } else if (event === "discount") {
        const { data: product, error } = await db.from("products").select("id,name,active,stock,vendor_id").eq("id", id).eq("vendor_id", vendor.id).maybeSingle();
        if (error || !product || !product.active || product.stock < 1) return reply({ error: "Producto no disponible." }, 403);
        payload = { title: "🏷️ ¡Promoción en ChispaNica!", body: product.name + " tiene un nuevo precio. ¡Aprovecha!", url: "/index.html#catalogo", tag: "chispa-descuento-" + product.id };
      } else return reply({ error: "Tipo de aviso no permitido." }, 400);
    } else return reply({ error: "Tu cuenta no puede enviar avisos." }, 403);

    webpush.setVapidDetails(settings.subject, settings.public_key, settings.private_key);
    const { data: subscriptions, error } = await db.from("push_subscriptions").select("endpoint,keys");
    if (error) throw error;
    let sent = 0, expired = 0, failed = 0;
    await Promise.all((subscriptions || []).map(async (sub: any) => {
      try { await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload)); sent++; }
      catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) { expired++; await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); }
        else failed++;
      }
    }));
    return reply({ ok: true, sent, expired, failed });
  } catch (error) {
    console.error("chispa-push:", error);
    return reply({ error: "No se pudo procesar la notificación." }, 500);
  }
});
