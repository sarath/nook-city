#!/usr/bin/env node
// E2E verification for Realtime & radar against the LIVE Supabase project.
//
//   npm run e2e:realtime
//
// Env: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (read from .env.local).
// Admin cleanup + blitz checks use the Supabase Management API and need either
// SUPABASE_ACCESS_TOKEN or SUPABASE_ACCESS_TOKEN_FILE (a file holding the token).
// Without it, admin-only checks are skipped and test rows (prefixed "e2e_") are
// left behind.
//
// Simulates two players (separate supabase clients A and B) on the presence
// channel used by src/hooks/useNookGame.ts and checks postgres_changes on B.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function loadEnv() {
  const env = { ...process.env };
  for (const name of ['.env', '.env.local']) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return env;
}

const env = loadEnv();
const URL_ = env.VITE_SUPABASE_URL;
const ANON = env.VITE_SUPABASE_ANON_KEY;
if (!URL_ || !ANON) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
  process.exit(2);
}
const projectRef = new URL(URL_).hostname.split('.')[0];
let mgmtToken = env.SUPABASE_ACCESS_TOKEN || null;
if (!mgmtToken && env.SUPABASE_ACCESS_TOKEN_FILE && fs.existsSync(env.SUPABASE_ACCESS_TOKEN_FILE)) {
  mgmtToken = fs.readFileSync(env.SUPABASE_ACCESS_TOKEN_FILE, 'utf8').trim();
}

