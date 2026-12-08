-- Optional ZIPPER Cloud Sync Schema with Row-Level Security (RLS) & Private Storage
-- Apply inside Supabase SQL Editor when enabling VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY.

create table if not exists public.collections (
  id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  icon text not null default 'collections',
  colour text not null default '#FFFFFF',
  "order" integer not null default 0,
  is_private boolean not null default false,
  created_at timestamptz not null,
  last_used_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.items (
  id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  url text,
  normalized_url text,
  title text not null,
  nickname text not null default '',
  note text not null default '',
  tags text[] not null default '{}',
  platform text not null,
  platform_overridden boolean not null default false,
  content_type text not null,
  domain text not null,
  favicon_url text,
  thumbnail_url text,
  channel_or_author text,
  description text,
  reading_time_minutes integer,
  collection_id uuid,
  shared_text text,
  shared_files jsonb not null default '[]'::jsonb,
  saved_at timestamptz not null,
  updated_at timestamptz not null,
  is_favourite boolean not null default false,
  is_archived boolean not null default false,
  deleted_at timestamptz,
  metadata_status text not null default 'ok',
  source text not null default 'share',
  is_hidden boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.sync_tombstones (
  id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  table_name text not null check (table_name in ('items', 'collections')),
  deleted_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, table_name, id)
);

create index if not exists idx_collections_user_updated on public.collections (user_id, updated_at desc);
create index if not exists idx_items_user_updated on public.items (user_id, updated_at desc);

alter table public.collections enable row level security;
alter table public.items enable row level security;
alter table public.sync_tombstones enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.collections to authenticated;
grant select, insert, update, delete on table public.items to authenticated;
grant select, insert, update, delete on table public.sync_tombstones to authenticated;

drop policy if exists "Users manage own collections" on public.collections;
create policy "Users manage own collections"
  on public.collections
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own items" on public.items;
create policy "Users manage own items"
  on public.items
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own tombstones" on public.sync_tombstones;
create policy "Users manage own tombstones"
  on public.sync_tombstones
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'zipper-files',
  'zipper-files',
  false,
  26214400,
  array['image/*', 'video/*', 'text/plain', 'application/pdf']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Zipper files select own" on storage.objects;
create policy "Zipper files select own"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'zipper-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Zipper files insert own" on storage.objects;
create policy "Zipper files insert own"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'zipper-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Zipper files update own" on storage.objects;
create policy "Zipper files update own"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'zipper-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'zipper-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

drop policy if exists "Zipper files delete own" on storage.objects;
create policy "Zipper files delete own"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'zipper-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Single-row NULL heartbeat table updated daily by Vercel Cron (/api/keepalive)
create table if not exists public.keepalive (
  id integer primary key check (id = 1),
  payload text check (payload is null),
  pinged_at timestamptz not null default now()
);

alter table public.keepalive enable row level security;

grant select, insert, update on table public.keepalive to anon, authenticated;

drop policy if exists "Keepalive single null row select" on public.keepalive;
create policy "Keepalive single null row select"
  on public.keepalive
  for select
  to anon, authenticated
  using (id = 1 and payload is null);

drop policy if exists "Keepalive single null row insert" on public.keepalive;
create policy "Keepalive single null row insert"
  on public.keepalive
  for insert
  to anon, authenticated
  with check (id = 1 and payload is null);

drop policy if exists "Keepalive single null row update" on public.keepalive;
create policy "Keepalive single null row update"
  on public.keepalive
  for update
  to anon, authenticated
  using (id = 1 and payload is null)
  with check (id = 1 and payload is null);
