# Marketplace Chispa Nica — avance de implementación

## Fuente de cambios
La base de la etapa 1 está en `supabase/migrations/20261219103000_marketplace_vendor_foundation.sql`. Se mantiene un solo archivo de migración para evitar dos definiciones distintas de vendedores y columnas.

## Incluido en el borrador de migración
- Tabla `vendors` vinculada a una cuenta de Supabase Auth.
- Perfil comercial: nombre del vendedor, nombre de tienda, WhatsApp, descripción y logo.
- Estado manual activo/suspendido y fecha de ingreso.
- Relación de productos, subastas, compras, ventas y clientes/abonos a un vendedor.
- Políticas RLS iniciales para separar los datos comerciales entre vendedores.
- El dueño conserva acceso administrativo global.
- El vendedor no recibe política para eliminar productos ni subastas.
- Los productos de una tienda suspendida dejan de estar disponibles al público.
- Las subastas activas continúan visibles para que puedan terminar aunque la tienda sea suspendida.

## Estado real: todavía no está listo para ejecutar
No se ha aplicado esta migración a Supabase ni se ha modificado la base de producción. Tampoco se ha conectado todavía un panel de vendedor.

Antes de ejecutar hay que completar y verificar:
1. Confirmar que todas las tablas comerciales mencionadas existen en la base objetivo y que sus nombres/columnas coinciden con el esquema real.
2. Activar RLS explícitamente en todas las tablas comerciales y sus tablas de detalle.
3. Añadir aislamiento de pujas por vendedor. La migración actual aún no incorpora `vendor_id` en `bids`.
4. Proteger costos e inventario para que un vendedor solo vea datos vinculados a sus productos.
5. Impedir que un vendedor suspendido cree publicaciones/subastas o vuelva a publicar productos; debe poder editar publicaciones existentes sin reactivarlas.
6. Definir la asignación segura de productos y subastas actuales al dueño administrador, sin asumir un UUID.
7. Añadir la lógica de reactivación que restaure únicamente los productos que estaban publicados antes de suspender la tienda.
8. Probar RLS con dueño, vendedor A, vendedor B y comprador en un proyecto Supabase de desarrollo.

## Siguientes piezas de programación
- Funciones de servidor Netlify para crear vendedores en Auth, cambiar/restablecer contraseñas, suspender/reactivar, registrar mensualidades y eliminar completamente un vendedor.
- Panel general del dueño para administrar vendedores y pagos.
- `seller-admin.html` y sus scripts para la administración aislada de cada vendedor.
- Actualización del catálogo para usar el WhatsApp y la identidad comercial del vendedor correspondiente.

## Seguridad
La clave `service_role` debe permanecer únicamente en variables secretas del servidor. No se debe probar la migración en producción ni introducir credenciales en el navegador.
