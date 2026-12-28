-- Devoluciones y garantías del POS. Aplicar únicamente en el proyecto de pruebas.
create table if not exists public.pos_returns (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete restrict,
  vendor_id uuid references public.vendors(id) on delete cascade,
  reason text not null check (reason in ('defective','wrong_item','changed_mind','exchange','other')),
  resolution text not null check (resolution in ('refund','credit_adjustment','exchange','warranty')),
  refund_amount numeric(12,2) not null default 0 check (refund_amount >= 0),
  credit_adjustment numeric(12,2) not null default 0 check (credit_adjustment >= 0),
  notes text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.pos_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.pos_returns(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id),
  product_id uuid not null references public.products(id),
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  item_condition text not null check (item_condition in ('resellable','defective')),
  returned_to_stock boolean not null default false
);
create index if not exists pos_returns_sale_id_idx on public.pos_returns(sale_id);
create index if not exists pos_returns_vendor_created_idx on public.pos_returns(vendor_id,created_at desc);
create index if not exists pos_return_items_return_id_idx on public.pos_return_items(return_id);

alter table public.pos_returns enable row level security;
alter table public.pos_return_items enable row level security;
revoke all on public.pos_returns, public.pos_return_items from anon, authenticated;
grant select on public.pos_returns, public.pos_return_items to authenticated;

drop policy if exists "POS returns visible to own store" on public.pos_returns;
create policy "POS returns visible to own store"
on public.pos_returns for select to authenticated
using (
  (select public.is_admin()) and vendor_id is null
  or vendor_id = (select public.current_vendor_id())
);
drop policy if exists "POS return items visible to own store" on public.pos_return_items;
create policy "POS return items visible to own store"
on public.pos_return_items for select to authenticated
using (
  exists (
    select 1 from public.pos_returns r
    where r.id = pos_return_items.return_id
      and ((select public.is_admin()) and r.vendor_id is null
           or r.vendor_id = (select public.current_vendor_id()))
  )
);

