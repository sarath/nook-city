#!/usr/bin/env node
// E2E verification: snap pipeline & gems economy against the LIVE Supabase project.
//
//   npm run e2e:snap
//
// Needs .env.local (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY). Gameplay calls run as
// the anon role exactly like the browser client (two separate clients = two players).
// Admin cleanup (and the Storage delete) uses the Supabase Management API with the token
// in $SUPABASE_ACCESS_TOKEN or the file named by $SUPABASE_ACCESS_TOKEN_FILE. Everything
// created here is prefixed "e2e_" and deleted at the end, even on failure.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

// ---------------------------------------------------------------- env / admin
function loadEnv() {
  const env = { ...process.env };
  const file = path.join(ROOT, '.env.local');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !line.trim().startsWith('#') && env[m[1]] === undefined) {
        env[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    }
  }
  return env;
}
const env = loadEnv();
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const ANON_KEY = env.VITE_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !ANON_KEY) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env.local');
  process.exit(2);
}
const PROJECT_REF = new URL(SUPABASE_URL).hostname.split('.')[0];
const DEFAULT_TOKEN_FILE =
  'C:/Users/sarat/.t3/userdata/secrets/files/8b9aa5a9acd71bb5020dc40e27860386';
function mgmtToken() {
  if (env.SUPABASE_ACCESS_TOKEN) return env.SUPABASE_ACCESS_TOKEN.trim();
  const f = env.SUPABASE_ACCESS_TOKEN_FILE || DEFAULT_TOKEN_FILE;
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim() : null;
}
const MGMT_TOKEN = mgmtToken();

async function sql(query) {
  if (!MGMT_TOKEN) throw new Error('No Management API token (SUPABASE_ACCESS_TOKEN[_FILE])');
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${MGMT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`SQL ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

async function serviceKey() {
  if (!MGMT_TOKEN) return null;
  const res = await fetch(
    `https://api.supabase.com/v1/projects/${PROJECT_REF}/api-keys?reveal=true`,
    { headers: { Authorization: `Bearer ${MGMT_TOKEN}` } },
  );
  if (!res.ok) return null;
  const keys = await res.json();
  const k =
    keys.find((x) => x.name === 'service_role' && x.api_key) ??
    keys.find((x) => x.type === 'secret' && x.api_key);
  return k?.api_key ?? null;
}

