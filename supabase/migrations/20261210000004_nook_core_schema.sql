-- Nook core game schema, triggers, RPCs, RLS policies, and Realtime publication

create table if not exists public.scouts (
  id uuid primary key default gen_random_uuid(),
  client_token text unique not null,
  handle text not null check (char_length(trim(handle)) between 2 and 24),
  avatar_emoji text not null default '🧭',
  accent_color text not null default '#FF5A36',
  city text not null default 'Lisbon',
  ghost_mode boolean not null default false,
  status_flare text,
  flare_expires_at timestamptz,
  xp_total integer not null default 0,
  xp_weekly integer not null default 0,
  detour_royalties integer not null default 0,
  crossed_paths_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scouts_city_weekly_idx
  on public.scouts (city, xp_weekly desc);

create table if not exists public.gems (
  id uuid primary key default gen_random_uuid(),
  scout_id uuid references public.scouts(id) on delete set null,
  scout_handle text not null,
  title text not null check (char_length(trim(title)) between 2 and 80),
  caption text not null default '',
  city text not null default 'Lisbon',
  district text not null default 'Alfama',
  category text not null check (
    category in (
      'alley',
      'espresso',
      'mural',
      'courtyard',
      'bookshop',
      'rooftop',
      'street-cat',
      'noodles',
      'quirky-spot'
    )
  ),
  lat double precision not null,
  lng double precision not null,
  photo_url text,
  rarity_tier text not null default 'hidden_gem' check (
    rarity_tier in ('uncharted', 'hidden_gem', 'local_pick', 'tourist_trap')
  ),
  status text not null default 'active' check (status in ('active', 'found_out')),
  base_points integer not null default 50,
  multiplier numeric(4,1) not null default 2.0,
  vibe_tags text[] not null default '{}',
  bonus_points integer not null default 0,
  total_xp integer not null default 100,
  snap_count integer not null default 1,
  detour_votes integer not null default 0,
  is_first_discovery boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists gems_city_created_idx
  on public.gems (city, created_at desc);

create table if not exists public.gem_snaps (
  id uuid primary key default gen_random_uuid(),
  gem_id uuid not null references public.gems(id) on delete cascade,
  scout_id uuid references public.scouts(id) on delete set null,
  scout_handle text not null,
  mode text not null default 'discovery' check (mode in ('discovery', 'angle_match', 'remix')),
  photo_url text,
  caption text not null default '',
  vibe_tags text[] not null default '{}',
  xp_awarded integer not null default 50,
  created_at timestamptz not null default now()
);

create index if not exists gem_snaps_gem_created_idx
  on public.gem_snaps (gem_id, created_at desc);

create table if not exists public.trails (
  id uuid primary key default gen_random_uuid(),
  creator_scout_id uuid references public.scouts(id) on delete set null,
  creator_handle text not null,
  title text not null check (char_length(trim(title)) between 2 and 80),
  description text not null default '',
  city text not null default 'Lisbon',
  district text not null default 'Alfama',
  difficulty text not null default 'wander' check (difficulty in ('quick', 'wander', 'deep_cut')),
  completion_bonus integer not null default 150,
  completions_count integer not null default 0,
  detour_votes integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists trails_city_created_idx
  on public.trails (city, created_at desc);

create table if not exists public.trail_stops (
  id uuid primary key default gen_random_uuid(),
  trail_id uuid not null references public.trails(id) on delete cascade,
  gem_id uuid references public.gems(id) on delete set null,
  stop_order integer not null,
  clue_title text not null,
  clue_hint text not null,
  crop_focus_x integer not null default 50,
  crop_focus_y integer not null default 50,
  lat double precision not null,
  lng double precision not null,
  photo_url text,
  xp_reward integer not null default 75,
  unique (trail_id, stop_order)
);

create table if not exists public.trail_runs (
  id uuid primary key default gen_random_uuid(),
  trail_id uuid not null references public.trails(id) on delete cascade,
  scout_id uuid not null references public.scouts(id) on delete cascade,
  unlocked_step integer not null default 1,
  completed boolean not null default false,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (trail_id, scout_id)
);

create table if not exists public.city_blitzes (
  id uuid primary key default gen_random_uuid(),
  city text not null,
  title text not null,
  subtitle text not null,
  bonus_multiplier numeric(4,1) not null default 2.0,
  target_category text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default (now() + interval '120 minutes'),
  active boolean not null default true
);

create table if not exists public.crossed_paths_events (
  id uuid primary key default gen_random_uuid(),
  city text not null,
  scout_a_id uuid references public.scouts(id) on delete cascade,
  scout_a_handle text not null,
  scout_b_id uuid references public.scouts(id) on delete cascade,
  scout_b_handle text not null,
  gem_id uuid references public.gems(id) on delete set null,
  bonus_xp integer not null default 50,
  emoji_wave text not null default '🙌',
  created_at timestamptz not null default now()
);

create index if not exists crossed_paths_city_created_idx
  on public.crossed_paths_events (city, created_at desc);

create table if not exists public.fog_cells (
  scout_id uuid not null references public.scouts(id) on delete cascade,
  city text not null,
  cell_key text not null,
  cleared_at timestamptz not null default now(),
  primary key (scout_id, city, cell_key)
);

-- Trigger: increment snap_count on re-snaps and graduate overcrowded gems to Found Out
create or replace function public.handle_gem_snap_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.mode <> 'discovery' then
    update public.gems
    set
      snap_count = snap_count + 1,
      status = case when snap_count + 1 >= 10 then 'found_out' else status end,
      rarity_tier = case when snap_count + 1 >= 10 then 'tourist_trap' else rarity_tier end,
      multiplier = case when snap_count + 1 >= 10 then 0.5 else multiplier end
    where id = new.gem_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_gem_snap_insert on public.gem_snaps;
create trigger trg_gem_snap_insert
  after insert on public.gem_snaps
  for each row
  execute function public.handle_gem_snap_insert();

-- RPC: award XP atomically to a scout
create or replace function public.award_scout_xp(
  p_scout_id uuid,
  p_xp integer,
  p_is_royalty boolean default false,
  p_is_crossed boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_scout_id is null or p_xp is null then
    return;
  end if;

  update public.scouts
  set
    xp_total = greatest(0, xp_total + p_xp),
    xp_weekly = greatest(0, xp_weekly + p_xp),
    detour_royalties = detour_royalties + case when p_is_royalty then greatest(0, p_xp) else 0 end,
    crossed_paths_count = crossed_paths_count + case when p_is_crossed then 1 else 0 end,
    updated_at = now()
  where id = p_scout_id;
end;
$$;

-- RPC: upvote "Worth the detour" and grant passive royalties to creator
create or replace function public.vote_worth_detour(
  p_gem_id uuid default null,
  p_trail_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator_id uuid;
  v_votes integer := 0;
begin
  if p_gem_id is not null then
    update public.gems
    set detour_votes = detour_votes + 1
    where id = p_gem_id
    returning scout_id, detour_votes into v_creator_id, v_votes;

    if v_creator_id is not null then
      perform public.award_scout_xp(v_creator_id, 15, true, false);
    end if;
  elsif p_trail_id is not null then
    update public.trails
    set detour_votes = detour_votes + 1
    where id = p_trail_id
    returning creator_scout_id, detour_votes into v_creator_id, v_votes;

    if v_creator_id is not null then
      perform public.award_scout_xp(v_creator_id, 25, true, false);
    end if;
  end if;

  return coalesce(v_votes, 0);
end;
$$;

-- RPC: complete a trail run, increment completions, and pay creator royalties
create or replace function public.complete_trail_run(
  p_trail_id uuid,
  p_scout_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bonus integer := 150;
  v_creator_id uuid;
  v_already_completed boolean := false;
begin
  select completed into v_already_completed
  from public.trail_runs
  where trail_id = p_trail_id and scout_id = p_scout_id;

  select completion_bonus, creator_scout_id
  into v_bonus, v_creator_id
  from public.trails
  where id = p_trail_id;

  if coalesce(v_already_completed, false) then
    return 0;
  end if;

  insert into public.trail_runs (trail_id, scout_id, unlocked_step, completed, completed_at, updated_at)
  values (p_trail_id, p_scout_id, 99, true, now(), now())
  on conflict (trail_id, scout_id) do update
  set completed = true,
      completed_at = coalesce(public.trail_runs.completed_at, now()),
      updated_at = now();

  update public.trails
  set completions_count = completions_count + 1
  where id = p_trail_id;

  perform public.award_scout_xp(p_scout_id, coalesce(v_bonus, 150), false, false);

  if v_creator_id is not null and v_creator_id <> p_scout_id then
    perform public.award_scout_xp(v_creator_id, 30, true, false);
  end if;

  return coalesce(v_bonus, 150);
end;
$$;

-- RPC: record crossed paths between two scouts
create or replace function public.record_crossed_paths(
  p_city text,
  p_scout_a_id uuid,
  p_scout_a_handle text,
  p_scout_b_id uuid,
  p_scout_b_handle text,
  p_gem_id uuid default null,
  p_emoji text default '🙌'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
begin
  insert into public.crossed_paths_events (
    city,
    scout_a_id,
    scout_a_handle,
    scout_b_id,
    scout_b_handle,
    gem_id,
    bonus_xp,
    emoji_wave
  )
  values (
    p_city,
    p_scout_a_id,
    p_scout_a_handle,
    p_scout_b_id,
    p_scout_b_handle,
    p_gem_id,
    50,
    coalesce(nullif(trim(p_emoji), ''), '🙌')
  )
  returning id into v_event_id;

  perform public.award_scout_xp(p_scout_a_id, 50, false, true);
  if p_scout_b_id is not null and p_scout_b_id <> p_scout_a_id then
    perform public.award_scout_xp(p_scout_b_id, 50, false, true);
  end if;

  return v_event_id;
end;
$$;

-- Row Level Security (Open gameplay for instant anonymous scouts)
alter table public.scouts enable row level security;
alter table public.gems enable row level security;
alter table public.gem_snaps enable row level security;
alter table public.trails enable row level security;
alter table public.trail_stops enable row level security;
alter table public.trail_runs enable row level security;
alter table public.city_blitzes enable row level security;
alter table public.crossed_paths_events enable row level security;
alter table public.fog_cells enable row level security;

drop policy if exists "Public read scouts" on public.scouts;
create policy "Public read scouts" on public.scouts for select using (true);
drop policy if exists "Public insert scouts" on public.scouts;
create policy "Public insert scouts" on public.scouts for insert with check (true);
drop policy if exists "Public update scouts" on public.scouts;
create policy "Public update scouts" on public.scouts for update using (true) with check (true);

drop policy if exists "Public read gems" on public.gems;
create policy "Public read gems" on public.gems for select using (true);
drop policy if exists "Public insert gems" on public.gems;
create policy "Public insert gems" on public.gems for insert with check (true);
drop policy if exists "Public update gems" on public.gems;
create policy "Public update gems" on public.gems for update using (true) with check (true);

drop policy if exists "Public read gem_snaps" on public.gem_snaps;
create policy "Public read gem_snaps" on public.gem_snaps for select using (true);
drop policy if exists "Public insert gem_snaps" on public.gem_snaps;
create policy "Public insert gem_snaps" on public.gem_snaps for insert with check (true);

drop policy if exists "Public read trails" on public.trails;
create policy "Public read trails" on public.trails for select using (true);
drop policy if exists "Public insert trails" on public.trails;
create policy "Public insert trails" on public.trails for insert with check (true);

drop policy if exists "Public read trail_stops" on public.trail_stops;
create policy "Public read trail_stops" on public.trail_stops for select using (true);
drop policy if exists "Public insert trail_stops" on public.trail_stops;
create policy "Public insert trail_stops" on public.trail_stops for insert with check (true);

drop policy if exists "Public read trail_runs" on public.trail_runs;
create policy "Public read trail_runs" on public.trail_runs for select using (true);
drop policy if exists "Public insert trail_runs" on public.trail_runs;
create policy "Public insert trail_runs" on public.trail_runs for insert with check (true);
drop policy if exists "Public update trail_runs" on public.trail_runs;
create policy "Public update trail_runs" on public.trail_runs for update using (true) with check (true);

drop policy if exists "Public read city_blitzes" on public.city_blitzes;
create policy "Public read city_blitzes" on public.city_blitzes for select using (true);

drop policy if exists "Public read crossed_paths_events" on public.crossed_paths_events;
create policy "Public read crossed_paths_events" on public.crossed_paths_events for select using (true);
drop policy if exists "Public insert crossed_paths_events" on public.crossed_paths_events;
create policy "Public insert crossed_paths_events" on public.crossed_paths_events for insert with check (true);

drop policy if exists "Public read fog_cells" on public.fog_cells;
create policy "Public read fog_cells" on public.fog_cells for select using (true);
drop policy if exists "Public insert fog_cells" on public.fog_cells;
create policy "Public insert fog_cells" on public.fog_cells for insert with check (true);

-- Full replica identity & Realtime publication enrollment
alter table public.scouts replica identity full;
alter table public.gems replica identity full;
alter table public.gem_snaps replica identity full;
alter table public.trails replica identity full;
alter table public.trail_stops replica identity full;
alter table public.city_blitzes replica identity full;
alter table public.crossed_paths_events replica identity full;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array[
      'scouts',
      'gems',
      'gem_snaps',
      'trails',
      'trail_stops',
      'city_blitzes',
      'crossed_paths_events'
    ]
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end
$$;

-- Explicit API role grants for anon and authenticated (RLS policies enforce row rules)
grant usage on schema public to anon, authenticated;
grant select, insert, update on table
  public.scouts,
  public.gems,
  public.gem_snaps,
  public.trails,
  public.trail_stops,
  public.trail_runs,
  public.city_blitzes,
  public.crossed_paths_events,
  public.fog_cells
to anon, authenticated;

grant execute on function
  public.award_scout_xp(uuid, integer, boolean, boolean),
  public.vote_worth_detour(uuid, uuid),
  public.complete_trail_run(uuid, uuid),
  public.record_crossed_paths(text, uuid, text, uuid, text, uuid, text)
to anon, authenticated;