async function adminSql(query) {
  if (!mgmtToken) throw new Error('no management token');
  const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${mgmtToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`admin sql ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

// ---- mirrors src/lib/radar.ts (hashString / getFuzzOffset / fuzzWithSessionJitter)
function hashString(input) {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
function fuzz(coords, scoutId, salt) {
  const h1 = hashString(`${scoutId}:${salt}:bearing`);
  const h2 = hashString(`${scoutId}:${salt}:distance`);
  const bearingRad = ((h1 % 3600) / 3600) * Math.PI * 2;
  const distanceM = 100 + ((h2 % 1000) / 1000) * 50;
  const mLat = 111320;
  const mLng = 111320 * Math.cos((coords.lat * Math.PI) / 180);
  return {
    lat: coords.lat + (Math.sin(bearingRad) * distanceM) / mLat,
    lng: coords.lng + (Math.cos(bearingRad) * distanceM) / Math.max(1, mLng),
  };
}
function distanceM(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs = 10000, stepMs = 150) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(stepMs);
  }
  return null;
}

const results = [];
function record(feature, ok, evidence) {
  results.push({ feature, status: ok === null ? 'SKIP' : ok ? 'PASS' : 'FAIL', evidence });
  console.log(`${ok === null ? 'SKIP' : ok ? 'PASS' : 'FAIL'}  ${feature} — ${evidence}`);
}

const mk = () =>
  createClient(URL_, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 20 } },
  });
const A = mk();
const B = mk();

const CITY = 'New York';
const CHANNEL = `nook:city:${CITY.toLowerCase().replace(/\s+/g, '-')}`; // nook:city:new-york
const RUN = Math.random().toString(36).slice(2, 8);
const TRUE_A = { lat: 40.7536, lng: -73.9832 };
const TRUE_B = { lat: 40.7541, lng: -73.9840 };
const created = { scoutIds: [], heldBlitzIds: [], blitzSlotStart: null };

async function cleanup() {
  if (!mgmtToken) {
    console.warn('No management token: e2e_ rows were NOT cleaned up.');
    return;
  }
  // Undo the blitz creation check: drop the slot blitz it created, re-light the parked ones.
  const held = created.heldBlitzIds.map((id) => `'${id}'`).join(',');
  const restoreHeld = created.blitzSlotStart
    ? `delete from public.city_blitzes where city = 'New York' and starts_at = '${created.blitzSlotStart}'
         ${held ? `and id not in (${held})` : ''};
       ${held ? `update public.city_blitzes set active = true where id in (${held});` : ''}`
    : '';
  await adminSql(`
    ${restoreHeld}
    delete from public.city_blitzes where title like 'e2e_rt_%';
    delete from public.crossed_paths_events
      where scout_a_handle like 'e2e_rt_%' or scout_b_handle like 'e2e_rt_%'
         or scout_a_id in (select id from public.scouts where handle like 'e2e_rt_%')
         or scout_b_id in (select id from public.scouts where handle like 'e2e_rt_%');
    delete from public.gem_snaps where scout_handle like 'e2e_rt_%'
      or gem_id in (select id from public.gems where title like 'e2e_rt_%');
    delete from public.gems where title like 'e2e_rt_%';
    delete from public.fog_cells where scout_id in (select id from public.scouts where handle like 'e2e_rt_%');
    delete from public.scouts where handle like 'e2e_rt_%';
  `);
}

async function scoutRow(client, id) {
  const { data, error } = await client.from('scouts').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

async function main() {
  if (mgmtToken) {
    // Clear leftovers of an aborted earlier run (own e2e_rt_ rows only).
    await cleanup();
  }

  // ---- three e2e scouts (C only snaps a gem for the co-snap trigger test)
  const mkScout = async (tag) => {
    const { data, error } = await A.from('scouts')
      .insert({
        client_token: `e2e_${RUN}_${tag}_${crypto.randomUUID()}`,
        handle: `e2e_rt_${tag}_${RUN}`,
        avatar_emoji: '🧪',
        city: CITY,
      })
      .select('*')
      .single();
    if (error) throw new Error(`create scout ${tag}: ${error.message}`);
    created.scoutIds.push(data.id);
    return data;
  };
  const sA = await mkScout('a');
  const sB = await mkScout('b');
  const sC = await mkScout('c');

  // ---- B: postgres_changes listener (same tables as the app's db channel)
  const events = [];
  const dbCh = B.channel(`nook-realtime-db:${sB.id}:${RUN}`);
  for (const [table, event] of [
    ['gems', '*'],
    ['scouts', '*'],
    ['gem_snaps', 'INSERT'],
    ['crossed_paths_events', 'INSERT'],
    ['city_blitzes', '*'],
  ]) {
    dbCh.on('postgres_changes', { event, schema: 'public', table }, (p) =>
      events.push({ table, type: p.eventType, new: p.new, old: p.old }),
    );
  }
  const dbStatus = await new Promise((resolve) => {
    dbCh.subscribe((s) => {
      if (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') resolve(s);
    });
  });
  record('postgres_changes subscribe (client B)', dbStatus === 'SUBSCRIBED', `status=${dbStatus}`);
  await sleep(1500); // let the replication slot pick up the subscription
  const findEvent = (pred, timeout = 10000) => waitFor(() => events.find(pred), timeout);

  // ---- presence: both join nook:city:new-york with key = scout id
  const saltA = crypto.randomUUID().slice(0, 8);
  const saltB = crypto.randomUUID().slice(0, 8);
  const payloadFor = (s, coords, salt, extra = {}) => ({
    scoutId: s.id,
    handle: s.handle,
    avatarEmoji: s.avatar_emoji,
    accentColor: s.accent_color,
    city: CITY,
    ...fuzz(coords, s.id, salt),
    ghostMode: false,
    statusFlare: null,
    flareExpiresAt: null,
    trailBreadcrumbs: [{ ...fuzz(coords, s.id, salt), t: Date.now() }],
    updatedAt: new Date().toISOString(),
    ...extra,
  });
  const join = (client, s, coords, salt, inbox) =>
    new Promise((resolve) => {
      const ch = client.channel(CHANNEL, { config: { presence: { key: s.id } } });
      ch.on('broadcast', { event: 'emoji-wave' }, ({ payload }) => inbox.push({ ev: 'emoji-wave', payload }))
        .on('broadcast', { event: 'ghost' }, ({ payload }) => inbox.push({ ev: 'ghost', payload }))
        .on('presence', { event: 'leave' }, ({ key }) => inbox.push({ ev: 'leave', key }))
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await ch.track(payloadFor(s, coords, salt));
            resolve(ch);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') resolve(null);
        });
    });
  const inboxA = [];
  const inboxB = [];
  const [chA, chB] = await Promise.all([join(A, sA, TRUE_A, saltA, inboxA), join(B, sB, TRUE_B, saltB, inboxB)]);
  if (!chA || !chB) throw new Error('presence channel failed to subscribe');

  const peer = (ch, id) => {
    const entries = ch.presenceState()[id];
    return entries && entries.length ? entries[entries.length - 1] : null;
  };
  const aSeesB = await waitFor(() => peer(chA, sB.id));
  const bSeesA = await waitFor(() => peer(chB, sA.id));
  const dA = bSeesA ? distanceM(TRUE_A, bSeesA) : NaN;
  const dB = aSeesB ? distanceM(TRUE_B, aSeesB) : NaN;
  record(
    'Presence: two clients see each other on ' + CHANNEL,
    Boolean(aSeesB && bSeesA),
    `A sees ${aSeesB?.handle}, B sees ${bSeesA?.handle}`,
  );
  record(
    'Presence: fuzzed position 100-150m off true',
    dA >= 99.5 && dA <= 150.5 && dB >= 99.5 && dB <= 150.5,
    `B sees A ${dA.toFixed(1)}m off, A sees B ${dB.toFixed(1)}m off`,
  );

  // ---- emoji wave A -> B
  const wave = {
    id: `wave-${sA.id}-${Date.now()}`,
    fromScoutId: sA.id,
    fromHandle: sA.handle,
    fromAvatar: sA.avatar_emoji,
    toScoutId: sB.id,
    emoji: '🙌',
    city: CITY,
    sentAt: new Date().toISOString(),
  };
  const sendRes = await chA.send({ type: 'broadcast', event: 'emoji-wave', payload: wave });
  const gotWave = await waitFor(() => inboxB.find((m) => m.ev === 'emoji-wave' && m.payload?.id === wave.id));
  record(
    'Emoji wave broadcast received by other client',
    sendRes === 'ok' && Boolean(gotWave) && gotWave.payload.toScoutId === sB.id,
    `send=${sendRes}, B got ${gotWave ? gotWave.payload.emoji + ' from ' + gotWave.payload.fromHandle : 'nothing'}`,
  );

  // ---- status flare: saved in scouts (20-min expiry), UPDATE reaches B, presence carries it
  const now = Date.now();
  const flareExp = new Date(now + 20 * 60 * 1000).toISOString();
  const { error: flareErr } = await A.from('scouts')
    .update({ status_flare: 'e2e ☕ flare', flare_expires_at: flareExp, updated_at: new Date().toISOString() })
    .eq('id', sA.id);
  const flareRow = flareErr ? null : await scoutRow(B, sA.id);
  const flareEv = await findEvent(
    (e) => e.table === 'scouts' && e.type === 'UPDATE' && e.new.id === sA.id && e.new.status_flare === 'e2e ☕ flare',
  );
  const expMin = flareRow ? (Date.parse(flareRow.flare_expires_at) - now) / 60000 : NaN;
  await chA.track(payloadFor(sA, TRUE_A, saltA, { statusFlare: 'e2e ☕ flare', flareExpiresAt: flareExp }));
  const flarePresence = await waitFor(() => peer(chB, sA.id)?.statusFlare === 'e2e ☕ flare');
  record(
    'Status flare saved + visible with 20-min expiry',
    !flareErr && Math.abs(expMin - 20) < 0.5 && Boolean(flareEv) && Boolean(flarePresence),
    `err=${flareErr?.message ?? 'none'}, expiry in ${expMin.toFixed(2)}min, scouts UPDATE on B=${Boolean(flareEv)}, presence flare on B=${Boolean(flarePresence)}`,
  );

  // ---- fog_cells insert + re-insert (exactly what moveInCity sends) + merge upsert
  const fogRows = ['e2e_r1c1', 'e2e_r1c2'].map((cell_key) => ({ scout_id: sA.id, city: CITY, cell_key }));
  const f1 = await A.from('fog_cells').upsert(fogRows, { onConflict: 'scout_id,city,cell_key', ignoreDuplicates: true });
  const f2 = await A.from('fog_cells').upsert(fogRows, { onConflict: 'scout_id,city,cell_key', ignoreDuplicates: true });
  const f3 = await A.from('fog_cells').upsert(fogRows, { onConflict: 'scout_id,city,cell_key' });
  const { count: fogCount } = await B.from('fog_cells').select('*', { count: 'exact', head: true }).eq('scout_id', sA.id);
  record(
    'fog_cells insert + re-insert (no RLS error)',
    !f1.error && !f2.error && !f3.error && fogCount === 2,
    `insert=${f1.error?.message ?? 'ok'}, re-insert=${f2.error?.message ?? 'ok'}, merge-upsert=${f3.error?.message ?? 'ok'}, rows=${fogCount}`,
  );

  // ---- record_crossed_paths: +50 once per pair per 15 min
  const xa0 = await scoutRow(A, sA.id);
  const xb0 = await scoutRow(A, sB.id);
  const args = {
    p_city: CITY,
    p_scout_a_id: sA.id,
    p_scout_a_handle: sA.handle,
    p_scout_b_id: sB.id,
    p_scout_b_handle: sB.handle,
    p_gem_id: null,
    p_emoji: '🙌',
  };
  const r1 = await A.rpc('record_crossed_paths', args);
  const xa1 = await scoutRow(A, sA.id);
  const xb1 = await scoutRow(A, sB.id);
  // second call from the other side (swapped pair) must be a no-op
  const r2 = await B.rpc('record_crossed_paths', {
    ...args,
    p_scout_a_id: sB.id,
    p_scout_a_handle: sB.handle,
    p_scout_b_id: sA.id,
    p_scout_b_handle: sA.handle,
  });
  const r3 = await A.rpc('record_crossed_paths', args);
  const xa2 = await scoutRow(A, sA.id);
  const xb2 = await scoutRow(A, sB.id);
  const cpEv = await findEvent((e) => e.table === 'crossed_paths_events' && e.new.id === r1.data);
  record(
    'record_crossed_paths awards +50 to both once',
    !r1.error && xa1.xp_total - xa0.xp_total === 50 && xb1.xp_total - xb0.xp_total === 50 &&
      xa1.crossed_paths_count === xa0.crossed_paths_count + 1 && Boolean(cpEv),
    `err=${r1.error?.message ?? 'none'}, A +${xa1.xp_total - xa0.xp_total}, B +${xb1.xp_total - xb0.xp_total}, event on B=${Boolean(cpEv)}`,
  );
  record(
    'record_crossed_paths second call (15-min window) is a no-op',
    !r2.error && !r3.error && r2.data === r1.data && r3.data === r1.data &&
      xa2.xp_total === xa1.xp_total && xb2.xp_total === xb1.xp_total,
    `same event id=${r2.data === r1.data && r3.data === r1.data}, extra XP A=${xa2.xp_total - xa1.xp_total} B=${xb2.xp_total - xb1.xp_total}`,
  );

  // ---- gems / gem_snaps postgres_changes + co-snap Crossed Paths trigger (A & C)
  const { data: gem, error: gemErr } = await A.from('gems')
    .insert({
      scout_id: sA.id,
      scout_handle: sA.handle,
      title: `e2e_rt_gem_${RUN}`,
      caption: 'e2e realtime test gem',
      city: CITY,
      district: 'Midtown',
      category: 'courtyard',
      lat: TRUE_A.lat,
      lng: TRUE_A.lng,
    })
    .select('*')
    .single();
  if (gemErr) throw new Error(`gem insert: ${gemErr.message}`);
  const gemEv = await findEvent((e) => e.table === 'gems' && e.type === 'INSERT' && e.new.id === gem.id);
  record('postgres_changes: gems INSERT reaches client B', Boolean(gemEv), `gem ${gem.title}`);

  const xa3 = await scoutRow(A, sA.id);
  const xc0 = await scoutRow(A, sC.id);
  const snap = (s) =>
    A.from('gem_snaps').insert({
      gem_id: gem.id,
      scout_id: s.id,
      scout_handle: s.handle,
      mode: 'angle_match',
      caption: 'e2e snap',
      vibe_tags: [],
      xp_awarded: 0,
    });
  const s1 = await snap(sA);
  const s2 = await snap(sC);
  const snapEvs = await waitFor(() => {
    const got = events.filter((e) => e.table === 'gem_snaps' && e.new.gem_id === gem.id);
    return got.length >= 2 ? got : null;
  });
  record(
    'postgres_changes: gem_snaps INSERT reaches client B',
    !s1.error && !s2.error && Boolean(snapEvs),
    `snap errs=${s1.error?.message ?? 'ok'}/${s2.error?.message ?? 'ok'}, B got ${snapEvs?.length ?? 0} snap events`,
  );
  const coEv = await findEvent(
    (e) => e.table === 'crossed_paths_events' && e.new.gem_id === gem.id &&
      [e.new.scout_a_id, e.new.scout_b_id].sort().join() === [sA.id, sC.id].sort().join(),
  );
  const xa4 = await scoutRow(A, sA.id);
  const xc1 = await scoutRow(A, sC.id);
  record(
    'Co-snap within 15 min creates crossed_paths event via trigger',
    Boolean(coEv) && xa4.xp_total - xa3.xp_total === 50 && xc1.xp_total - xc0.xp_total === 50,
    `event on B=${Boolean(coEv)} (emoji ${coEv?.new.emoji_wave ?? '-'}), A +${xa4.xp_total - xa3.xp_total}, C +${xc1.xp_total - xc0.xp_total}`,
  );
  const scoutsEv = events.some((e) => e.table === 'scouts' && e.type === 'UPDATE' && e.new.id === sC.id);
  record('postgres_changes: scouts UPDATE (XP) reaches client B', scoutsEv, `C xp update seen=${scoutsEv}`);

  // ---- ensure_city_blitz: create + rotate, city_blitzes changes on B
  if (!mgmtToken) {
    record('ensure_city_blitz create/rotate + city_blitzes realtime', null, 'needs management token');
  } else {
    const slotStartMs = Math.floor(Date.now() / 7200000) * 7200000;
    const inWindow = Date.now() < slotStartMs + 100 * 60000 - 30000;
    created.blitzSlotStart = new Date(slotStartMs).toISOString();
    // Rotation: an expired-but-active e2e blitz must be flipped to inactive.
    const ins = await adminSql(`
      insert into public.city_blitzes (city, title, subtitle, target_category, starts_at, ends_at, active)
      values ('${CITY}', 'e2e_rt_expired_${RUN}', 'e2e', 'courtyard', now() - interval '3 hours', now() - interval '1 minute', true)
      returning id;
    `);
    const expiredId = ins[0].id;
    // Creation: temporarily park the live New York blitz so a fresh slot blitz is created.
    const live = await adminSql(
      `select id from public.city_blitzes where city = '${CITY}' and active and starts_at <= now() and ends_at > now()`,
    );
    created.heldBlitzIds = live.map((r) => r.id);
    if (live.length) {
      await adminSql(
        `update public.city_blitzes set active = false where id in (${live.map((r) => `'${r.id}'`).join(',')})`,
      );
    }
    const eb = await A.rpc('ensure_city_blitz', { p_city: CITY });
    const row = Array.isArray(eb.data) ? eb.data[0] : null;
    const rotEv = await findEvent(
      (e) => e.table === 'city_blitzes' && e.type === 'UPDATE' && e.new.id === expiredId && e.new.active === false,
    );
    record(
      'ensure_city_blitz rotates expired blitz (UPDATE via postgres_changes)',
      !eb.error && Boolean(rotEv),
      `err=${eb.error?.message ?? 'none'}, UPDATE active=false on B=${Boolean(rotEv)}`,
    );
    if (inWindow) {
      const insEv = row && (await findEvent((e) => e.table === 'city_blitzes' && e.type === 'INSERT' && e.new.id === row.id));
      record(
        'ensure_city_blitz creates slot blitz (INSERT via postgres_changes)',
        Boolean(row) && row.starts_at && Date.parse(row.starts_at) === slotStartMs && Boolean(insEv),
        `created "${row?.title}" ${row?.starts_at}->${row?.ends_at}, INSERT on B=${Boolean(insEv)}`,
      );
      const eb2 = await B.rpc('ensure_city_blitz', { p_city: CITY });
      record(
        'ensure_city_blitz idempotent (second call returns same blitz)',
        !eb2.error && eb2.data?.[0]?.id === row?.id,
        `same id=${eb2.data?.[0]?.id === row?.id}`,
      );
    } else {
      record('ensure_city_blitz creates slot blitz', null, 'in 20-min cool-down window of the 2h slot');
    }
  }

  // ---- ghost mode: A goes ghost -> broadcast 'ghost' + untrack; B drops A
  await A.from('scouts').update({ ghost_mode: true }).eq('id', sA.id);
  await chA.send({ type: 'broadcast', event: 'ghost', payload: { scoutId: sA.id } });
  await chA.untrack();
  const ghostMsg = await waitFor(() => inboxB.find((m) => m.ev === 'ghost' && m.payload?.scoutId === sA.id));
  const gone = await waitFor(() => !peer(chB, sA.id));
  record(
    'Ghost mode removes you from others\' radar',
    Boolean(ghostMsg) && Boolean(gone),
    `ghost broadcast on B=${Boolean(ghostMsg)}, A absent from B presenceState=${Boolean(gone)}, B still sees nothing of A`,
  );

  await Promise.all([A.removeAllChannels(), B.removeAllChannels()]);
}

let exitCode = 0;
try {
  await main();
} catch (err) {
  console.error('ERROR', err);
  exitCode = 1;
} finally {
  try {
    await cleanup();
    console.log(mgmtToken ? 'cleanup: e2e_ rows removed' : 'cleanup skipped');
  } catch (err) {
    console.error('cleanup failed', err);
    exitCode = 1;
  }
}
if (results.some((r) => r.status === 'FAIL')) exitCode = 1;
console.log(`\n${results.filter((r) => r.status === 'PASS').length}/${results.length} passed`);
process.exit(exitCode);
