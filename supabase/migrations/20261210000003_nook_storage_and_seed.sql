-- Public Storage bucket for Nook photo snaps + realistic starter seed data

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'nook-snaps',
  'nook-snaps',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Public read nook-snaps" on storage.objects;
create policy "Public read nook-snaps"
  on storage.objects
  for select
  using (bucket_id = 'nook-snaps');

drop policy if exists "Public upload nook-snaps" on storage.objects;
create policy "Public upload nook-snaps"
  on storage.objects
  for insert
  with check (bucket_id = 'nook-snaps');

-- Seed initial scouts, gems, trails, and live city blitzes when empty
do $$
declare
  v_aya uuid := '11111111-1111-4111-8111-111111111101';
  v_mika uuid := '11111111-1111-4111-8111-111111111102';
  v_teo uuid := '11111111-1111-4111-8111-111111111103';
  v_hana uuid := '11111111-1111-4111-8111-111111111104';

  g_lantern uuid := '22222222-2222-4222-8222-222222222201';
  g_arch uuid := '22222222-2222-4222-8222-222222222202';
  g_cat uuid := '22222222-2222-4222-8222-222222222203';
  g_books uuid := '22222222-2222-4222-8222-222222222204';
  g_rooftop uuid := '22222222-2222-4222-8222-222222222205';
  g_trap_lisbon uuid := '22222222-2222-4222-8222-222222222206';

  g_kyoto_matcha uuid := '22222222-2222-4222-8222-222222222207';
  g_kyoto_shrine uuid := '22222222-2222-4222-8222-222222222208';
  g_kyoto_noodles uuid := '22222222-2222-4222-8222-222222222209';
  g_kyoto_trap uuid := '22222222-2222-4222-8222-222222222210';

  g_sf_steps uuid := '22222222-2222-4222-8222-222222222211';
  g_sf_mural uuid := '22222222-2222-4222-8222-222222222212';
  g_sf_cafe uuid := '22222222-2222-4222-8222-222222222213';
  g_sf_trap uuid := '22222222-2222-4222-8222-222222222214';

  t_lisbon_doors uuid := '33333333-3333-4333-8333-333333333301';
  t_kyoto_lanes uuid := '33333333-3333-4333-8333-333333333302';
  t_sf_stairways uuid := '33333333-3333-4333-8333-333333333303';
