# Puesta en marcha de Chispa Nica

## Lo que incluye el MVP

- Web responsive con menú superior en escritorio y barra inferior en celular.
- Tema claro menta/celeste con acentos naranja, morado y amarillo; modo oscuro persistente.
- PWA con manifest, service worker y botón de instalación compatible con navegadores que ofrecen el evento de instalación.
- Juegos: Caza el Trío (35 figuras), Busca Pareja, Chispa Candy (combina tres) y Trivia Relámpago.
- Aprende Curiosamente: contenido inicial y lectura de curiosidades publicadas desde Supabase.
- Tienda con imagen/video y contacto por WhatsApp.
- Subastas gratuitas, con celular obligatorio y registro de consentimiento.
- Perfil local/anónimo, Nick y avatar emoji; vinculación/recuperación por correo o Google.
- Panel de administración: productos, archivos multimedia, subastas, pujas y teléfonos, usuarios, suspensión, notificaciones y moderación de curiosidades.
- Plantillas iniciales de privacidad, términos, compras, subastas, recompensas, comunidad, ayuda y FAQ.

## 1. Configurar Supabase

1. Crea un proyecto Supabase.
2. En Authentication > Providers, habilita Anonymous Sign-ins, Email y Google (configura OAuth de Google).
3. En Authentication > URL Configuration, registra el dominio de Netlify como Site URL y Redirect URL.
4. Ejecuta todo el archivo `supabase/schema.sql` en SQL Editor.
5. En el archivo `config.js`, sustituye `SUPABASE_URL` y `SUPABASE_ANON_KEY` por los valores del proyecto. Configura `WHATSAPP_NUMBER` con el número internacional sin + ni espacios (por ejemplo, 505XXXXXXXX).
6. Crea tu usuario de propietario mediante Authentication. Después, desde SQL Editor, asígnale el rol administrativo reemplazando el correo:
   
   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where email = 'tu-correo@ejemplo.com';
   ```

7. Cierra sesión y vuelve a entrar en `/admin.html`. El panel verifica `app_metadata.role=admin`; no hay botón público para crear administradores.

**Seguridad:** nunca coloques `service_role`, contraseñas ni `GEMINI_API_KEY` en `config.js`, HTML o JavaScript público. La clave anon sí está diseñada para cliente y las políticas RLS limitan el acceso.

## 2. Configurar Netlify y Gemini

En Netlify > Site configuration > Environment variables agrega:

- `GEMINI_API_KEY`: clave de Google AI Studio.
- `SUPABASE_URL`: URL del proyecto.
- `SUPABASE_SERVICE_ROLE_KEY`: clave service_role, solo como variable secreta de Netlify.

La función `generar-curiosidades` genera un paquete cuando se solicita desde el panel. La función programada `curiosidades-semanales` prepara borradores cada lunes a las 13:00 UTC. Los borradores quedan en estado `draft`; el administrador debe revisarlos y aprobarlos antes de mostrarlos al público.

## 3. Despliegue

- Publica la rama `main` en Netlify con directorio de publicación `.`.
- Netlify detectará `netlify/functions` mediante `netlify.toml`.
- Después de configurar las variables, fuerza un nuevo deploy.
- Prueba el flujo anónimo, vinculación por correo/Google, juegos, recompensa diaria, productos, pujas, cierre de subasta y panel administrativo.

## 4. Limitaciones que deben quedar claras

- Sin configurar Supabase, la aplicación funciona en modo local de demostración: el progreso queda en el navegador y las monedas no son confiables ni recuperables entre dispositivos.
- Con Supabase, los premios de cada juego se reclaman como máximo una vez por juego y día desde una función SQL. Es una protección básica, no un sistema antifraude avanzado.
- La aplicación no procesa pagos. Las compras se coordinan por WhatsApp.
- Las subastas son de puja gratuita; el teléfono se almacena en la tabla privada de pujas y solo administradores pueden consultarlo.
- El paquete IA no debe publicarse sin revisión humana de exactitud y fuentes.
- Los textos legales son borradores generales. Antes de abrir al público, completa la identidad legal del titular, domicilio, correo, tratamiento de datos, plazos de conservación, garantías, devoluciones, entregas, precios, impuestos y mecanismos de reclamación conforme a la legislación nicaragüense aplicable.
- No habilites ventas, promociones o recompensas hasta revisar sus reglas comerciales, tributarias y de protección al consumidor.


## 5. Inventario, compras, ventas y créditos

En Supabase SQL Editor ejecuta una sola vez el archivo `supabase/inventario_ventas.sql` después de `supabase/schema.sql`. Las migraciones `20261217035620_chispa_inventory_sales_credit.sql` y `20261217035654_protect_product_purchase_costs.sql` agregan movimientos de inventario, compras, ventas, clientes de crédito y abonos. El costo de compra queda en la tabla privada `product_costs`, protegida con RLS para administradores; no se expone en el catálogo público. Los productos existentes comienzan con costo C$0 y debes registrar su costo real mediante una compra antes de calcular márgenes reales.

El panel administrativo incorpora Inventario, Compras, Venta rápida, Créditos y Ganancias. Las compras incrementan existencias; las ventas validan y descuentan existencias en una operación atómica. El catálogo público solo consulta productos activos con existencias mayores que cero y muestra únicamente el precio de venta. Los abonos se aplican a las cuentas pendientes más antiguas del cliente.

El reporte de ganancias calcula venta menos costo de los artículos vendidos (ganancia bruta); la inversión muestra el total de compras del período. No equivale a utilidad neta contable porque todavía no descuenta transporte, servicios, comisiones, mermas u otros gastos.
