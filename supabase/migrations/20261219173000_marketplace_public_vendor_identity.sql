-- Publicar identidad comercial de una tienda activa o con subastas abiertas.
-- Solo se concedieron columnas comerciales públicas en la migración base.
drop policy if exists vendors_public_active on public.vendors;
create policy vendors_public_active on public.vendors
for select to anon, authenticated
using (
 status='active'
 or exists (
  select 1 from public.auctions a
  where a.vendor_id=vendors.id
    and a.status='active'
    and a.ends_at>now()
 )
);