// ---------------------------------------------------------------- reporting
const results = [];
function record(feature, ok, evidence) {
  results.push({ feature, status: ok ? 'PASS' : 'FAIL', evidence });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${feature} — ${evidence}`);
}
function check(feature, cond, evidence) {
  record(feature, Boolean(cond), evidence);
  return Boolean(cond);
}

// ---------------------------------------------------------------- game helpers
const CITY = 'New York';
const BOUNDS = { minLat: 40.7455, maxLat: 40.7665, minLng: -73.993, maxLng: -73.964 };
const TIMES_SQUARE = { lat: 40.758, lng: -73.9855 };
const RADIUS = 150;
const MULT = { uncharted: 3, hidden_gem: 2, local_pick: 1.5, tourist_trap: 0.5 };
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

function dist(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLng = r(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const mkClient = () =>
  createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 20 } },
  });

/** Same shape as buildAnalyzeSnapRequest() in src/lib/camera.ts. */
function snapBody(o) {
  return {
    title: o.title ?? 'e2e_snap',
    category: o.category,
    city: CITY,
    district: o.district,
    mode: o.mode ?? 'discovery',
    targetGemId: o.mode && o.mode !== 'discovery' ? (o.targetGemId ?? null) : null,
    lat: o.lat,
    lng: o.lng,
    nearbyGemCount: o.nearbyGemCount ?? 0,
    nearTouristTrap: o.nearTouristTrap ?? false,
    isFirstDiscovery: o.isFirstDiscovery ?? false,
    blitzMultiplier: o.blitzMultiplier ?? 1,
    hourOfDay: o.hourOfDay ?? 12,
    source: o.source ?? 'live',
    similarity: o.similarity ?? null,
    targetRarityTier: o.targetRarityTier ?? null,
    targetStatus: o.targetStatus ?? null,
    targetSnapCount: o.targetSnapCount ?? null,
    brightness: 0.55,
    saturation: 0.4,
    edgeDetail: 0.3,
    contrast: 0.2,
    warmth: 0,
    highlightRatio: 0,
    clippedRatio: 0,
    darkRatio: 0.05,
    flatRatio: 0.1,
    ...(o.metrics ?? {}),
  };
}

async function analyze(client, body) {
  const { data, error } = await client.functions.invoke('analyze-snap', { body });
  if (error) throw new Error(`analyze-snap: ${error.message}`);
  return data;
}

function sumBreakdown(r) {
  return (r.bonusBreakdown ?? []).reduce((s, l) => s + l.points, 0);
}
function xpConsistent(r) {
  if (r.rarityTier === 'tourist_trap') return r.totalXp === 5;
  return (
    r.totalXp === Math.round(r.basePoints * r.multiplier * r.blitzMultiplier) + sumBreakdown(r) &&
    r.bonusPoints === sumBreakdown(r) &&
    r.multiplier === MULT[r.rarityTier]
  );
}
const short = (r) =>
  `tier=${r.rarityTier} x${r.multiplier} blitz=${r.blitzMultiplier} xp=${r.totalXp} nearby=${r.nearbyGemCount} tags=[${(r.vibeTags ?? []).join('|')}] server=${r.serverChecked}`;

function waitFor(predicate, ms = 8000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const tick = () => {
      const v = predicate();
      if (v) return resolve(v);
      if (Date.now() - start > ms) return resolve(null);
      setTimeout(tick, 100);
    };
    tick();
  });
}

// ---------------------------------------------------------------- main
const created = { scouts: [], gems: [], storagePaths: [] };
const clientA = mkClient();
const clientB = mkClient();
const channels = [];

async function createScout(client, tag) {
  const { data, error } = await client
    .from('scouts')
    .insert({
      client_token: `e2e_${tag}_${RUN}`,
      handle: `e2e_${tag}_${RUN}`.slice(0, 24),
      avatar_emoji: '🧪',
      accent_color: '#FF5A36',
      city: CITY,
      xp_total: 0,
      xp_weekly: 0,
    })
    .select('*')
    .single();
  if (error) throw new Error(`create scout ${tag}: ${error.message}`);
  created.scouts.push(data.id);
  return data;
}
async function getScout(client, id) {
  const { data } = await client
    .from('scouts')
    .select('xp_total,xp_weekly,detour_royalties')
    .eq('id', id)
    .single();
  return data;
}

async function main() {
  // ----- players
  const A = await createScout(clientA, 'snapA');
  const B = await createScout(clientB, 'snapB');
  check('anon scouts created (2 players)', A.id && B.id, `A=${A.handle} B=${B.handle}`);

  // ----- city gems (real, excluding test data) for choosing deterministic spots
  const { data: gems } = await clientA
    .from('gems')
    .select('id,lat,lng,category,district,status,rarity_tier,snap_count,title')
    .eq('city', CITY);
  const realGems = gems.filter((g) => !g.title.startsWith('e2e_'));
  const countAt = (p) => gems.filter((g) => dist(p, g) <= RADIUS).length;
  const spots = { 0: null, 12: null, 35: null };
  for (let lat = BOUNDS.minLat + 0.0004; lat < BOUNDS.maxLat; lat += 0.0003) {
    for (let lng = BOUNDS.minLng + 0.0004; lng < BOUNDS.maxLng; lng += 0.0003) {
      const p = { lat: +lat.toFixed(5), lng: +lng.toFixed(5) };
      if (dist(p, TIMES_SQUARE) < 400) continue;
      const near = gems.filter((g) => dist(p, g) <= RADIUS + 40);
      const c = countAt(p);
      // Require a margin so concurrent verifiers' gems a few metres away do not flip tiers.
      const stable = near.length === c;
      if (!stable) continue;
      if (c === 0 && !spots[0] && gems.every((g) => dist(p, g) > 400)) spots[0] = p;
      if (c >= 1 && c <= 2 && !spots[12]) spots[12] = p;
      if (c >= 3 && c <= 5 && !spots[35]) spots[35] = p;
    }
  }
  check(
    'test spots found from live gem density',
    spots[0] && spots[12] && spots[35],
    `uncharted@${JSON.stringify(spots[0])} hidden@${JSON.stringify(spots[12])} local@${JSON.stringify(spots[35])}`,
  );

  // ----- rarity tiers (server re-derives density; client lies nearbyGemCount=0)
  const tierCase = async (label, spot, expectTier) => {
    const r = await analyze(
      clientA,
      snapBody({ ...spot, category: 'quirky-spot', district: 'Theater District', nearbyGemCount: 0 }),
    );
    check(
      `analyze-snap ${label}`,
      r.verified && r.serverChecked && r.rarityTier === expectTier && xpConsistent(r) && r.basePoints === 50,
      short(r),
    );
    return r;
  };
  await tierCase('uncharted (0 nearby, 3x)', spots[0], 'uncharted');
  await tierCase('hidden_gem (1-2 nearby, 2x)', spots[12], 'hidden_gem');
  await tierCase('local_pick (3-5 nearby, 1.5x)', spots[35], 'local_pick');

  // ----- tourist trap: Times Square
  const trap = await analyze(
    clientA,
    snapBody({ ...TIMES_SQUARE, category: 'street-cat', district: 'Theater District', nearTouristTrap: true, blitzMultiplier: 3 }),
  );
  check(
    'analyze-snap tourist_trap flat +5 (Times Square, client flag)',
    trap.verified && trap.rarityTier === 'tourist_trap' && trap.totalXp === 5 && trap.blitzMultiplier === 1 &&
      trap.vibeTags.length === 1 && trap.vibeTags[0] === 'Tourist Trap',
    short(trap),
  );
  const trapLie = await analyze(
    clientA,
    snapBody({ ...TIMES_SQUARE, category: 'quirky-spot', district: 'Theater District', nearTouristTrap: false }),
  );
  check(
    'analyze-snap tourist_trap enforced server-side (client says nearTouristTrap=false)',
    trapLie.verified && trapLie.rarityTier === 'tourist_trap' && trapLie.totalXp === 5,
    short(trapLie),
  );

  // ----- first discovery (server-derived; client claims are ignored)
  const fdCat = ['street-cat', 'rooftop', 'mural', 'alley', 'espresso', 'bookshop', 'noodles'].find(
    (c) => !gems.some((g) => g.category === c && g.district === 'Midtown South'),
  );
  const fd = await analyze(
    clientA,
    snapBody({ ...spots[0], category: fdCat, district: 'Midtown South', isFirstDiscovery: false }),
  );
  check(
    `first discovery (${fdCat} @ Midtown South) +30`,
    fd.verified && fd.isFirstDiscovery === true && fd.vibeTags.includes('First Discovery') &&
      fd.bonusBreakdown.some((l) => l.label === 'First Discovery' && l.points === 30) && xpConsistent(fd),
    short(fd),
  );
  const notFd = await analyze(
    clientA,
    snapBody({ ...spots[0], category: 'quirky-spot', district: 'Theater District', isFirstDiscovery: true }),
  );
  check(
    'first discovery claim refused when category already logged in district',
    notFd.isFirstDiscovery === false && !notFd.vibeTags.includes('First Discovery'),
    short(notFd),
  );

  // ----- vibe bonuses
  const vibe = async (label, metrics, hourOfDay, category, expectLabel, pts) => {
    const r = await analyze(
      clientA,
      snapBody({ ...spots[0], category, district: 'Theater District', hourOfDay, metrics }),
    );
    const ok = r.verified && r.bonusBreakdown.some((l) => l.label === expectLabel && l.points === pts) && xpConsistent(r);
    check(`vibe bonus: ${label} +${pts}`, ok, short(r));
  };
  await vibe('Zero tourists', {}, 12, 'quirky-spot', 'Zero tourists', 40);
  await vibe('Hidden detail (edgeDetail>=0.45)', { edgeDetail: 0.6 }, 12, 'quirky-spot', 'Hidden detail', 25);
  await vibe('Night glow (22h, dim)', { brightness: 0.3 }, 22, 'quirky-spot', 'Night glow', 30);
  await vibe('Golden hour (18h, warm)', { warmth: 0.1 }, 18, 'quirky-spot', 'Golden hour', 35);
  await vibe('Street cat', {}, 12, 'street-cat', 'Street cat', 50);

  // ----- blitz multiplier (server reads city_blitzes; client value is not trusted)
  const { data: blitzes } = await clientA
    .from('city_blitzes')
    .select('bonus_multiplier,target_category,ends_at,active')
    .eq('city', CITY)
    .eq('active', true);
  const live = (blitzes ?? []).find((b) => Date.parse(b.ends_at) > Date.now());
  if (live) {
    const cat = live.target_category ?? 'courtyard';
    const r = await analyze(clientA, snapBody({ ...spots[0], category: cat, district: 'Turtle Bay', blitzMultiplier: 1 }));
    check(
      `blitz multiplier x${live.bonus_multiplier} on ${cat}`,
      r.blitzMultiplier === Number(live.bonus_multiplier) && xpConsistent(r) &&
        r.totalXp === Math.round(50 * r.multiplier * Number(live.bonus_multiplier)) + r.bonusPoints,
      short(r),
    );
  }
  const offCat = ['alley', 'mural', 'bookshop'].find((c) => !live || c !== live.target_category);
  const lie = await analyze(clientA, snapBody({ ...spots[0], category: offCat, district: 'Theater District', blitzMultiplier: 3 }));
  check(
    'blitz multiplier not trusted from client (off-target category sends 3)',
    lie.blitzMultiplier === 1 && xpConsistent(lie),
    short(lie),
  );

  // ----- anti-cheat frame checks
  const reject = async (label, metrics, source = 'live') => {
    const r = await analyze(clientA, snapBody({ ...spots[0], category: 'alley', district: 'Theater District', metrics, source }));
    check(`anti-cheat rejects ${label}`, r.verified === false && r.totalXp === 0 && typeof r.reason === 'string', `verified=${r.verified} reason="${r.reason}"`);
  };
  await reject('dark frame (brightness 0.03)', { brightness: 0.03 });
  await reject('dark frame (darkRatio 0.97)', { darkRatio: 0.97 });
  await reject('blank frame (edgeDetail 0.02)', { edgeDetail: 0.02 });
  await reject('blank frame (contrast 0.01)', { contrast: 0.01 });
  await reject('blown-out frame (clipped 0.7)', { clippedRatio: 0.7 });
  await reject('screen-like frame (flatRatio 0.9, live)', { flatRatio: 0.9 });
  const scene = await analyze(clientA, snapBody({ ...spots[0], category: 'alley', district: 'Theater District', metrics: { flatRatio: 0.9 }, source: 'scene' }));
  check('anti-cheat exempts synthetic scene fallback (flatRatio 0.9)', scene.verified === true, short(scene));

  // ----- Storage upload (real JPEG) + public URL
  const jpeg = fs.readFileSync(path.join(HERE, 'fixtures', 'snap.jpg'));
  const objectPath = `new-york/e2e_${A.id}-${Date.now()}.jpg`;
  const { error: upErr } = await clientA.storage
    .from('nook-snaps')
    .upload(objectPath, new Blob([jpeg], { type: 'image/jpeg' }), { contentType: 'image/jpeg', upsert: false });
  if (!upErr) created.storagePaths.push(objectPath);
  const publicUrl = clientA.storage.from('nook-snaps').getPublicUrl(objectPath).data.publicUrl;
  const got = upErr ? null : await fetch(publicUrl);
  const gotBytes = got ? Buffer.from(await got.arrayBuffer()) : null;
  check(
    'Storage upload to nook-snaps + public URL serves 200',
    !upErr && got?.status === 200 && /image\/jpeg/.test(got.headers.get('content-type') ?? '') && gotBytes?.equals(jpeg),
    upErr ? `upload error: ${upErr.message}` : `status=${got.status} type=${got.headers.get('content-type')} bytes=${gotBytes?.length}/${jpeg.length}`,
  );

  // ----- B listens (Realtime) for A's gem insert / gem updates
  const events = { gemInsert: [], gemUpdate: [], snapInsert: [] };
  const ch = clientB
    .channel(`e2e-snap-${RUN}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'gems' }, (p) => events.gemInsert.push(p.new))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'gems' }, (p) => events.gemUpdate.push(p.new))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'gem_snaps' }, (p) => events.snapInsert.push(p.new));
  channels.push(ch);
  const subscribed = await new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), 10000);
    ch.subscribe((s) => {
      if (s === 'SUBSCRIBED') {
        clearTimeout(t);
        resolve(true);
      }
    });
  });
  check('player B Realtime channel subscribed', subscribed, `channel e2e-snap-${RUN}`);
  await new Promise((r) => setTimeout(r, 1500));

  // ----- discovery: gem + gem_snap + award_scout_xp exactly like submitSnap()
  const disc = await analyze(clientA, snapBody({ ...spots[0], category: 'alley', district: 'Theater District', title: `e2e_snapgem_${RUN}` }));
  const gemPayload = {
    scout_id: A.id,
    scout_handle: A.handle,
    title: `e2e_snapgem_${RUN}`,
    caption: 'e2e caption',
    city: CITY,
    district: 'Theater District',
    category: 'alley',
    lat: spots[0].lat,
    lng: spots[0].lng,
    photo_url: publicUrl,
    rarity_tier: disc.rarityTier,
    status: 'active',
    base_points: disc.basePoints,
    multiplier: disc.multiplier,
    vibe_tags: disc.vibeTags,
    bonus_points: disc.bonusPoints,
    total_xp: disc.totalXp,
    snap_count: 1,
    detour_votes: 0,
    is_first_discovery: disc.isFirstDiscovery ?? false,
  };
  const { data: gem, error: gemErr } = await clientA.from('gems').insert(gemPayload).select('*').single();
  if (gem) created.gems.push(gem.id);
  check('anon insert gem (client payload)', !gemErr && gem?.rarity_tier === disc.rarityTier, gemErr ? gemErr.message : `id=${gem.id} tier=${gem.rarity_tier} total_xp=${gem.total_xp}`);
  const { error: snapErr } = await clientA.from('gem_snaps').insert({
    gem_id: gem.id, scout_id: A.id, scout_handle: A.handle, mode: 'discovery',
    photo_url: publicUrl, caption: 'e2e caption', vibe_tags: disc.vibeTags, xp_awarded: disc.totalXp,
  });
  const before = await getScout(clientA, A.id);
  const { error: xpErr } = await clientA.rpc('award_scout_xp', { p_scout_id: A.id, p_xp: disc.totalXp, p_is_royalty: false, p_is_crossed: false });
  const after = await getScout(clientA, A.id);
  check('anon insert gem_snap (discovery)', !snapErr, snapErr?.message ?? 'ok');
  check(
    'award_scout_xp raises xp_total and xp_weekly',
    !xpErr && after.xp_total - before.xp_total === disc.totalXp && after.xp_weekly - before.xp_weekly === disc.totalXp,
    xpErr?.message ?? `+${disc.totalXp}: total ${before.xp_total}->${after.xp_total}, weekly ${before.xp_weekly}->${after.xp_weekly}`,
  );
  const { data: gemAfterDisc } = await clientA.from('gems').select('snap_count,status').eq('id', gem.id).single();
  check('discovery snap does not bump snap_count', gemAfterDisc.snap_count === 1 && gemAfterDisc.status === 'active', JSON.stringify(gemAfterDisc));
  const seenInsert = await waitFor(() => events.gemInsert.find((g) => g.id === gem.id));
  check('player B receives gem INSERT via Realtime', seenInsert, seenInsert ? `title=${seenInsert.title}` : 'no event in 8s');

  // ----- re-snap before graduation: gem pays like a hidden gem
  const preResnap = await analyze(clientB, snapBody({ ...spots[0], category: 'alley', district: 'Theater District', mode: 'angle_match', targetGemId: gem.id, similarity: 0.9, targetRarityTier: gem.rarity_tier, targetStatus: 'active', targetSnapCount: 1 }));
  check('re-snap of active gem scores hidden_gem 2x + angle bonus', preResnap.verified && preResnap.rarityTier === 'hidden_gem' && preResnap.bonusBreakdown.some((l) => l.label.startsWith('Angle match') && l.points === 90), short(preResnap));

  // ----- gem graduation (rolling 7-day snaps >= threshold -> found_out)
  const { data: threshold } = await clientB.rpc('nook_graduation_threshold');
  let gradErr = null;
  for (let i = 1; i < threshold; i++) {
    const { error } = await clientB.from('gem_snaps').insert({
      gem_id: gem.id, scout_id: B.id, scout_handle: B.handle, mode: i % 2 ? 'angle_match' : 'remix',
      photo_url: publicUrl, caption: `e2e resnap ${i}`, vibe_tags: [], xp_awarded: 0,
    });
    if (error) gradErr = error;
    if (i === threshold - 2) {
      const { data: mid } = await clientB.from('gems').select('status').eq('id', gem.id).single();
      check(`gem stays active at ${threshold - 1} weekly snaps`, mid.status === 'active', `status=${mid.status}`);
    }
  }
  const { data: grad } = await clientB.from('gems').select('status,rarity_tier,base_points,multiplier,snap_count').eq('id', gem.id).single();
  check(
    `gem graduates to found_out at ${threshold} weekly snaps; point value drops`,
    !gradErr && grad.status === 'found_out' && grad.rarity_tier === 'tourist_trap' && grad.base_points <= 10 && Number(grad.multiplier) <= 0.5 && grad.snap_count === threshold,
    gradErr?.message ?? JSON.stringify(grad),
  );
  const seenGrad = await waitFor(() => events.gemUpdate.find((g) => g.id === gem.id && g.status === 'found_out'));
  check('player B receives found_out UPDATE via Realtime', seenGrad, seenGrad ? `status=${seenGrad.status}` : 'no event in 8s');
  const postResnap = await analyze(clientB, snapBody({ ...spots[0], category: 'alley', district: 'Theater District', mode: 'angle_match', targetGemId: gem.id, similarity: 0.9, targetRarityTier: 'hidden_gem', targetStatus: 'active', targetSnapCount: 1 }));
  check('re-snap of Found Out gem pays tourist-trap +5 (server ignores stale client target)', postResnap.rarityTier === 'tourist_trap' && postResnap.totalXp === 5, short(postResnap));

  // ----- detour votes: vote_worth_detour(p_gem_id, p_trail_id, p_scout_id)
  const aBefore = await getScout(clientA, A.id);
  const { data: v1, error: v1e } = await clientB.rpc('vote_worth_detour', { p_gem_id: gem.id, p_trail_id: null, p_scout_id: B.id });
  const aAfter = await getScout(clientA, A.id);
  const royalty = aAfter.xp_total - aBefore.xp_total;
  check(
    'detour vote counts + royalty XP to discoverer',
    !v1e && v1?.ok === true && v1.votes === 1 && royalty > 0 && royalty === v1.royalty_xp &&
      aAfter.xp_weekly - aBefore.xp_weekly === royalty && aAfter.detour_royalties - aBefore.detour_royalties === royalty,
    v1e?.message ?? `${JSON.stringify(v1)}; A xp +${royalty}, royalties +${aAfter.detour_royalties - aBefore.detour_royalties}`,
  );
  const { data: v2 } = await clientB.rpc('vote_worth_detour', { p_gem_id: gem.id, p_trail_id: null, p_scout_id: B.id });
  const aAfter2 = await getScout(clientA, A.id);
  check('second vote by same scout refused (one per scout)', v2?.ok === false && v2.reason === 'already_voted' && v2.votes === 1 && aAfter2.xp_total === aAfter.xp_total, JSON.stringify(v2));
  const { data: v3 } = await clientA.rpc('vote_worth_detour', { p_gem_id: gem.id, p_trail_id: null, p_scout_id: A.id });
  const aAfter3 = await getScout(clientA, A.id);
  check('self-vote refused (no royalty)', v3?.ok === false && v3.reason === 'own_gem' && aAfter3.xp_total === aAfter.xp_total, JSON.stringify(v3));
  const { data: v4 } = await clientB.rpc('vote_worth_detour', { p_gem_id: gem.id, p_trail_id: null, p_scout_id: null });
  check('anonymous (no scout) vote does not count', v4?.ok === false && v4.votes === 1, JSON.stringify(v4));
  await clientB.from('gems').update({ detour_votes: 999 }).eq('id', gem.id);
  const { error: ledgerErr } = await clientB.from('gem_detour_votes').insert({ gem_id: gem.id, scout_id: A.id });
  const { data: tally } = await clientB.from('gems').select('detour_votes').eq('id', gem.id).single();
  check('detour_votes cannot be forged by direct UPDATE / ledger INSERT', tally.detour_votes === 1 && Boolean(ledgerErr), `detour_votes=${tally.detour_votes} ledgerInsert=${ledgerErr ? 'denied' : 'ALLOWED'}`);
}

