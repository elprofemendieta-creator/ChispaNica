-- El inventario y el costo no se pueden alterar directamente desde el navegador.
-- Los cambios legítimos pasan por RPCs SECURITY DEFINER que registran movimientos.
create or replace function public.prevent_seller_direct_inventory_write()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_table_owner text;
  v_vendor_id uuid;
begin
  if public.is_admin() then
    return new;
  end if;

  v_vendor_id := public.current_vendor_id();
  if v_vendor_id is null or new.vendor_id is distinct from v_vendor_id then
    return new;
  end if;

  select rolname into v_table_owner
  from pg_roles
  where oid = (
    select relowner from pg_class where oid = 'public.products'::regclass
  );

  if tg_op = 'INSERT' then
    if coalesce(new.stock, 0) <> 0
       or coalesce(new.cost_price, 0) <> 0 then
      raise exception 'Los productos nuevos deben iniciar sin existencias ni costo. Registra las compras desde Inventario.';
    end if;
    return new;
  end if;

  -- Las RPC transaccionales se ejecutan como propietarias de la tabla.
  -- Una petición directa del vendedor no tiene ese privilegio.
  if current_user <> v_table_owner
     and (
       new.stock is distinct from old.stock
       or new.cost_price is distinct from old.cost_price
     ) then
    raise exception 'No puedes modificar existencias o costos directamente. Usa las operaciones de Inventario.';
  end if;

  return new;
end
$$;

drop trigger if exists products_prevent_seller_direct_inventory_write on public.products;
create trigger products_prevent_seller_direct_inventory_write
before insert or update of stock, cost_price
on public.products
for each row execute function public.prevent_seller_direct_inventory_write();
