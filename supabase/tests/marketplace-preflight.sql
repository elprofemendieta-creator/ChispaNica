-- Chispa Nica · Diagnóstico previo de marketplace (SOLO LECTURA)
-- Ejecutar en Supabase DEV antes de aplicar o probar migraciones.
-- No crea, modifica ni elimina datos. No requiere extensiones adicionales.

-- 1) Tablas esperadas y estado de RLS.
with expected(table_name) as (
  values
    ('vendors'),
    ('vendor_subscription_payments'),
    ('products'),
    ('auctions'),
    ('bids'),
    ('purchases'),
    ('purchase_items'),
    ('sales'),
    ('sale_items'),
    ('credit_customers'),
    ('credit_payments'),
    ('product_costs'),
    ('inventory_movements')
)
select
  e.table_name,
  (c.oid is not null) as exists_in_public,
  coalesce(c.relrowsecurity, false) as rls_enabled,
  coalesce(c.relforcerowsecurity, false) as rls_forced
from expected e
left join pg_class c
  on c.relname = e.table_name
 and c.relnamespace = 'public'::regnamespace
order by e.table_name;

-- 2) Columnas multi-vendedor requeridas.
with expected(table_name, column_name) as (
  values
    ('products','vendor_id'),
    ('products','active_before_suspension'),
    ('auctions','vendor_id'),
    ('bids','vendor_id'),
    ('purchases','vendor_id'),
    ('sales','vendor_id'),
    ('credit_customers','vendor_id'),
    ('credit_payments','vendor_id'),
    ('product_costs','vendor_id'),
    ('inventory_movements','vendor_id'),
    ('sales','due_date')
)
select
  e.table_name,
  e.column_name,
  (a.column_name is not null) as exists
from expected e
left join information_schema.columns a
  on a.table_schema='public'
 and a.table_name=e.table_name
 and a.column_name=e.column_name
order by e.table_name,e.column_name;

-- 3) Funciones RPC que deben existir.
with expected(function_name) as (
  values
    ('current_vendor_id'),
    ('is_active_vendor'),
    ('marketplace_set_vendor_status'),
    ('marketplace_delete_vendor'),
    ('seller_register_purchase'),
    ('seller_register_sale'),
    ('seller_register_credit_payment'),
    ('seller_adjust_inventory'),
    ('admin_register_sale')
)
select
  e.function_name,
  count(p.oid) as matching_functions,
  coalesce(string_agg(pg_get_function_identity_arguments(p.oid), '; '), '') as signatures
from expected e
left join pg_proc p
  on p.pronamespace='public'::regnamespace
 and p.proname=e.function_name
group by e.function_name
order by e.function_name;

-- 4) Políticas RLS: revisar que existan políticas para las tablas principales.
select
  schemaname,
  tablename,
  policyname,
  roles,
  cmd,
  qual,
  with_check
from pg_policies
where schemaname='public'
  and tablename in (
    'vendors','vendor_subscription_payments','products','auctions','bids',
    'purchases','purchase_items','sales','sale_items','credit_customers',
    'credit_payments','product_costs','inventory_movements'
  )
order by tablename,policyname;

-- 5) Bucket y políticas de Storage.
select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id='product-media';

select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname='storage'
  and tablename='objects'
  and policyname ilike '%product%';

-- 6) Índices únicos de clientes por teléfono: dueño y por vendedor.
select indexname, indexdef
from pg_indexes
where schemaname='public'
  and tablename='credit_customers'
  and indexdef ilike '%phone%'
order by indexname;

-- 7) Estado de vendedores y datos comerciales existentes (sin mostrar correos ni teléfonos).
select
  status,
  count(*) as stores
from public.vendors
group by status
order by status;

-- 8) Verificación de que no se hayan creado vendedores duplicados para una misma cuenta.
select user_id, count(*) as profiles_for_user
from public.vendors
group by user_id
having count(*) > 1;
