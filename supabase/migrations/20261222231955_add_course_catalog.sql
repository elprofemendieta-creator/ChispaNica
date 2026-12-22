-- Chispa Nica: catálogo independiente de cursos.
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null default 'General',
  short_description text not null default '',
  description text not null default '',
  audience text not null default '',
  outcomes text not null default '',
  modality text not null default 'En línea',
  price numeric(12,2) not null default 0 check (price >= 0),
  image_url text,
  video_url text,
  enrollment_url text,
  status text not null default 'draft' check (status in ('draft','published','hidden')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists courses_public_order_idx
  on public.courses (sort_order asc, created_at desc)
  where status = 'published';
alter table public.courses enable row level security;
grant select on public.courses to anon, authenticated;
grant insert, update, delete on public.courses to authenticated;
drop policy if exists courses_public_read_published on public.courses;
drop policy if exists courses_admin_read_all on public.courses;
drop policy if exists courses_admin_insert on public.courses;
drop policy if exists courses_admin_update on public.courses;
drop policy if exists courses_admin_delete on public.courses;
create policy courses_public_read_published on public.courses
  for select to anon, authenticated using (status = 'published');
create policy courses_admin_read_all on public.courses
  for select to authenticated using (public.is_admin());
create policy courses_admin_insert on public.courses
  for insert to authenticated with check (public.is_admin());
create policy courses_admin_update on public.courses
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy courses_admin_delete on public.courses
  for delete to authenticated using (public.is_admin());
