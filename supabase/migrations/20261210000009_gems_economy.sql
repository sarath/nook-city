-- Gems & economy: one "Worth the detour" vote per scout per gem, royalty XP to
-- the discoverer, and rolling-week Gem Graduation ("Found Out").
-- Keep nook_graduation_threshold() in sync with GEM_GRADUATION_WEEKLY_THRESHOLD
-- in src/lib/gems.ts. Idempotent.

-- Threshold: snaps in the last 7 days that graduate a gem to Found Out.
-- (Design target is ~30/week; 10 keeps it reachable in a live demo.)
create or replace function public.nook_graduation_threshold()
returns integer
language sql
immutable
as $$ select 10 $$;

-- ---------------------------------------------------------------------------
-- Detour votes ledger (one row per scout per gem)
-- ---------------------------------------------------------------------------
create table if not exists public.gem_detour_votes (
  gem_id uuid not null references public.gems(id) on delete cascade,
  scout_id uuid not null references public.scouts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (gem_id, scout_id)
);

create index if not exists gem_detour_votes_scout_idx
  on public.gem_detour_votes (scout_id);

alter table public.gem_detour_votes enable row level security;

drop policy if exists "Public read gem_detour_votes" on public.gem_detour_votes;
create policy "Public read gem_detour_votes"
  on public.gem_detour_votes for select using (true);
-- No insert/update/delete policies: votes are written only by vote_gem_detour().

grant select on table public.gem_detour_votes to anon, authenticated;

alter table public.gem_detour_votes replica identity full;

-- Fast rolling-window counts for graduation
create index if not exists gem_snaps_created_idx
  on public.gem_snaps (created_at desc);

-- ---------------------------------------------------------------------------
-- Guard: gems.detour_votes can only change through vote_gem_detour()
-- (table-level RLS stays open for gameplay, so enforce it with a trigger).
-- ---------------------------------------------------------------------------
create or replace function public.guard_gem_detour_votes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.detour_votes is distinct from old.detour_votes
     and coalesce(current_setting('nook.allow_detour_vote', true), 'off') <> 'on' then
    new.detour_votes := old.detour_votes;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_gem_detour_votes on public.gems;
create trigger trg_guard_gem_detour_votes
  before update on public.gems
  for each row
  execute function public.guard_gem_detour_votes();

