-- Trails: server-authoritative trail progress, stop XP, completion bonus + creator royalties,
-- and atomic trail creation. Idempotent.

-- Highest stop ever cleared by this scout on this trail (stop XP is paid once per stop).
alter table public.trail_runs
  add column if not exists best_step integer not null default 0;

-- Backfill: completed runs have cleared every stop; in-progress runs cleared unlocked_step - 1.
update public.trail_runs r
set best_step = greatest(
  r.best_step,
  case
    when r.completed then (select count(*) from public.trail_stops s where s.trail_id = r.trail_id)
    else greatest(0, r.unlocked_step - 1)
  end
)
where r.best_step = 0;

-- RPC: complete a trail run. Pays the completion bonus once per scout ever (replays do not
-- re-pay) and passive royalties to the trail author.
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
  v_total integer := 0;
  v_run public.trail_runs%rowtype;
begin
  if p_trail_id is null or p_scout_id is null then
    return 0;
  end if;

  select completion_bonus, creator_scout_id
  into v_bonus, v_creator_id
  from public.trails
  where id = p_trail_id;

  if not found then
    return 0;
  end if;

  select count(*) into v_total from public.trail_stops where trail_id = p_trail_id;

  select * into v_run
  from public.trail_runs
  where trail_id = p_trail_id and scout_id = p_scout_id
  for update;

  -- Must have actually reached the final stop.
  if not found or v_run.unlocked_step < greatest(1, v_total) then
    return 0;
  end if;

  if v_run.completed_at is not null then
    update public.trail_runs
    set completed = true,
        unlocked_step = v_total + 1,
        best_step = greatest(best_step, v_total),
        updated_at = now()
    where id = v_run.id;
    return 0;
  end if;

  update public.trail_runs
  set completed = true,
      completed_at = now(),
      unlocked_step = v_total + 1,
      best_step = greatest(best_step, v_total),
      updated_at = now()
  where id = v_run.id;

  update public.trails
  set completions_count = completions_count + 1
  where id = p_trail_id;

  perform public.award_scout_xp(p_scout_id, coalesce(v_bonus, 150), false, false);

  -- Trail Royalties: the author earns passive XP when someone else completes their trail.
  if v_creator_id is not null and v_creator_id <> p_scout_id then
    perform public.award_scout_xp(v_creator_id, 30, true, false);
  end if;

  return coalesce(v_bonus, 150);
end;
$$;

