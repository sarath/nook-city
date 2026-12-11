-- Cross-area integration fixes. Idempotent: safe to re-run.
--
-- 1. vote_worth_detour() now knows the voter: one vote per scout per gem/trail,
--    no self-votes (no royalties for upvoting your own gem or trail).
--    Gem path = vote_gem_detour() semantics from 000009; trail path gets its
--    own ledger (trail_detour_votes).
-- 2. Re-assert the gem_snaps AFTER INSERT triggers so both the graduation
--    trigger (000009) and the crossed-paths trigger (000006) stay bound.

-- ---------------------------------------------------------------------------
-- Trail detour votes ledger (one row per scout per trail)
-- ---------------------------------------------------------------------------
create table if not exists public.trail_detour_votes (
  trail_id uuid not null references public.trails(id) on delete cascade,
  scout_id uuid not null references public.scouts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trail_id, scout_id)
);

create index if not exists trail_detour_votes_scout_idx
  on public.trail_detour_votes (scout_id);

alter table public.trail_detour_votes enable row level security;

drop policy if exists "Public read trail_detour_votes" on public.trail_detour_votes;
create policy "Public read trail_detour_votes"
  on public.trail_detour_votes for select using (true);
-- No insert/update/delete policies: votes are written only by vote_worth_detour().

grant select on table public.trail_detour_votes to anon, authenticated;

-- trails has no UPDATE policy, so clients cannot bump trails.detour_votes directly.

-- ---------------------------------------------------------------------------
-- RPC: vote "Worth the detour" on a gem or a trail.
-- Returns jsonb { ok, votes, reason?, royalty_xp? } where reason is one of
-- invalid | not_found | unknown_scout | own_gem | own_trail | already_voted.
-- The old 2-arg integer version is dropped (return type changes, and keeping
-- it would make PostgREST overload resolution ambiguous).
-- ---------------------------------------------------------------------------
drop function if exists public.vote_worth_detour(uuid, uuid);

create or replace function public.vote_worth_detour(
  p_gem_id uuid default null,
  p_trail_id uuid default null,
  p_scout_id uuid default null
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
  v_royalty integer := 25;
begin
  if p_gem_id is not null then
    if p_scout_id is null then
      -- Anonymous gem votes never count (legacy callers): report the tally only.
      select detour_votes into v_votes from public.gems where id = p_gem_id;
      return jsonb_build_object('ok', false, 'reason', 'invalid', 'votes', v_votes);
    end if;
    -- One vote per scout, no self-votes, 15 XP royalty (000009).
    return public.vote_gem_detour(p_gem_id, p_scout_id);
  end if;

  if p_trail_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'votes', null);
  end if;

  select creator_scout_id, detour_votes into v_creator, v_votes
  from public.trails
  where id = p_trail_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'votes', null);
  end if;

  if p_scout_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid', 'votes', v_votes);
  end if;

  if not exists (select 1 from public.scouts where id = p_scout_id) then
    return jsonb_build_object('ok', false, 'reason', 'unknown_scout', 'votes', v_votes);
  end if;

  if v_creator is not null and v_creator = p_scout_id then
    return jsonb_build_object('ok', false, 'reason', 'own_trail', 'votes', v_votes);
  end if;

  insert into public.trail_detour_votes (trail_id, scout_id)
  values (p_trail_id, p_scout_id)
  on conflict (trail_id, scout_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    return jsonb_build_object('ok', false, 'reason', 'already_voted', 'votes', v_votes);
  end if;

  update public.trails
  set detour_votes = detour_votes + 1
  where id = p_trail_id
  returning detour_votes into v_votes;

  if v_creator is not null then
    perform public.award_scout_xp(v_creator, v_royalty, true, false);
  else
    v_royalty := 0;
  end if;

  return jsonb_build_object('ok', true, 'votes', v_votes, 'royalty_xp', v_royalty);
end;
$$;

grant execute on function
  public.vote_worth_detour(uuid, uuid, uuid),
  public.vote_gem_detour(uuid, uuid)
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- gem_snaps triggers: handle_gem_snap_insert() is last defined in 000009
-- (rolling-week graduation + snap_count) and handle_gem_snap_crossed_paths()
-- in 000006. They are separate triggers on the same table; make sure both are
-- bound (re-running an older migration must not leave one missing).
-- ---------------------------------------------------------------------------
drop trigger if exists trg_gem_snap_insert on public.gem_snaps;
create trigger trg_gem_snap_insert
  after insert on public.gem_snaps
  for each row
  execute function public.handle_gem_snap_insert();

drop trigger if exists trg_gem_snap_crossed_paths on public.gem_snaps;
create trigger trg_gem_snap_crossed_paths
  after insert on public.gem_snaps
  for each row
  execute function public.handle_gem_snap_crossed_paths();

notify pgrst, 'reload schema';
