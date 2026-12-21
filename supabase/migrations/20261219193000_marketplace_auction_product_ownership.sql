-- Impide que un vendedor vincule una subasta con el producto de otra tienda.
-- Se valida en RLS, no solo en el selector del navegador.
drop policy if exists auctions_seller_insert on public.auctions;
create policy auctions_seller_insert
on public.auctions for insert to authenticated
with check (
  public.is_active_vendor()
  and vendor_id = (select public.current_vendor_id())
  and (
    product_id is null
    or exists (
      select 1
      from public.products p
      where p.id = auctions.product_id
        and p.vendor_id = (select public.current_vendor_id())
    )
  )
);

drop policy if exists auctions_seller_update on public.auctions;
create policy auctions_seller_update
on public.auctions for update to authenticated
using (vendor_id = (select public.current_vendor_id()))
with check (
  vendor_id = (select public.current_vendor_id())
  and (
    product_id is null
    or exists (
      select 1
      from public.products p
      where p.id = auctions.product_id
        and p.vendor_id = (select public.current_vendor_id())
    )
  )
);
