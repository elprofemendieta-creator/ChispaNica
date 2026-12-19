-- El catálogo público no necesita ejecutar helpers privados de vendedores.
-- Se separan políticas anon/authenticated para cerrar current_vendor_id() a anon.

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

revoke all on function public.current_vendor_id() from anon;
grant execute on function public.current_vendor_id() to authenticated;

-- Limpia una función heredada de la antigua tabla lugares, ya eliminada en DEV.
drop function if exists public.incrementar_visitas(integer);
