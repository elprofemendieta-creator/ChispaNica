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
- `netlify/functions/admin-vendor-recovery.mjs`: genera enlaces temporales de recuperación de contraseña solo para el dueño autenticado; el panel permite copiarlos para compartirlos de forma privada.
- `marketplace-admin.html` y `marketplace-admin.js`: panel del dueño con creación/listado de vendedores, correo, WhatsApp, fecha de ingreso, recuperación de contraseña por enlace temporal, suspensión/reactivación, eliminación con confirmación escrita, historial/registro de mensualidades, calendario anual de prepagos y reporte financiero filtrable por fechas.
- `netlify/functions/admin-delete-vendor.mjs` y migraciones `20261219170000_marketplace_vendor_deletion.sql` + `20261219190000_marketplace_safe_vendor_deletion.sql`: endpoint exclusivo del dueño que valida la tienda, elimina sus registros comerciales mediante RPC y después elimina la cuenta Auth. La migración de seguridad hace una comprobación transaccional de todas las referencias restantes a Auth antes de permitir la eliminación. Si el vendedor conserva pujas en subastas ajenas, adjudicaciones u otras referencias, la transacción completa se revierte y no elimina datos de compradores ni de otras tiendas. Aún no se ha ejecutado ni probado en Supabase.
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
4. Validar en Supabase de desarrollo el proceso de eliminación integral, incluidos los casos de vendedor sin actividad externa y vendedor que también participa como comprador. La migración nueva debe bloquear y revertir la eliminación cuando queden referencias a Auth en operaciones ajenas.
5. Validar el panel comercial del vendedor con datos reales de prueba: compras, costo promedio, ventas, stock, crédito, abonos y ganancias. La interfaz y las RPC ya están programadas, pero aún no probadas.
6. Probar filtros públicos por tienda y confirmar que la identidad comercial de vendedores suspendidos se muestra únicamente mientras tengan subastas activas vigentes. El filtro y la política ya están programados.
7. Probar con dueño, vendedor A, vendedor B y comprador; no pasar a producción hasta superar esas pruebas.
8. La bitácora registra compras, ventas, ajustes, mermas y devoluciones; el panel del vendedor ya incluye formulario y consulta de historial. Pendiente: validar todos los movimientos, límites de stock y permisos en DEV.
9. La recuperación de contraseña ya genera un enlace temporal desde el panel del dueño. Pendiente: probar el flujo de correo/redirección en DEV y verificar carga de imágenes y existencia/políticas del bucket Storage.
10. El carrito ahora limita cada pedido a una sola tienda y dirige la consulta al WhatsApp de ese vendedor (o al contacto general para productos propios del dueño). Pendiente: probar el flujo en navegadores reales y decidir si se requieren pedidos separados para varias tiendas.
11. La migración bloquea pagos de mensualidad que se solapen y el panel del dueño ya ofrece informe de ventas, costos y ganancia bruta por rango de fechas. Pendiente: validar en DEV, mejorar reportes descargables y análisis de tendencias.
12. Revisar asignación explícita de productos y subastas existentes del dueño, sin reasignar datos automáticamente.

## Preparación de pruebas DEV (19/12/2026)
- Se añadió `supabase/tests/marketplace-preflight.sql`, un diagnóstico de solo lectura para revisar tablas, columnas multi-vendedor, RLS, RPC, políticas de Storage e índices antes y después de aplicar migraciones.
- Se añadió `docs/MARKETPLACE-TEST-PLAN.md` con las etapas de prueba para dueño, vendedor A, vendedor B y comprador, incluyendo aislamiento, inventario, ventas, crédito, subastas, suspensión, mensualidades, recuperación y eliminación.
- Ambos documentos están preparados para un entorno DEV. El diagnóstico SQL no escribe ni modifica datos.
- La política de infraestructura queda limitada a opciones gratuitas: Supabase Auth/Database/RLS/Storage dentro de los límites del plan gratuito y Netlify Functions convencionales dentro de las cuotas gratuitas. No se agregan Netlify AI Gateway, Blobs, Database, Agent Runner, funciones premium ni servicios con cobro obligatorio. Si una cuota gratuita se agota, se detiene la operación y se revisa una alternativa antes de generar cargos.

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

