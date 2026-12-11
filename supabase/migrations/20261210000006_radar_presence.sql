-- Radar & presence: Crossed Paths dedupe, gem co-snap Crossed Paths,
-- rotating Live City Blitzes, and idempotent fog_cells upserts.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- Crossed Paths: one bonus per pair per 15 minutes (both clients may detect the
-- same crossing; only the first call inserts + awards XP, later calls return
-- the existing event id without awarding again).
-- ---------------------------------------------------------------------------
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
  v_existing uuid;
begin
  if p_scout_a_id is null then
    return null;
  end if;

  if p_scout_b_id is not null then
    if p_scout_b_id = p_scout_a_id then
      return null;
    end if;

    -- Serialize concurrent calls for the same pair.
    perform pg_advisory_xact_lock(
      hashtext(
        'nook_crossed:' || least(p_scout_a_id, p_scout_b_id)::text || ':' ||
        greatest(p_scout_a_id, p_scout_b_id)::text
      )
    );

    select e.id into v_existing
    from public.crossed_paths_events e
    where (
        (e.scout_a_id = p_scout_a_id and e.scout_b_id = p_scout_b_id)
        or (e.scout_a_id = p_scout_b_id and e.scout_b_id = p_scout_a_id)
      )
      and e.created_at > now() - interval '15 minutes'
    order by e.created_at desc
    limit 1;

    if v_existing is not null then
      return v_existing;
    end if;
  end if;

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
  if p_scout_b_id is not null then
    perform public.award_scout_xp(p_scout_b_id, 50, false, true);
  end if;

  return v_event_id;
end;
$$;

grant execute on function
  public.record_crossed_paths(text, uuid, text, uuid, text, uuid, text)
to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Crossed Paths via the same gem: snapping a gem that another scout snapped
-- within the last 15 minutes crosses your paths (both get +50 XP; the event
-- reaches both clients through crossed_paths_events Realtime).
-- ---------------------------------------------------------------------------
create or replace function public.handle_gem_snap_crossed_paths()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_city text;
begin
  -- Seed/backfill inserts (000009, 000011) set nook.skip_snap_trigger; historic
  -- snaps never cross paths.
  if new.scout_id is null
     or coalesce(current_setting('nook.skip_snap_trigger', true), 'off') = 'on'
     or new.created_at < now() - interval '15 minutes' then
    return new;
  end if;

  select g.city into v_city from public.gems g where g.id = new.gem_id;

  for r in
    select distinct on (s.scout_id) s.scout_id, s.scout_handle
    from public.gem_snaps s
    where s.gem_id = new.gem_id
      and s.id <> new.id
      and s.scout_id is not null
      and s.scout_id <> new.scout_id
      and s.created_at > now() - interval '15 minutes'
    order by s.scout_id, s.created_at desc
    limit 5
  loop
    perform public.record_crossed_paths(
      coalesce(v_city, 'Lisbon'),
      new.scout_id,
      new.scout_handle,
      r.scout_id,
      r.scout_handle,
      new.gem_id,
      '📸'
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_gem_snap_crossed_paths on public.gem_snaps;
create trigger trg_gem_snap_crossed_paths
  after insert on public.gem_snaps
  for each row
  execute function public.handle_gem_snap_crossed_paths();

-- ---------------------------------------------------------------------------
-- Live City Blitz rotation. One blitz per city per 2-hour slot, live for the
-- first 100 minutes (20-minute cool-down). Expired blitzes are flipped to
-- active = false (clients get the UPDATE via Realtime). Templates mirror
-- src/lib/radar.ts BLITZ_TEMPLATES.
-- ---------------------------------------------------------------------------
create or replace function public.ensure_city_blitz(p_city text)
returns setof public.city_blitzes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slot bigint := floor(extract(epoch from now()) / 7200)::bigint;
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / 7200) * 7200);
  v_end timestamptz;
  v_city_idx integer;
  v_pick integer;
  v_titles text[];
  v_subtitles text[];
  v_categories text[];
begin
  v_end := v_start + interval '100 minutes';

  v_city_idx := case p_city
    when 'Lisbon' then 0
    when 'Kyoto' then 1
    when 'San Francisco' then 2
    when 'New York' then 3
    else null
  end;
  if v_city_idx is null then
    return;
  end if;

  update public.city_blitzes
  set active = false
  where active and ends_at <= now();

  if not exists (
    select 1 from public.city_blitzes b
    where b.city = p_city and b.active and b.starts_at <= now() and b.ends_at > now()
  ) and now() < v_end then
    perform pg_advisory_xact_lock(hashtext('nook_blitz:' || p_city));

    if not exists (
      select 1 from public.city_blitzes b
      where b.city = p_city
        and (b.starts_at = v_start or (b.active and b.starts_at <= now() and b.ends_at > now()))
    ) then
      if p_city = 'Lisbon' then
        v_titles := array['Golden Hour Alleyways', 'Azulejo Mural Sprint', 'Miradouro Rooftop Rush'];
        v_subtitles := array['2x XP on espresso windows', '2x XP on hidden murals & tiles', '2x XP on secret rooftops'];
        v_categories := array['espresso', 'mural', 'rooftop'];
      elsif p_city = 'Kyoto' then
        v_titles := array['After Hours Lantern Hunt', 'Quiet Courtyard Zen', 'Back-Alley Cat Patrol'];
        v_subtitles := array['2x XP on back-alley night noodles', '2x XP on hidden courtyards', '2x XP on street cats'];
        v_categories := array['noodles', 'courtyard', 'street-cat'];
      elsif p_city = 'San Francisco' then
        v_titles := array['Fog-Line Stairway Blitz', 'Mission Mural Dash', 'Indie Bookshop Crawl'];
        v_subtitles := array['2x XP on hidden steps & courtyards', '2x XP on alley murals', '2x XP on indie bookshops'];
        v_categories := array['courtyard', 'mural', 'bookshop'];
      else
        v_titles := array['Pocket Park Sprint', 'Basement Noodle Crawl', 'Bodega Cat Census'];
        v_subtitles := array['2x XP on hidden courtyards', '2x XP on late-night noodles', '2x XP on street cats'];
        v_categories := array['courtyard', 'noodles', 'street-cat'];
      end if;

      v_pick := ((v_slot + v_city_idx) % 3)::integer + 1;

      insert into public.city_blitzes (
        city, title, subtitle, bonus_multiplier, target_category, starts_at, ends_at, active
      ) values (
        p_city, v_titles[v_pick], v_subtitles[v_pick], 2.0, v_categories[v_pick], v_start, v_end, true
      );
    end if;
  end if;

  return query
    select b.*
    from public.city_blitzes b
    where b.city = p_city and b.active and b.starts_at <= now() and b.ends_at > now()
    order by b.ends_at desc
    limit 1;
end;
$$;

grant execute on function public.ensure_city_blitz(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- fog_cells: allow plain upserts too (the client uses ignoreDuplicates, but an
-- update policy keeps merge-duplicates upserts from failing under RLS).
-- ---------------------------------------------------------------------------
drop policy if exists "Public update fog_cells" on public.fog_cells;
create policy "Public update fog_cells" on public.fog_cells
  for update using (true) with check (true);

grant select, insert, update on table public.fog_cells to anon, authenticated;
