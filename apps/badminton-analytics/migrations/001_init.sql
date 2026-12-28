create table if not exists players (
  id text primary key,
  owner text not null,
  name text not null,
  is_self boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists players_owner_self
  on players (owner)
  where is_self;

create index if not exists players_owner_idx on players (owner);

create table if not exists matches (
  id text primary key,
  owner text not null,
  played_at timestamptz not null,
  format text not null check (format in ('singles', 'doubles')),
  venue text not null default '',
  notes text not null default '',
  duration_minutes integer,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists matches_owner_played_idx on matches (owner, played_at desc);

create table if not exists match_players (
  match_id text not null references matches (id) on delete cascade,
  player_id text not null references players (id),
  side text not null check (side in ('home', 'away')),
  slot integer not null,
  primary key (match_id, player_id)
);

create table if not exists games (
  id text primary key,
  match_id text not null references matches (id) on delete cascade,
  game_number integer not null,
  home_score integer not null,
  away_score integer not null,
  unique (match_id, game_number)
);

create table if not exists rallies (
  id text primary key,
  match_id text not null references matches (id) on delete cascade,
  game_number integer not null,
  rally_number integer not null,
  winner_side text not null check (winner_side in ('home', 'away')),
  ending_shot text,
  ending_type text,
  unique (match_id, game_number, rally_number)
);

create index if not exists rallies_match_idx on rallies (match_id);