-- ---------------------------------------------------------------------------
-- RPC: vote "Worth the detour" on a gem (one per scout, no self-votes)
-- Returns { ok, votes, reason?, royalty_xp? }
-- ---------------------------------------------------------------------------
create or replace function public.vote_gem_detour(
  p_gem_id uuid,
  p_scout_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_creator uuid;
  v_votes integer;
  v_inserted integer := 0;
  v_royalty integer := 15;
begin
  if p_gem_id is null or p_scout_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'votes', null);
  end if;

  select scout_id, detour_votes into v_creator, v_votes
  from public.gems
  where id = p_gem_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'votes', null);
  end if;

  if not exists (select 1 from public.scouts where id = p_scout_id) then
    return jsonb_build_object('ok', false, 'reason', 'unknown_scout', 'votes', v_votes);
  end if;

  if v_creator is not null and v_creator = p_scout_id then
    return jsonb_build_object('ok', false, 'reason', 'own_gem', 'votes', v_votes);
  end if;

  insert into public.gem_detour_votes (gem_id, scout_id)
  values (p_gem_id, p_scout_id)
  on conflict (gem_id, scout_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    return jsonb_build_object('ok', false, 'reason', 'already_voted', 'votes', v_votes);
  end if;

  perform set_config('nook.allow_detour_vote', 'on', true);
  update public.gems
  set detour_votes = detour_votes + 1
  where id = p_gem_id
  returning detour_votes into v_votes;
  perform set_config('nook.allow_detour_vote', 'off', true);

  if v_creator is not null then
    perform public.award_scout_xp(v_creator, v_royalty, true, false);
  else
    v_royalty := 0;
  end if;

  return jsonb_build_object('ok', true, 'votes', v_votes, 'royalty_xp', v_royalty);
end;
$$;

-- Legacy RPC: keep the trail path; the gem path no longer counts or pays
-- (it allowed unlimited votes). Clients use vote_gem_detour() for gems.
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
    select detour_votes into v_votes from public.gems where id = p_gem_id;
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

-- ---------------------------------------------------------------------------
-- Gem Graduation: re-snaps bump snap_count; when snaps in the last 7 days hit
-- the threshold the gem becomes Found Out and its point value drops.
-- The gem UPDATE is pushed to every client via Realtime (gems is published).
-- ---------------------------------------------------------------------------
create or replace function public.handle_gem_snap_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_weekly integer := 0;
  v_graduate boolean := false;
begin
  if coalesce(current_setting('nook.skip_snap_trigger', true), 'off') = 'on' then
    return new;
  end if;

  select count(*) into v_weekly
  from public.gem_snaps
  where gem_id = new.gem_id
    and created_at >= now() - interval '7 days';

  v_graduate := v_weekly >= public.nook_graduation_threshold();

  update public.gems
  set
    snap_count = snap_count + case when new.mode <> 'discovery' then 1 else 0 end,
    photo_url = coalesce(photo_url, new.photo_url),
    status = case when v_graduate then 'found_out' else status end,
    rarity_tier = case when v_graduate then 'tourist_trap' else rarity_tier end,
    multiplier = case when v_graduate then least(multiplier, 0.5) else multiplier end,
    base_points = case when v_graduate then least(base_points, 10) else base_points end
  where id = new.gem_id;

  return new;
end;
$$;

drop trigger if exists trg_gem_snap_insert on public.gem_snaps;
create trigger trg_gem_snap_insert
  after insert on public.gem_snaps
  for each row
  execute function public.handle_gem_snap_insert();

-- ---------------------------------------------------------------------------
-- Backfill snap history for seeded gems so the crowd meter / recent snappers
-- match snap_count (only fills missing rows; safe to re-run).
-- ---------------------------------------------------------------------------
do $$
declare
  g record;
  v_existing integer;
  v_scouts uuid[];
  v_handles text[];
  v_pick integer;
  i integer;
begin
  perform set_config('nook.skip_snap_trigger', 'on', true);

  select array_agg(id order by created_at), array_agg(handle order by created_at)
  into v_scouts, v_handles
  from public.scouts
  where client_token like 'seed-%';

  for g in select id, scout_id, scout_handle, snap_count, photo_url, caption, vibe_tags, total_xp, created_at
           from public.gems loop
    select count(*) into v_existing from public.gem_snaps where gem_id = g.id;

    if v_existing = 0 then
      insert into public.gem_snaps (gem_id, scout_id, scout_handle, mode, photo_url, caption, vibe_tags, xp_awarded, created_at)
      values (g.id, g.scout_id, g.scout_handle, 'discovery', g.photo_url, g.caption, g.vibe_tags, g.total_xp, g.created_at);
      v_existing := 1;
    end if;

    if v_scouts is not null and array_length(v_scouts, 1) > 0 then
      i := v_existing;
      while i < g.snap_count loop
        v_pick := (i % array_length(v_scouts, 1)) + 1;
        if v_scouts[v_pick] = g.scout_id and array_length(v_scouts, 1) > 1 then
          v_pick := (v_pick % array_length(v_scouts, 1)) + 1;
        end if;
        insert into public.gem_snaps (gem_id, scout_id, scout_handle, mode, caption, xp_awarded, created_at)
        values (
          g.id,
          v_scouts[v_pick],
          v_handles[v_pick],
          case when i % 3 = 0 then 'remix' else 'angle_match' end,
          '',
          0,
          greatest(g.created_at, now() - make_interval(hours => (i * 7) % 150 + 1))
        );
        i := i + 1;
      end loop;
    end if;
  end loop;

  perform set_config('nook.skip_snap_trigger', 'off', true);
end
$$;

-- Realtime: votes ledger (optional live sync of "you voted" across tabs)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'gem_detour_votes'
     ) then
    execute 'alter publication supabase_realtime add table public.gem_detour_votes';
  end if;
end
$$;

grant execute on function
  public.nook_graduation_threshold(),
  public.vote_gem_detour(uuid, uuid),
  public.vote_worth_detour(uuid, uuid)
to anon, authenticated;
