-- Eliminación integral de una tienda. Solo invocable desde Netlify con service_role.
-- Los datos comerciales de otros vendedores y compradores no se modifican.
create or replace function public.marketplace_delete_vendor(p_vendor_id uuid)
returns uuid
language plpgsql security definer set search_path=pg_catalog,public
as $$
declare v_user_id uuid;
begin
 if coalesce(auth.role(),'') <> 'service_role' then
  raise exception 'Operación reservada al servidor administrativo';
 end if;
 select user_id into v_user_id from public.vendors where id=p_vendor_id for update;
 if not found then raise exception 'Vendedor no encontrado'; end if;

 -- Eliminar primero los dependientes con referencias no-cascade.
 delete from public.credit_payments where vendor_id=p_vendor_id;
 delete from public.sales where vendor_id=p_vendor_id;
 delete from public.credit_customers where vendor_id=p_vendor_id;
 delete from public.purchases where vendor_id=p_vendor_id;
 delete from public.auctions where vendor_id=p_vendor_id;
 delete from public.products where vendor_id=p_vendor_id;
 delete from public.vendor_subscription_payments where vendor_id=p_vendor_id;
 delete from public.vendors where id=p_vendor_id;

 return v_user_id;
end $$;
revoke all on function public.marketplace_delete_vendor(uuid) from public,anon,authenticated;
grant execute on function public.marketplace_delete_vendor(uuid) to service_role;
