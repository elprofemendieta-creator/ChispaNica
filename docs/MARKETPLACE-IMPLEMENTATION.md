# Marketplace Chispa Nica — avance de implementación

## Estado de esta entrega
Se incorpora un primer borrador SQL de estructura multi-vendedor en `supabase/marketplace-foundation.sql`. Es un archivo de revisión, no se ejecutó contra Supabase.

## Incluido
- Tabla de vendedores vinculada a una cuenta de Supabase Auth.
- Perfil comercial básico: nombre, tienda, descripción, logo y WhatsApp.
- Estado manual activo/suspendido y fecha de ingreso.
- Historial de pagos de mensualidad con cantidad de meses, monto recibido, fecha y nota.
- Relación de productos, subastas y pujas con el vendedor.
- Políticas RLS iniciales para que el vendedor consulte sus propios productos, subastas y pujas.
- Protección adicional para que productos de vendedores suspendidos no aparezcan en el catálogo público.
- Las subastas activas se mantienen públicas aunque el vendedor sea suspendido.

## No activar todavía
El script no es una migración final. Antes de ejecutarlo hay que:
1. Confirmar el esquema real de ventas, compras, inventario, clientes, costos y pagos.
2. Resolver el traspaso de los productos y subastas actuales al propietario administrador verificado.
3. Completar la protección de suspensión para impedir publicar/crear mientras permita editar.
4. Añadir políticas y relaciones para ventas, compras, inventario y datos financieros.
5. Probar con cuentas separadas de dueño, vendedor A, vendedor B y comprador en Supabase de desarrollo.

## Próximos archivos
- `seller-admin.html` y su JavaScript: panel de vendedor aislado.
- Panel general del dueño: alta, suspensión/reactivación, pagos y eliminación de vendedores.
- Netlify Functions: operaciones privilegiadas de Auth y administración; la clave service role permanecerá solo en variables secretas del servidor.

## Regla de seguridad
No se debe usar el proyecto Supabase de producción para probar esta primera migración. No se debe incluir ninguna clave service role en archivos del navegador.
