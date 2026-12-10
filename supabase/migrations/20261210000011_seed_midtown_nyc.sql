-- Seed New York (Midtown Manhattan) as a real, fully-populated nook city.
-- Real places with real coordinates; photos are verified Wikimedia Commons thumbnails
-- (null where no suitable freely-licensed photo exists — the app falls back to category art).
-- Idempotent: deterministic uuids (4444…, 5555…, 6666…, 7777…, 8888…, 9999…, aaaa… prefixes)
-- with ON CONFLICT clauses, so re-running never duplicates rows.
-- city is a free-text column (no enum/check constraint), so no constraint change is needed.

-- New players now start in New York
alter table public.scouts alter column city set default 'New York';

-- Scouts
insert into public.scouts (
  id, client_token, handle, avatar_emoji, accent_color, city,
  status_flare, flare_expires_at, xp_total, xp_weekly, detour_royalties, crossed_paths_count, created_at
) values
  ('44444444-4444-4444-8444-444444444401', 'seed-nyc-pete', '@pocketpark_pete', '🌳', '#2D7A5E', 'New York', '🌙 Night glow', now() + interval '45 minutes', 2480, 1610, 340, 6, now() - interval '200 hours'),
  ('44444444-4444-4444-8444-444444444402', 'seed-nyc-maya', '@mta_maya', '🚇', '#2653EB', 'New York', '☕ Espresso hunt', now() + interval '45 minutes', 2215, 1475, 280, 5, now() - interval '180 hours'),
  ('44444444-4444-4444-8444-444444444403', 'seed-nyc-sake', '@sake_after_six', '🍶', '#6B4EFF', 'New York', '🌙 Night glow', now() + interval '45 minutes', 1940, 1320, 230, 4, now() - interval '160 hours'),
  ('44444444-4444-4444-8444-444444444404', 'seed-nyc-bea', '@bodega_bea', '🐈', '#F2B705', 'New York', '🌮 Street food trail', now() + interval '45 minutes', 1610, 1090, 175, 3, now() - interval '140 hours'),
  ('44444444-4444-4444-8444-444444444405', 'seed-nyc-slice', '@dollar_slice_dev', '🍕', '#FF5A36', 'New York', '📚 Indie bookshop', now() + interval '45 minutes', 1180, 860, 95, 2, now() - interval '120 hours')
on conflict do nothing;

