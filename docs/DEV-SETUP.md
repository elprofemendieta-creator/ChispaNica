# Entorno local de pruebas — Chispa Nica

Este procedimiento usa exclusivamente el proyecto Supabase **Nica** (Free), no producción.

## 1. Rama y configuración del navegador
- Descarga la rama `marketplace-foundation`.
- Su `config.js` ya apunta al proyecto Nica.
- La rama `main` conserva la configuración de producción.
- No publiques esta rama en el sitio productivo.

## 2. Crear o habilitar al dueño de DEV
En PowerShell, desde la carpeta del proyecto:

```powershell
$env:SUPABASE_URL = "https://damdotasxzmqcpdqqnsv.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "PEGA_AQUI_LA_CLAVE_SECRETA_DE_NICA"
$env:DEV_OWNER_EMAIL = "tu-correo"
$env:DEV_OWNER_PASSWORD = "una-clave-segura-de-al-menos-12-caracteres"
node .\scripts\create-dev-owner.mjs
```

La clave secreta se obtiene en el Dashboard de Supabase Nica, en Project Settings → API Keys. Usa la clave secreta de servidor/service_role solo en tu terminal local. **No la pegues en el chat, no la pongas en `config.js`, no la subas a GitHub ni la uses en el navegador.**

El script crea la cuenta Auth si no existe y establece `app_metadata.role=admin`. Si ya existe, conserva su contraseña y solo habilita el rol de dueño. No modifica cuentas de producción.

## 3. Ejecutar las funciones Netlify en local
Para probar crear vendedores, suspender/reactivar, recuperación y eliminación, Netlify Functions deben ejecutarse localmente:

```powershell
$env:SUPABASE_URL = "https://damdotasxzmqcpdqqnsv.supabase.co"
$env:SUPABASE_ANON_KEY = "PEGA_LA_CLAVE_PUBLICABLE_DE_NICA"
$env:SUPABASE_SERVICE_ROLE_KEY = "PEGA_AQUI_LA_CLAVE_SECRETA_DE_NICA"
$env:SITE_URL = "http://localhost:8888"
npx netlify dev
```

Abre la dirección local que indique Netlify CLI. Si no tienes Netlify CLI, puedes instalarlo con `npm install -g netlify-cli`; no se necesita desplegar el sitio ni activar servicios de pago para ejecutar el entorno local.

## 4. Pruebas recomendadas
1. Iniciar sesión como dueño.
2. Crear dos vendedores con correos de prueba distintos.
3. Iniciar sesión como vendedor A y B en navegadores/perfiles separados.
4. Verificar que cada vendedor solo ve sus propios productos, compras, ventas, clientes, pujas y movimientos.
5. Probar compras, costo promedio, venta en efectivo, venta al crédito, abono y movimientos de inventario.
6. Probar imágenes: A no debe modificar ni borrar archivos de B.
7. Probar subastas, pujas y asociación de subasta-producto.
8. Suspender A: sus productos desaparecen del catálogo, pero sus subastas abiertas siguen visibles; puede editar, pero no publicar ni vender.
9. Reactivar A y verificar que solo vuelven los productos que estaban publicados.
10. Probar mensualidades, prepagos, calendario, reportes y eliminación segura.

## 5. Límites de seguridad
- No copiar datos de producción a Nica.
- No usar claves service_role en el frontend.
- No desplegar ni fusionar a `main` hasta completar las pruebas.
- El proyecto Nica está en el plan Free; no activar funciones o servicios de pago.


## 6. Si aparece "Email logins are disabled"
Es un ajuste de Auth del proyecto Nica, no un error del usuario ni de su contraseña:
1. Abre Supabase Nica → Authentication → Sign In / Providers → Email.
2. Activa el proveedor Email (email/password) y guarda.
3. La confirmación de correo puede permanecer desactivada para el entorno DEV; las cuentas provisionadas por el script se crean con `email_confirm: true`.
4. Recarga Mini Web e inicia sesión de nuevo.

## 7. Qué funciona desde Mini Web y qué necesita Netlify
- Mini Web sirve archivos estáticos. Tras habilitar Email, permite autenticar y probar el panel del vendedor que consulta Supabase directamente.
- El panel del dueño puede iniciar sesión, pero las operaciones de crear/listar/suspender/reactivar/eliminar vendedores y recuperación necesitan Netlify Functions.
- Para esas operaciones, ejecuta `npx netlify dev` desde la carpeta del proyecto y abre `http://localhost:8888`. No abras la página en Mini Web para probar esas funciones.
- Si la terminal indica que faltan variables, configura las cuatro variables indicadas en la sección 3. Usa solo credenciales del proyecto Nica.
