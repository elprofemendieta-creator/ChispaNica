-- Chispa Nica · Base multi-vendedor (Etapa 1)
-- Migración ADITIVA: no elimina ni modifica registros existentes.
-- Ejecutar primero en un proyecto Supabase de desarrollo, nunca directamente en producción.

create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null,
  store_name text,
  whatsapp text not null,
  description text,
  logo_url text,
  status text not null default 'active' check (status in ('active','suspended')),
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vendor_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  period_start date not null,
  months_paid integer not null check (months_paid between 1 and 36),
  amount_received numeric(12,2) not null check (amount_received >= 0),
  paid_at date not null default current_date,
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint vendor_payment_period_starts_month check (extract(day from period_start) = 1)
);

create index if not exists vendor_subscription_payments_vendor_period_idx
  on public.vendor_subscription_payments(vendor_id, period_start desc);

-- Evita registrar dos veces meses ya cubiertos para la misma tienda.
-- El bloqueo de la fila del vendedor serializa pagos concurrentes.
create or replace function public.prevent_vendor_subscription_overlap()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare v_end date;
begin
  perform 1 from public.vendors where id = new.vendor_id for update;
  if not found then raise exception 'Tienda no encontrada'; end if;
  v_end := (new.period_start + make_interval(months => new.months_paid))::date;
  if exists (
    select 1
    from public.vendor_subscription_payments p
    where p.vendor_id = new.vendor_id
      and p.id <> new.id
      and daterange(p.period_start,
          (p.period_start + make_interval(months => p.months_paid))::date, '[)')
          && daterange(new.period_start, v_end, '[)')
  ) then
    raise exception 'Este pago se solapa con meses que ya están cubiertos para esta tienda.';
  end if;
  return new;
end
$$;

drop trigger if exists vendor_subscription_no_overlap on public.vendor_subscription_payments;
create trigger vendor_subscription_no_overlap
before insert or update of vendor_id, period_start, months_paid
on public.vendor_subscription_payments
for each row execute function public.prevent_vendor_subscription_overlap();

alter table public.vendor_subscription_payments enable row level security;
drop policy if exists vendor_subscription_payments_owner_all on public.vendor_subscription_payments;
create policy vendor_subscription_payments_owner_all
on public.vendor_subscription_payments for all to authenticated
using (public.is_admin())
with check (public.is_admin());
grant select, insert, update, delete on public.vendor_subscription_payments to authenticated;
revoke all on public.vendor_subscription_payments from anon;

alter table public.products add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;
alter table public.products add column if not exists active_before_suspension boolean;
alter table public.auctions add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;
alter table public.purchases add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;
alter table public.credit_customers add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;
alter table public.sales add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;
alter table public.credit_payments add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;

create index if not exists products_vendor_id_idx on public.products(vendor_id);
create index if not exists auctions_vendor_id_idx on public.auctions(vendor_id);
create index if not exists sales_vendor_id_idx on public.sales(vendor_id);
create index if not exists purchases_vendor_id_idx on public.purchases(vendor_id);

-- Helpers internos: el vendedor se obtiene siempre de auth.uid(), nunca del cliente.
create or replace function public.current_vendor_id()
returns uuid
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select v.id from public.vendors v where v.user_id = (select auth.uid()) limit 1
$$;

create or replace function public.is_active_vendor()
returns boolean
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.vendors v
    where v.user_id = (select auth.uid()) and v.status = 'active'
  )
$$;

revoke all on function public.current_vendor_id() from public, anon;
revoke all on function public.is_active_vendor() from public, anon;
grant execute on function public.current_vendor_id() to authenticated;
grant execute on function public.is_active_vendor() to authenticated;

alter table public.vendors enable row level security;
drop policy if exists vendors_owner_read on public.vendors;
create policy vendors_owner_read on public.vendors
for select to authenticated
using (public.is_admin() or user_id = (select auth.uid()));
-- No se permite que un vendedor cree, cambie de dueño o borre su perfil comercial.
drop policy if exists vendors_owner_manage on public.vendors;
create policy vendors_owner_manage on public.vendors
for all to authenticated
using (public.is_admin())
with check (public.is_admin());
grant select, insert, update, delete on public.vendors to authenticated;
revoke all on public.vendors from anon;
-- Datos comerciales mínimos que se muestran públicamente junto a productos.
-- La política limita la lectura pública a tiendas activas.
grant select (id, display_name, store_name, whatsapp, description, logo_url, status)
on public.vendors to anon;
drop policy if exists vendors_public_active on public.vendors;
create policy vendors_public_active on public.vendors
for select to anon
using (status = 'active');

