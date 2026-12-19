# Marketplace Chispa Nica — avance de implementación

## Rama de trabajo
`marketplace-foundation`. Los cambios de esta etapa no se han integrado en `main` ni desplegado a producción.

## Completado en código
- Migración inicial multi-vendedor en `supabase/migrations/20261219103000_marketplace_vendor_foundation.sql`.
- Tabla `vendors` vinculada a Supabase Auth, con identidad comercial, WhatsApp y estado.
- Tabla de historial de mensualidades `vendor_subscription_payments`, con período inicial, meses pagados, monto recibido, fecha, nota y usuario que registró el pago.
- Relaciones de productos, subastas, compras, ventas, clientes de crédito, abonos y pujas con el vendedor.
- Políticas RLS iniciales para separar operaciones y lecturas entre vendedores.
- Los vendedores no tienen política de eliminación de productos ni subastas.
- Las pujas heredan el vendedor de su subasta, no de un valor que mande el navegador.
- Acceso de lectura a costos de producto limitado a los productos del propio vendedor.
- Suspensión/reactivación atómica: al suspender se ocultan los productos y se conserva su estado publicado anterior; al reactivar se restauran únicamente los que estaban publicados.
- `netlify/functions/admin-create-vendor.mjs`: valida la sesión y el rol `app_metadata.role=admin`, crea la cuenta Auth y el perfil comercial; si falla el perfil, intenta revertir la cuenta Auth.
- `netlify/functions/admin-list-vendors.mjs`: lista vendedores y obtiene sus correos desde Auth solo para el dueño autenticado.
- `netlify/functions/admin-set-vendor-status.mjs`: suspende/reactiva solo tras validar al dueño; usa una función SQL reservada al rol de servidor.\n- `marketplace-admin.html` y `marketplace-admin.js`: panel inicial del dueño, con creación de vendedores, listado, correo, WhatsApp, fecha de ingreso, suspensión/reactivación e historial/registro de mensualidades.\n- `admin.html`: enlace de acceso al nuevo panel, sin reemplazar ni rediseñar la administración comercial existente.

## Variables necesarias para ejecutar las funciones
Configurar en el entorno de Netlify (o en el entorno local de Netlify CLI):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (secreto exclusivo del servidor; nunca en `config.js` ni en el navegador)
- `SITE_URL` (por ejemplo, la URL de la web de Chispa Nica)

Las tres funciones requieren que la migración esté aplicada en el proyecto Supabase correspondiente. Aún no se han creado vendedores reales.

## Pendiente antes de activar
1. Ejecutar y validar la migración en un proyecto Supabase de desarrollo; revisar el esquema y probar que no haya conflictos de políticas.
2. Ajustar las funciones RPC existentes de compra, venta y abonos para aceptar el vendedor autenticado y registrar `vendor_id`; hoy algunas operaciones siguen exigiendo el rol de administrador.
3. Asegurar que los detalles, inventario y costos no permitan lecturas o escrituras cruzadas, incluyendo toda ruta RPC.
4. Completar la administración general del dueño con calendario anual de pagos, indicadores y eliminación integral; el formulario y la lista base ya están programados.
5. Crear `seller-admin.html` y el panel de vendedor con las herramientas comerciales permitidas.
6. Adaptar catálogo y subastas para mostrar tienda y WhatsApp del vendedor.
7. Probar con dueño, vendedor A, vendedor B y comprador; no pasar a producción hasta superar esas pruebas.

## Seguridad y límites
- No se ha ejecutado SQL en el proyecto de producción.
- `admin.html` solo recibió un enlace hacia el nuevo panel; `admin.js` y `admin-inventory.js` permanecen intactos.
- No se ha desplegado ninguna función a Netlify ni creado cuentas de vendedores.
- La clave service role solo se lee desde variables de entorno del servidor.
- La suspensión no elimina productos ni interrumpe subastas activas.
- La eliminación total de vendedores todavía no está implementada; se reservará para la administración del dueño con confirmación reforzada.