create or replace function public.pos_register_return(
  p_sale_id uuid,
  p_items jsonb,
  p_reason text,
  p_resolution text,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vendor uuid;
  v_admin boolean := false;
  v_sale public.sales%rowtype;
  v_line public.sale_items%rowtype;
  v_input record;
  v_return uuid;
  v_return_total numeric(12,2) := 0;
  v_refund numeric(12,2) := 0;
  v_credit_adjustment numeric(12,2) := 0;
  v_due_reduction numeric(12,2) := 0;
  v_available_paid numeric(12,2) := 0;
  v_already_refunded numeric(12,2) := 0;
  v_previous_qty integer := 0;
  v_new_stock integer;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para registrar una devolución'; end if;
  v_admin := public.is_admin();
  if v_admin then
    v_vendor := null;
  else
    v_vendor := public.current_vendor_id();
    if v_vendor is null or not public.is_active_vendor() then
      raise exception 'Tienda no activa o sesión no autorizada';
    end if;
  end if;

  if p_reason not in ('defective','wrong_item','changed_mind','exchange','other') then
    raise exception 'Motivo de devolución inválido';
  end if;
  if p_resolution not in ('refund','credit_adjustment','exchange','warranty') then
    raise exception 'Resolución inválida';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 60 then
    raise exception 'Selecciona al menos un artículo para devolver';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) x(value)
    where jsonb_typeof(value) is distinct from 'object'
      or coalesce(value->>'sale_item_id','') = ''
      or coalesce(value->>'quantity','') !~ '^[0-9]{1,6}$'
      or (value->>'quantity')::integer <= 0
      or coalesce(value->>'item_condition','') not in ('resellable','defective')
  ) then raise exception 'Hay artículos o cantidades inválidas'; end if;

  select * into v_sale from public.sales
  where id = p_sale_id and vendor_id is not distinct from v_vendor
  for update;
  if not found then raise exception 'No encontramos esa venta en tu tienda'; end if;

  for v_input in
    select (value->>'sale_item_id')::uuid sale_item_id,
           sum((value->>'quantity')::integer)::integer quantity,
           min(value->>'item_condition') item_condition
    from jsonb_array_elements(p_items) x(value)
    group by (value->>'sale_item_id')::uuid
    order by (value->>'sale_item_id')::uuid
  loop
    select * into v_line from public.sale_items
    where id=v_input.sale_item_id and sale_id=p_sale_id
    for update;
    if not found then raise exception 'Un artículo no pertenece a la venta seleccionada'; end if;
    select coalesce(sum(ri.quantity),0)::integer into v_previous_qty
      from public.pos_return_items ri
      join public.pos_returns rr on rr.id=ri.return_id
      where ri.sale_item_id=v_line.id;
    if v_input.quantity > v_line.quantity-v_previous_qty then
      raise exception 'La cantidad a devolver supera las unidades aún no devueltas de %',v_line.product_name;
    end if;
    v_return_total := v_return_total + v_input.quantity*v_line.unit_price;
  end loop;

  if p_resolution='refund' then
    -- Primero se descuenta el saldo de crédito aún pendiente; solo lo ya pagado se reembolsa en efectivo.
    v_due_reduction := least(v_return_total,v_sale.balance_due);
    select coalesce(sum(refund_amount),0) into v_already_refunded
      from public.pos_returns where sale_id=p_sale_id;
    v_available_paid := greatest(0,v_sale.paid_amount-v_already_refunded);
    v_refund := v_return_total-v_due_reduction;
    if v_refund > v_available_paid then
      raise exception 'El reembolso supera el importe efectivamente pagado en esta venta';
    end if;
  elsif p_resolution='credit_adjustment' then
    if v_return_total > v_sale.balance_due then
      raise exception 'El saldo pendiente de esta venta no cubre el ajuste solicitado';
    end if;
    v_credit_adjustment := v_return_total;
    v_due_reduction := v_return_total;
  end if;

  insert into public.pos_returns(sale_id,vendor_id,reason,resolution,refund_amount,credit_adjustment,notes,created_by)
  values(p_sale_id,v_vendor,p_reason,p_resolution,v_refund,v_credit_adjustment,nullif(trim(p_notes),''),auth.uid())
  returning id into v_return;

  for v_input in
    select (value->>'sale_item_id')::uuid sale_item_id,
           sum((value->>'quantity')::integer)::integer quantity,
           min(value->>'item_condition') item_condition
    from jsonb_array_elements(p_items) x(value)
    group by (value->>'sale_item_id')::uuid
    order by (value->>'sale_item_id')::uuid
  loop
    select * into v_line from public.sale_items where id=v_input.sale_item_id;
    insert into public.pos_return_items(return_id,sale_item_id,product_id,product_name,quantity,unit_price,line_total,item_condition,returned_to_stock)
    values(v_return,v_line.id,v_line.product_id,v_line.product_name,v_input.quantity,v_line.unit_price,
           v_input.quantity*v_line.unit_price,v_input.item_condition,v_input.item_condition='resellable');

    if v_input.item_condition='resellable' then
      update public.products set stock=stock+v_input.quantity,updated_at=now()
      where id=v_line.product_id and vendor_id is not distinct from v_vendor
      returning stock into v_new_stock;
      if not found then raise exception 'No se pudo devolver el producto al inventario'; end if;
      insert into public.inventory_movements(vendor_id,product_id,movement_type,quantity_delta,unit_cost,reference_id,notes,created_by)
      values(v_vendor,v_line.product_id,'return',v_input.quantity,v_line.unit_cost,v_return,
             'Devolución POS: artículo revisado y apto para venta',auth.uid());
    end if;
  end loop;

  if v_due_reduction>0 then
    update public.sales set balance_due=greatest(0,balance_due-v_due_reduction),
      paid_amount=case when p_resolution='refund' then greatest(0,paid_amount-v_refund) else paid_amount end
    where id=p_sale_id;
    if v_sale.customer_id is not null then
      update public.credit_customers set balance=greatest(0,balance-v_due_reduction),updated_at=now()
      where id=v_sale.customer_id and vendor_id is not distinct from v_vendor;
    end if;
  elsif v_refund>0 then
    update public.sales set paid_amount=greatest(0,paid_amount-v_refund) where id=p_sale_id;
  end if;

  return jsonb_build_object('return_id',v_return,'returned_value',v_return_total,
    'refund_amount',v_refund,'credit_adjustment',v_credit_adjustment,
    'credit_reduced',v_due_reduction,'message','Devolución registrada correctamente');
end;
$$;

revoke all on function public.pos_register_return(uuid,jsonb,text,text,text) from public,anon;
grant execute on function public.pos_register_return(uuid,jsonb,text,text,text) to authenticated;
