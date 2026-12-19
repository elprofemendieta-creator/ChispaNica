-- Chispa Nica · Eliminación segura de vendedores (preflight de referencias Auth)
-- La limpieza comercial ocurre dentro de una transacción. Si la cuenta también
-- tiene actividad como comprador o referencias ajenas, toda la operación revierte.
create or replace function public.marketplace_delete_vendor(p_vendor_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_user_id uuid;
  v_ref record;
  v_has_rows boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Operación reservada al servidor administrativo';
  end if;

  select user_id into v_user_id
  from public.vendors
  where id = p_vendor_id
  for update;

  if not found then
    raise exception 'Vendedor no encontrado';
  end if;

  -- Limpiar exclusivamente registros propiedad de esta tienda.
  delete from public.credit_payments where vendor_id = p_vendor_id;
  delete from public.sales where vendor_id = p_vendor_id;
  delete from public.credit_customers where vendor_id = p_vendor_id;
  delete from public.purchases where vendor_id = p_vendor_id;
  delete from public.auctions where vendor_id = p_vendor_id;
  delete from public.products where vendor_id = p_vendor_id;
  delete from public.vendor_subscription_payments where vendor_id = p_vendor_id;
  delete from public.vendors where id = p_vendor_id;

  -- No borrar la cuenta Auth si todavía está referenciada por datos ajenos.
  -- Se permiten únicamente los datos personales que Auth elimina en cascada.
  -- Ejemplos que bloquean: pujas del usuario en subastas de otras tiendas,
  -- ganador de subastas ajenas o registros creados fuera de su propia tienda.
  for v_ref in
    select
      ns.nspname as schema_name,
      tbl.relname as table_name,
      att.attname as column_name
    from pg_constraint con
    join pg_class tbl on tbl.oid = con.conrelid
    join pg_namespace ns on ns.oid = tbl.relnamespace
    join pg_attribute att
      on att.attrelid = tbl.oid
     and att.attnum = con.conkey[1]
    where con.contype = 'f'
      and con.confrelid = 'auth.users'::regclass
      and array_length(con.conkey, 1) = 1
      and ns.nspname not in ('pg_catalog', 'information_schema', 'auth')
      and not (
        ns.nspname = 'public'
        and tbl.relname in ('profiles', 'wallets', 'coin_transactions', 'game_claims')
      )
  loop
    execute format(
      'select exists (select 1 from %I.%I where %I = $1)',
      v_ref.schema_name,
      v_ref.table_name,
      v_ref.column_name
    )
    into v_has_rows
    using v_user_id;

    if v_has_rows then
      raise exception
        'No se eliminó nada. La cuenta del vendedor todavía tiene actividad o referencias en %.%. Para proteger el historial de compradores y otras tiendas, resuelve esa relación antes de volver a intentarlo.',
        v_ref.schema_name,
        v_ref.table_name;
    end if;
  end loop;

  return v_user_id;
end
$$;

revoke all on function public.marketplace_delete_vendor(uuid)
  from public, anon, authenticated;
grant execute on function public.marketplace_delete_vendor(uuid)
  to service_role;
