-- El inventario y los costos no se pueden alterar directamente desde el navegador.
-- Los cambios legítimos pasan por RPCs SECURITY DEFINER que registran movimientos.
-- cost_price vive en product_costs (no en products).

create or replace function public.prevent_seller_direct_inventory_write()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_table_owner text;
  v_vendor_id uuid;
  v_product_id uuid;
  v_product_vendor uuid;
begin
  if public.is_admin() then
    return new;
  end if;

  v_vendor_id := public.current_vendor_id();
  if v_vendor_id is null then
    return new;
  end if;

  select rolname into v_table_owner
  from pg_roles
  where oid = (select relowner from pg_class where oid = tg_relid);

  if tg_table_name = 'products' then
    if tg_op = 'INSERT' then
      if coalesce(new.stock, 0) <> 0 then
        raise exception 'Los productos nuevos deben iniciar sin existencias. Registra las compras desde Inventario.';
      end if;
      return new;
    end if;

    if current_user <> v_table_owner
       and new.stock is distinct from old.stock then
      raise exception 'No puedes modificar existencias directamente. Usa las operaciones de Inventario.';
    end if;
    return new;
  end if;

  if tg_table_name = 'product_costs' then
    v_product_id := coalesce(new.product_id, old.product_id);
    select vendor_id into v_product_vendor
    from public.products
    where id = v_product_id;

    if v_product_vendor = v_vendor_id and current_user <> v_table_owner then
      raise exception 'No puedes modificar costos directamente. Registra las compras desde Inventario.';
    end if;
    return new;
  end if;

  raise exception 'Tabla no admitida para protección de inventario';
end
$$;

drop trigger if exists products_prevent_seller_direct_inventory_write on public.products;
create trigger products_prevent_seller_direct_inventory_write
before insert or update of stock
on public.products
for each row execute function public.prevent_seller_direct_inventory_write();

drop trigger if exists product_costs_prevent_seller_direct_write on public.product_costs;
create trigger product_costs_prevent_seller_direct_write
before insert or update
on public.product_costs
for each row execute function public.prevent_seller_direct_inventory_write();