-- Gems (content fields refresh on re-run; live counters are left alone)
insert into public.gems (
  id, scout_id, scout_handle, title, caption, city, district, category,
  lat, lng, photo_url, rarity_tier, status, base_points, multiplier, vibe_tags,
  bonus_points, total_xp, snap_count, detour_votes, is_first_discovery, created_at
) values
  (
    '55555555-5555-4555-8555-555555555501', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'Greenacre Park Waterfall',
    'A 25-foot granite waterfall drowns out East 51st Street in a park barely wider than a townhouse. Grab a chair under the honey locusts.',
    'New York', 'Turtle Bay', 'courtyard', 40.7562, -73.9688,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/1/14/Greenacre_Pk_1_jeh.jpg/960px-Greenacre_Pk_1_jeh.jpg',
    'hidden_gem', 'active', 50, 2.0, array['White-noise waterfall', 'Hidden detail']::text[],
    60, 160, 4, 22, true, now() - interval '30 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555502', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'Paley Park Water Wall',
    'The 1967 vest-pocket park that started it all: a 20-foot water wall, ivy-covered sides and white wire chairs on the old Stork Club site.',
    'New York', 'Midtown East', 'courtyard', 40.7601, -73.9750,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/Paley_Park_jeh.jpg/960px-Paley_Park_jeh.jpg',
    'local_pick', 'active', 50, 1.5, array['White-noise waterfall']::text[],
    35, 110, 7, 15, false, now() - interval '28 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555503', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'Tudor City Greens',
    'Two hushed gardens perched above 42nd Street, ringed by Tudor Revival towers. Benches, tulips in spring, and hardly a siren.',
    'New York', 'Turtle Bay', 'courtyard', 40.7486, -73.9704,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/6/66/Tudor_City_Greens_-_New_York_City_-_DSC07809.jpg/960px-Tudor_City_Greens_-_New_York_City_-_DSC07809.jpg',
    'uncharted', 'active', 50, 3.0, array['Zero tourists in frame', 'First Discovery']::text[],
    65, 215, 2, 19, true, now() - interval '26 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555504', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'Tudor City Bridge Sightline',
    'Stand mid-bridge and 42nd Street runs dead straight west to Times Square: a front-row seat for Manhattanhenge sunsets in late May and July.',
    'New York', 'Turtle Bay', 'rooftop', 40.7493, -73.9708,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6a/Tudor_City_Overpass%2C_Blue_Hour_%2823318720031%29.jpg/960px-Tudor_City_Overpass%2C_Blue_Hour_%2823318720031%29.jpg',
    'hidden_gem', 'active', 50, 2.0, array['Golden hour', 'Night glow']::text[],
    70, 170, 3, 17, true, now() - interval '25 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555505', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'Ford Foundation Garden Atrium',
    'A 12-story glass terrarium with a real jungle inside. Free to wander, famous among architects, ignored by almost everyone else.',
    'New York', 'Turtle Bay', 'courtyard', 40.7500, -73.9714,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/8/84/Ford_Foundation_Building_%2851921997207%29.jpg/960px-Ford_Foundation_Building_%2851921997207%29.jpg',
    'hidden_gem', 'active', 50, 2.0, array['Hidden detail']::text[],
    55, 155, 3, 14, false, now() - interval '24 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555506', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'Whispering Gallery Arches',
    'Face a corner of the tiled Guastavino vault outside the Oyster Bar and whisper. A friend in the opposite corner hears every word.',
    'New York', 'Midtown East', 'quirky-spot', 40.7524, -73.9772,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/8/83/Whispering_Gallery.jpg/960px-Whispering_Gallery.jpg',
    'hidden_gem', 'active', 50, 2.0, array['Hidden detail']::text[],
    60, 160, 5, 24, false, now() - interval '22 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555507', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'Sixth-and-a-Half Avenue',
    'A mid-block chain of public lobbies and plazas from 51st to 57th Street. The city gave it its own street signs and crosswalks.',
    'New York', 'Midtown West', 'alley', 40.7622, -73.9812,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/Sixth_and_a_Half_Avenue_Looking_North_from_51st_Street.jpg/960px-Sixth_and_a_Half_Avenue_Looking_North_from_51st_Street.jpg',
    'uncharted', 'active', 50, 3.0, array['Hidden detail', 'Zero tourists in frame']::text[],
    70, 220, 2, 18, true, now() - interval '21 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555508', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'Library Way Bronze Quotes',
    'Bronze plaques set into the East 41st Street sidewalk, each quoting a writer. Read your way from Park Avenue to the library lions.',
    'New York', 'Bryant Park', 'quirky-spot', 40.7520, -73.9800,
    null,
    'local_pick', 'active', 50, 1.5, array['Hidden detail']::text[],
    30, 105, 6, 11, false, now() - interval '20 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555509', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'Sakagura Basement Sake Den',
    'Walk into an ordinary office lobby on East 43rd, take the stairs down, and find a hushed sake bar with a deep bottle list.',
    'New York', 'Midtown East', 'noodles', 40.7512, -73.9725,
    null,
    'uncharted', 'active', 50, 3.0, array['Night glow', 'Hidden detail']::text[],
    80, 230, 1, 21, true, now() - interval '19 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555510', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'Japan Society Indoor Garden',
    'Junzo Yoshimura''s 1971 building hides a bamboo-and-stone garden with a reflecting pool right inside the lobby.',
    'New York', 'Turtle Bay', 'courtyard', 40.7525, -73.9680,
    null,
    'hidden_gem', 'active', 50, 2.0, array['Zero tourists in frame', 'Hidden detail']::text[],
    65, 165, 2, 13, true, now() - interval '18 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555511', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'Smoky Mary''s Incense Nave',
    'An 1895 Anglo-Catholic church a block from Times Square, nicknamed ''Smoky Mary''s'' for its clouds of incense. Instant hush.',
    'New York', 'Theater District', 'quirky-spot', 40.7583, -73.9836,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f4/Church_of_St._Mary_the_Virgin_139_West_46th_Street.jpg/960px-Church_of_St._Mary_the_Virgin_139_West_46th_Street.jpg',
    'hidden_gem', 'active', 50, 2.0, array['Zero tourists in frame']::text[],
    55, 155, 3, 16, false, now() - interval '17 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555512', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', '590 Madison Bamboo Atrium',
    'A glass-roofed public atrium with towering bamboo and free seats, tucked between 56th and 57th just off Madison.',
    'New York', 'Midtown East', 'courtyard', 40.7620, -73.9733,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e9/590_Madison_Avenue.jpg/960px-590_Madison_Avenue.jpg',
    'local_pick', 'active', 50, 1.5, array['Hidden detail']::text[],
    30, 105, 5, 9, false, now() - interval '16 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555513', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'Kinokuniya Manga Basement',
    'Three floors of Japanese books, art supplies and stationery across from Bryant Park. The manga level is downstairs.',
    'New York', 'Bryant Park', 'bookshop', 40.7537, -73.9851,
    null,
    'local_pick', 'active', 50, 1.5, array['Hidden detail']::text[],
    25, 100, 7, 10, false, now() - interval '15 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555514', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'Argosy''s Map & Print Stacks',
    'Rare books, antique maps and old prints stacked over six floors on East 59th since 1925. Browsing the bargain carts out front is a ritual.',
    'New York', 'Midtown East', 'bookshop', 40.7629, -73.9686,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/9/91/Argosy_Book_Store.jpeg/960px-Argosy_Book_Store.jpeg',
    'hidden_gem', 'active', 50, 2.0, array['Hidden detail']::text[],
    55, 155, 3, 12, false, now() - interval '14 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555515', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'Chrysler Lobby Ceiling Mural',
    'When the lobby doors are open, look up: Edward Trumbull''s Art Deco ceiling mural floats over red marble and chrome.',
    'New York', 'Midtown East', 'mural', 40.7516, -73.9753,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Chrysler_Building_Lobby.jpg/960px-Chrysler_Building_Lobby.jpg',
    'hidden_gem', 'active', 50, 2.0, array['Hidden detail', 'Golden hour']::text[],
    60, 160, 4, 15, false, now() - interval '13 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555516', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', '53rd & Sixth Halal Cart',
    'The original Halal Guys corner: chicken over rice, plenty of white sauce, go easy on the red. The line is part of the show.',
    'New York', 'Midtown West', 'quirky-spot', 40.7616, -73.9791,
    null,
    'local_pick', 'active', 50, 1.5, array['Night glow']::text[],
    40, 115, 8, 20, false, now() - interval '12 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555517', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'Culture Espresso Cookie Counter',
    'Narrow West 38th Street espresso bar where the chocolate chip cookies are half the reason for the line.',
    'New York', 'Bryant Park', 'espresso', 40.7518, -73.9853,
    null,
    'local_pick', 'active', 50, 1.5, array['Hidden detail']::text[],
    35, 110, 6, 12, false, now() - interval '11 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555518', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'Totto Ramen Paitan Steps',
    'A tiny, steamy chicken-paitan counter a few steps below West 52nd Street. Write your name on the clipboard and wait.',
    'New York', 'Hell''s Kitchen', 'noodles', 40.7645, -73.9873,
    null,
    'local_pick', 'active', 50, 1.5, array['Night glow']::text[],
    45, 120, 7, 14, false, now() - interval '10 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555519', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'Times Square Costume Gauntlet',
    'Costumed characters, billboard glare and a shoulder-to-shoulder crowd. Snap it for the +5 trophy, then escape a block west to Smoky Mary''s.',
    'New York', 'Theater District', 'quirky-spot', 40.7580, -73.9855,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/New_york_times_square-terabass.jpg/960px-New_york_times_square-terabass.jpg',
    'tourist_trap', 'found_out', 10, 0.5, array['Tourist Trap']::text[],
    0, 5, 31, 1, false, now() - interval '34 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555520', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'Rockefeller Center Rink Rail',
    'Three-deep at the railing to watch skaters circle golden Prometheus. Cute once. The quiet pocket parks are a few blocks away.',
    'New York', 'Midtown West', 'quirky-spot', 40.7587, -73.9787,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e7/Rockefeller_Center_Ice_Rink_filled_with_winter_skaters.jpg/960px-Rockefeller_Center_Ice_Rink_filled_with_winter_skaters.jpg',
    'tourist_trap', 'found_out', 10, 0.5, array['Tourist Trap']::text[],
    0, 5, 26, 2, false, now() - interval '33 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555521', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'Empire State Ticket Line',
    'The 34th Street entrance line snakes around the block. For a free skyline fix, the Tudor City bridge is calling.',
    'New York', 'Midtown South', 'quirky-spot', 40.7484, -73.9857,
    'https://upload.wikimedia.org/wikipedia/commons/thumb/1/10/Empire_State_Building_%28aerial_view%29.jpg/960px-Empire_State_Building_%28aerial_view%29.jpg',
    'tourist_trap', 'found_out', 10, 0.5, array['Tourist Trap']::text[],
    0, 5, 24, 0, false, now() - interval '32 hours'
  )
