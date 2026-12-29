-- ChispaNica Web Push: suscripciones privadas y configuración VAPID
create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://'),
  keys jsonb not null check (jsonb_typeof(keys) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant all on public.push_subscriptions to service_role;

create table if not exists public.push_settings (
  id integer primary key check (id = 1),
  public_key text not null,
  private_key text not null,
  subject text not null default 'mailto:elprofemendieta@gmail.com',
  created_at timestamptz not null default now()
);
alter table public.push_settings enable row level security;
revoke all on public.push_settings from public, anon, authenticated;
grant all on public.push_settings to service_role;