async function cleanup() {
  for (const ch of channels) await ch.unsubscribe().catch(() => {});
  await clientA.removeAllChannels().catch(() => {});
  await clientB.removeAllChannels().catch(() => {});
  const notes = [];
  try {
    if (created.storagePaths.length) {
      const key = await serviceKey();
      if (key) {
        const admin = createClient(SUPABASE_URL, key, { auth: { persistSession: false } });
        const { error } = await admin.storage.from('nook-snaps').remove(created.storagePaths);
        notes.push(error ? `storage delete failed: ${error.message}` : `storage objects removed: ${created.storagePaths.length}`);
      } else notes.push('storage delete skipped (no service key)');
    }
    // Every e2e_snap* row (this run + leftovers of earlier aborted snap runs; other verifiers' e2e_ data is left alone).
    const res = await sql(`
      with s as (select id from public.scouts where handle like 'e2e\\_snap%' or client_token like 'e2e\\_snap%'),
      g as (select id from public.gems where title like 'e2e\\_snap%' or scout_id in (select id from s)),
      d1 as (delete from public.gem_detour_votes where gem_id in (select id from g) or scout_id in (select id from s) returning 1),
      d2 as (delete from public.gem_snaps where gem_id in (select id from g) or scout_id in (select id from s) returning 1),
      d3 as (delete from public.crossed_paths_events where scout_a_id in (select id from s) or scout_b_id in (select id from s) returning 1),
      d4 as (delete from public.gems where id in (select id from g) returning 1)
      select (select count(*) from d1) votes, (select count(*) from d2) snaps, (select count(*) from d3) crossed, (select count(*) from d4) gems;
    `);
    const res2 = await sql(`with d as (delete from public.scouts where handle like 'e2e\\_snap%' or client_token like 'e2e\\_snap%' returning 1) select count(*) scouts from d;`);
    notes.push(`db cleanup: ${JSON.stringify(res[0])} ${JSON.stringify(res2[0])}`);
    const left = await sql(`select (select count(*) from public.scouts where handle like 'e2e\\_snap%') s, (select count(*) from public.gems where title like 'e2e\\_snap%') g;`);
    notes.push(`leftovers: ${JSON.stringify(left[0])}`);
  } catch (e) {
    notes.push(`cleanup error: ${e.message}`);
  }
  for (const n of notes) console.log(`cleanup  ${n}`);
}

let crashed = null;
try {
  await main();
} catch (e) {
  crashed = e;
  record('script completed', false, e.stack ?? String(e));
} finally {
  await cleanup();
}
const failed = results.filter((r) => r.status === 'FAIL');
console.log(`\n${results.length - failed.length}/${results.length} checks passed${crashed ? ' (crashed)' : ''}`);
process.exit(failed.length ? 1 : 0);
