-- Mantiene la unicidad de clientes del catálogo propio del dueño,
-- mientras permite que un mismo teléfono sea cliente de varias tiendas.
create unique index if not exists credit_customers_owner_phone_uidx
  on public.credit_customers(phone)
  where vendor_id is null;

-- La función original usaba ON CONFLICT(phone) global. Tras separar clientes
-- por vendedor debe inferir explícitamente el índice parcial del dueño.
create or replace function public.admin_register_sale(
 p_product_id uuid,
 p_quantity integer,
 p_unit_price numeric,
 p_payment_method text default 'cash',
 p_customer_name text default null,
 p_customer_phone text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
 p public.products%rowtype;
 cid uuid;
 sid uuid;
 total_value numeric(12,2);
 cost_value numeric(12,2);
 profit_value numeric(12,2);
 paid numeric(12,2);
 due numeric(12,2);
begin
 if not public.is_admin() then raise exception 'No autorizado'; end if;
 if p_quantity is null or p_quantity <= 0 or p_unit_price is null or p_unit_price < 0 then
   raise exception 'Cantidad o precio inválido';
 end if;
 if p_payment_method not in ('cash','credit') then
   raise exception 'Forma de pago inválida';
 end if;
 if p_payment_method = 'credit'
    and (nullif(trim(p_customer_name),'') is null or nullif(trim(p_customer_phone),'') is null) then
   raise exception 'El crédito requiere nombre y celular';
 end if;

 select * into p from public.products where id = p_product_id for update;
 if not found then raise exception 'Producto no encontrado'; end if;
 if p.stock < p_quantity then
   raise exception 'Existencias insuficientes. Disponibles: %', p.stock;
 end if;

 total_value := p_quantity * p_unit_price;
 cost_value := p_quantity * p.cost_price;
 profit_value := total_value - cost_value;

 if p_payment_method = 'credit' then
   insert into public.credit_customers(name, phone)
   values(trim(p_customer_name), trim(p_customer_phone))
   on conflict (phone) where vendor_id is null
   do update set name = excluded.name, updated_at = now()
   returning id into cid;
   paid := 0;
   due := total_value;
 else
   paid := total_value;
   due := 0;
 end if;

 insert into public.sales(customer_id,payment_method,total,cost_total,profit_total,paid_amount,balance_due,created_by)
 values(cid,p_payment_method,total_value,cost_value,profit_value,paid,due,auth.uid())
 returning id into sid;

 insert into public.sale_items(sale_id,product_id,product_name,quantity,unit_cost,unit_price,subtotal,profit)
 values(sid,p.id,p.name,p_quantity,p.cost_price,p_unit_price,total_value,profit_value);

 update public.products set stock = stock - p_quantity, updated_at = now() where id = p.id;
 if cid is not null then
   update public.credit_customers set balance = balance + due, updated_at = now() where id = cid;
 end if;

 return jsonb_build_object(
   'sale_id',sid,
   'total',total_value,
   'profit',profit_value,
   'balance_due',due,
   'new_stock',p.stock-p_quantity
 );
end
$$;

revoke all on function public.admin_register_sale(uuid,integer,numeric,text,text,text)
  from public, anon;
grant execute on function public.admin_register_sale(uuid,integer,numeric,text,text,text)
  to authenticated;
