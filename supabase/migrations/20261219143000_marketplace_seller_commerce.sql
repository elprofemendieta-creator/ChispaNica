-- Operaciones comerciales del vendedor: inventario, ventas, crédito y abonos.
-- Ejecutar solo después de la migración marketplace_vendor_foundation en DEV.
-- Las funciones validan la identidad y el vendedor en servidor; no confían en vendor_id del navegador.

-- Fecha acordada de pago para ventas a crédito (no existía en el esquema comercial original).
alter table public.sales add column if not exists due_date date;

-- Bitácora de inventario: cada compra y venta deja un movimiento trazable.
create table if not exists public.inventory_movements (
 id uuid primary key default gen_random_uuid(),
 vendor_id uuid not null references public.vendors(id) on delete cascade,
 product_id uuid not null references public.products(id) on delete cascade,
 movement_type text not null check (movement_type in ('purchase','sale','adjustment','merma','return')),
 quantity_delta integer not null check (quantity_delta <> 0),
 unit_cost numeric(12,2) not null default 0 check (unit_cost >= 0),
 reference_id uuid,
 notes text,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists inventory_movements_vendor_created_idx
 on public.inventory_movements(vendor_id, created_at desc);
create index if not exists inventory_movements_product_created_idx
 on public.inventory_movements(product_id, created_at desc);
alter table public.inventory_movements enable row level security;
drop policy if exists inventory_movements_owner_all on public.inventory_movements;
create policy inventory_movements_owner_all on public.inventory_movements
 for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists inventory_movements_seller_read on public.inventory_movements;
create policy inventory_movements_seller_read on public.inventory_movements
 for select to authenticated using (vendor_id = (select public.current_vendor_id()));
grant select, insert, update, delete on public.inventory_movements to authenticated;
revoke all on public.inventory_movements from anon;

-- Un mismo teléfono puede ser cliente de distintas tiendas.
drop index if exists public.credit_customers_phone_uidx;
create unique index if not exists credit_customers_vendor_phone_uidx
  on public.credit_customers(vendor_id, phone);

create or replace function public.seller_register_purchase(
 p_product_id uuid, p_quantity integer, p_unit_cost numeric, p_notes text default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public
as $$
declare v_vendor uuid; p public.products%rowtype; old_cost numeric(12,2):=0;
 v_purchase uuid; total_value numeric(12,2);
begin
 v_vendor:=public.current_vendor_id();
 if v_vendor is null or not public.is_active_vendor() then raise exception 'Tienda no activa o sesión no autorizada'; end if;
 if p_quantity is null or p_quantity<=0 or p_unit_cost is null or p_unit_cost<0 then raise exception 'Cantidad o costo inválido'; end if;
 select * into p from public.products where id=p_product_id and vendor_id=v_vendor for update;
 if not found then raise exception 'Producto no encontrado en tu tienda'; end if;
 select cost_price into old_cost from public.product_costs where product_id=p.id for update;
 old_cost:=coalesce(old_cost,0); total_value:=p_quantity*p_unit_cost;
 insert into public.purchases(vendor_id,total,notes,created_by)
 values(v_vendor,total_value,nullif(trim(p_notes),''),auth.uid()) returning id into v_purchase;
 insert into public.purchase_items(purchase_id,product_id,quantity,unit_cost,subtotal)
 values(v_purchase,p.id,p_quantity,p_unit_cost,total_value);
 insert into public.inventory_movements(vendor_id,product_id,movement_type,quantity_delta,unit_cost,reference_id,notes,created_by)
 values(v_vendor,p.id,'purchase',p_quantity,p_unit_cost,v_purchase,nullif(trim(p_notes),''),auth.uid());
 insert into public.product_costs(product_id,cost_price,updated_at)
 values(p.id,case when p.stock=0 then p_unit_cost else ((p.stock*old_cost)+(p_quantity*p_unit_cost))/(p.stock+p_quantity) end,now())
 on conflict(product_id) do update set cost_price=excluded.cost_price,updated_at=now();
 update public.products set stock=stock+p_quantity,updated_at=now() where id=p.id;
 return jsonb_build_object('purchase_id',v_purchase,'investment',total_value,'new_stock',p.stock+p_quantity);
end $$;

create or replace function public.seller_adjust_inventory(
 p_product_id uuid, p_movement_type text, p_quantity_delta integer, p_notes text default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public
as $$
declare v_vendor uuid; p public.products%rowtype; v_cost numeric(12,2):=0; new_stock integer;
begin
 v_vendor:=public.current_vendor_id();
 if v_vendor is null or not public.is_active_vendor() then raise exception 'Tienda no activa o sesión no autorizada'; end if;
 if p_movement_type not in ('adjustment','merma','return') then raise exception 'Tipo de movimiento inválido'; end if;
 if p_quantity_delta is null or p_quantity_delta=0 then raise exception 'La cantidad debe ser distinta de cero'; end if;
 if p_movement_type='merma' and p_quantity_delta>=0 then raise exception 'La merma debe disminuir existencias'; end if;
 if p_movement_type='return' and p_quantity_delta<=0 then raise exception 'La devolución debe aumentar existencias'; end if;
 select * into p from public.products where id=p_product_id and vendor_id=v_vendor for update;
 if not found then raise exception 'Producto no encontrado en tu tienda'; end if;
 new_stock:=p.stock+p_quantity_delta;
 if new_stock<0 then raise exception 'El movimiento dejaría existencias negativas'; end if;
 select cost_price into v_cost from public.product_costs where product_id=p.id;
 v_cost:=coalesce(v_cost,0);
 update public.products set stock=new_stock,updated_at=now() where id=p.id;
 insert into public.inventory_movements(vendor_id,product_id,movement_type,quantity_delta,unit_cost,notes,created_by)
 values(v_vendor,p.id,p_movement_type,p_quantity_delta,v_cost,nullif(trim(p_notes),''),auth.uid());
 return jsonb_build_object('new_stock',new_stock,'quantity_delta',p_quantity_delta);
end $$;

create or replace function public.seller_register_sale(
 p_product_id uuid,p_quantity integer,p_unit_price numeric,p_payment_method text default 'cash',
 p_customer_name text default null,p_customer_phone text default null,p_due_date date default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public
as $$
declare v_vendor uuid; p public.products%rowtype; item_cost numeric(12,2):=0;
 cid uuid; sid uuid; total_value numeric(12,2); cost_value numeric(12,2);
 profit_value numeric(12,2); paid numeric(12,2); due numeric(12,2);
begin
 v_vendor:=public.current_vendor_id();
 if v_vendor is null or not public.is_active_vendor() then raise exception 'Tienda no activa o sesión no autorizada'; end if;
 if p_quantity is null or p_quantity<=0 or p_unit_price is null or p_unit_price<0 then raise exception 'Cantidad o precio inválido'; end if;
 if p_payment_method not in('cash','credit') then raise exception 'Forma de pago inválida'; end if;
 if p_payment_method='credit' and (nullif(trim(p_customer_name),'') is null or nullif(trim(p_customer_phone),'') is null) then raise exception 'El crédito requiere nombre y celular'; end if;
 select * into p from public.products where id=p_product_id and vendor_id=v_vendor for update;
 if not found then raise exception 'Producto no encontrado en tu tienda'; end if;
 if p.stock<p_quantity then raise exception 'Existencias insuficientes. Disponibles: %',p.stock; end if;
 select cost_price into item_cost from public.product_costs where product_id=p.id;
 item_cost:=coalesce(item_cost,0);
 total_value:=p_quantity*p_unit_price; cost_value:=p_quantity*item_cost; profit_value:=total_value-cost_value;
 if p_payment_method='credit' then
  insert into public.credit_customers(vendor_id,name,phone)
  values(v_vendor,trim(p_customer_name),trim(p_customer_phone))
  on conflict(vendor_id,phone) do update set name=excluded.name,updated_at=now()
  returning id into cid;
  paid:=0; due:=total_value;
 else paid:=total_value; due:=0; end if;
 insert into public.sales(vendor_id,customer_id,payment_method,total,cost_total,profit_total,paid_amount,balance_due,created_by,due_date)
 values(v_vendor,cid,p_payment_method,total_value,cost_value,profit_value,paid,due,auth.uid(),case when p_payment_method='credit' then p_due_date else null end)
 returning id into sid;
 insert into public.sale_items(sale_id,product_id,product_name,quantity,unit_cost,unit_price,subtotal,profit)
 values(sid,p.id,p.name,p_quantity,item_cost,p_unit_price,total_value,profit_value);
 insert into public.inventory_movements(vendor_id,product_id,movement_type,quantity_delta,unit_cost,reference_id,created_by)
 values(v_vendor,p.id,'sale',-p_quantity,item_cost,sid,auth.uid());
 update public.products set stock=stock-p_quantity,updated_at=now() where id=p.id;
 if cid is not null then update public.credit_customers set balance=balance+due,updated_at=now() where id=cid; end if;
 return jsonb_build_object('sale_id',sid,'total',total_value,'profit',profit_value,'balance_due',due,'new_stock',p.stock-p_quantity);
end $$;

create or replace function public.seller_register_credit_payment(
 p_customer_id uuid,p_amount numeric,p_sale_id uuid default null,p_note text default null
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public
as $$
declare v_vendor uuid; c public.credit_customers%rowtype; remaining numeric(12,2);
 v record; left_to_apply numeric(12,2); portion numeric(12,2);
begin
 v_vendor:=public.current_vendor_id();
 if v_vendor is null or not public.is_active_vendor() then raise exception 'Tienda no activa o sesión no autorizada'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'El abono debe ser mayor que cero'; end if;
 select * into c from public.credit_customers where id=p_customer_id and vendor_id=v_vendor for update;
 if not found then raise exception 'Cliente no encontrado en tu tienda'; end if;
 if p_amount>c.balance then raise exception 'El abono supera la deuda pendiente'; end if;
 if p_sale_id is not null then
  update public.sales set paid_amount=paid_amount+p_amount,balance_due=balance_due-p_amount
   where id=p_sale_id and customer_id=p_customer_id and vendor_id=v_vendor and balance_due>=p_amount;
  if not found then raise exception 'La venta no tiene ese saldo pendiente'; end if;
 else
  left_to_apply:=p_amount;
  for v in select id,balance_due from public.sales where customer_id=p_customer_id and vendor_id=v_vendor and balance_due>0 order by created_at for update loop
   exit when left_to_apply<=0;
   portion:=least(v.balance_due,left_to_apply);
   update public.sales set paid_amount=paid_amount+portion,balance_due=balance_due-portion where id=v.id;
   left_to_apply:=left_to_apply-portion;
  end loop;
 end if;
 update public.credit_customers set balance=balance-p_amount,updated_at=now() where id=p_customer_id returning balance into remaining;
 insert into public.credit_payments(vendor_id,customer_id,sale_id,amount,note,created_by)
 values(v_vendor,p_customer_id,p_sale_id,p_amount,nullif(trim(p_note),''),auth.uid());
 return jsonb_build_object('remaining_balance',remaining);
end $$;

revoke all on function public.seller_register_purchase(uuid,integer,numeric,text) from public,anon;
revoke all on function public.seller_adjust_inventory(uuid,text,integer,text) from public,anon;
revoke all on function public.seller_register_sale(uuid,integer,numeric,text,text,text,date) from public,anon;
revoke all on function public.seller_register_credit_payment(uuid,numeric,uuid,text) from public,anon;
grant execute on function public.seller_register_purchase(uuid,integer,numeric,text) to authenticated;
grant execute on function public.seller_adjust_inventory(uuid,text,integer,text) to authenticated;
grant execute on function public.seller_register_sale(uuid,integer,numeric,text,text,text,date) to authenticated;
grant execute on function public.seller_register_credit_payment(uuid,numeric,uuid,text) to authenticated;

-- Las tablas operativas son de solo lectura directa para vendedores.
-- Las escrituras se realizan exclusivamente mediante las RPC transaccionales
-- anteriores, que validan propietario/estado y actualizan todas las tablas juntas.
drop policy if exists purchases_seller_all on public.purchases;
drop policy if exists purchases_seller_read on public.purchases;
create policy purchases_seller_read on public.purchases for select to authenticated
using (vendor_id = (select public.current_vendor_id()));
drop policy if exists sales_seller_all on public.sales;
drop policy if exists sales_seller_read on public.sales;
create policy sales_seller_read on public.sales for select to authenticated
using (vendor_id = (select public.current_vendor_id()));
drop policy if exists credit_customers_seller_all on public.credit_customers;
drop policy if exists credit_customers_seller_read on public.credit_customers;
create policy credit_customers_seller_read on public.credit_customers for select to authenticated
using (vendor_id = (select public.current_vendor_id()));
drop policy if exists credit_payments_seller_all on public.credit_payments;
drop policy if exists credit_payments_seller_read on public.credit_payments;
create policy credit_payments_seller_read on public.credit_payments for select to authenticated
using (vendor_id = (select public.current_vendor_id()));

drop policy if exists purchase_items_seller_all on public.purchase_items;
drop policy if exists purchase_items_seller_read on public.purchase_items;
create policy purchase_items_seller_read on public.purchase_items for select to authenticated
using (exists (select 1 from public.purchases p where p.id=purchase_items.purchase_id
 and p.vendor_id=(select public.current_vendor_id())));
drop policy if exists sale_items_seller_all on public.sale_items;
drop policy if exists sale_items_seller_read on public.sale_items;
create policy sale_items_seller_read on public.sale_items for select to authenticated
using (exists (select 1 from public.sales s where s.id=sale_items.sale_id
 and s.vendor_id=(select public.current_vendor_id())));
