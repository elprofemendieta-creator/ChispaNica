-- Create a seller product and its first purchase atomically.
-- A failed purchase rolls back the product, purchase, cost and stock movement.
create unique index if not exists products_active_catalog_name_uidx
on public.products (
  lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))
)
where active = true;

create or replace function public.prevent_duplicate_active_catalog_product()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.active is true and exists (
    select 1
    from public.products p
    where p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
      and p.active is true
      and lower(regexp_replace(btrim(p.name), '[[:space:]]+', ' ', 'g'))
          = lower(regexp_replace(btrim(new.name), '[[:space:]]+', ' ', 'g'))
  ) then
    raise exception 'Ya existe un artículo publicado con ese nombre en Chispa Nica. Revisa el catálogo antes de registrarlo o publicarlo.'
      using errcode = '23505';
  end if;
  return new;
end
$function$;

drop trigger if exists products_prevent_duplicate_active_catalog on public.products;
create trigger products_prevent_duplicate_active_catalog
before insert or update of name, active
on public.products
for each row execute function public.prevent_duplicate_active_catalog_product();

create or replace function public.seller_register_purchase_new_product(
  p_name text,
  p_category text,
  p_description text,
  p_price numeric,
  p_quantity integer,
  p_unit_cost numeric,
  p_notes text default null,
  p_image_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_vendor uuid;
  v_product uuid;
  v_purchase uuid;
  v_total numeric(12,2);
begin
  v_vendor := public.current_vendor_id();
  if v_vendor is null or not public.is_active_vendor() then
    raise exception 'Tienda no activa o sesión no autorizada';
  end if;
  if nullif(trim(p_name), '') is null then
    raise exception 'El nombre del producto es obligatorio';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_unit_cost is null or p_unit_cost < 0 then
    raise exception 'Cantidad o costo inválido';
  end if;
  if p_price is null or p_price < 0 then
    raise exception 'El precio de venta no puede ser negativo';
  end if;
  if length(coalesce(p_name,'')) > 140 or length(coalesce(p_category,'')) > 80
     or length(coalesce(p_description,'')) > 2000 or length(coalesce(p_notes,'')) > 300 then
    raise exception 'Uno de los campos supera la longitud permitida';
  end if;
  v_total := p_quantity * p_unit_cost;

  insert into public.products(
    vendor_id, name, category, description, price, stock, image_url, active
  ) values (
    v_vendor, trim(p_name), coalesce(nullif(trim(p_category), ''), 'Otros'),
    nullif(trim(p_description), ''), p_price, 0, nullif(trim(p_image_url), ''), true
  ) returning id into v_product;

  insert into public.purchases(vendor_id, total, notes, created_by)
  values(v_vendor, v_total, nullif(trim(p_notes), ''), auth.uid())
  returning id into v_purchase;

  insert into public.purchase_items(purchase_id, product_id, quantity, unit_cost, subtotal)
  values(v_purchase, v_product, p_quantity, p_unit_cost, v_total);

  insert into public.product_costs(product_id, cost_price, updated_at)
  values(v_product, p_unit_cost, now())
  on conflict(product_id) do update set cost_price = excluded.cost_price, updated_at = now();

  update public.products set stock = p_quantity, updated_at = now()
  where id = v_product and vendor_id = v_vendor;

  insert into public.inventory_movements(
    vendor_id, product_id, movement_type, quantity_delta, unit_cost, reference_id, notes, created_by
  ) values (
    v_vendor, v_product, 'purchase', p_quantity, p_unit_cost, v_purchase,
    nullif(trim(p_notes), ''), auth.uid()
  );

  return jsonb_build_object(
    'product_id', v_product,
    'purchase_id', v_purchase,
    'investment', v_total,
    'new_stock', p_quantity
  );
end
$function$;

revoke execute on function public.seller_register_purchase_new_product(text,text,text,numeric,integer,numeric,text,text) from public, anon;
grant execute on function public.seller_register_purchase_new_product(text,text,text,numeric,integer,numeric,text,text) to authenticated;