## Avance adicional (19/12/2026)
- Se agregó acción de recuperación de contraseña en el panel del dueño. Genera un enlace temporal de Auth y lo presenta para compartirlo directamente con el vendedor; no expone ni almacena una contraseña nueva.
- El reporte del dueño ahora permite filtrar ventas por fecha inicial/final y muestra total vendido, costos y ganancia bruta registrada para el período.
- Estas dos funciones están implementadas en código y requieren validación con Netlify Functions y Supabase DEV. No se han desplegado ni ejecutado.


## Revisión de seguridad adicional (19/12/2026)
- Se detectó que una cuenta de vendedor también puede tener pujas o adjudicaciones como comprador en subastas de otras tiendas. Eliminar su usuario Auth podría borrar pujas ajenas por cascada o fallar por referencias de ganador/creador.
- Se agregó `20261219190000_marketplace_safe_vendor_deletion.sql`: después de limpiar los datos de la tienda dentro de la misma transacción, inspecciona las referencias restantes a `auth.users`. Si encuentra actividad ajena, lanza una excepción y PostgreSQL revierte también la limpieza comercial. Se exceptúan los datos personales de perfil/billetera que pertenecen al propio usuario y se eliminan con Auth.
- El diálogo de confirmación del panel ahora advierte que la eliminación se cancelará completa si la cuenta conserva actividad externa.
- Esta protección es una revisión estática del código. Requiere aplicar y probar la migración en DEV antes de considerarla validada.

- Se amplió la política pública de identidad comercial para que también aplique a compradores con sesión iniciada; así los nombres de tiendas y WhatsApp siguen visibles en el catálogo para usuarios autenticados, sin exponer campos privados.
- Revisión estática adicional: se corrigieron delimitadores de bloques PL/pgSQL en las migraciones de foundation y comercio. La comprobación de sintaxis JavaScript de los paneles y Netlify Functions pasó; esto no sustituye ejecutar las migraciones en PostgreSQL ni probar las funciones conectadas.

- Se agregó `20261219191500_marketplace_seller_storage.sql` y se ajustó la ruta de carga de imágenes para usar el UUID de la tienda como primera carpeta. Las políticas de Storage limitan inserción, actualización y eliminación de archivos a la carpeta del propio vendedor; la lectura pública del bucket se mantiene para mostrar imágenes del catálogo. Falta probarlo en DEV con dos vendedores.

- Se agregó `20261219193000_marketplace_auction_product_ownership.sql`: las políticas RLS ahora verifican que el producto asociado a una subasta pertenezca al mismo vendedor. Esto protege también las solicitudes manipuladas fuera del formulario.

- Se agregó `20261219194000_marketplace_protect_inventory_writes.sql`: vendedores no pueden insertar productos con stock/costo inicial manipulados ni cambiar existencias o costos mediante llamadas directas. Las variaciones pasan por las RPC de compra, venta y ajustes que registran la bitácora. Pendiente validar el comportamiento de triggers bajo el propietario real de las funciones en DEV.

- Se agregó `20261219195000_marketplace_owner_credit_compatibility.sql`: conserva la unicidad de teléfonos de clientes del catálogo propio del dueño y adapta su RPC de ventas a crédito al nuevo índice parcial, sin impedir que el mismo cliente compre a distintos vendedores.

- Se amplió el trigger de suspensión para vigilar también `active_before_suspension`. Un vendedor suspendido no puede manipular directamente la marca interna que determina qué publicaciones se restauran al reactivar la tienda.


