-- Optional ZIPPER Cloud Sync Schema with Row-Level Security (RLS)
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

alter table public.collections enable row level security;
alter table public.items enable row level security;
alter table public.sync_tombstones enable row level security;

create policy "Users manage own collections"
  on public.collections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own items"
  on public.items for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users manage own tombstones"
  on public.sync_tombstones for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
