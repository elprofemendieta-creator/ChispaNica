-- Chispa Nica: inventario, compras, ventas, créditos y ganancias.
-- Ejecutar una sola vez en Supabase SQL Editor después del schema.sql principal.
alter table public.products add column if not exists cost_price numeric(12,2) not null default 0;
alter table public.products add constraint products_cost_price_nonnegative check(cost_price>=0);

create table if not exists public.purchases(
 id uuid primary key default gen_random_uuid(),
 total numeric(12,2) not null check(total>=0),
 notes text,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table if not exists public.purchase_items(
 id uuid primary key default gen_random_uuid(),
 purchase_id uuid not null references public.purchases(id) on delete cascade,
 product_id uuid not null references public.products(id),
 quantity integer not null check(quantity>0),
 unit_cost numeric(12,2) not null check(unit_cost>=0),
 subtotal numeric(12,2) not null check(subtotal>=0)
);
create table if not exists public.credit_customers(
 id uuid primary key default gen_random_uuid(),
 name text not null,
 phone text not null,
 balance numeric(12,2) not null default 0 check(balance>=0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create unique index if not exists credit_customers_phone_uidx on public.credit_customers(phone);
create table if not exists public.sales(
 id uuid primary key default gen_random_uuid(),
 customer_id uuid references public.credit_customers(id),
 payment_method text not null check(payment_method in('cash','credit')),
 total numeric(12,2) not null check(total>=0),
 cost_total numeric(12,2) not null check(cost_total>=0),
 profit_total numeric(12,2) not null,
 paid_amount numeric(12,2) not null default 0 check(paid_amount>=0),
 balance_due numeric(12,2) not null default 0 check(balance_due>=0),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table if not exists public.sale_items(
 id uuid primary key default gen_random_uuid(),
 sale_id uuid not null references public.sales(id) on delete cascade,
 product_id uuid not null references public.products(id),
 product_name text not null,
 quantity integer not null check(quantity>0),
 unit_cost numeric(12,2) not null check(unit_cost>=0),
 unit_price numeric(12,2) not null check(unit_price>=0),
 subtotal numeric(12,2) not null check(subtotal>=0),
 profit numeric(12,2) not null
);
create table if not exists public.credit_payments(
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references public.credit_customers(id),
 sale_id uuid references public.sales(id),
 amount numeric(12,2) not null check(amount>0),
 note text,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists sales_created_at_idx on public.sales(created_at desc);
create index if not exists credit_payments_customer_idx on public.credit_payments(customer_id,created_at desc);

alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.credit_customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.credit_payments enable row level security;
do $$ declare t text; begin
 foreach t in array array['purchases','purchase_items','credit_customers','sales','sale_items','credit_payments'] loop
  execute format('drop policy if exists %I on public.%I',t||'_admin_all',t);
  execute format('create policy %I on public.%I for all to authenticated using(public.is_admin()) with check(public.is_admin())',t||'_admin_all',t);
 end loop;
end $$;
grant select,insert,update,delete on public.purchases,public.purchase_items,public.credit_customers,public.sales,public.sale_items,public.credit_payments to authenticated;
revoke all on public.purchases,public.purchase_items,public.credit_customers,public.sales,public.sale_items,public.credit_payments from anon;

create or replace function public.admin_register_purchase(p_product_id uuid,p_quantity integer,p_unit_cost numeric,p_notes text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public
as $$
declare p public.products%rowtype; purchase_id uuid; total_value numeric(12,2);
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if p_quantity is null or p_quantity<=0 or p_unit_cost is null or p_unit_cost<0 then raise exception 'Cantidad o costo inválido'; end if;
 select * into p from public.products where id=p_product_id for update;
 if not found then raise exception 'Producto no encontrado'; end if;
 total_value:=p_quantity*p_unit_cost;
 insert into public.purchases(total,notes,created_by) values(total_value,nullif(trim(p_notes),''),auth.uid()) returning id into purchase_id;
 insert into public.purchase_items(purchase_id,product_id,quantity,unit_cost,subtotal) values(purchase_id,p.id,p_quantity,p_unit_cost,total_value);
 update public.products set stock=stock+p_quantity,cost_price=case when p.stock+p_quantity=0 then p_unit_cost else ((p.stock*p.cost_price)+(p_quantity*p_unit_cost))/(p.stock+p_quantity) end,updated_at=now() where id=p.id;
 return jsonb_build_object('purchase_id',purchase_id,'investment',total_value,'new_stock',p.stock+p_quantity);
end $$;
revoke all on function public.admin_register_purchase(uuid,integer,numeric,text) from public,anon;
grant execute on function public.admin_register_purchase(uuid,integer,numeric,text) to authenticated;

create or replace function public.admin_register_sale(p_product_id uuid,p_quantity integer,p_unit_price numeric,p_payment_method text default 'cash',p_customer_name text default null,p_customer_phone text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public
as $$
declare p public.products%rowtype; cid uuid; sid uuid; total_value numeric(12,2); cost_value numeric(12,2); profit_value numeric(12,2); paid numeric(12,2); due numeric(12,2);
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if p_quantity is null or p_quantity<=0 or p_unit_price is null or p_unit_price<0 then raise exception 'Cantidad o precio inválido'; end if;
 if p_payment_method not in('cash','credit') then raise exception 'Forma de pago inválida'; end if;
 if p_payment_method='credit' and (nullif(trim(p_customer_name),'') is null or nullif(trim(p_customer_phone),'') is null) then raise exception 'El crédito requiere nombre y celular'; end if;
 select * into p from public.products where id=p_product_id for update;
 if not found then raise exception 'Producto no encontrado'; end if;
 if p.stock<p_quantity then raise exception 'Existencias insuficientes. Disponibles: %',p.stock; end if;
 total_value:=p_quantity*p_unit_price; cost_value:=p_quantity*p.cost_price; profit_value:=total_value-cost_value;
 if p_payment_method='credit' then
  insert into public.credit_customers(name,phone) values(trim(p_customer_name),trim(p_customer_phone))
  on conflict(phone) do update set name=excluded.name,updated_at=now()
  returning id into cid;
  paid:=0; due:=total_value;
 else paid:=total_value; due:=0; end if;
 insert into public.sales(customer_id,payment_method,total,cost_total,profit_total,paid_amount,balance_due,created_by)
 values(cid,p_payment_method,total_value,cost_value,profit_value,paid,due,auth.uid()) returning id into sid;
 insert into public.sale_items(sale_id,product_id,product_name,quantity,unit_cost,unit_price,subtotal,profit)
 values(sid,p.id,p.name,p_quantity,p.cost_price,p_unit_price,total_value,profit_value);
 update public.products set stock=stock-p_quantity,updated_at=now() where id=p.id;
 if cid is not null then update public.credit_customers set balance=balance+due,updated_at=now() where id=cid; end if;
 return jsonb_build_object('sale_id',sid,'total',total_value,'profit',profit_value,'balance_due',due,'new_stock',p.stock-p_quantity);
end $$;
revoke all on function public.admin_register_sale(uuid,integer,numeric,text,text,text) from public,anon;
grant execute on function public.admin_register_sale(uuid,integer,numeric,text,text,text) to authenticated;

create or replace function public.admin_register_credit_payment(p_customer_id uuid,p_amount numeric,p_sale_id uuid default null,p_note text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public
as $$
declare c public.credit_customers%rowtype; remaining numeric(12,2); v record; left_to_apply numeric(12,2); portion numeric(12,2);
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'El abono debe ser mayor que cero'; end if;
 select * into c from public.credit_customers where id=p_customer_id for update;
 if not found then raise exception 'Cliente no encontrado'; end if;
 if p_amount>c.balance then raise exception 'El abono supera la deuda pendiente'; end if;
 if p_sale_id is not null then
  update public.sales set paid_amount=paid_amount+p_amount,balance_due=balance_due-p_amount
  where id=p_sale_id and customer_id=p_customer_id and balance_due>=p_amount;
  if not found then raise exception 'La venta no tiene ese saldo pendiente'; end if;
 else
  -- Abono general: aplicar primero a las deudas más antiguas.
  left_to_apply:=p_amount;
  for v in select id,balance_due from public.sales where customer_id=p_customer_id and balance_due>0 order by created_at for update loop
   exit when left_to_apply<=0;
   portion:=least(v.balance_due,left_to_apply);
   update public.sales set paid_amount=paid_amount+portion,balance_due=balance_due-portion where id=v.id;
   left_to_apply:=left_to_apply-portion;
  end loop;
 end if;
 update public.credit_customers set balance=balance-p_amount,updated_at=now() where id=p_customer_id returning balance into remaining;
 insert into public.credit_payments(customer_id,sale_id,amount,note,created_by) values(p_customer_id,p_sale_id,p_amount,nullif(trim(p_note),''),auth.uid());
 return jsonb_build_object('remaining_balance',remaining);
end $$;
revoke all on function public.admin_register_credit_payment(uuid,numeric,uuid,text) from public,anon;
grant execute on function public.admin_register_credit_payment(uuid,numeric,uuid,text) to authenticated;

-- El catálogo público no muestra productos agotados.
drop policy if exists products_public_read_active on public.products;
create policy products_public_read_active on public.products for select to anon,authenticated using((active and stock>0) or public.is_admin());


-- Herramientas administrativas protegidas para borrar productos/clientes y reiniciar datos comerciales.
create or replace function public.admin_delete_product(p_product_id uuid)
returns void language plpgsql security invoker set search_path=pg_catalog,public
as $$
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if exists(select 1 from public.sale_items where product_id=p_product_id) or exists(select 1 from public.purchase_items where product_id=p_product_id) then
  raise exception 'Este producto tiene movimientos de inventario o ventas. Ocúltalo para conservar el historial; el reinicio comercial permite borrar todos esos registros.';
 end if;
 delete from public.auctions where product_id=p_product_id;
 delete from public.products where id=p_product_id;
 if not found then raise exception 'Producto no encontrado'; end if;
end $$;
revoke all on function public.admin_delete_product(uuid) from public,anon;
grant execute on function public.admin_delete_product(uuid) to authenticated;

create or replace function public.admin_delete_credit_customer(p_customer_id uuid)
returns void language plpgsql security invoker set search_path=pg_catalog,public
as $$
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if exists(select 1 from public.sales where customer_id=p_customer_id) or exists(select 1 from public.credit_payments where customer_id=p_customer_id) then
  raise exception 'Este cliente tiene ventas o abonos registrados. No se puede borrar sin destruir el historial financiero. El reinicio comercial elimina ese historial de forma integral.';
 end if;
 delete from public.credit_customers where id=p_customer_id;
 if not found then raise exception 'Cliente no encontrado'; end if;
end $$;
revoke all on function public.admin_delete_credit_customer(uuid) from public,anon;
grant execute on function public.admin_delete_credit_customer(uuid) to authenticated;

create or replace function public.admin_reset_commercial_data(p_confirmation text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public
as $$
declare v_products bigint; v_customers bigint; v_auctions bigint; v_sales bigint; v_purchases bigint;
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if p_confirmation is distinct from 'BORRAR DATOS COMERCIALES' then raise exception 'Confirmación incorrecta'; end if;
 select count(*) into v_products from public.products;
 select count(*) into v_customers from public.credit_customers;
 select count(*) into v_auctions from public.auctions;
 select count(*) into v_sales from public.sales;
 select count(*) into v_purchases from public.purchases;
 delete from public.credit_payments;
 delete from public.sale_items;
 delete from public.sales;
 delete from public.purchase_items;
 delete from public.purchases;
 delete from public.bids;
 delete from public.auctions;
 delete from public.credit_customers;
 delete from public.products;
 return jsonb_build_object('products_deleted',v_products,'customers_deleted',v_customers,'auctions_deleted',v_auctions,'sales_deleted',v_sales,'purchases_deleted',v_purchases);
end $$;
revoke all on function public.admin_reset_commercial_data(text) from public,anon;
grant execute on function public.admin_reset_commercial_data(text) to authenticated;
