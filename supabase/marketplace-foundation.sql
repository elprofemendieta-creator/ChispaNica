-- Chispa Nica Marketplace: foundation draft
-- Review-only script. Do NOT run against production until the full migration,
-- data backfill, and RLS test suite have been reviewed in a separate dev project.
begin;

create table if not exists public.marketplace_vendors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null,
  shop_name text,
  shop_description text,
  logo_url text,
  whatsapp text not null,
  status text not null default 'active' check (status in ('active','suspended')),
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vendor_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.marketplace_vendors(id) on delete cascade,
  paid_at date not null default current_date,
  months_paid integer not null check (months_paid > 0),
  amount_received numeric(12,2) not null check (amount_received >= 0),
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists vendor_payments_vendor_paid_at_idx
  on public.vendor_subscription_payments(vendor_id, paid_at desc);

alter table public.products
  add column if not exists vendor_id uuid
  references public.marketplace_vendors(id) on delete cascade;

alter table public.auctions
  add column if not exists vendor_id uuid
  references public.marketplace_vendors(id) on delete cascade;

alter table public.bids
  add column if not exists vendor_id uuid
  references public.marketplace_vendors(id) on delete cascade;

create index if not exists products_vendor_id_idx on public.products(vendor_id);
create index if not exists auctions_vendor_id_idx on public.auctions(vendor_id);
create index if not exists bids_vendor_id_idx on public.bids(vendor_id);

create or replace function public.current_marketplace_vendor_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.id
  from public.marketplace_vendors v
  where v.user_id = (select auth.uid())
  limit 1
$$;

create or replace function public.marketplace_vendor_is_active(p_vendor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select v.status = 'active'
    from public.marketplace_vendors v
    where v.id = p_vendor_id
  ), false)
$$;

revoke all on function public.current_marketplace_vendor_id() from public, anon;
revoke all on function public.marketplace_vendor_is_active(uuid) from public, anon;
grant execute on function public.current_marketplace_vendor_id() to authenticated;
grant execute on function public.marketplace_vendor_is_active(uuid) to anon, authenticated;

alter table public.marketplace_vendors enable row level security;
alter table public.vendor_subscription_payments enable row level security;

drop policy if exists marketplace_vendors_owner_read on public.marketplace_vendors;
create policy marketplace_vendors_owner_read
on public.marketplace_vendors for select to authenticated
using (public.is_admin());

drop policy if exists marketplace_vendors_seller_read_own on public.marketplace_vendors;
create policy marketplace_vendors_seller_read_own
on public.marketplace_vendors for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists vendor_payments_owner_only on public.vendor_subscription_payments;
create policy vendor_payments_owner_only
on public.vendor_subscription_payments for all to authenticated
using (public.is_admin())
with check (public.is_admin());

-- A vendor may read and update only their own products. Creation is limited
-- to active vendors. Suspension/publication rules receive a server-side
-- enforcement trigger in the next implementation stage.
drop policy if exists products_vendor_read_own on public.products;
create policy products_vendor_read_own
on public.products for select to authenticated
using (vendor_id = (select public.current_marketplace_vendor_id()));

drop policy if exists products_vendor_insert_own on public.products;
create policy products_vendor_insert_own
on public.products for insert to authenticated
with check (
  vendor_id = (select public.current_marketplace_vendor_id())
  and public.marketplace_vendor_is_active(vendor_id)
);

drop policy if exists products_vendor_update_own on public.products;
create policy products_vendor_update_own
on public.products for update to authenticated
using (vendor_id = (select public.current_marketplace_vendor_id()))
with check (vendor_id = (select public.current_marketplace_vendor_id()));

-- Vendors can inspect only their own auctions and create auctions while active.
drop policy if exists auctions_vendor_read_own on public.auctions;
create policy auctions_vendor_read_own
on public.auctions for select to authenticated
using (vendor_id = (select public.current_marketplace_vendor_id()));

drop policy if exists auctions_vendor_insert_own on public.auctions;
create policy auctions_vendor_insert_own
on public.auctions for insert to authenticated
with check (
  vendor_id = (select public.current_marketplace_vendor_id())
  and public.marketplace_vendor_is_active(vendor_id)
);

drop policy if exists auctions_vendor_update_own on public.auctions;
create policy auctions_vendor_update_own
on public.auctions for update to authenticated
using (vendor_id = (select public.current_marketplace_vendor_id()))
with check (vendor_id = (select public.current_marketplace_vendor_id()));

-- Derive bid ownership from the auction itself; never trust a client-supplied
-- vendor_id. This keeps the seller's bid view complete and isolated.
create or replace function public.marketplace_set_bid_vendor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  select a.vendor_id into new.vendor_id
  from public.auctions a
  where a.id = new.auction_id;
  return new;
end
$;
revoke all on function public.marketplace_set_bid_vendor() from public, anon, authenticated;
drop trigger if exists marketplace_set_bid_vendor on public.bids;
create trigger marketplace_set_bid_vendor
before insert or update of auction_id on public.bids
for each row execute function public.marketplace_set_bid_vendor();

-- Bids stay private: the owner admin and the vendor that owns the auction
-- may read them. Buyers do not receive a direct SELECT policy.
drop policy if exists bids_vendor_read_own on public.bids;
create policy bids_vendor_read_own
on public.bids for select to authenticated
using (vendor_id = (select public.current_marketplace_vendor_id()));

-- Public catalog: keep existing active/stock checks and additionally prevent
-- products belonging to suspended vendors from being shown.
drop policy if exists products_vendor_visibility_guard on public.products;
create policy products_vendor_visibility_guard
on public.products as restrictive for select to anon, authenticated
using (
  public.is_admin()
  or vendor_id is null
  or public.marketplace_vendor_is_active(vendor_id)
);

-- Public active auctions remain visible even if their vendor is suspended.
-- This is intentional: existing auctions must finish without interruption.

commit;

-- IMPORTANT FOLLOW-UP BEFORE ACTIVATION:
-- 1) Backfill existing products/auctions to the verified owner identity.
-- 2) Add seller_id to sales, sale_items, purchases, purchase_items,
--    product_costs, customers, payments and inventory_movements after
--    confirming each table's actual schema and foreign-key behavior.
-- 3) Add trigger enforcement: suspended sellers may edit existing listings
--    but cannot create listings, publish/republish products or create auctions.
-- 4) Add secure Netlify Functions for seller provisioning, password reset,
--    suspension/reactivation, payment recording and complete seller deletion.
-- 5) Test all policies with separate owner, seller A, seller B and buyer users.
