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
- `netlify/functions/admin-set-vendor-status.mjs`: suspende/reactiva solo tras validar al dueño; usa una función SQL reservada al rol de servidor.
- `marketplace-admin.html` y `marketplace-admin.js`: panel del dueño con creación/listado de vendedores, correo, WhatsApp, fecha de ingreso, suspensión/reactivación, eliminación con confirmación escrita, historial/registro de mensualidades, calendario anual de prepagos y resumen de vendedores, productos, subastas y ventas.
- `netlify/functions/admin-delete-vendor.mjs` y migración `20261219170000_marketplace_vendor_deletion.sql`: endpoint exclusivo del dueño que valida la tienda, elimina registros comerciales relacionados mediante RPC y después elimina la cuenta Auth. La operación no se ha ejecutado ni probado en Supabase; si Auth falla después de borrar los datos comerciales, el endpoint devuelve una advertencia de operación parcial para revisión manual.
- `index.html` y `app.js`: filtro público de catálogo por tienda, además de búsqueda y categoría.
- Migración `20261219173000_marketplace_public_vendor_identity.sql`: permite mostrar los datos comerciales públicos mínimos de una tienda suspendida mientras conserve subastas activas vigentes.
- La migración comercial agrega `sales.due_date`, campo que usa el formulario de ventas a crédito y que no existía en el esquema base.
- `seller-admin.html` y `seller-admin.js`: panel de acceso para cuentas con `app_metadata.role=seller`, catálogo propio, edición de publicaciones existentes, creación de productos como borrador, creación/consulta de subastas y consulta de ventas. Integra formularios de compra/entrada de inventario, venta/descarga de stock, clientes de crédito, abonos y resumen de ventas/costos/ganancia bruta. Las operaciones comerciales se ejecutan mediante RPC transaccionales que obtienen el vendedor desde `auth.uid()`; las tablas operativas quedan en lectura directa para el vendedor. Una tienda suspendida puede editar publicaciones existentes y consultar su historial, pero no realizar operaciones comerciales ni crear productos/subastas.
- Catálogo público: las tarjetas de productos y subastas muestran la tienda del vendedor cuando corresponde; los productos de vendedores activos incluyen acceso directo al WhatsApp de esa tienda. La lectura pública de `vendors` se limita a campos comerciales y tiendas activas.
- La reactivación conserva la decisión del vendedor de mantener ocultos productos durante la suspensión.
- `admin.html`: enlace de acceso al nuevo panel, sin reemplazar ni rediseñar la administración comercial existente.

## Variables necesarias para ejecutar las funciones
Configurar en el entorno de Netlify (o en el entorno local de Netlify CLI):
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (secreto exclusivo del servidor; nunca en `config.js` ni en el navegador)
- `SITE_URL` (por ejemplo, la URL de la web de Chispa Nica)

Las tres funciones requieren que la migración esté aplicada en el proyecto Supabase correspondiente. Aún no se han creado vendedores reales.

## Pendiente antes de activar
1. Revisar todas las migraciones con el esquema real y ejecutarlas en un proyecto Supabase de desarrollo; comprobar dependencias, constraints, políticas y funciones antes de considerar producción.
2. Aplicar y validar `20261219143000_marketplace_seller_commerce.sql` en desarrollo. Esta migración agrega RPCs específicas para vendedores, corrige unicidad de teléfono por tienda y restringe escrituras directas a las tablas operativas.
3. Asegurar que los detalles, inventario y costos no permitan lecturas o escrituras cruzadas, incluyendo toda ruta RPC.
4. Validar en Supabase de desarrollo el proceso de eliminación integral y su comportamiento ante fallo de Auth. La interfaz, el endpoint y la RPC ya están programados.
5. Validar el panel comercial del vendedor con datos reales de prueba: compras, costo promedio, ventas, stock, crédito, abonos y ganancias. La interfaz y las RPC ya están programadas, pero aún no probadas.
6. Probar filtros públicos por tienda y confirmar que la identidad comercial de vendedores suspendidos se muestra únicamente mientras tengan subastas activas vigentes. El filtro y la política ya están programados.
7. Probar con dueño, vendedor A, vendedor B y comprador; no pasar a producción hasta superar esas pruebas.
8. La bitácora registra compras, ventas, ajustes, mermas y devoluciones; el panel del vendedor ya incluye formulario y consulta de historial. Pendiente: validar todos los movimientos, límites de stock y permisos en DEV.
9. Revisar recuperación de cuenta/contraseña del vendedor, carga de imágenes y existencia/políticas del bucket de Storage.
10. Revisar carrito multi-vendedor y proceso de pedido/checkout: el carrito actual todavía envía el mensaje al WhatsApp general, no al de cada vendedor. No debe habilitarse como checkout multitienda hasta corregir el enrutamiento.
11. La migración ya bloquea pagos de mensualidad que se solapen para una misma tienda, incluso ante inserciones concurrentes. Pendiente: validar en DEV y completar reportes por período y estadísticas financieras detalladas.
12. Revisar asignación explícita de productos y subastas existentes del dueño, sin reasignar datos automáticamente.

## Seguridad y límites
- No se ha ejecutado SQL en el proyecto de producción.
- `admin.html` solo recibió un enlace hacia el nuevo panel; `admin.js` y `admin-inventory.js` permanecen intactos.
- No se ha desplegado ninguna función a Netlify ni creado cuentas de vendedores. La nueva migración comercial tampoco se ha ejecutado; el panel comercial no se ha probado contra Supabase.
- La clave service role solo se lee desde variables de entorno del servidor.
- La suspensión no elimina productos ni interrumpe subastas activas.
- La eliminación integral ya está programada en la administración del dueño, pero permanece pendiente de validación en Supabase de desarrollo. El endpoint informa si la eliminación Auth queda incompleta.

## Hallazgos de revisión de código (19/12/2026)
- Detectado y corregido en la migración comercial: faltaba `sales.due_date`, aunque el formulario y la RPC de ventas a crédito ya lo utilizaban.
- Detectado: el carrito público conserva un único WhatsApp general. El filtro por tienda y el WhatsApp individual de cada ficha ya existen, pero el carrito todavía no enruta pedidos por vendedor.
- El esquema base confirma que las tablas originales de compras, ventas y créditos no tenían `vendor_id`; la migración foundation los agrega. La secuencia debe probarse completa en DEV antes de aplicar.
- La revisión estática no sustituye pruebas SQL ni pruebas de aislamiento con dos vendedores. No se ha conectado ni modificado una base de datos.