begin
  if not exists (select 1 from public.scouts) then
    insert into public.scouts (
      id, client_token, handle, avatar_emoji, accent_color, city,
      status_flare, flare_expires_at, xp_total, xp_weekly, detour_royalties, crossed_paths_count
    ) values
      (v_mika, 'seed-mika', '@mika_roam', '🦊', '#FF5A36', 'Lisbon', '☕ Espresso hunt', now() + interval '45 minutes', 2140, 1420, 290, 5),
      (v_aya, 'seed-aya', '@aya', '🌿', '#2D7A5E', 'Lisbon', '🐈 Street cat watch', now() + interval '45 minutes', 1860, 1290, 210, 4),
      (v_teo, 'seed-teo', '@teo_film', '📷', '#6B4EFF', 'Kyoto', '🎨 Mural run', now() + interval '45 minutes', 1590, 1110, 165, 3),
      (v_hana, 'seed-hana', '@hana_walk', '🏮', '#F2B705', 'San Francisco', '🌙 Night glow', now() + interval '45 minutes', 1320, 980, 120, 2);
  end if;

  if not exists (select 1 from public.gems) then
    insert into public.gems (
      id, scout_id, scout_handle, title, caption, city, district, category,
      lat, lng, rarity_tier, status, base_points, multiplier, vibe_tags,
      bonus_points, total_xp, snap_count, detour_votes, is_first_discovery, created_at
    ) values
      (
        g_lantern, v_aya, '@aya', 'Mossy Lantern Espresso',
        'Tile window tucked behind the ivy arch. Zero line before 9am.',
        'Lisbon', 'Alfama', 'espresso', 38.7118, -9.1292,
        'uncharted', 'active', 50, 3.0, array['Zero tourists in frame', 'First Discovery'],
        65, 215, 2, 19, true, now() - interval '3 hours'
      ),
      (
        g_arch, v_mika, '@mika_roam', 'Cobalt Azulejo Archway',
        'Crackled cobalt tiles only sunlit for 20 minutes at dusk.',
        'Lisbon', 'Mouraria', 'alley', 38.7141, -9.1341,
        'hidden_gem', 'active', 50, 2.0, array['Golden hour', 'Hidden detail'],
        60, 160, 4, 14, true, now() - interval '5 hours'
      ),
      (
        g_cat, v_aya, '@aya', 'Marmalade Staircase Cat',
        'Orange tabby guarding the stone steps above Rua dos Corvos.',
        'Lisbon', 'Alfama', 'street-cat', 38.7104, -9.1317,
        'uncharted', 'active', 50, 3.0, array['Street cat spotted', 'Zero tourists in frame'],
        90, 240, 1, 23, true, now() - interval '2 hours'
      ),
      (
        g_books, v_mika, '@mika_roam', 'Spiral Staircase Book Nook',
        'Tiny secondhand zine shelf behind a turquoise shutter.',
        'Lisbon', 'Graça', 'bookshop', 38.7162, -9.1286,
        'local_pick', 'active', 50, 1.5, array['Hidden detail'],
        25, 100, 6, 8, false, now() - interval '9 hours'
      ),
      (
        g_rooftop, v_teo, '@teo_film', 'Laundry Terrace Overlook',
        'Quiet public landing overlooking terracotta roofs & river barges.',
        'Lisbon', 'Bairro Alto', 'rooftop', 38.7133, -9.1432,
        'hidden_gem', 'active', 50, 2.0, array['Night glow', 'Zero tourists in frame'],
        70, 170, 3, 11, false, now() - interval '6 hours'
      ),
      (
        g_trap_lisbon, v_hana, '@hana_walk', 'Tram 28 Selfie Queue',
        'Packed main corner. Fun once, worth almost zero explorer XP!',
        'Lisbon', 'Baixa', 'quirky-spot', 38.7098, -9.1369,
        'tourist_trap', 'found_out', 10, 0.5, array['Tourist Trap'],
        0, 5, 18, 1, false, now() - interval '12 hours'
      ),
      (
        g_kyoto_matcha, v_teo, '@teo_film', 'Cedar Courtyard Matcha',
        'Four-stool wooden counter hidden past a bicycle repair lane.',
        'Kyoto', 'Nakagyo', 'courtyard', 35.0082, 135.7615,
        'uncharted', 'active', 50, 3.0, array['Zero tourists in frame', 'Hidden detail'],
        65, 215, 2, 17, true, now() - interval '4 hours'
      ),
      (
        g_kyoto_shrine, v_aya, '@aya', 'Moss Fox Lantern Path',
        'Back hillside stone lanterns completely empty after sunset.',
        'Kyoto', 'Higashiyama', 'alley', 35.0014, 135.7782,
        'hidden_gem', 'active', 50, 2.0, array['Night glow'],
        30, 130, 3, 12, true, now() - interval '7 hours'
      ),
      (
        g_kyoto_noodles, v_mika, '@mika_roam', '6-Seat Midnight Udon',
        'Hand-pulled broth steam drifting into a quiet canal alley.',
        'Kyoto', 'Pontocho North', 'noodles', 35.0061, 135.7712,
        'local_pick', 'active', 50, 1.5, array['Night glow', 'Hidden detail'],
        55, 130, 5, 9, false, now() - interval '8 hours'
      ),
      (
        g_kyoto_trap, v_hana, '@hana_walk', 'Main Torii Gate Crowd',
        'Shoulder-to-shoulder tripod wall. Keep walking uphill for 3x gems.',
        'Kyoto', 'Fushimi', 'quirky-spot', 34.9978, 135.7745,
        'tourist_trap', 'found_out', 10, 0.5, array['Tourist Trap'],
        0, 5, 22, 0, false, now() - interval '15 hours'
      ),
      (
        g_sf_steps, v_hana, '@hana_walk', 'Hidden Eucalyptus Stairway',
        '200 cedar steps draped in morning fog above the bay.',
        'San Francisco', 'Telegraph Hill', 'courtyard', 37.8024, -122.4046,
        'uncharted', 'active', 50, 3.0, array['Zero tourists in frame', 'First Discovery'],
        65, 215, 1, 16, true, now() - interval '3 hours'
      ),
      (
        g_sf_mural, v_mika, '@mika_roam', 'Alleyway Risograph Mural',
        'Three-story botanical print tucked behind a sheet-metal garage.',
        'San Francisco', 'Mission', 'mural', 37.7955, -122.4125,
        'hidden_gem', 'active', 50, 2.0, array['Hidden detail', 'Golden hour'],
        60, 160, 3, 13, true, now() - interval '5 hours'
      ),
      (
        g_sf_cafe, v_aya, '@aya', 'Side-Window Cardamom Cortado',
        'Tiny garage counter serving out of an old newspaper kiosk.',
        'San Francisco', 'North Beach', 'espresso', 37.7998, -122.4087,
        'local_pick', 'active', 50, 1.5, array['Zero tourists in frame'],
        40, 115, 4, 10, false, now() - interval '10 hours'
      ),
      (
        g_sf_trap, v_teo, '@teo_film', 'Pier 39 Sea Lion Bleachers',
        'Peak tourist megaphone zone — cheeky +5 pts trophy only.',
        'San Francisco', 'Fisherman Wharf', 'quirky-spot', 37.8075, -122.4102,
        'tourist_trap', 'found_out', 10, 0.5, array['Tourist Trap'],
        0, 5, 27, 2, false, now() - interval '18 hours'
      );
  end if;

  if not exists (select 1 from public.trails) then
    insert into public.trails (
      id, creator_scout_id, creator_handle, title, description, city, district,
      difficulty, completion_bonus, completions_count, detour_votes
    ) values
      (
        t_lisbon_doors, v_aya, '@aya', 'Back-Alley Doors & Espresso',
        'Three hidden stone arches, one sleeping cat, and zero tour buses.',
        'Lisbon', 'Alfama', 'wander', 180, 14, 21
      ),
      (
        t_kyoto_lanes, v_teo, '@teo_film', 'Lantern Lanes After Dusk',
        'Slip behind the main shrine gates into cedar courtyards and midnight broth.',
        'Kyoto', 'Higashiyama', 'deep_cut', 220, 9, 15
      ),
      (
        t_sf_stairways, v_hana, '@hana_walk', 'Fog Steps & Alley Murals',
        'Follow hidden wooden stairways between cedar canopies and risograph walls.',
        'San Francisco', 'North Beach', 'quick', 150, 11, 18
      );

    insert into public.trail_stops (
      trail_id, gem_id, stop_order, clue_title, clue_hint,
      crop_focus_x, crop_focus_y, lat, lng, xp_reward
    ) values
      (
        t_lisbon_doors, g_lantern, 1, 'The Ivy Arch Espresso Counter',
        'Look for two terracotta potted ferns flanking a tiled walk-up window.',
        35, 62, 38.7118, -9.1292, 75
      ),
      (
        t_lisbon_doors, g_cat, 2, 'The Marmalade Stair Guardian',
        'Climb 14 worn limestone steps beside the rusty red bicycle.',
        58, 48, 38.7104, -9.1317, 90
      ),
      (
        t_lisbon_doors, g_arch, 3, 'Cobalt Tile Sunset Arch',
        'Match the crackled blue azulejo corner where two narrow alleys fork.',
        45, 35, 38.7141, -9.1341, 110
      ),
      (
        t_kyoto_lanes, g_kyoto_matcha, 1, 'Cedar Bicycle Lane Gate',
        'Follow the narrow wooden slats past the blue ceramic umbrella stand.',
        42, 55, 35.0082, 135.7615, 85
      ),
      (
        t_kyoto_lanes, g_kyoto_shrine, 2, 'Hillside Moss Lanterns',
        'Turn left where stone lanterns turn green with damp hillside moss.',
        60, 40, 35.0014, 135.7782, 100
      ),
      (
        t_kyoto_lanes, g_kyoto_noodles, 3, 'Canal Steam Curtain',
        'Look for the indigo noren curtain glowing beside the footbridge.',
        50, 65, 35.0061, 135.7712, 120
      ),
      (
        t_sf_stairways, g_sf_cafe, 1, 'Newspaper Kiosk Cortado',
        'Spot the brass espresso handle peeking out of the emerald kiosk.',
        38, 58, 37.7998, -122.4087, 70
      ),
      (
        t_sf_stairways, g_sf_steps, 2, 'Eucalyptus Canopy Steps',
        'Follow the wooden handrail disappearing into eucalyptus mist.',
        52, 34, 37.8024, -122.4046, 95
      ),
      (
        t_sf_stairways, g_sf_mural, 3, 'Garage Door Botanical Print',
        'Find the vermilion hibiscus painted above the alley drainpipe.',
        66, 44, 37.7955, -122.4125, 110
      );
  end if;

  if not exists (select 1 from public.city_blitzes) then
    insert into public.city_blitzes (
      city, title, subtitle, bonus_multiplier, target_category, starts_at, ends_at, active
    ) values
      ('Lisbon', 'Golden Hour Alleyways', '2x XP on hidden alleys & espresso windows', 2.0, 'espresso', now(), now() + interval '4 hours', true),
      ('Kyoto', 'After Hours Lantern Hunt', '2x XP on back-alley shrines & night noodles', 2.0, 'noodles', now(), now() + interval '4 hours', true),
      ('San Francisco', 'Fog-Line Stairway Blitz', '2x XP on hidden steps & alley murals', 2.0, 'courtyard', now(), now() + interval '4 hours', true);
  end if;

  if not exists (select 1 from public.crossed_paths_events) then
    insert into public.crossed_paths_events (
      city, scout_a_id, scout_a_handle, scout_b_id, scout_b_handle, gem_id, bonus_xp, emoji_wave
    ) values
      ('Lisbon', v_aya, '@aya', v_mika, '@mika_roam', g_lantern, 50, '☕');
  end if;
end
$$;
