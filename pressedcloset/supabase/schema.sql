-- PressedCloset schema. Run in the Supabase SQL editor.
-- Row-level security is enabled on every table.

create extension if not exists "pgcrypto";

create table if not exists public.items (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null,
  colors text[] not null default '{}',
  color_hex text[] not null default '{}',
  pattern_type text,
  season text[] not null default '{}',
  brand text,
  size text,
  material text,
  fabric text,
  price numeric,
  purchase_date date,
  status text not null default 'clean',
  favorite boolean not null default false,
  notes text,
  formality int,
  warmth int,
  fit_type text,
  stretch text,
  length_cm numeric,
  occasion text[] not null default '{}',
  care_instructions text,
  iron_temp text,
  original_image_url text,
  processed_image_url text,
  processing_status text not null default 'queued',
  processing_error text,
  keep_original boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.wear_logs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  date date not null
);

create table if not exists public.iron_logs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  date date not null
);

create table if not exists public.outfits (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  occasion text,
  item_ids text[] not null default '{}',
  planned_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.outfit_suggestions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_ids text[] not null default '{}',
  score numeric,
  reason text,
  occasion text,
  weather_json jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.outfit_feedback (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  suggestion_id text not null references public.outfit_suggestions(id) on delete cascade,
  action text not null check (action in ('saved', 'worn', 'disliked')),
  reason text
);

create table if not exists public.body_profiles (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  photo_urls text[] not null default '{}',
  height_cm numeric,
  build text,
  fit_pref text,
  avatar_type text,
  consent_at timestamptz,
  adult_confirmed boolean not null default false,
  photos_consented boolean not null default false
);

create table if not exists public.tryon_results (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  outfit_id text,
  item_ids text[] not null default '{}',
  body_profile_id text,
  mode text,
  result_url text,
  status text,
  provider text,
  cache_key text,
  created_at timestamptz not null default now()
);

create table if not exists public.usage_events (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  provider text not null,
  estimated_cost_usd numeric not null default 0,
  created_at timestamptz not null default now()
);

alter table public.items enable row level security;
alter table public.wear_logs enable row level security;
alter table public.iron_logs enable row level security;
alter table public.outfits enable row level security;
alter table public.outfit_suggestions enable row level security;
alter table public.outfit_feedback enable row level security;
alter table public.body_profiles enable row level security;
alter table public.tryon_results enable row level security;
alter table public.usage_events enable row level security;

create policy items_owner on public.items for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy wear_owner on public.wear_logs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy iron_owner on public.iron_logs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy outfits_owner on public.outfits for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy suggestions_owner on public.outfit_suggestions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy feedback_owner on public.outfit_feedback for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy body_owner on public.body_profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy tryon_owner on public.tryon_results for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy usage_owner on public.usage_events for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('wardrobe', 'wardrobe', false), ('body', 'body', false)
on conflict (id) do nothing;

create policy wardrobe_owner_read on storage.objects for select
  using (bucket_id in ('wardrobe', 'body') and auth.uid()::text = (storage.foldername(name))[1]);
create policy wardrobe_owner_write on storage.objects for insert
  with check (bucket_id in ('wardrobe', 'body') and auth.uid()::text = (storage.foldername(name))[1]);
create policy wardrobe_owner_update on storage.objects for update
  using (bucket_id in ('wardrobe', 'body') and auth.uid()::text = (storage.foldername(name))[1]);
create policy wardrobe_owner_delete on storage.objects for delete
  using (bucket_id in ('wardrobe', 'body') and auth.uid()::text = (storage.foldername(name))[1]);