## Entorno de desarrollo Nica (19/12/2026)
- Proyecto Supabase DEV: `Nica` (`damdotasxzmqcpdqqnsv`), restaurado y en estado `ACTIVE_HEALTHY`.
- Organización Supabase en plan Free; no se habilitaron funciones ni servicios de pago.
- Se limpió el contenido anterior del proyecto DEV: tabla heredada `lugares`, sus 6 registros y 2 cuentas Auth previas. No se tocó el proyecto de producción `vrfdvythxysbhugrermx`.
- Se aplicó el esquema base y las migraciones de inventario, ventas, crédito y marketplace. La tabla heredada `lugares` y su función `incrementar_visitas` quedaron fuera del entorno nuevo.
- Se aplicaron las migraciones de marketplace hasta `marketplace_public_rls_function_scope` y `marketplace_foreign_key_indexes`.
- La primera prueba detectó que la protección de inventario intentaba leer `products.cost_price`, columna que ya no existe porque el costo vive en `product_costs`. Se corrigió la migración para proteger por separado el stock de `products` y el costo de `product_costs`; la versión corregida se aplicó correctamente en Nica.
- Se separaron las políticas públicas `anon` y `authenticated` para que `current_vendor_id()` no sea ejecutable por visitantes anónimos. Los vendedores autenticados siguen pudiendo consultar sus propios registros.
- Se añadieron índices para las claves foráneas y se eliminó el índice duplicado de `wallets.user_id`.
- Verificación estructural realizada: 19 tablas públicas con RLS habilitado; funciones RPC requeridas presentes; bucket público `product-media` creado; políticas de Storage de vendedor por carpeta UUID presentes; tablas comerciales vacías.
- Asesores Supabase: sin alertas de salud ni claves foráneas sin índice. Persisten avisos de múltiples políticas permisivas (separación intencional entre dueño y vendedor) y funciones SECURITY DEFINER que validan rol/propiedad en su interior. Los avisos de índices no usados son normales antes de tener tráfico y datos de prueba.
- Aún no se han creado cuentas de prueba ni se han ejecutado pruebas de inicio de sesión, dos vendedores, compras, ventas, pujas, suspensión/reactivación o recuperación de contraseña. Para ello falta provisionar la cuenta administradora DEV y sus credenciales de acceso.
- No se ha desplegado Netlify ni se han ejecutado migraciones en producción.

- La configuración `config.js` de esta rama ahora apunta a Nica y usa su clave publishable; `main` sigue apuntando a producción.
- Se agregó `scripts/create-dev-owner.mjs` y `docs/DEV-SETUP.md` para crear/promover el dueño DEV localmente sin exponer la clave service_role ni subirla al repositorio.
- El proyecto Nica registra 15 migraciones aplicadas, está saludable y continúa sin usuarios ni datos de negocio. El catálogo público anónimo fue consultado correctamente y `anon` ya no tiene permiso de ejecutar `current_vendor_id()`.
- Comparación GitHub al cierre: `marketplace-foundation` está 117 commits adelante y 0 detrás de `main`. No se ha fusionado ni desplegado.

- Se mejoraron los mensajes de acceso de dueño y vendedor: el error exacto `Email logins are disabled` ahora indica cómo habilitar Email en Auth de Nica; también se distinguen credenciales incorrectas y problemas de conexión.
- El panel del dueño detecta cuando se abre desde un servidor estático y explica que las operaciones administrativas requieren `npx netlify dev`. La guía DEV documenta ambos casos.
- Revisión de asesores Supabase: salud sin incidencias. El asesor de seguridad señala 10 funciones SECURITY DEFINER ejecutables por `authenticated`; se revisaron sus definiciones. Los helpers de vendedor solo devuelven el UUID/estado de la propia sesión, las RPC comerciales validan vendedor activo y propiedad, las operaciones de puja/recompensa validan sesión y reglas, y las funciones administrativas verifican `app_metadata.role=admin`. Se mantienen por ser necesarias para las políticas/RPC de la aplicación; se deben volver a probar con usuarios de rol real antes de producción.
- Verificación estática posterior a los cambios: `app.js`, `marketplace-admin.js` y `seller-admin.js` pasan compilación de sintaxis JavaScript.
- La configuración DEV de esta rama fue comprobada: URL y clave publishable apuntan a Nica. El HTML carga los JS con versiones de caché actualizadas.