-- Productos: dueño conserva control total; vendedor solo administra los suyos.
drop policy if exists products_public_read_active on public.products;
drop policy if exists products_public_read_active_anon on public.products;
drop policy if exists products_public_read_active_authenticated on public.products;
create policy products_public_read_active_anon on public.products
for select to anon
using (
  active and stock > 0 and (
    vendor_id is null or exists (
      select 1 from public.vendors v
      where v.id = products.vendor_id and v.status = 'active'
    )
  )
);
create policy products_public_read_active_authenticated on public.products
for select to authenticated
using (
  (
    active and stock > 0 and (
      vendor_id is null or exists (
        select 1 from public.vendors v
        where v.id = products.vendor_id and v.status = 'active'
      )
    )
  )
  or public.is_admin()
  or (select public.current_vendor_id()) = vendor_id
);

drop policy if exists products_admin_insert on public.products;
create policy products_admin_insert on public.products
for insert to authenticated
with check (public.is_admin());
drop policy if exists products_admin_update on public.products;
create policy products_admin_update on public.products
for update to authenticated
using (public.is_admin())
with check (public.is_admin());
drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete on public.products
for delete to authenticated using (public.is_admin());

drop policy if exists products_seller_insert on public.products;
create policy products_seller_insert on public.products
for insert to authenticated
with check (
  public.is_active_vendor()
  and vendor_id = (select public.current_vendor_id())
);
drop policy if exists products_seller_update on public.products;
create policy products_seller_update on public.products
for update to authenticated
using (vendor_id = (select public.current_vendor_id()))
with check (vendor_id = (select public.current_vendor_id()));
-- No seller DELETE policy: solo el dueño puede eliminar productos.

-- Subastas activas siguen visibles aunque el vendedor sea suspendido.
drop policy if exists auctions_public_read_active on public.auctions;
drop policy if exists auctions_public_read_active_anon on public.auctions;
drop policy if exists auctions_public_read_active_authenticated on public.auctions;
create policy auctions_public_read_active_anon on public.auctions
for select to anon
using (status = 'active');
create policy auctions_public_read_active_authenticated on public.auctions
for select to authenticated
using (
  status = 'active'
  or public.is_admin()
  or vendor_id = (select public.current_vendor_id())
);

drop policy if exists auctions_admin_insert on public.auctions;
create policy auctions_admin_insert on public.auctions
for insert to authenticated with check (public.is_admin());
drop policy if exists auctions_admin_update on public.auctions;
create policy auctions_admin_update on public.auctions
for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists auctions_admin_delete on public.auctions;
create policy auctions_admin_delete on public.auctions
for delete to authenticated using (public.is_admin());

drop policy if exists auctions_seller_insert on public.auctions;
create policy auctions_seller_insert on public.auctions
for insert to authenticated
with check (public.is_active_vendor() and vendor_id = (select public.current_vendor_id()));
drop policy if exists auctions_seller_update on public.auctions;
create policy auctions_seller_update on public.auctions
for update to authenticated
using (vendor_id = (select public.current_vendor_id()))
with check (vendor_id = (select public.current_vendor_id()));
-- No seller DELETE policy.

-- Operaciones comerciales aisladas por vendedor. Las tablas hijas se validan
-- mediante su registro padre para impedir cruces entre vendedores.
drop policy if exists purchases_admin_all on public.purchases;
create policy purchases_admin_all on public.purchases for all to authenticated
using (public.is_admin()) with check (public.is_admin());
drop policy if exists purchases_seller_all on public.purchases;
create policy purchases_seller_all on public.purchases for all to authenticated
using (vendor_id = (select public.current_vendor_id()))
with check (vendor_id = (select public.current_vendor_id()));

drop policy if exists sales_admin_all on public.sales;
create policy sales_admin_all on public.sales for all to authenticated
using (public.is_admin()) with check (public.is_admin());
drop policy if exists sales_seller_all on public.sales;
create policy sales_seller_all on public.sales for all to authenticated
using (vendor_id = (select public.current_vendor_id()))
with check (vendor_id = (select public.current_vendor_id()));

drop policy if exists credit_customers_admin_all on public.credit_customers;
create policy credit_customers_admin_all on public.credit_customers for all to authenticated
using (public.is_admin()) with check (public.is_admin());
drop policy if exists credit_customers_seller_all on public.credit_customers;
create policy credit_customers_seller_all on public.credit_customers for all to authenticated
using (vendor_id = (select public.current_vendor_id()))
with check (vendor_id = (select public.current_vendor_id()));

drop policy if exists credit_payments_admin_all on public.credit_payments;
create policy credit_payments_admin_all on public.credit_payments for all to authenticated
using (public.is_admin()) with check (public.is_admin());
drop policy if exists credit_payments_seller_all on public.credit_payments;
create policy credit_payments_seller_all on public.credit_payments for all to authenticated
using (vendor_id = (select public.current_vendor_id()))
with check (vendor_id = (select public.current_vendor_id()));

-- Los detalles solo se leen/gestionan si pertenecen a una compra o venta
-- que el usuario puede consultar. El dueño mantiene acceso global.
drop policy if exists purchase_items_admin_all on public.purchase_items;
create policy purchase_items_admin_all on public.purchase_items for all to authenticated
using (public.is_admin()) with check (public.is_admin());
drop policy if exists purchase_items_seller_all on public.purchase_items;
create policy purchase_items_seller_all on public.purchase_items for all to authenticated
using (exists (
  select 1 from public.purchases p
  where p.id = purchase_items.purchase_id
    and p.vendor_id = (select public.current_vendor_id())
))
with check (exists (
  select 1 from public.purchases p
  where p.id = purchase_items.purchase_id
    and p.vendor_id = (select public.current_vendor_id())
));

