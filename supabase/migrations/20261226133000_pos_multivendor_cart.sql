-- Chispa Nica: punto de venta multivendedor con carrito atómico.
-- Aplicar únicamente al proyecto DEV Nica. No modifica la estructura de tablas.
create or replace function public.pos_register_sale(
  p_items jsonb,
  p_payment_method text default 'cash',
  p_customer_name text default null,
  p_customer_phone text default null,
  p_due_date date default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_vendor uuid;
  v_is_owner boolean := false;
  v_product public.products%rowtype;
  v_input record;
  v_customer uuid;
  v_sale uuid;
  v_cost numeric(12,2);
  v_total numeric(12,2) := 0;
  v_cost_total numeric(12,2) := 0;
  v_profit numeric(12,2) := 0;
  v_paid numeric(12,2) := 0;
  v_due numeric(12,2) := 0;
  v_new_stock integer;
  v_stock_result jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para registrar ventas';
  end if;

  if public.is_admin() then
    v_is_owner := true;
    v_vendor := null;
  else
    v_vendor := public.current_vendor_id();
    if v_vendor is null or not public.is_active_vendor() then
      raise exception 'Tienda no activa o sesión no autorizada';
    end if;
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'El carrito debe ser una lista de productos';
  end if;
  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 60 then
    raise exception 'El carrito debe contener entre 1 y 60 productos';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as x(value)
    where jsonb_typeof(value) is distinct from 'object'
       or nullif(value->>'product_id','') is null
       or coalesce(value->>'quantity','') !~ '^[0-9]+$'
       or (value->>'quantity')::integer <= 0
       or coalesce(value->>'unit_price','') !~ '^[0-9]+(\.[0-9]{1,2})?$'
  ) then
    raise exception 'Hay productos con cantidad o precio inválido';
  end if;

  if coalesce(p_payment_method,'') not in ('cash','credit') then
    raise exception 'Forma de pago inválida';
  end if;
  if p_payment_method = 'credit'
     and (nullif(trim(p_customer_name),'') is null or nullif(trim(p_customer_phone),'') is null) then
    raise exception 'El crédito requiere nombre y celular';
  end if;

  -- Bloquea los productos en orden estable y valida el stock antes de escribir.
  for v_input in
    select (value->>'product_id')::uuid as product_id,
           sum((value->>'quantity')::integer)::integer as quantity,
           min((value->>'unit_price')::numeric) as unit_price,
           max((value->>'unit_price')::numeric) as max_unit_price
    from jsonb_array_elements(p_items) as x(value)
    group by (value->>'product_id')::uuid
    order by (value->>'product_id')::uuid
  loop
    if v_input.unit_price <> v_input.max_unit_price then
      raise exception 'El mismo producto tiene precios diferentes en el carrito';
    end if;
    select * into v_product
      from public.products
      where id = v_input.product_id
        and vendor_id is not distinct from v_vendor
      for update;
    if not found or not v_product.active then
      raise exception 'Producto no encontrado o no disponible en tu tienda';
    end if;
    if v_product.stock < v_input.quantity then
      raise exception 'Existencias insuficientes para %. Disponibles: %',
        v_product.name, v_product.stock;
    end if;
    if v_is_owner then
      v_cost := coalesce(v_product.cost_price,0);
    else
      select coalesce(cost_price,0) into v_cost
        from public.product_costs where product_id = v_product.id;
      v_cost := coalesce(v_cost,0);
    end if;
    v_total := v_total + (v_input.quantity * v_input.unit_price);
    v_cost_total := v_cost_total + (v_input.quantity * v_cost);
  end loop;

  v_profit := v_total - v_cost_total;
  if p_payment_method = 'credit' then
    v_paid := 0;
    v_due := v_total;
    if v_is_owner then
      insert into public.credit_customers(name,phone)
      values(trim(p_customer_name),trim(p_customer_phone))
      on conflict (phone) where vendor_id is null
      do update set name=excluded.name,updated_at=now()
      returning id into v_customer;
    else
      insert into public.credit_customers(vendor_id,name,phone)
      values(v_vendor,trim(p_customer_name),trim(p_customer_phone))
      on conflict (vendor_id,phone)
      do update set name=excluded.name,updated_at=now()
      returning id into v_customer;
    end if;
  else
    v_paid := v_total;
    v_due := 0;
  end if;

  insert into public.sales(
    vendor_id,customer_id,payment_method,total,cost_total,profit_total,
    paid_amount,balance_due,created_by,due_date
  ) values (
    v_vendor,v_customer,p_payment_method,v_total,v_cost_total,v_profit,
    v_paid,v_due,auth.uid(),case when p_payment_method='credit' then p_due_date else null end
  ) returning id into v_sale;

  -- Una sola cabecera de venta y una línea por producto, dentro de la misma transacción.
  for v_input in
    select (value->>'product_id')::uuid as product_id,
           sum((value->>'quantity')::integer)::integer as quantity,
           min((value->>'unit_price')::numeric) as unit_price
    from jsonb_array_elements(p_items) as x(value)
    group by (value->>'product_id')::uuid
    order by (value->>'product_id')::uuid
  loop
    select * into v_product
      from public.products
      where id = v_input.product_id
        and vendor_id is not distinct from v_vendor
      for update;
    if v_is_owner then
      v_cost := coalesce(v_product.cost_price,0);
    else
      select coalesce(cost_price,0) into v_cost
        from public.product_costs where product_id = v_product.id;
      v_cost := coalesce(v_cost,0);
    end if;

    insert into public.sale_items(
      sale_id,product_id,product_name,quantity,unit_cost,unit_price,subtotal,profit
    ) values (
      v_sale,v_product.id,v_product.name,v_input.quantity,v_cost,v_input.unit_price,
      v_input.quantity*v_input.unit_price,
      (v_input.quantity*v_input.unit_price)-(v_input.quantity*v_cost)
    );

    v_new_stock := v_product.stock - v_input.quantity;
    update public.products set stock=v_new_stock,updated_at=now()
      where id=v_product.id;

    if not v_is_owner then
      insert into public.inventory_movements(
        vendor_id,product_id,movement_type,quantity_delta,unit_cost,reference_id,created_by
      ) values (
        v_vendor,v_product.id,'sale',-v_input.quantity,v_cost,v_sale,auth.uid()
      );
    end if;

    v_stock_result := v_stock_result || jsonb_build_array(
      jsonb_build_object('product_id',v_product.id,'new_stock',v_new_stock)
    );
  end loop;

  if v_customer is not null then
    update public.credit_customers
      set balance=balance+v_due,updated_at=now()
      where id=v_customer and vendor_id is not distinct from v_vendor;
  end if;

  return jsonb_build_object(
    'sale_id',v_sale,'total',v_total,'cost_total',v_cost_total,
    'profit',v_profit,'balance_due',v_due,'new_stock',v_stock_result
  );
end
$$;

revoke all on function public.pos_register_sale(jsonb,text,text,text,date) from public,anon;
grant execute on function public.pos_register_sale(jsonb,text,text,text,date) to authenticated;
