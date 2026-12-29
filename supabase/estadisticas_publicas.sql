-- ChispaNica · estadísticas públicas anónimas
-- Preparado para el proyecto de DESARROLLO. No ejecutar en producción sin autorización.
-- No almacena IP, nombres de cuenta, correos ni teléfonos.

create schema if not exists analytics_private;
revoke all on schema analytics_private from public, anon, authenticated;

create table if not exists analytics_private.events (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null,
  event_type text not null check (event_type in ('page_view', 'product_view')),
  page text not null check (char_length(page) between 1 and 60),
  source text not null default 'Directo' check (char_length(source) between 1 and 80),
  device text not null default 'Desconocido' check (device in ('Celular', 'Tableta', 'Computadora', 'Desconocido')),
  product_id uuid,
  product_name text check (product_name is null or char_length(product_name) <= 140),
  created_at timestamptz not null default now(),
  constraint analytics_product_event_fields check (
    (event_type = 'product_view' and product_name is not null)
    or (event_type = 'page_view' and product_name is null and product_id is null)
  )
);

create index if not exists analytics_events_created_at_idx on analytics_private.events (created_at desc);
create index if not exists analytics_events_visitor_created_idx on analytics_private.events (visitor_id, created_at desc);
create index if not exists analytics_events_type_created_idx on analytics_private.events (event_type, created_at desc);

revoke all on analytics_private.events from public, anon, authenticated;

create or replace function public.record_public_analytics_event(
  p_visitor_id uuid,
  p_event_type text,
  p_page text,
  p_source text default 'Directo',
  p_device text default 'Desconocido',
  p_product_id uuid default null,
  p_product_name text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, analytics_private
as $$
declare
  v_now timestamptz := now();
  v_page text := left(coalesce(nullif(trim(p_page), ''), 'Inicio'), 60);
  v_source text := left(coalesce(nullif(trim(p_source), ''), 'Directo'), 80);
  v_device text := case when p_device in ('Celular','Tableta','Computadora') then p_device else 'Desconocido' end;
  v_name text := nullif(left(trim(coalesce(p_product_name, '')), 140), '');
begin
  if p_visitor_id is null then return; end if;
  if p_event_type is null or p_event_type not in ('page_view','product_view') then return; end if;
  if p_event_type = 'product_view' and v_name is null then return; end if;
  if p_event_type = 'page_view' then
    v_name := null;
  end if;

  -- Límite sencillo para reducir spam: máximo 60 eventos por navegador y hora.
  if (select count(*) from analytics_private.events
      where visitor_id = p_visitor_id and created_at > v_now - interval '1 hour') >= 60 then
    return;
  end if;

  -- Evita duplicados por recargas rápidas o dobles toques.
  if exists (
    select 1 from analytics_private.events
    where visitor_id = p_visitor_id
      and event_type = p_event_type
      and page = v_page
      and coalesce(product_name, '') = coalesce(v_name, '')
      and created_at > v_now - interval '30 seconds'
  ) then
    return;
  end if;

  insert into analytics_private.events
    (visitor_id, event_type, page, source, device, product_id, product_name, created_at)
  values
    (p_visitor_id, p_event_type, v_page, v_source, v_device,
     case when p_event_type = 'product_view' then p_product_id else null end,
     v_name, v_now);
end;
$$;

revoke all on function public.record_public_analytics_event(uuid,text,text,text,text,uuid,text) from public;
grant execute on function public.record_public_analytics_event(uuid,text,text,text,text,uuid,text) to anon;
revoke execute on function public.record_public_analytics_event(uuid,text,text,text,text,uuid,text) from authenticated;

create or replace function public.get_public_analytics_summary()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, analytics_private
as $$
  with scoped as (
    select *,
      (created_at at time zone 'America/Managua')::date as local_day,
      date_trunc('month', created_at at time zone 'America/Managua') as local_month
    from analytics_private.events
  ),
  today_rows as (
    select * from scoped
    where local_day = (now() at time zone 'America/Managua')::date
  ),
  month_rows as (
    select * from scoped
    where local_month = date_trunc('month', now() at time zone 'America/Managua')
  ),
  pages as (
    select page as label, count(*)::int as total
    from month_rows where event_type = 'page_view'
    group by page order by total desc, label limit 8
  ),
  sources as (
    select source as label, count(*)::int as total
    from month_rows where event_type = 'page_view'
    group by source order by total desc, label limit 8
  ),
  devices as (
    select device as label, count(*)::int as total
    from month_rows where event_type = 'page_view'
    group by device order by total desc, label limit 5
  ),
  products as (
    select coalesce(product_name, 'Producto') as label, count(*)::int as total
    from month_rows where event_type = 'product_view'
    group by coalesce(product_name, 'Producto')
    order by total desc, label limit 10
  )
  select jsonb_build_object(
    'today_visits', (select count(*)::int from today_rows where event_type = 'page_view'),
    'today_unique', (select count(distinct visitor_id)::int from today_rows where event_type = 'page_view'),
    'month_visits', (select count(*)::int from month_rows where event_type = 'page_view'),
    'month_unique', (select count(distinct visitor_id)::int from month_rows where event_type = 'page_view'),
    'total_visits', (select count(*)::int from scoped where event_type = 'page_view'),
    'total_unique', (select count(distinct visitor_id)::int from scoped where event_type = 'page_view'),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('label',label,'total',total) order by total desc) from pages), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('label',label,'total',total) order by total desc) from sources), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('label',label,'total',total) order by total desc) from devices), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('label',label,'total',total) order by total desc) from products), '[]'::jsonb),
    'updated_at', now()
  );
$$;

revoke all on function public.get_public_analytics_summary() from public;
grant execute on function public.get_public_analytics_summary() to anon;
revoke execute on function public.get_public_analytics_summary() from authenticated;

comment on schema analytics_private is 'Almacenamiento privado para métricas anónimas de ChispaNica.';
comment on table analytics_private.events is 'Eventos anónimos de navegación y consulta de productos; sin IP ni datos de contacto.';
