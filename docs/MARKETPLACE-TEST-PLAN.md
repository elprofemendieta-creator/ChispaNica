# Plan de pruebas del marketplace Chispa Nica

## Reglas de seguridad para esta etapa
- Trabajar exclusivamente en la rama `marketplace-foundation`.
- Ejecutar primero en un proyecto Supabase de desarrollo gratuito, separado de producción.
- No ejecutar migraciones ni SQL de escritura en producción.
- No desplegar a Netlify producción ni integrar con `main` hasta superar las pruebas.
- No habilitar productos, vendedores ni operaciones reales durante las pruebas.
- Usar cuentas y datos ficticios: dueño, vendedor A, vendedor B y comprador.
- No incorporar servicios de pago, funciones premium, cron premium, bases de datos de pago ni servicios externos que exijan suscripción.
- Las funciones de Netlify deben mantenerse dentro de los límites del plan gratuito; si una función o cuota requiere pago, se sustituye por una alternativa gratuita o se deja desactivada.

## Etapa 0 — Preparación del entorno DEV
1. Confirmar cuál proyecto Supabase es DEV y verificar que no sea el proyecto de producción.
2. Verificar que el proyecto esté activo y que su plan/cupo gratuito sea suficiente.
3. Configurar en local únicamente las claves de DEV: URL, anon key y service-role key. La service-role key solo en variables de entorno del servidor local; nunca en archivos públicos.
4. Ejecutar `supabase/schema.sql` únicamente si DEV es un proyecto nuevo y todavía no tiene el esquema base.
5. Revisar el resultado de `supabase/tests/marketplace-preflight.sql`. Resolver tablas, columnas, RPC o RLS faltantes antes de seguir.
6. Aplicar las migraciones en orden cronológico en DEV, revisando el resultado de cada una. No ejecutar el bloque completo a ciegas.
7. Repetir el diagnóstico de solo lectura y guardar el resultado.

## Etapa 1 — Roles y aislamiento
Crear cuatro cuentas de prueba: dueño, vendedor A, vendedor B y comprador. Asignar los roles confiables en `app_metadata`; nunca usar `user_metadata` para autorizar.

| Prueba | Resultado esperado |
|---|---|
| Dueño abre el panel del marketplace | Puede administrar vendedores y consultar reportes. |
| Vendedor A abre su panel | Solo ve su tienda, productos, compras, ventas, clientes y movimientos. |
| Vendedor B abre su panel | Solo ve sus propios registros. |
| Vendedor A intenta consultar el producto/costo/venta de B | No obtiene registros de B. |
| Comprador consulta catálogo | Solo ve productos publicados con existencias y vendedores activos. |
| Usuario sin rol intenta abrir paneles privados | Acceso denegado. |

## Etapa 2 — Productos, inventario y Storage
1. Crear un borrador en A y otro en B; ambos deben iniciar sin existencias y sin costo manipulable desde el navegador.
2. Intentar insertar producto con stock inicial distinto de cero mediante llamada directa: debe fallar.
3. Intentar modificar directamente `stock` o `cost_price`: debe fallar para vendedor.
4. Registrar una compra en A: aumenta existencias y costo promedio; B no cambia.
5. Registrar venta con existencias suficientes: descuenta stock y registra costo/ganancia.
6. Intentar vender más de lo disponible: operación completa debe fallar sin movimientos parciales.
7. Registrar ajuste, merma y devolución: cada movimiento debe quedar en bitácora y respetar límites.
8. Subir imagen desde A; A puede reemplazar/eliminar la suya. A no puede sobrescribir ni borrar archivos de B.
9. Confirmar que la imagen pública del catálogo carga sin exponer claves privadas.

## Etapa 3 — Ventas y crédito
1. Registrar venta de contado y verificar total, detalle, costo y ganancia bruta.
2. Registrar venta a crédito y verificar cliente, saldo y fecha de vencimiento.
3. Registrar abono parcial y luego completar el saldo.
4. Intentar abono de un cliente de otra tienda: debe ser imposible.
5. Registrar el mismo teléfono en A y B: debe permitirse como clientes separados.
6. Registrar el mismo teléfono dos veces dentro de A: debe reutilizar/identificar al cliente de A, sin duplicarlo.
7. Probar también una venta a crédito del catálogo propio del dueño para confirmar compatibilidad.

## Etapa 4 — Subastas
1. A crea una subasta vinculada a un producto de A: permitido.
2. A intenta vincular una subasta al producto de B: bloqueado por RLS.
3. B no puede editar ni consultar datos privados de la subasta de A.
4. Comprador puede consultar y pujar según las reglas existentes.
5. Suspender A con una subasta vigente: la subasta sigue visible y acepta pujas hasta su cierre.
6. Verificar que las pujas heredan el vendedor desde la subasta y no desde datos enviados por el navegador.

## Etapa 5 — Suspensión y reactivación
1. Publicar dos productos de A y dejar un tercero oculto.
2. Suspender A desde el panel del dueño: los publicados se ocultan; no se borran.
3. A puede entrar, editar productos existentes y consultar historial.
4. A no puede crear productos, publicar, re-publicar, crear subastas ni ejecutar operaciones comerciales.
5. Mientras está suspendido, A oculta voluntariamente uno de los productos que estaban publicados.
6. Reactivar A: solo se restauran los productos que seguían marcados para restauración; el que A ocultó permanece oculto.
7. Confirmar que la subasta vigente no se interrumpió durante la suspensión.

## Etapa 6 — Mensualidades, reportes y recuperación
1. Registrar pago de un mes y verificar calendario.
2. Registrar prepago de varios meses y comprobar que cubra meses consecutivos.
3. Intentar registrar un período que se solape: debe rechazarse.
4. Confirmar que una mensualidad vencida no suspenda automáticamente la tienda.
5. Comparar total de ventas, costo y ganancia bruta con las operaciones de prueba.
6. Generar enlace de recuperación y completar el flujo en DEV; verificar que redirija al panel del vendedor.
7. Confirmar que ninguna contraseña se guarda en tablas ni se muestra en el panel.

## Etapa 7 — Eliminación segura
1. Crear vendedor de prueba sin actividad externa y confirmar eliminación integral.
2. Crear vendedor de prueba que haya pujado en una subasta ajena o tenga una referencia externa.
3. Intentar eliminarlo: la operación debe cancelarse completa, sin borrar registros comerciales ni actividad de otros usuarios.
4. Si la eliminación Auth falla después de la RPC, documentar el estado parcial y el procedimiento de recuperación; no repetir a ciegas.

## Criterio de aprobación
No pasar a producción hasta que todas las pruebas críticas de aislamiento, inventario, ventas, crédito, subastas, suspensión y eliminación segura estén aprobadas. Registrar cada resultado como APROBADO, FALLÓ o PENDIENTE, con evidencia y mensaje de error. Las pruebas deben repetirse con dos vendedores distintos.

## Qué no se considera validación
- Que el JavaScript compile no demuestra que las RPC funcionen.
- Que el panel abra no demuestra que RLS esté aislando correctamente.
- Una prueba con un solo vendedor no demuestra aislamiento entre tiendas.
- El modo offline de Mini Web sirve para revisar HTML/CSS/JS, pero no prueba Supabase Auth, RLS, Storage ni Netlify Functions.
