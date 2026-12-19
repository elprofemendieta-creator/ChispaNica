-- Índices para acelerar consultas y acciones de integridad referencial.
-- Los índices vendor_* de la migración base se mantienen para aislar tiendas.

create index if not exists auctions_winner_user_id_idx
  on public.auctions(winner_user_id);
create index if not exists bids_user_id_idx
  on public.bids(user_id);
create index if not exists coin_transactions_user_id_idx
  on public.coin_transactions(user_id);
create index if not exists credit_payments_created_by_idx
  on public.credit_payments(created_by);
create index if not exists credit_payments_sale_id_idx
  on public.credit_payments(sale_id);
create index if not exists credit_payments_vendor_id_idx
  on public.credit_payments(vendor_id);
create index if not exists inventory_movements_created_by_idx
  on public.inventory_movements(created_by);
create index if not exists purchase_items_product_id_idx
  on public.purchase_items(product_id);
create index if not exists purchase_items_purchase_id_idx
  on public.purchase_items(purchase_id);
create index if not exists purchases_created_by_idx
  on public.purchases(created_by);
create index if not exists sale_items_product_id_idx
  on public.sale_items(product_id);
create index if not exists sale_items_sale_id_idx
  on public.sale_items(sale_id);
create index if not exists sales_created_by_idx
  on public.sales(created_by);
create index if not exists sales_customer_id_idx
  on public.sales(customer_id);
create index if not exists vendor_subscription_payments_created_by_idx
  on public.vendor_subscription_payments(created_by);

-- Se conserva el índice UNIQUE existente de wallets.user_id: protege que
-- cada usuario tenga una sola billetera, incluso si fue creado como índice
-- independiente y no como constraint.