drop policy if exists sale_items_admin_all on public.sale_items;
create policy sale_items_admin_all on public.sale_items for all to authenticated
using (public.is_admin()) with check (public.is_admin());
drop policy if exists sale_items_seller_all on public.sale_items;
create policy sale_items_seller_all on public.sale_items for all to authenticated
using (exists (
  select 1 from public.sales s
  where s.id = sale_items.sale_id
    and s.vendor_id = (select public.current_vendor_id())
))
with check (exists (
  select 1 from public.sales s
  where s.id = sale_items.sale_id
    and s.vendor_id = (select public.current_vendor_id())
));


-- Pujas: cada oferta hereda el vendedor de su subasta. El cliente no puede
-- elegir ni falsificar el vendor_id. El vendedor solo lee pujas de sus subastas.
alter table public.bids
  add column if not exists vendor_id uuid references public.vendors(id) on delete cascade;

update public.bids b
set vendor_id = a.vendor_id
from public.auctions a
where a.id = b.auction_id
  and b.vendor_id is distinct from a.vendor_id;

create index if not exists bids_vendor_id_idx on public.bids(vendor_id);

create or replace function public.set_bid_vendor_from_auction()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  select a.vendor_id into new.vendor_id
  from public.auctions a
  where a.id = new.auction_id;
  return new;
end
$$;

revoke all on function public.set_bid_vendor_from_auction() from public, anon, authenticated;
drop trigger if exists bids_set_vendor_from_auction on public.bids;
create trigger bids_set_vendor_from_auction
before insert or update of auction_id on public.bids
for each row execute function public.set_bid_vendor_from_auction();

drop policy if exists bids_seller_read on public.bids;
create policy bids_seller_read on public.bids
for select to authenticated
using (vendor_id = (select public.current_vendor_id()));

-- Los costos de compra son privados, pero cada vendedor puede consultar
-- exclusivamente el costo de sus propios productos.
drop policy if exists product_costs_seller_read on public.product_costs;
create policy product_costs_seller_read on public.product_costs
for select to authenticated
using (
  exists (
    select 1 from public.products p
    where p.id = product_costs.product_id
      and p.vendor_id = (select public.current_vendor_id())
  )
);

-- No se asignan automáticamente los productos ni subastas existentes:
-- permanecerán como publicaciones del dueño (vendor_id NULL) hasta una
-- asignación explícita y verificada en la etapa de migración de datos.


-- Un vendedor suspendido puede editar u ocultar sus publicaciones, pero no
-- volver a publicar un producto mientras siga suspendido. La visibilidad
-- pública también exige que la tienda esté activa.
create or replace function public.prevent_suspended_vendor_republish()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if not public.is_admin()
     and new.vendor_id is not null
     and exists (
       select 1 from public.vendors v
       where v.id = new.vendor_id and v.status = 'suspended'
     ) then
    if new.active = true and old.active = false then
      raise exception 'Tu tienda está suspendida. No puedes volver a publicar productos hasta que el dueño la reactive.';
    end if;
    -- Si el vendedor decide ocultar un producto durante la suspensión,
    -- conservar esa decisión para que la reactivación no lo publique otra vez.
    if new.active = false then
      new.active_before_suspension := false;
    end if;
  end if;
  return new;
end
$$;

drop trigger if exists products_block_suspended_republish on public.products;
create trigger products_block_suspended_republish
before update of active, active_before_suspension on public.products
for each row execute function public.prevent_suspended_vendor_republish();


-- Suspender/reactivar de forma atómica. La función solo puede invocarse
-- desde una función de servidor que ya verificó al dueño administrador.
create or replace function public.marketplace_set_vendor_status(p_vendor_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Operación reservada al servidor administrativo';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Estado de vendedor inválido';
  end if;
  if not exists (select 1 from public.vendors where id = p_vendor_id) then
    raise exception 'Vendedor no encontrado';
  end if;

  if p_status = 'suspended' then
    update public.products
       set active_before_suspension = active,
           active = false,
           updated_at = now()
     where vendor_id = p_vendor_id;
    update public.vendors
       set status = 'suspended', updated_at = now()
     where id = p_vendor_id;
  else
    update public.vendors
       set status = 'active', updated_at = now()
     where id = p_vendor_id;
    update public.products
       set active = coalesce(active_before_suspension, false),
           active_before_suspension = null,
           updated_at = now()
     where vendor_id = p_vendor_id;
  end if;
end
$$;

revoke all on function public.marketplace_set_vendor_status(uuid, text) from public, anon, authenticated;
grant execute on function public.marketplace_set_vendor_status(uuid, text) to service_role;
