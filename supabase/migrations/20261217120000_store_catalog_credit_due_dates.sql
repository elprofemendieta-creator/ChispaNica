-- Vincula subastas con productos del catálogo y permite programar vencimientos de crédito.
alter table public.auctions
  add column if not exists product_id uuid references public.products(id) on delete set null;

create index if not exists auctions_product_id_idx
  on public.auctions(product_id);

alter table public.sales
  add column if not exists due_date date;
