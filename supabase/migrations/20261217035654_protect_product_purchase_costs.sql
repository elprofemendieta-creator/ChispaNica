-- Keep purchase cost private: separate it from the public products table.
create table if not exists public.product_costs(
 product_id uuid primary key references public.products(id) on delete cascade,
 cost_price numeric(12,2) not null default 0 check(cost_price>=0),
 updated_at timestamptz not null default now()
);
insert into public.product_costs(product_id,cost_price)
select id,cost_price from public.products
on conflict(product_id) do update set cost_price=excluded.cost_price;
alter table public.product_costs enable row level security;
drop policy if exists product_costs_admin_all on public.product_costs;
create policy product_costs_admin_all on public.product_costs
 for all to authenticated using(public.is_admin()) with check(public.is_admin());
grant select,insert,update,delete on public.product_costs to authenticated;
revoke all on public.product_costs from anon;
alter table public.products drop constraint if exists products_cost_price_nonnegative;
alter table public.products drop column if exists cost_price;

create or replace function public.admin_register_purchase(p_product_id uuid,p_quantity integer,p_unit_cost numeric,p_notes text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public
as $$
declare p public.products%rowtype; old_cost numeric(12,2):=0; purchase_id uuid; total_value numeric(12,2);
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if p_quantity is null or p_quantity<=0 or p_unit_cost is null or p_unit_cost<0 then raise exception 'Cantidad o costo inválido'; end if;
 select * into p from public.products where id=p_product_id for update;
 if not found then raise exception 'Producto no encontrado'; end if;
 select cost_price into old_cost from public.product_costs where product_id=p.id for update;
 old_cost:=coalesce(old_cost,0);
 total_value:=p_quantity*p_unit_cost;
 insert into public.purchases(total,notes,created_by) values(total_value,nullif(trim(p_notes),''),auth.uid()) returning id into purchase_id;
 insert into public.purchase_items(purchase_id,product_id,quantity,unit_cost,subtotal) values(purchase_id,p.id,p_quantity,p_unit_cost,total_value);
 insert into public.product_costs(product_id,cost_price,updated_at)
 values(p.id,case when p.stock=0 then p_unit_cost else ((p.stock*old_cost)+(p_quantity*p_unit_cost))/(p.stock+p_quantity) end,now())
 on conflict(product_id) do update set cost_price=excluded.cost_price,updated_at=now();
 update public.products set stock=stock+p_quantity,updated_at=now() where id=p.id;
 return jsonb_build_object('purchase_id',purchase_id,'investment',total_value,'new_stock',p.stock+p_quantity);
end $$;
revoke all on function public.admin_register_purchase(uuid,integer,numeric,text) from public,anon;
grant execute on function public.admin_register_purchase(uuid,integer,numeric,text) to authenticated;

create or replace function public.admin_register_sale(p_product_id uuid,p_quantity integer,p_unit_price numeric,p_payment_method text default 'cash',p_customer_name text default null,p_customer_phone text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public
as $$
declare p public.products%rowtype; item_cost numeric(12,2):=0; cid uuid; sid uuid; total_value numeric(12,2); cost_value numeric(12,2); profit_value numeric(12,2); paid numeric(12,2); due numeric(12,2);
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if p_quantity is null or p_quantity<=0 or p_unit_price is null or p_unit_price<0 then raise exception 'Cantidad o precio inválido'; end if;
 if p_payment_method not in('cash','credit') then raise exception 'Forma de pago inválida'; end if;
 if p_payment_method='credit' and (nullif(trim(p_customer_name),'') is null or nullif(trim(p_customer_phone),'') is null) then raise exception 'El crédito requiere nombre y celular'; end if;
 select * into p from public.products where id=p_product_id for update;
 if not found then raise exception 'Producto no encontrado'; end if;
 if p.stock<p_quantity then raise exception 'Existencias insuficientes. Disponibles: %',p.stock; end if;
 select cost_price into item_cost from public.product_costs where product_id=p.id;
 item_cost:=coalesce(item_cost,0);
 total_value:=p_quantity*p_unit_price; cost_value:=p_quantity*item_cost; profit_value:=total_value-cost_value;
 if p_payment_method='credit' then
  insert into public.credit_customers(name,phone) values(trim(p_customer_name),trim(p_customer_phone))
  on conflict(phone) do update set name=excluded.name,updated_at=now()
  returning id into cid;
  paid:=0; due:=total_value;
 else paid:=total_value; due:=0; end if;
 insert into public.sales(customer_id,payment_method,total,cost_total,profit_total,paid_amount,balance_due,created_by)
 values(cid,p_payment_method,total_value,cost_value,profit_value,paid,due,auth.uid()) returning id into sid;
 insert into public.sale_items(sale_id,product_id,product_name,quantity,unit_cost,unit_price,subtotal,profit)
 values(sid,p.id,p.name,p_quantity,item_cost,p_unit_price,total_value,profit_value);
 update public.products set stock=stock-p_quantity,updated_at=now() where id=p.id;
 if cid is not null then update public.credit_customers set balance=balance+due,updated_at=now() where id=cid; end if;
 return jsonb_build_object('sale_id',sid,'total',total_value,'profit',profit_value,'balance_due',due,'new_stock',p.stock-p_quantity);
end $$;
revoke all on function public.admin_register_sale(uuid,integer,numeric,text,text,text) from public,anon;
grant execute on function public.admin_register_sale(uuid,integer,numeric,text,text,text) to authenticated;
