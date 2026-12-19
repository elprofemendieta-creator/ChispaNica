-- Permisos de Storage para que cada vendedor gestione únicamente sus imágenes.
-- La ruta debe comenzar con el UUID del vendedor: <vendor_id>/images/<archivo>.
drop policy if exists product_media_seller_insert on storage.objects;
create policy product_media_seller_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'product-media'
  and (storage.foldername(name))[1] = (select public.current_vendor_id())::text
);

drop policy if exists product_media_seller_update on storage.objects;
create policy product_media_seller_update
on storage.objects for update to authenticated
using (
  bucket_id = 'product-media'
  and (storage.foldername(name))[1] = (select public.current_vendor_id())::text
)
with check (
  bucket_id = 'product-media'
  and (storage.foldername(name))[1] = (select public.current_vendor_id())::text
);

drop policy if exists product_media_seller_delete on storage.objects;
create policy product_media_seller_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'product-media'
  and (storage.foldername(name))[1] = (select public.current_vendor_id())::text
);