on conflict (id) do update set
  title = excluded.title,
  caption = excluded.caption,
  district = excluded.district,
  category = excluded.category,
  lat = excluded.lat,
  lng = excluded.lng,
  photo_url = excluded.photo_url;

-- Gem snaps: one row per gems.snap_count (the original discovery, a few
-- captioned re-snaps, then quiet angle_match/remix fillers) so crowd meters and
-- recent-snapper lists match. Inserted with nook.skip_snap_trigger on, exactly
-- like the 000009 backfill, so trg_gem_snap_insert neither double-counts
-- snap_count nor graduates gems. All snaps are hours old, so the
-- crossed-paths trigger (15-minute window) stays quiet too.
do $seed$
begin
  perform set_config('nook.skip_snap_trigger', 'on', true);

  insert into public.gem_snaps (
    id, gem_id, scout_id, scout_handle, mode, photo_url, caption, vibe_tags, xp_awarded, created_at
  ) values
    ('88888888-8888-4888-8888-888888888001'::uuid, '55555555-5555-4555-8555-555555555501'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/14/Greenacre_Pk_1_jeh.jpg/960px-Greenacre_Pk_1_jeh.jpg', 'A 25-foot granite waterfall drowns out East 51st Street in a park barely wider than a townhouse. Grab a chair under the honey locusts.', array['White-noise waterfall', 'Hidden detail']::text[], 160, now() - interval '30 hours'),
    ('88888888-8888-4888-8888-888888888002'::uuid, '55555555-5555-4555-8555-555555555501'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, 'Same angle, wetter shoes.', array[]::text[], 75, now() - interval '20 hours'),
    ('88888888-8888-4888-8888-888888888003'::uuid, '55555555-5555-4555-8555-555555555501'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, 'Waterfall + bodega coffee = perfect lunch.', array[]::text[], 60, now() - interval '9 hours'),
    ('88888888-8888-4888-8888-888888888004'::uuid, '55555555-5555-4555-8555-555555555501'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, '', array[]::text[], 0, now() - interval '360 minutes'),
    ('88888888-8888-4888-8888-888888888005'::uuid, '55555555-5555-4555-8555-555555555502'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/Paley_Park_jeh.jpg/960px-Paley_Park_jeh.jpg', 'The 1967 vest-pocket park that started it all: a 20-foot water wall, ivy-covered sides and white wire chairs on the old Stork Club site.', array['White-noise waterfall']::text[], 110, now() - interval '28 hours'),
    ('88888888-8888-4888-8888-888888888006'::uuid, '55555555-5555-4555-8555-555555555502'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, 'Matched the wire-chair angle.', array[]::text[], 75, now() - interval '22 hours'),
    ('88888888-8888-4888-8888-888888888007'::uuid, '55555555-5555-4555-8555-555555555502'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'remix', null, 'Lunch-break remix, 1pm crowd.', array[]::text[], 60, now() - interval '11 hours'),
    ('88888888-8888-4888-8888-888888888008'::uuid, '55555555-5555-4555-8555-555555555502'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, 'Dusk version, lights on.', array[]::text[], 75, now() - interval '4 hours'),
    ('88888888-8888-4888-8888-888888888009'::uuid, '55555555-5555-4555-8555-555555555502'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '630 minutes'),
    ('88888888-8888-4888-8888-888888888010'::uuid, '55555555-5555-4555-8555-555555555502'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '420 minutes'),
    ('88888888-8888-4888-8888-888888888011'::uuid, '55555555-5555-4555-8555-555555555502'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '210 minutes'),
    ('88888888-8888-4888-8888-888888888012'::uuid, '55555555-5555-4555-8555-555555555503'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/66/Tudor_City_Greens_-_New_York_City_-_DSC07809.jpg/960px-Tudor_City_Greens_-_New_York_City_-_DSC07809.jpg', 'Two hushed gardens perched above 42nd Street, ringed by Tudor Revival towers. Benches, tulips in spring, and hardly a siren.', array['Zero tourists in frame', 'First Discovery']::text[], 215, now() - interval '26 hours'),
    ('88888888-8888-4888-8888-888888888013'::uuid, '55555555-5555-4555-8555-555555555503'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, 'Found the bench under the gas-lamp post.', array[]::text[], 75, now() - interval '7 hours'),
    ('88888888-8888-4888-8888-888888888014'::uuid, '55555555-5555-4555-8555-555555555504'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6a/Tudor_City_Overpass%2C_Blue_Hour_%2823318720031%29.jpg/960px-Tudor_City_Overpass%2C_Blue_Hour_%2823318720031%29.jpg', 'Stand mid-bridge and 42nd Street runs dead straight west to Times Square: a front-row seat for Manhattanhenge sunsets in late May and July.', array['Golden hour', 'Night glow']::text[], 170, now() - interval '25 hours'),
    ('88888888-8888-4888-8888-888888888015'::uuid, '55555555-5555-4555-8555-555555555504'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, 'Blue hour, taxis streaking below.', array[]::text[], 75, now() - interval '15 hours'),
    ('88888888-8888-4888-8888-888888888016'::uuid, '55555555-5555-4555-8555-555555555504'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, 'Chrysler spire peeking in.', array[]::text[], 60, now() - interval '3 hours'),
    ('88888888-8888-4888-8888-888888888017'::uuid, '55555555-5555-4555-8555-555555555505'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/84/Ford_Foundation_Building_%2851921997207%29.jpg/960px-Ford_Foundation_Building_%2851921997207%29.jpg', 'A 12-story glass terrarium with a real jungle inside. Free to wander, famous among architects, ignored by almost everyone else.', array['Hidden detail']::text[], 155, now() - interval '24 hours'),
    ('88888888-8888-4888-8888-888888888018'::uuid, '55555555-5555-4555-8555-555555555505'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, 'Looking up through the canopy.', array[]::text[], 75, now() - interval '13 hours'),
    ('88888888-8888-4888-8888-888888888019'::uuid, '55555555-5555-4555-8555-555555555505'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '360 minutes'),
    ('88888888-8888-4888-8888-888888888020'::uuid, '55555555-5555-4555-8555-555555555506'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/83/Whispering_Gallery.jpg/960px-Whispering_Gallery.jpg', 'Face a corner of the tiled Guastavino vault outside the Oyster Bar and whisper. A friend in the opposite corner hears every word.', array['Hidden detail']::text[], 160, now() - interval '22 hours'),
    ('88888888-8888-4888-8888-888888888021'::uuid, '55555555-5555-4555-8555-555555555506'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, 'Corner-to-corner test: it works.', array[]::text[], 75, now() - interval '17 hours'),
    ('88888888-8888-4888-8888-888888888022'::uuid, '55555555-5555-4555-8555-555555555506'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, 'Whispered a bagel order across the arch.', array[]::text[], 60, now() - interval '8 hours'),
    ('88888888-8888-4888-8888-888888888023'::uuid, '55555555-5555-4555-8555-555555555506'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, 'Tile pattern match, 9pm.', array[]::text[], 75, now() - interval '2 hours'),
    ('88888888-8888-4888-8888-888888888024'::uuid, '55555555-5555-4555-8555-555555555506'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '220 minutes'),
    ('88888888-8888-4888-8888-888888888025'::uuid, '55555555-5555-4555-8555-555555555507'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2d/Sixth_and_a_Half_Avenue_Looking_North_from_51st_Street.jpg/960px-Sixth_and_a_Half_Avenue_Looking_North_from_51st_Street.jpg', 'A mid-block chain of public lobbies and plazas from 51st to 57th Street. The city gave it its own street signs and crosswalks.', array['Hidden detail', 'Zero tourists in frame']::text[], 220, now() - interval '21 hours'),
    ('88888888-8888-4888-8888-888888888026'::uuid, '55555555-5555-4555-8555-555555555507'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, 'Crosswalk to nowhere, matched.', array[]::text[], 75, now() - interval '6 hours'),
    ('88888888-8888-4888-8888-888888888027'::uuid, '55555555-5555-4555-8555-555555555508'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'discovery', null, 'Bronze plaques set into the East 41st Street sidewalk, each quoting a writer. Read your way from Park Avenue to the library lions.', array['Hidden detail']::text[], 105, now() - interval '20 hours'),
    ('88888888-8888-4888-8888-888888888028'::uuid, '55555555-5555-4555-8555-555555555508'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, 'Found my favorite quote underfoot.', array[]::text[], 75, now() - interval '10 hours'),
    ('88888888-8888-4888-8888-888888888029'::uuid, '55555555-5555-4555-8555-555555555508'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '685 minutes'),
    ('88888888-8888-4888-8888-888888888030'::uuid, '55555555-5555-4555-8555-555555555508'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '514 minutes'),
    ('88888888-8888-4888-8888-888888888031'::uuid, '55555555-5555-4555-8555-555555555508'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '342 minutes'),
    ('88888888-8888-4888-8888-888888888032'::uuid, '55555555-5555-4555-8555-555555555508'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '171 minutes'),
    ('88888888-8888-4888-8888-888888888033'::uuid, '55555555-5555-4555-8555-555555555509'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'discovery', null, 'Walk into an ordinary office lobby on East 43rd, take the stairs down, and find a hushed sake bar with a deep bottle list.', array['Night glow', 'Hidden detail']::text[], 230, now() - interval '19 hours'),
    ('88888888-8888-4888-8888-888888888034'::uuid, '55555555-5555-4555-8555-555555555510'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'discovery', null, 'Junzo Yoshimura''s 1971 building hides a bamboo-and-stone garden with a reflecting pool right inside the lobby.', array['Zero tourists in frame', 'Hidden detail']::text[], 165, now() - interval '18 hours'),
    ('88888888-8888-4888-8888-888888888035'::uuid, '55555555-5555-4555-8555-555555555510'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, 'Pool + bamboo, perfect match.', array[]::text[], 75, now() - interval '5 hours'),
    ('88888888-8888-4888-8888-888888888036'::uuid, '55555555-5555-4555-8555-555555555511'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f4/Church_of_St._Mary_the_Virgin_139_West_46th_Street.jpg/960px-Church_of_St._Mary_the_Virgin_139_West_46th_Street.jpg', 'An 1895 Anglo-Catholic church a block from Times Square, nicknamed ''Smoky Mary''s'' for its clouds of incense. Instant hush.', array['Zero tourists in frame']::text[], 155, now() - interval '17 hours'),
    ('88888888-8888-4888-8888-888888888037'::uuid, '55555555-5555-4555-8555-555555555511'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, 'Escaped Times Square in 90 seconds.', array[]::text[], 75, now() - interval '12 hours'),
    ('88888888-8888-4888-8888-888888888038'::uuid, '55555555-5555-4555-8555-555555555511'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '255 minutes'),
    ('88888888-8888-4888-8888-888888888039'::uuid, '55555555-5555-4555-8555-555555555512'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e9/590_Madison_Avenue.jpg/960px-590_Madison_Avenue.jpg', 'A glass-roofed public atrium with towering bamboo and free seats, tucked between 56th and 57th just off Madison.', array['Hidden detail']::text[], 105, now() - interval '16 hours'),
    ('88888888-8888-4888-8888-888888888040'::uuid, '55555555-5555-4555-8555-555555555512'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, 'Rainy-day bamboo, same bench.', array[]::text[], 75, now() - interval '8 hours'),
    ('88888888-8888-4888-8888-888888888041'::uuid, '55555555-5555-4555-8555-555555555512'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '480 minutes'),
    ('88888888-8888-4888-8888-888888888042'::uuid, '55555555-5555-4555-8555-555555555512'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '320 minutes'),
    ('88888888-8888-4888-8888-888888888043'::uuid, '55555555-5555-4555-8555-555555555512'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '160 minutes'),
    ('88888888-8888-4888-8888-888888888044'::uuid, '55555555-5555-4555-8555-555555555513'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'discovery', null, 'Three floors of Japanese books, art supplies and stationery across from Bryant Park. The manga level is downstairs.', array['Hidden detail']::text[], 100, now() - interval '15 hours'),
    ('88888888-8888-4888-8888-888888888045'::uuid, '55555555-5555-4555-8555-555555555513'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, 'Pen aisle haul.', array[]::text[], 60, now() - interval '6 hours'),
    ('88888888-8888-4888-8888-888888888046'::uuid, '55555555-5555-4555-8555-555555555513'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, 'Same shelf, new volume.', array[]::text[], 75, now() - interval '3 hours'),
    ('88888888-8888-4888-8888-888888888047'::uuid, '55555555-5555-4555-8555-555555555513'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '450 minutes'),
    ('88888888-8888-4888-8888-888888888048'::uuid, '55555555-5555-4555-8555-555555555513'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '337 minutes'),
    ('88888888-8888-4888-8888-888888888049'::uuid, '55555555-5555-4555-8555-555555555513'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '225 minutes'),
    ('88888888-8888-4888-8888-888888888050'::uuid, '55555555-5555-4555-8555-555555555513'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '112 minutes'),
    ('88888888-8888-4888-8888-888888888051'::uuid, '55555555-5555-4555-8555-555555555514'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/91/Argosy_Book_Store.jpeg/960px-Argosy_Book_Store.jpeg', 'Rare books, antique maps and old prints stacked over six floors on East 59th since 1925. Browsing the bargain carts out front is a ritual.', array['Hidden detail']::text[], 155, now() - interval '14 hours'),
    ('88888888-8888-4888-8888-888888888052'::uuid, '55555555-5555-4555-8555-555555555514'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, 'Old subway map, matched the frame.', array[]::text[], 75, now() - interval '9 hours'),
    ('88888888-8888-4888-8888-888888888053'::uuid, '55555555-5555-4555-8555-555555555514'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '210 minutes'),
    ('88888888-8888-4888-8888-888888888054'::uuid, '55555555-5555-4555-8555-555555555515'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Chrysler_Building_Lobby.jpg/960px-Chrysler_Building_Lobby.jpg', 'When the lobby doors are open, look up: Edward Trumbull''s Art Deco ceiling mural floats over red marble and chrome.', array['Hidden detail', 'Golden hour']::text[], 160, now() - interval '13 hours'),
    ('88888888-8888-4888-8888-888888888055'::uuid, '55555555-5555-4555-8555-555555555515'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, 'Elevator-door marquetry detail.', array[]::text[], 75, now() - interval '7 hours'),
    ('88888888-8888-4888-8888-888888888056'::uuid, '55555555-5555-4555-8555-555555555515'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '312 minutes'),
    ('88888888-8888-4888-8888-888888888057'::uuid, '55555555-5555-4555-8555-555555555515'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, '', array[]::text[], 0, now() - interval '156 minutes'),
    ('88888888-8888-4888-8888-888888888058'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'discovery', null, 'The original Halal Guys corner: chicken over rice, plenty of white sauce, go easy on the red. The line is part of the show.', array['Night glow']::text[], 115, now() - interval '12 hours'),
    ('88888888-8888-4888-8888-888888888059'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, 'Midnight platter, extra white sauce.', array[]::text[], 60, now() - interval '10 hours'),
    ('88888888-8888-4888-8888-888888888060'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, 'Steam + yellow cab, matched.', array[]::text[], 75, now() - interval '7 hours'),
    ('88888888-8888-4888-8888-888888888061'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'remix', null, 'Ate it in Paley Park after.', array[]::text[], 60, now() - interval '5 hours'),
    ('88888888-8888-4888-8888-888888888062'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, 'Post-sake platter.', array[]::text[], 75, now() - interval '1 hours'),
    ('88888888-8888-4888-8888-888888888063'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '240 minutes'),
    ('88888888-8888-4888-8888-888888888064'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '160 minutes'),
    ('88888888-8888-4888-8888-888888888065'::uuid, '55555555-5555-4555-8555-555555555516'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '80 minutes'),
    ('88888888-8888-4888-8888-888888888066'::uuid, '55555555-5555-4555-8555-555555555517'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'discovery', null, 'Narrow West 38th Street espresso bar where the chocolate chip cookies are half the reason for the line.', array['Hidden detail']::text[], 110, now() - interval '11 hours'),
    ('88888888-8888-4888-8888-888888888067'::uuid, '55555555-5555-4555-8555-555555555517'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, 'Cookie, cortado, same window seat.', array[]::text[], 75, now() - interval '4 hours'),
    ('88888888-8888-4888-8888-888888888068'::uuid, '55555555-5555-4555-8555-555555555517'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '377 minutes'),
    ('88888888-8888-4888-8888-888888888069'::uuid, '55555555-5555-4555-8555-555555555517'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, '', array[]::text[], 0, now() - interval '282 minutes'),
    ('88888888-8888-4888-8888-888888888070'::uuid, '55555555-5555-4555-8555-555555555517'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '188 minutes'),
    ('88888888-8888-4888-8888-888888888071'::uuid, '55555555-5555-4555-8555-555555555517'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '94 minutes'),
    ('88888888-8888-4888-8888-888888888072'::uuid, '55555555-5555-4555-8555-555555555518'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'discovery', null, 'A tiny, steamy chicken-paitan counter a few steps below West 52nd Street. Write your name on the clipboard and wait.', array['Night glow']::text[], 120, now() - interval '10 hours'),
    ('88888888-8888-4888-8888-888888888073'::uuid, '55555555-5555-4555-8555-555555555518'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, 'Clipboard wait, worth it.', array[]::text[], 75, now() - interval '8 hours'),
    ('88888888-8888-4888-8888-888888888074'::uuid, '55555555-5555-4555-8555-555555555518'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, 'Spicy version, fogged lens.', array[]::text[], 60, now() - interval '5 hours'),
    ('88888888-8888-4888-8888-888888888075'::uuid, '55555555-5555-4555-8555-555555555518'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, 'Counter-seat steam shot.', array[]::text[], 75, now() - interval '2 hours'),
    ('88888888-8888-4888-8888-888888888076'::uuid, '55555555-5555-4555-8555-555555555518'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '225 minutes'),
    ('88888888-8888-4888-8888-888888888077'::uuid, '55555555-5555-4555-8555-555555555518'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '150 minutes'),
    ('88888888-8888-4888-8888-888888888078'::uuid, '55555555-5555-4555-8555-555555555518'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '75 minutes'),
    ('88888888-8888-4888-8888-888888888079'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/47/New_york_times_square-terabass.jpg/960px-New_york_times_square-terabass.jpg', 'Costumed characters, billboard glare and a shoulder-to-shoulder crowd. Snap it for the +5 trophy, then escape a block west to Smoky Mary''s.', array['Tourist Trap']::text[], 5, now() - interval '34 hours'),
    ('88888888-8888-4888-8888-888888888080'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, 'Obligatory.', array[]::text[], 5, now() - interval '30 hours'),
    ('88888888-8888-4888-8888-888888888081'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'remix', null, 'Billboards at 2am.', array[]::text[], 5, now() - interval '21 hours'),
    ('88888888-8888-4888-8888-888888888082'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, 'Elmo asked for $5.', array[]::text[], 5, now() - interval '14 hours'),
    ('88888888-8888-4888-8888-888888888083'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, 'Red steps, full house.', array[]::text[], 5, now() - interval '6 hours'),
    ('88888888-8888-4888-8888-888888888084'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, 'Never again (until tomorrow).', array[]::text[], 5, now() - interval '2 hours'),
    ('88888888-8888-4888-8888-888888888085'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '1593 minutes'),
    ('88888888-8888-4888-8888-888888888086'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '1530 minutes'),
    ('88888888-8888-4888-8888-888888888087'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '1466 minutes'),
    ('88888888-8888-4888-8888-888888888088'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'remix', null, '', array[]::text[], 0, now() - interval '1402 minutes'),
    ('88888888-8888-4888-8888-888888888089'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '1338 minutes'),
    ('88888888-8888-4888-8888-888888888090'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '1275 minutes'),
    ('88888888-8888-4888-8888-888888888091'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'remix', null, '', array[]::text[], 0, now() - interval '1211 minutes'),
    ('88888888-8888-4888-8888-888888888092'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '1147 minutes'),
    ('88888888-8888-4888-8888-888888888093'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '1083 minutes'),
    ('88888888-8888-4888-8888-888888888094'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '1020 minutes'),
    ('88888888-8888-4888-8888-888888888095'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '956 minutes'),
    ('88888888-8888-4888-8888-888888888096'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '892 minutes'),
    ('88888888-8888-4888-8888-888888888097'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '828 minutes'),
    ('88888888-8888-4888-8888-888888888098'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '765 minutes'),
    ('88888888-8888-4888-8888-888888888099'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '701 minutes'),
    ('88888888-8888-4888-8888-888888888100'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'remix', null, '', array[]::text[], 0, now() - interval '637 minutes'),
    ('88888888-8888-4888-8888-888888888101'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '573 minutes'),
    ('88888888-8888-4888-8888-888888888102'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '510 minutes'),
    ('88888888-8888-4888-8888-888888888103'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'remix', null, '', array[]::text[], 0, now() - interval '446 minutes'),
    ('88888888-8888-4888-8888-888888888104'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '382 minutes'),
    ('88888888-8888-4888-8888-888888888105'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '318 minutes'),
    ('88888888-8888-4888-8888-888888888106'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '255 minutes'),
    ('88888888-8888-4888-8888-888888888107'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '191 minutes'),
    ('88888888-8888-4888-8888-888888888108'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '127 minutes'),
    ('88888888-8888-4888-8888-888888888109'::uuid, '55555555-5555-4555-8555-555555555519'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '63 minutes'),
    ('88888888-8888-4888-8888-888888888110'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e7/Rockefeller_Center_Ice_Rink_filled_with_winter_skaters.jpg/960px-Rockefeller_Center_Ice_Rink_filled_with_winter_skaters.jpg', 'Three-deep at the railing to watch skaters circle golden Prometheus. Cute once. The quiet pocket parks are a few blocks away.', array['Tourist Trap']::text[], 5, now() - interval '33 hours'),
    ('88888888-8888-4888-8888-888888888111'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, 'Prometheus selfie, crowd included.', array[]::text[], 5, now() - interval '19 hours'),
    ('88888888-8888-4888-8888-888888888112'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, 'Tree lighting aftermath.', array[]::text[], 5, now() - interval '12 hours'),
    ('88888888-8888-4888-8888-888888888113'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, 'Rail, elbows, skaters.', array[]::text[], 5, now() - interval '7 hours'),
    ('88888888-8888-4888-8888-888888888114'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, 'Zamboni break.', array[]::text[], 5, now() - interval '3 hours'),
    ('88888888-8888-4888-8888-888888888115'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '1540 minutes'),
    ('88888888-8888-4888-8888-888888888116'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '1466 minutes'),
    ('88888888-8888-4888-8888-888888888117'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '1393 minutes'),
    ('88888888-8888-4888-8888-888888888118'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '1320 minutes'),
    ('88888888-8888-4888-8888-888888888119'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'remix', null, '', array[]::text[], 0, now() - interval '1246 minutes'),
    ('88888888-8888-4888-8888-888888888120'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '1173 minutes'),
    ('88888888-8888-4888-8888-888888888121'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '1100 minutes'),
    ('88888888-8888-4888-8888-888888888122'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'remix', null, '', array[]::text[], 0, now() - interval '1026 minutes'),
    ('88888888-8888-4888-8888-888888888123'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '953 minutes'),
    ('88888888-8888-4888-8888-888888888124'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '880 minutes'),
    ('88888888-8888-4888-8888-888888888125'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, '', array[]::text[], 0, now() - interval '806 minutes'),
    ('88888888-8888-4888-8888-888888888126'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '733 minutes'),
    ('88888888-8888-4888-8888-888888888127'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '660 minutes'),
    ('88888888-8888-4888-8888-888888888128'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '586 minutes'),
    ('88888888-8888-4888-8888-888888888129'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '513 minutes'),
    ('88888888-8888-4888-8888-888888888130'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'angle_match', null, '', array[]::text[], 0, now() - interval '440 minutes'),
    ('88888888-8888-4888-8888-888888888131'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'remix', null, '', array[]::text[], 0, now() - interval '366 minutes'),
    ('88888888-8888-4888-8888-888888888132'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '293 minutes'),
    ('88888888-8888-4888-8888-888888888133'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '220 minutes'),
    ('88888888-8888-4888-8888-888888888134'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'remix', null, '', array[]::text[], 0, now() - interval '146 minutes'),
    ('88888888-8888-4888-8888-888888888135'::uuid, '55555555-5555-4555-8555-555555555520'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '73 minutes'),
    ('88888888-8888-4888-8888-888888888136'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'discovery', 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/10/Empire_State_Building_%28aerial_view%29.jpg/960px-Empire_State_Building_%28aerial_view%29.jpg', 'The 34th Street entrance line snakes around the block. For a free skyline fix, the Tudor City bridge is calling.', array['Tourist Trap']::text[], 5, now() - interval '32 hours'),
    ('88888888-8888-4888-8888-888888888137'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, 'Line photo, hour two.', array[]::text[], 5, now() - interval '20 hours'),
    ('88888888-8888-4888-8888-888888888138'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, 'Looking up from 34th.', array[]::text[], 5, now() - interval '9 hours'),
    ('88888888-8888-4888-8888-888888888139'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, 'Art Deco doors, matched.', array[]::text[], 5, now() - interval '4 hours'),
    ('88888888-8888-4888-8888-888888888140'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '1536 minutes'),
    ('88888888-8888-4888-8888-888888888141'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '1459 minutes'),
    ('88888888-8888-4888-8888-888888888142'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '1382 minutes'),
    ('88888888-8888-4888-8888-888888888143'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '1305 minutes'),
    ('88888888-8888-4888-8888-888888888144'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '1228 minutes'),
    ('88888888-8888-4888-8888-888888888145'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '1152 minutes'),
    ('88888888-8888-4888-8888-888888888146'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '1075 minutes'),
    ('88888888-8888-4888-8888-888888888147'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '998 minutes'),
    ('88888888-8888-4888-8888-888888888148'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'remix', null, '', array[]::text[], 0, now() - interval '921 minutes'),
    ('88888888-8888-4888-8888-888888888149'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '844 minutes'),
    ('88888888-8888-4888-8888-888888888150'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '768 minutes'),
    ('88888888-8888-4888-8888-888888888151'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'remix', null, '', array[]::text[], 0, now() - interval '691 minutes'),
    ('88888888-8888-4888-8888-888888888152'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '614 minutes'),
    ('88888888-8888-4888-8888-888888888153'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'angle_match', null, '', array[]::text[], 0, now() - interval '537 minutes'),
    ('88888888-8888-4888-8888-888888888154'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'remix', null, '', array[]::text[], 0, now() - interval '460 minutes'),
    ('88888888-8888-4888-8888-888888888155'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '384 minutes'),
    ('88888888-8888-4888-8888-888888888156'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', 'angle_match', null, '', array[]::text[], 0, now() - interval '307 minutes'),
    ('88888888-8888-4888-8888-888888888157'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'remix', null, '', array[]::text[], 0, now() - interval '230 minutes'),
    ('88888888-8888-4888-8888-888888888158'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444404'), '@bodega_bea', 'angle_match', null, '', array[]::text[], 0, now() - interval '153 minutes'),
    ('88888888-8888-4888-8888-888888888159'::uuid, '55555555-5555-4555-8555-555555555521'::uuid, (select id from public.scouts where id = '44444444-4444-4444-8444-444444444405'), '@dollar_slice_dev', 'angle_match', null, '', array[]::text[], 0, now() - interval '76 minutes')
  on conflict (id) do nothing;

  perform set_config('nook.skip_snap_trigger', 'off', true);
end
$seed$;

-- Mystery trails
insert into public.trails (
  id, creator_scout_id, creator_handle, title, description, city, district,
  difficulty, completion_bonus, completions_count, detour_votes, created_at
) values
  (
    '66666666-6666-4666-8666-666666666601', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', 'Secret Plazas of Midtown East',
    'Four public plazas hiding in plain sight: bamboo under glass, two pocket-park waterfalls and a 12-story indoor jungle.',
    'New York', 'Midtown East', 'wander', 200, 12, 24, now() - interval '23 hours'
  ),
  (
    '66666666-6666-4666-8666-666666666602', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444403'), '@sake_after_six', 'Whispers & Sake',
    'Read the sidewalk, whisper through Guastavino tile, look up at Art Deco, then vanish down a staircase into sake.',
    'New York', 'Midtown East', 'deep_cut', 230, 7, 17, now() - interval '19 hours'
  )
on conflict (id) do update set
  title = excluded.title,
  description = excluded.description,
  district = excluded.district,
  difficulty = excluded.difficulty;

insert into public.trail_stops (
  id, trail_id, gem_id, stop_order, clue_title, clue_hint,
  crop_focus_x, crop_focus_y, lat, lng, photo_url, xp_reward
) values
  (
    '77777777-7777-4777-8777-777777777701', '66666666-6666-4666-8666-666666666601', '55555555-5555-4555-8555-555555555512', 1, 'Bamboo Under Glass',
    'Just off Madison near 57th, look for a glass roof where bamboo grows taller than the lamp posts.',
    40, 38, 40.7620, -73.9733, 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e9/590_Madison_Avenue.jpg/960px-590_Madison_Avenue.jpg', 80
  ),
  (
    '77777777-7777-4777-8777-777777777702', '66666666-6666-4666-8666-666666666601', '55555555-5555-4555-8555-555555555502', 2, 'The Stork Club Waterfall',
    'On East 53rd, follow the roar to a wall of falling water where a famous nightclub once stood.',
    52, 46, 40.7601, -73.9750, 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/Paley_Park_jeh.jpg/960px-Paley_Park_jeh.jpg', 90
  ),
  (
    '77777777-7777-4777-8777-777777777703', '66666666-6666-4666-8666-666666666601', '55555555-5555-4555-8555-555555555501', 3, 'The Three-Level Cascade',
    'Head east to 51st between 2nd and 3rd. Climb past the honey locusts toward the 25-foot fall.',
    58, 40, 40.7562, -73.9688, 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/14/Greenacre_Pk_1_jeh.jpg/960px-Greenacre_Pk_1_jeh.jpg', 105
  ),
  (
    '77777777-7777-4777-8777-777777777704', '66666666-6666-4666-8666-666666666601', '55555555-5555-4555-8555-555555555505', 4, 'The Glass Jungle',
    'On East 43rd, find a glass box with a forest growing inside. Look up through the canopy.',
    46, 30, 40.7500, -73.9714, 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/84/Ford_Foundation_Building_%2851921997207%29.jpg/960px-Ford_Foundation_Building_%2851921997207%29.jpg', 120
  ),
  (
    '77777777-7777-4777-8777-777777777705', '66666666-6666-4666-8666-666666666602', '55555555-5555-4555-8555-555555555508', 1, 'Read the Sidewalk',
    'Walk East 41st toward the library lions with your eyes down. The quotes are underfoot, cast in bronze.',
    50, 70, 40.7520, -73.9800, null, 85
  ),
  (
    '77777777-7777-4777-8777-777777777706', '66666666-6666-4666-8666-666666666602', '55555555-5555-4555-8555-555555555506', 2, 'The Tile Telephone',
    'Downstairs by the Oyster Bar, face a corner of the vaulted tile arch and whisper to a friend across the way.',
    44, 36, 40.7524, -73.9772, 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/83/Whispering_Gallery.jpg/960px-Whispering_Gallery.jpg', 100
  ),
  (
    '77777777-7777-4777-8777-777777777707', '66666666-6666-4666-8666-666666666602', '55555555-5555-4555-8555-555555555515', 3, 'Look Up on Lexington',
    'At 42nd and Lex, step into red marble and chrome, then crane your neck for the ceiling mural.',
    50, 22, 40.7516, -73.9753, 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Chrysler_Building_Lobby.jpg/960px-Chrysler_Building_Lobby.jpg', 110
  ),
  (
    '77777777-7777-4777-8777-777777777708', '66666666-6666-4666-8666-666666666602', '55555555-5555-4555-8555-555555555509', 4, 'The Office-Lobby Staircase',
    'On East 43rd between 2nd and 3rd, an ordinary office lobby hides a staircase down to sake.',
    38, 62, 40.7512, -73.9725, null, 140
  )
on conflict (trail_id, stop_order) do update set
  gem_id = excluded.gem_id,
  clue_title = excluded.clue_title,
  clue_hint = excluded.clue_hint,
  crop_focus_x = excluded.crop_focus_x,
  crop_focus_y = excluded.crop_focus_y,
  lat = excluded.lat,
  lng = excluded.lng,
  photo_url = excluded.photo_url,
  xp_reward = excluded.xp_reward;

-- Live City Blitz for New York (30-day window so it reads as live)
insert into public.city_blitzes (
  id, city, title, subtitle, bonus_multiplier, target_category, starts_at, ends_at, active
) values (
  '99999999-9999-4999-8999-999999999901', 'New York', 'Pocket Park Blitz',
  '2x XP on hidden plazas, POPS atriums & pocket parks', 2.0, 'courtyard',
  now(), now() + interval '30 days', true
)
on conflict (id) do update set
  active = true,
  ends_at = greatest(public.city_blitzes.ends_at, excluded.ends_at);

-- A first Crossed Paths moment at Greenacre Park
insert into public.crossed_paths_events (
  id, city, scout_a_id, scout_a_handle, scout_b_id, scout_b_handle, gem_id, bonus_xp, emoji_wave, created_at
) values (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01', 'New York', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444401'), '@pocketpark_pete', (select id from public.scouts where id = '44444444-4444-4444-8444-444444444402'), '@mta_maya', '55555555-5555-4555-8555-555555555501', 50, '🌳', now() - interval '15 minutes'
)
on conflict (id) do nothing;