-- RPC: start / advance / replay a trail run.
--   p_step <= 1  -> (re)start at stop 1 (keeps best_step + completed_at so XP isn't re-farmed)
--   p_step >  1  -> advance exactly one stop (stale or skipping requests are clamped)
-- Returns jsonb { unlocked_step, best_step, completed, completed_at, stop_xp, completion_bonus, total_stops }
create or replace function public.advance_trail_run(
  p_trail_id uuid,
  p_scout_id uuid,
  p_step integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer := 0;
  v_run public.trail_runs%rowtype;
  v_current integer;
  v_next integer;
  v_stop_xp integer := 0;
  v_bonus integer := 0;
begin
  if p_trail_id is null or p_scout_id is null then
    raise exception 'trail and scout are required';
  end if;

  select count(*) into v_total from public.trail_stops where trail_id = p_trail_id;
  if v_total = 0 then
    raise exception 'trail has no stops';
  end if;

  insert into public.trail_runs (trail_id, scout_id, unlocked_step, completed, updated_at)
  values (p_trail_id, p_scout_id, 1, false, now())
  on conflict (trail_id, scout_id) do nothing;

  select * into v_run
  from public.trail_runs
  where trail_id = p_trail_id and scout_id = p_scout_id
  for update;

  v_current := least(greatest(v_run.unlocked_step, 1), v_total + 1);

  if p_step is null or p_step <= 1 then
    update public.trail_runs
    set unlocked_step = 1, completed = false, updated_at = now()
    where id = v_run.id
    returning * into v_run;
  elsif v_run.completed and v_current > v_total then
    -- already finished; nothing to do
    null;
  elsif p_step > v_current then
    v_next := least(v_current + 1, v_total + 1);

    if v_current > v_run.best_step then
      select s.xp_reward into v_stop_xp
      from (
        select xp_reward, row_number() over (order by stop_order) as rn
        from public.trail_stops
        where trail_id = p_trail_id
      ) s
      where s.rn = v_current;
      v_stop_xp := coalesce(v_stop_xp, 0);
      if v_stop_xp > 0 then
        perform public.award_scout_xp(p_scout_id, v_stop_xp, false, false);
      end if;
    end if;

    update public.trail_runs
    set unlocked_step = v_next,
        best_step = greatest(best_step, v_current),
        updated_at = now()
    where id = v_run.id
    returning * into v_run;

    if v_next > v_total then
      v_bonus := public.complete_trail_run(p_trail_id, p_scout_id);
      select * into v_run from public.trail_runs where id = v_run.id;
    end if;
  end if;

  return jsonb_build_object(
    'unlocked_step', v_run.unlocked_step,
    'best_step', v_run.best_step,
    'completed', v_run.completed,
    'completed_at', v_run.completed_at,
    'stop_xp', coalesce(v_stop_xp, 0),
    'completion_bonus', coalesce(v_bonus, 0),
    'total_stops', v_total
  );
end;
$$;

-- RPC: atomically create a trail and its 2-5 stops (single transaction => Realtime
-- subscribers receive the trail row followed by its stops).
-- p_stops: [{ gem_id, clue_title, clue_hint, crop_focus_x, crop_focus_y, lat, lng, photo_url }]
create or replace function public.create_trail_with_stops(
  p_creator_scout_id uuid,
  p_creator_handle text,
  p_title text,
  p_description text,
  p_city text,
  p_district text,
  p_difficulty text,
  p_stops jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_trail public.trails%rowtype;
  v_stop jsonb;
  v_idx integer := 0;
  v_stops jsonb;
begin
  if p_stops is null or jsonb_typeof(p_stops) <> 'array' then
    raise exception 'stops must be a json array';
  end if;
  v_count := jsonb_array_length(p_stops);
  if v_count < 2 or v_count > 5 then
    raise exception 'a trail needs 2 to 5 stops';
  end if;

  insert into public.trails (
    creator_scout_id, creator_handle, title, description, city, district, difficulty, completion_bonus
  )
  values (
    p_creator_scout_id,
    coalesce(nullif(trim(p_creator_handle), ''), '@scout'),
    trim(p_title),
    coalesce(trim(p_description), ''),
    coalesce(nullif(trim(p_city), ''), 'Lisbon'),
    coalesce(nullif(trim(p_district), ''), 'Downtown'),
    coalesce(nullif(p_difficulty, ''), 'wander'),
    90 + v_count * 40
  )
  returning * into v_trail;

  for v_stop in select value from jsonb_array_elements(p_stops)
  loop
    v_idx := v_idx + 1;
    if (v_stop ->> 'lat') is null or (v_stop ->> 'lng') is null then
      raise exception 'stop % is missing a location', v_idx;
    end if;
    insert into public.trail_stops (
      trail_id, gem_id, stop_order, clue_title, clue_hint,
      crop_focus_x, crop_focus_y, lat, lng, photo_url, xp_reward
    )
    values (
      v_trail.id,
      nullif(v_stop ->> 'gem_id', '')::uuid,
      v_idx,
      coalesce(nullif(trim(v_stop ->> 'clue_title'), ''), 'Stop ' || v_idx),
      coalesce(nullif(trim(v_stop ->> 'clue_hint'), ''), 'Follow the signal.'),
      least(100, greatest(0, coalesce((v_stop ->> 'crop_focus_x')::integer, 50))),
      least(100, greatest(0, coalesce((v_stop ->> 'crop_focus_y')::integer, 50))),
      (v_stop ->> 'lat')::double precision,
      (v_stop ->> 'lng')::double precision,
      nullif(v_stop ->> 'photo_url', ''),
      75 + (v_idx - 1) * 15
    );
  end loop;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.stop_order), '[]'::jsonb)
  into v_stops
  from public.trail_stops s
  where s.trail_id = v_trail.id;

  return to_jsonb(v_trail) || jsonb_build_object('stops', v_stops);
end;
$$;

grant execute on function
  public.complete_trail_run(uuid, uuid),
  public.advance_trail_run(uuid, uuid, integer),
  public.create_trail_with_stops(uuid, text, text, text, text, text, text, jsonb)
to anon, authenticated;

-- Make sure trail tables stream over Realtime (stops + trails were enrolled in 000004).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trail_stops'
    ) then
      alter publication supabase_realtime add table public.trail_stops;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trails'
    ) then
      alter publication supabase_realtime add table public.trails;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
