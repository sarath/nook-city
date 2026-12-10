-- Leaderboards & passport: Monday weekly XP reset, unique handles, handle RPC.
-- Idempotent: safe to re-run.

-- Monday 00:00 UTC of the current week (Postgres weeks start on Monday)
create or replace function public.nook_week_start()
returns date
language sql
stable
as $$
  select (date_trunc('week', now() at time zone 'utc'))::date;
$$;

-- Bucket marker for xp_weekly: which week the weekly XP belongs to
alter table public.scouts
  add column if not exists xp_week_start date not null default public.nook_week_start();

-- award_scout_xp: lazily roll xp_weekly over when the stored bucket is from a past week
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
declare
  v_week date := public.nook_week_start();
begin
  if p_scout_id is null or p_xp is null then
    return;
  end if;

  update public.scouts
  set
    xp_total = greatest(0, xp_total + p_xp),
    xp_weekly = case
      when xp_week_start < v_week then greatest(0, p_xp)
      else greatest(0, xp_weekly + p_xp)
    end,
    xp_week_start = v_week,
    detour_royalties = detour_royalties + case when p_is_royalty then greatest(0, p_xp) else 0 end,
    crossed_paths_count = crossed_paths_count + case when p_is_crossed then 1 else 0 end,
    updated_at = now()
  where id = p_scout_id;
end;
$$;

-- Zero out every stale weekly bucket (called by clients on load; emits Realtime UPDATEs)
create or replace function public.reset_stale_weekly_xp()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_week date := public.nook_week_start();
  v_count integer := 0;
begin
  update public.scouts
  set xp_weekly = 0,
      xp_week_start = v_week
  where xp_week_start < v_week;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Read-side view with the weekly XP that is valid right now
create or replace view public.weekly_explorers
with (security_invoker = true)
as
select
  s.id,
  s.handle,
  s.avatar_emoji,
  s.accent_color,
  s.city,
  s.xp_total,
  case when s.xp_week_start < public.nook_week_start() then 0 else s.xp_weekly end as xp_weekly,
  s.xp_week_start,
  s.updated_at
from public.scouts s;

-- Unique handles (case-insensitive). De-duplicate existing collisions first.
with ranked as (
  select id, handle,
         row_number() over (partition by lower(handle) order by created_at, id) as rn
  from public.scouts
)
update public.scouts s
set handle = left(r.handle, 19) || '_' || left(replace(s.id::text, '-', ''), 4)
from ranked r
where s.id = r.id and r.rn > 1;

create unique index if not exists scouts_handle_lower_key
  on public.scouts (lower(handle));

-- Claim a handle atomically; returns 'ok', 'taken', or 'invalid'
create or replace function public.claim_scout_handle(
  p_scout_id uuid,
  p_handle text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_handle text := trim(coalesce(p_handle, ''));
begin
  if char_length(v_handle) < 2 or char_length(v_handle) > 24 then
    return 'invalid';
  end if;
  if exists (
    select 1 from public.scouts
    where lower(handle) = lower(v_handle) and id <> p_scout_id
  ) then
    return 'taken';
  end if;
  begin
    update public.scouts
    set handle = v_handle, updated_at = now()
    where id = p_scout_id;
  exception when unique_violation then
    return 'taken';
  end;
  return 'ok';
end;
$$;

-- Leaderboards read gem_snaps by scout and by time
create index if not exists gem_snaps_scout_created_idx
  on public.gem_snaps (scout_id, created_at desc);
create index if not exists gem_snaps_created_idx
  on public.gem_snaps (created_at desc);

grant select on public.weekly_explorers to anon, authenticated;
grant execute on function
  public.nook_week_start(),
  public.reset_stale_weekly_xp(),
  public.claim_scout_handle(uuid, text),
  public.award_scout_xp(uuid, integer, boolean, boolean)
to anon, authenticated;
