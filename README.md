# 🇳🇮 Chispa Nica
### Juega · Aprende · Descubre · Compra

Chispa Nica es una web responsive con experiencia PWA, juegos casuales, contenido educativo breve, tienda coordinada por WhatsApp y subastas de puja gratuita.

## Módulos
- Inicio colorido, diseño adaptable y modo claro/oscuro.
- Juegos: Caza el Trío (tablero de imágenes), Busca Pareja, Chispa Candy (combina 3) y Trivia Relámpago.
- Aprende Curiosamente con contenido estático inicial y curiosidades publicadas desde Supabase.
- Tienda con productos, fotografías y videos.
- Subastas gratuitas con celular obligatorio, consentimiento y registro privado de pujas.
- Perfil con Nick y avatar emoji, visitante anónimo y recuperación opcional por correo o Google.
- Panel privado en `/admin.html` para catálogo, multimedia, subastas, teléfonos de participantes, usuarios, suspensiones, notificaciones y curiosidades.
- Páginas informativas: Acerca de, privacidad, términos, compras/devoluciones, reglas de subastas, recompensas, normas, ayuda, FAQ y contacto.

## Desarrollo y configuración

Consulta **[CONFIGURACION.md](CONFIGURACION.md)** para configurar Supabase, Google OAuth, Netlify, Gemini, permisos y despliegue.

Archivos principales:
- `index.html`, `styles.css`, `app.js`: aplicación pública.
- `admin.html`, `admin.css`, `admin.js`: panel administrativo.
- `supabase/schema.sql`: tablas, RLS y funciones seguras de recompensas/pujas.
- `netlify/functions/`: generación de curiosidades bajo demanda y borradores semanales.
- `config.js`: valores públicos de Supabase anon key y WhatsApp (reemplazar los marcadores).

## Importante antes de producción
El sitio puede abrir en modo local sin credenciales, pero ese modo es demostrativo: los datos del navegador pueden borrarse o manipularse y no deben utilizarse como saldos oficiales. Para habilitar monedero confiable, productos, subastas y administración, configura Supabase y ejecuta el SQL.

No incluyas claves `service_role` ni `GEMINI_API_KEY` en archivos públicos. Configúralas como variables secretas en Netlify. El contenido generado por IA queda como borrador y debe aprobarse. Completa los datos legales y de contacto del titular y revisa las condiciones conforme a la normativa nicaragüense antes de abrir al público.

**Repositorio:** `elprofemendieta-creator/ChispaNica`
