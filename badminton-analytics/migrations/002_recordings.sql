create table if not exists recordings (
  id text primary key,
  owner text not null,
  played_at timestamptz not null,
  format text not null check (format in ('singles', 'doubles')),
  setup jsonb not null,
  points jsonb not null,
  analysis jsonb not null,
  duration_seconds real not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists recordings_owner_played_idx on recordings (owner, played_at desc);
