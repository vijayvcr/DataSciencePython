-- PressedCloset schema. Run in the Supabase SQL editor. Safe to run more than once.
-- Row-level security is enabled on every table.

create extension if not exists "pgcrypto";

create table if not exists public.items (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '',
  category text not null default 'top',
  colors text[] not null default '{}',
  color_hex text[] not null default '{}',
  pattern_type text not null default 'solid',
  season text[] not null default '{}',
  brand text not null default '',
  size text not null default '',
  material text not null default '',
  fabric text not null default '',
  price numeric,
  purchase_date date,
  status text not null default 'clean',
  favorite boolean not null default false,
  notes text not null default '',
  formality int not null default 2,
  warmth int not null default 2,
  fit_type text not null default '',
  stretch text not null default '',
  length_cm numeric,
  occasion text[] not null default '{}',
  care_instructions text not null default '',
  iron_temp text not null default 'medium',
  original_image_url text not null default '',
  processed_image_url text,
  processing_status text not null default 'queued',
  processing_error text,
  keep_original boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.wear_logs (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  date date not null
);

create table if not exists public.iron_logs (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  date date not null
);

create table if not exists public.outfits (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  occasion text not null default 'casual',
  item_ids text[] not null default '{}',
  planned_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.outfit_suggestions (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null default '',
  item_ids text[] not null default '{}',
  score numeric not null default 0,
  reason text not null default '',
  occasion text not null default 'casual',
  weather_json jsonb,
  confidence numeric not null default 0,
  source text not null default 'rules',
  created_at timestamptz not null default now()
);

create table if not exists public.outfit_feedback (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  suggestion_id text not null references public.outfit_suggestions(id) on delete cascade,
  action text not null check (action in ('saved', 'worn', 'disliked')),
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.body_profiles (
  id text primary key,
  user_id uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  photo_urls text[] not null default '{}',
  height_cm numeric,
  build text not null default '',
  fit_pref text not null default '',
  avatar_type text not null default 'mannequin',
  consent_at timestamptz,
  adult_confirmed boolean not null default false,
  photos_consented boolean not null default false
);

create table if not exists public.tryon_results (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  outfit_id text,
  item_ids text[] not null default '{}',
  body_profile_id text,
  mode text not null default 'quick',
  result_url text,
  status text not null default 'queued',
  provider text not null default 'mock',
  cache_key text not null default '',
  layer_progress text[] not null default '{}',
  error text,
  reported boolean not null default false,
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

-- Bring projects that ran the first version of this file up to date.
alter table public.outfit_suggestions add column if not exists name text not null default '';
alter table public.outfit_suggestions add column if not exists confidence numeric not null default 0;
alter table public.outfit_suggestions add column if not exists source text not null default 'rules';
alter table public.outfit_feedback add column if not exists created_at timestamptz not null default now();
alter table public.tryon_results add column if not exists cache_key text not null default '';
alter table public.tryon_results add column if not exists layer_progress text[] not null default '{}';
alter table public.tryon_results add column if not exists error text;
alter table public.tryon_results add column if not exists reported boolean not null default false;
alter table public.tryon_results alter column mode set default 'quick';
alter table public.tryon_results alter column provider set default 'mock';
alter table public.tryon_results alter column status set default 'queued';
create unique index if not exists body_profiles_user_idx on public.body_profiles (user_id);

do $$
declare t text;
begin
  foreach t in array array['items','wear_logs','iron_logs','outfits','outfit_suggestions','outfit_feedback','body_profiles','tryon_results'] loop
    execute format('alter table public.%I alter column user_id set default auth.uid()', t);
  end loop;
  foreach t in array array['items','wear_logs','iron_logs','outfits','outfit_suggestions','outfit_feedback','tryon_results','usage_events'] loop
    execute format('create index if not exists %I on public.%I (user_id)', t || '_user_idx', t);
  end loop;
end $$;
create index if not exists usage_events_window_idx on public.usage_events (user_id, created_at);

-- Server-only try-on job state.
create table if not exists public.tryon_jobs (
  id text primary key references public.tryon_results(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  photo_path text not null,
  layers jsonb not null,
  next_layer int not null default 0,
  current_path text not null,
  usage_id text not null,
  locked boolean not null default false,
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
alter table public.tryon_jobs enable row level security;

do $$
declare t text;
begin
  foreach t in array array['items','wear_logs','iron_logs','outfits','outfit_suggestions','outfit_feedback','body_profiles','tryon_results','usage_events','tryon_jobs'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['items','wear_logs','iron_logs','outfits','outfit_suggestions','outfit_feedback','body_profiles'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant select, insert on public.tryon_results to authenticated;
grant update (reported) on public.tryon_results to authenticated;
grant select on public.usage_events to authenticated;

drop policy if exists items_owner on public.items;
drop policy if exists wear_owner on public.wear_logs;
drop policy if exists iron_owner on public.iron_logs;
drop policy if exists outfits_owner on public.outfits;
drop policy if exists suggestions_owner on public.outfit_suggestions;
drop policy if exists feedback_owner on public.outfit_feedback;
drop policy if exists body_owner on public.body_profiles;
drop policy if exists tryon_owner on public.tryon_results;
drop policy if exists usage_owner on public.usage_events;
drop policy if exists tryon_read on public.tryon_results;
drop policy if exists tryon_quick_insert on public.tryon_results;
drop policy if exists tryon_report on public.tryon_results;

create policy items_owner on public.items for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy wear_owner on public.wear_logs for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.items i where i.id = item_id and i.user_id = (select auth.uid())));
create policy iron_owner on public.iron_logs for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.items i where i.id = item_id and i.user_id = (select auth.uid())));
create policy outfits_owner on public.outfits for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy suggestions_owner on public.outfit_suggestions for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy feedback_owner on public.outfit_feedback for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.outfit_suggestions s where s.id = suggestion_id and s.user_id = (select auth.uid())));
create policy body_owner on public.body_profiles for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy tryon_read on public.tryon_results for select to authenticated using ((select auth.uid()) = user_id);
create policy tryon_quick_insert on public.tryon_results for insert to authenticated
  with check ((select auth.uid()) = user_id and mode = 'quick' and provider = 'mock');
create policy tryon_report on public.tryon_results for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy usage_owner on public.usage_events for select to authenticated using ((select auth.uid()) = user_id);

-- Atomically enforces per-user AI limits. Only edge functions can call it.
create or replace function public.reserve_ai_call(p_user uuid, p_kind text, p_provider text, p_hourly int, p_daily int)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id text := 'use-' || gen_random_uuid()::text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select count(*) from public.usage_events where user_id = p_user and kind = p_kind and created_at > now() - interval '1 hour') >= p_hourly then
    return null;
  end if;
  if (select count(*) from public.usage_events where user_id = p_user and created_at > now() - interval '1 day') >= p_daily then
    return null;
  end if;
  insert into public.usage_events (id, user_id, kind, provider) values (new_id, p_user, p_kind, p_provider);
  return new_id;
end $$;
revoke all on function public.reserve_ai_call(uuid, text, text, int, int) from public, anon, authenticated;
grant execute on function public.reserve_ai_call(uuid, text, text, int, int) to service_role;

-- Private buckets. Paths are <user id>/<folder>/<file>.
-- Clients may upload only into "uploads"; every other folder is written by edge functions.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('wardrobe', 'wardrobe', false, 10485760, array['image/jpeg','image/png','image/webp']),
  ('body', 'body', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists wardrobe_owner_read on storage.objects;
drop policy if exists wardrobe_owner_write on storage.objects;
drop policy if exists wardrobe_owner_update on storage.objects;
drop policy if exists wardrobe_owner_delete on storage.objects;

create policy wardrobe_owner_read on storage.objects for select to authenticated
  using (bucket_id in ('wardrobe', 'body') and (select auth.uid())::text = (storage.foldername(name))[1]);
create policy wardrobe_owner_write on storage.objects for insert to authenticated
  with check (bucket_id in ('wardrobe', 'body') and (select auth.uid())::text = (storage.foldername(name))[1] and (storage.foldername(name))[2] = 'uploads');
create policy wardrobe_owner_delete on storage.objects for delete to authenticated
  using (bucket_id in ('wardrobe', 'body') and (select auth.uid())::text = (storage.foldername(name))[1]);
