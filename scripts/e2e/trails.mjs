#!/usr/bin/env node
// E2E verification for trails, leaderboards, passport and onboarding against the
// LIVE Supabase project configured in .env.local.
//
//   npm run e2e:trails
//
// Two players (author A, runner B) are separate supabase-js clients; B listens on
// Realtime for A's trail, A listens for B's completion/royalty updates.
// Every row created uses an "e2e_" prefix and is removed at the end. If
// SUPABASE_ACCESS_TOKEN (or SUPABASE_ACCESS_TOKEN_FILE) is set, cleanup runs as
// admin SQL through the Management API (scouts have no DELETE policy for anon).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import {
  buildPhotoLog,
  computeDeepestCut,
  computeNeighborhoodScouts,
  computePassportStamps,
  computeTrailblazers,
  computeWeeklyExplorers,
  effectiveWeeklyXp,
  getWeekStartIsoDate,
  isPhotoBy,
  normalizeHandle,
  PASSPORT_STAMP_TOTAL,
} from '../../src/lib/passport.ts';
import { claimHandle, fetchSnapsForPassport } from '../../src/lib/passportSync.ts';
import { CITIES } from '../../src/lib/cities.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function loadEnv() {
  const out = {};
  for (const file of ['.env', '.env.local']) {
    const p = path.join(ROOT, file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return { ...out, ...process.env };
}

const env = loadEnv();
const URL_ = env.VITE_SUPABASE_URL;
const KEY = env.VITE_SUPABASE_ANON_KEY;
if (!URL_ || !KEY) {
  console.error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in .env.local');
  process.exit(2);
}
const PROJECT_REF = new URL(URL_).hostname.split('.')[0];
const ADMIN_TOKEN =
  env.SUPABASE_ACCESS_TOKEN ||
  (env.SUPABASE_ACCESS_TOKEN_FILE && fs.existsSync(env.SUPABASE_ACCESS_TOKEN_FILE)
    ? fs.readFileSync(env.SUPABASE_ACCESS_TOKEN_FILE, 'utf8').trim()
    : '');

async function adminSql(query) {
  if (!ADMIN_TOKEN) throw new Error('no admin token');
  const r = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`admin sql ${r.status}: ${JSON.stringify(body)}`);
  return body;
}

const mk = () =>
  createClient(URL_, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 20 } },
  });
const A = mk(); // author
const B = mk(); // runner

const results = [];
function record(feature, ok, evidence) {
  results.push({ feature, status: ok ? 'PASS' : 'FAIL', evidence });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${feature} — ${evidence}`);
}
async function check(feature, fn) {
  try {
    const r = await fn();
    record(feature, r.ok, r.evidence);
  } catch (e) {
    record(feature, false, `threw: ${e?.message ?? e}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(pred, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred()) return true;
    await sleep(100);
  }
  return pred();
}
const must = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

const RUN = Math.random().toString(36).slice(2, 7);
const CITY = 'New York';
const created = { scoutIds: [], trailIds: [] };

// Same insert shape as loadOrCreateScout(): client_token + default @scout handle.
async function onboardScout(client, tag) {
  const token = `e2e_tok_${RUN}_${tag}`;
  const row = must(
    await client
      .from('scouts')
      .insert({
        client_token: token,
        handle: `@e2e_${RUN}_${tag}_tmp`,
        avatar_emoji: '🧭',
        accent_color: '#FF5A36',
        city: CITY,
        status_flare: '☕ Espresso hunt',
        flare_expires_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
        xp_total: 120,
        xp_weekly: 120,
      })
      .select('*')
      .single(),
    `insert scout ${tag}`,
  );
  created.scoutIds.push(row.id);
  return row;
}
const getScout = async (client, id) =>
  must(await client.from('scouts').select('*').eq('id', id).single(), 'get scout');

async function main() {
  console.log(`nook e2e:trails run=${RUN} project=${PROJECT_REF}`);

  // Snapshot real scouts' XP so we can prove we did not touch them.
  const realBefore = must(
    await A.from('scouts').select('id, handle, xp_total, xp_weekly').not('client_token', 'like', 'e2e_%'),
    'snapshot scouts',
  );

  /* ---------------- New York seed integrity ---------------- */
  const gems = must(await A.from('gems').select('*').eq('city', CITY), 'gems');
  const trails = must(await A.from('trails').select('*').eq('city', CITY), 'trails');
  const stops = must(
    await A.from('trail_stops').select('*').in('trail_id', trails.map((t) => t.id)).order('stop_order'),
    'stops',
  );
  await check('seed: 21 New York gems', async () => ({
    ok: gems.length === 21,
    evidence: `${gems.length} gems in New York`,
  }));
  await check('seed: 2 trails x 4 stops', async () => {
    const counts = trails.map((t) => `${t.title}=${stops.filter((s) => s.trail_id === t.id).length}`);
    const seeded = trails.filter((t) => !t.title.startsWith('e2e_'));
    return {
      ok: seeded.length === 2 && seeded.every((t) => stops.filter((s) => s.trail_id === t.id).length === 4),
      evidence: counts.join(', '),
    };
  });
  await check('seed: New York blitz active', async () => {
    const bl = must(await A.from('city_blitzes').select('*').eq('city', CITY).eq('active', true), 'blitz');
    const live = bl.filter((b) => !b.ends_at || Date.parse(b.ends_at) > Date.now());
    return { ok: live.length >= 1, evidence: `${live.length} active, ends ${live[0]?.ends_at}` };
  });
  await check('seed: photo URLs return 200', async () => {
    const urls = [
      ...new Set([...gems.map((g) => g.photo_url), ...stops.map((s) => s.photo_url)].filter(Boolean)),
    ];
    const bad = [];
    // Sequential + polite UA with backoff: Wikimedia answers 429 to bursts of anonymous requests.
    const headers = { 'User-Agent': 'nook-e2e/1.0 (verification script)' };
    for (const u of urls) {
      let res = null;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        res = await fetch(u, { method: attempt === 0 ? 'HEAD' : 'GET', redirect: 'follow', headers }).catch(() => null);
        if (res?.status === 200) break;
        await sleep(800 * (attempt + 1));
      }
      if (!res || res.status !== 200) bad.push(`${res?.status ?? 'ERR'} ${u}`);
    }
    // null photo_url is intentional in the seed (no free photo -> app shows category art)
    const nulls = gems.filter((g) => !g.photo_url).length + stops.filter((s) => !s.photo_url).length;
    return {
      ok: bad.length === 0 && urls.length > 0,
      evidence: `${urls.length - bad.length}/${urls.length} distinct URLs 200 (${nulls} rows intentionally null -> category art)${bad.length ? `; bad: ${bad.slice(0, 3).join(' | ')}` : ''}`,
    };
  });

  /* ---------------- Onboarding ---------------- */
  const scoutA = await onboardScout(A, 'a');
  const scoutB = await onboardScout(B, 'b');
  const handleA = normalizeHandle(`e2e_${RUN}_author`);
  const handleB = normalizeHandle(`e2e_${RUN}_runner`);

  await check('onboarding: create scout + claim unique handle', async () => {
    const r1 = await claimHandle(A, scoutA.id, handleA);
    const r2 = await claimHandle(B, scoutB.id, handleB);
    const a = await getScout(A, scoutA.id);
    return {
      ok: r1.result === 'ok' && r2.result === 'ok' && a.handle === handleA,
      evidence: `claim A=${r1.result} B=${r2.result}, stored ${a.handle}`,
    };
  });
  await check('onboarding: duplicate handle (case-insensitive) rejected', async () => {
    const upper = handleA.toUpperCase();
    const rpc = await claimHandle(B, scoutB.id, upper);
    const { error: insErr } = await B.from('scouts').insert({
      client_token: `e2e_tok_${RUN}_dup`,
      handle: upper,
      city: CITY,
    });
    const { error: updErr } = await B.from('scouts').update({ handle: upper }).eq('id', scoutB.id);
    const b = await getScout(B, scoutB.id);
    return {
      ok: rpc.result === 'taken' && insErr?.code === '23505' && updErr?.code === '23505' && b.handle === handleB,
      evidence: `claim=${rpc.result}, raw insert=${insErr?.code ?? 'accepted!'}, raw update=${updErr?.code ?? 'accepted!'}`,
    };
  });
  await check('onboarding: invalid handle rejected', async () => {
    const r = await claimHandle(B, scoutB.id, '@');
    return { ok: r.result === 'invalid', evidence: `claim('@')=${r.result}` };
  });

  /* ---------------- Realtime subscriptions (2 players) ---------------- */
  const seenByB = { trail: null, stops: 0, trailUpdate: null };
  const seenByA = { scoutUpdates: [] };
  const chB = B.channel(`e2e-trails-b-${RUN}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'trails' }, (p) => {
      if (!p.new?.title?.startsWith(`e2e_${RUN}`)) return;
      if (p.eventType === 'INSERT') seenByB.trail = p.new;
      if (p.eventType === 'UPDATE') seenByB.trailUpdate = p.new;
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'trail_stops' }, (p) => {
      if (seenByB.trail && p.new.trail_id === seenByB.trail.id) seenByB.stops += 1;
      else if (!seenByB.trail) seenByB.pending = [...(seenByB.pending ?? []), p.new];
    });
  const chA = A.channel(`e2e-trails-a-${RUN}`).on(
    'postgres_changes',
    { event: 'UPDATE', schema: 'public', table: 'scouts' },
    (p) => {
      if (p.new.id === scoutA.id) seenByA.scoutUpdates.push(p.new);
    },
  );
  const subscribed = (ch) =>
    new Promise((res) => ch.subscribe((s) => (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') && res(s)));
  const [sA, sB] = await Promise.all([subscribed(chA), subscribed(chB)]);
  await sleep(1500);

  /* ---------------- Trail creation (as createTrail does) ---------------- */
  const pick = gems.slice(0, 3);
  const stopPayloads = pick.map((g, idx) => ({
    gem_id: g.id,
    stop_order: idx + 1,
    clue_title: `e2e clue ${idx + 1}`,
    clue_hint: 'follow the signal',
    crop_focus_x: 50,
    crop_focus_y: 40,
    lat: g.lat,
    lng: g.lng,
    photo_url: g.photo_url,
    xp_reward: 75 + idx * 15,
  }));
  const title = `e2e_${RUN}_trail`;
  let trail = null;
  await check('trail: create_trail_with_stops (3 stops)', async () => {
    const data = must(
      await A.rpc('create_trail_with_stops', {
        p_creator_scout_id: scoutA.id,
        p_creator_handle: handleA,
        p_title: title,
        p_description: 'e2e',
        p_city: CITY,
        p_district: pick[0].district,
        p_difficulty: 'wander',
        p_stops: stopPayloads,
      }),
      'create trail',
    );
    trail = data;
    created.trailIds.push(data.id);
    const xps = data.stops.map((s) => s.xp_reward).join('/');
    return {
      ok: data.stops.length === 3 && data.completion_bonus === 90 + 3 * 40 && xps === '75/90/105',
      evidence: `id=${data.id.slice(0, 8)} stops=${data.stops.length} bonus=${data.completion_bonus} stopXp=${xps}`,
    };
  });
  await check('trail: 1 or 6 stops refused', async () => {
    const base = {
      p_creator_scout_id: scoutA.id,
      p_creator_handle: handleA,
      p_title: `e2e_${RUN}_bad`,
      p_description: '',
      p_city: CITY,
      p_district: 'Midtown East',
      p_difficulty: 'wander',
    };
    const one = await A.rpc('create_trail_with_stops', { ...base, p_stops: stopPayloads.slice(0, 1) });
    const six = await A.rpc('create_trail_with_stops', {
      ...base,
      p_stops: [...stopPayloads, ...stopPayloads],
    });
    if (one.data?.id) created.trailIds.push(one.data.id);
    if (six.data?.id) created.trailIds.push(six.data.id);
    return { ok: !!one.error && !!six.error, evidence: `1 stop: ${one.error?.message}; 6 stops: ${six.error?.message}` };
  });
  await check('realtime: B receives A\'s new trail + stops', async () => {
    await waitFor(() => seenByB.trail && seenByB.stops + (seenByB.pending ?? []).filter((s) => s.trail_id === seenByB.trail.id).length >= 3);
    const n = seenByB.stops + (seenByB.pending ?? []).filter((s) => s.trail_id === seenByB.trail?.id).length;
    return { ok: !!seenByB.trail && n === 3, evidence: `channels A=${sA} B=${sB}; trail INSERT=${!!seenByB.trail}, stop INSERTs=${n}` };
  });

  /* ---------------- Trail run (B) ---------------- */
  const a0 = await getScout(A, scoutA.id);
  const b0 = await getScout(B, scoutB.id);
  const steps = [];
  await check('trail run: start + advance + complete (B)', async () => {
    steps.push(must(await B.rpc('advance_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id, p_step: 1 }), 'start'));
    // premature completion must not pay
    const early = must(await B.rpc('complete_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id }), 'early');
    // skip-ahead request is clamped to one stop
    steps.push(must(await B.rpc('advance_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id, p_step: 99 }), 'skip'));
    steps.push(must(await B.rpc('advance_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id, p_step: 3 }), 's3'));
    steps.push(must(await B.rpc('advance_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id, p_step: 4 }), 's4'));
    const last = steps.at(-1);
    const stopXp = steps.reduce((n, s) => n + s.stop_xp, 0);
    return {
      ok:
        early === 0 &&
        steps[1].unlocked_step === 2 &&
        last.completed === true &&
        last.completion_bonus === 210 &&
        stopXp === 270,
      evidence: `early complete=${early}, skip→unlocked ${steps[1].unlocked_step}, stopXp=${stopXp}, bonus=${last.completion_bonus}, completed=${last.completed}`,
    };
  });
  await check('trail run: XP to runner + 30 XP royalty to author', async () => {
    const a1 = await getScout(A, scoutA.id);
    const b1 = await getScout(B, scoutB.id);
    const t1 = must(await A.from('trails').select('completions_count').eq('id', trail.id).single(), 't');
    const dB = b1.xp_total - b0.xp_total;
    const dBw = b1.xp_weekly - b0.xp_weekly;
    const dA = a1.xp_total - a0.xp_total;
    return {
      ok: dB === 480 && dBw === 480 && dA === 30 && a1.detour_royalties - a0.detour_royalties === 30 && t1.completions_count === 1,
      evidence: `runner +${dB} (weekly +${dBw}), author +${dA} royalty, completions_count=${t1.completions_count}`,
    };
  });
  await check('trail run: replay does not re-pay', async () => {
    const b1 = await getScout(B, scoutB.id);
    const again = must(await B.rpc('complete_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id }), 'again');
    const restart = must(await B.rpc('advance_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id, p_step: 1 }), 'restart');
    let xp = 0;
    for (const st of [2, 3, 4]) {
      const r = must(await B.rpc('advance_trail_run', { p_trail_id: trail.id, p_scout_id: scoutB.id, p_step: st }), 'replay');
      xp += r.stop_xp + r.completion_bonus;
    }
    const b2 = await getScout(B, scoutB.id);
    const t2 = must(await A.from('trails').select('completions_count').eq('id', trail.id).single(), 't');
    return {
      ok: again === 0 && xp === 0 && b2.xp_total === b1.xp_total && t2.completions_count === 1 && restart.unlocked_step === 1,
      evidence: `complete again=${again}, replay xp=${xp}, xp delta=${b2.xp_total - b1.xp_total}, completions=${t2.completions_count}`,
    };
  });
  await check('realtime: A sees royalty + B sees completions_count', async () => {
    await waitFor(() => seenByA.scoutUpdates.length > 0 && seenByB.trailUpdate);
    return {
      ok: seenByA.scoutUpdates.length > 0 && (seenByB.trailUpdate?.completions_count ?? 0) >= 1,
      evidence: `A scout UPDATEs=${seenByA.scoutUpdates.length}, B trail UPDATE completions=${seenByB.trailUpdate?.completions_count}`,
    };
  });

  /* ---------------- Trail votes ---------------- */
  await check('trail vote: self-vote refused, one vote per scout', async () => {
    const aBefore = await getScout(A, scoutA.id);
    const self = must(await A.rpc('vote_worth_detour', { p_gem_id: null, p_trail_id: trail.id, p_scout_id: scoutA.id }), 'self');
    const first = must(await B.rpc('vote_worth_detour', { p_gem_id: null, p_trail_id: trail.id, p_scout_id: scoutB.id }), 'v1');
    const second = must(await B.rpc('vote_worth_detour', { p_gem_id: null, p_trail_id: trail.id, p_scout_id: scoutB.id }), 'v2');
    const anon = await B.rpc('vote_worth_detour', { p_gem_id: null, p_trail_id: trail.id });
    const { error: directErr, count } = await B.from('trails').update({ detour_votes: 999 }, { count: 'exact' }).eq('id', trail.id);
    const t = must(await A.from('trails').select('detour_votes').eq('id', trail.id).single(), 't');
    const aAfter = await getScout(A, scoutA.id);
    return {
      ok:
        self.ok === false && self.reason === 'own_trail' &&
        first.ok === true && first.votes === 1 &&
        second.ok === false && second.reason === 'already_voted' &&
        anon.data?.ok !== true &&
        t.detour_votes === 1 &&
        aAfter.xp_total - aBefore.xp_total === 25,
      evidence: `self=${self.reason}, first ok votes=${first.votes}, second=${second.reason}, anon=${anon.data?.reason ?? anon.error?.message}, direct update rows=${count ?? 0}${directErr ? ` err` : ''}, votes=${t.detour_votes}, author +${aAfter.xp_total - aBefore.xp_total}`,
    };
  });

  /* ---------------- Leaderboards (same data + pure fns the app uses) ---------------- */
  const scouts = must(await A.from('scouts').select('*').order('xp_total', { ascending: false }).limit(200), 'scouts');
  const allTrails = must(await A.from('trails').select('*').order('created_at', { ascending: false }).limit(40), 'trails');
  const allGems = must(await A.from('gems').select('*').order('created_at', { ascending: false }).limit(300), 'gems');
  const snaps = await fetchSnapsForPassport(A, scoutB.id);
  const photos = buildPhotoLog(snaps, allGems);

  await check('leaderboard: weekly explorers (since Monday)', async () => {
    const rows = computeWeeklyExplorers(scouts, CITY);
    const view = must(await A.from('weekly_explorers').select('*').eq('city', CITY), 'view');
    const wk = must(await A.rpc('nook_week_start'), 'week');
    const seeded = ['@pocketpark_pete', '@mta_maya', '@sake_after_six', '@bodega_bea', '@dollar_slice_dev'];
    const top = rows.slice(0, 5).map((r) => `${r.scout.handle}:${r.weeklyXp}`);
    const sorted = rows.every((r, i) => i === 0 || rows[i - 1].weeklyXp >= r.weeklyXp);
    const allSeeded = seeded.every((h) => rows.some((r) => r.scout.handle === h && r.weeklyXp > 0));
    const runner = rows.find((r) => r.scout.id === scoutB.id);
    const viewMismatch = view.filter((v) => {
      const s = scouts.find((x) => x.id === v.id);
      return s && effectiveWeeklyXp(s) !== v.xp_weekly;
    });
    return {
      ok: wk === getWeekStartIsoDate() && sorted && allSeeded && runner?.weeklyXp === 600 && viewMismatch.length === 0,
      evidence: `week_start db=${wk} client=${getWeekStartIsoDate()}; top5 ${top.join(', ')}; runner=${runner?.weeklyXp}; view mismatches=${viewMismatch.length}`,
    };
  });
  await check('leaderboard: trailblazers', async () => {
    const rows = computeTrailblazers(allTrails, scouts, CITY);
    const mine = rows.find((r) => r.scoutId === scoutA.id);
    const pete = rows.find((r) => r.handle === '@pocketpark_pete');
    const sake = rows.find((r) => r.handle === '@sake_after_six');
    return {
      ok: !!pete && !!sake && mine?.score === 55 && mine.completions === 1 && mine.upvotes === 1,
      evidence: rows.slice(0, 4).map((r) => `${r.handle}:${r.score}(${r.trails}t/${r.completions}c/${r.upvotes}v)`).join(', '),
    };
  });
  await check('leaderboard: deepest cut', async () => {
    const rows = computeDeepestCut(photos, scouts, CITY);
    const q = rows.filter((r) => r.qualified);
    const sane = rows.every((r) => r.avgOffPath >= 0.5 && r.avgOffPath <= 3);
    return {
      ok: q.length >= 3 && sane,
      evidence: `${q.length} qualified; top ${q.slice(0, 3).map((r) => `${r.handle}:${r.avgOffPath}x/${r.photos}`).join(', ')}`,
    };
  });
  await check('leaderboard: districts (New York)', async () => {
    const rows = computeNeighborhoodScouts(CITIES[CITY].districts, photos, scouts, CITY);
    const withTop = rows.filter((r) => r.topScout);
    const gemDistricts = new Set(gems.map((g) => g.district));
    const unknown = [...gemDistricts].filter((d) => !CITIES[CITY].districts.includes(d));
    return {
      ok: rows.length === CITIES[CITY].districts.length && withTop.length >= 5 && unknown.length === 0,
      evidence: `${withTop.length}/${rows.length} districts with a top scout; gem districts not in config: ${unknown.join(',') || 'none'}; ${rows.slice(0, 3).map((r) => `${r.district}→${r.topScout?.handle}`).join(', ')}`,
    };
  });

  /* ---------------- Passport stamps from real snaps ---------------- */
  await check('passport: stamps derived from live snaps', async () => {
    const seeded = scouts.filter((s) => s.city === CITY && !s.client_token.startsWith('e2e_')).slice(0, 5);
    const lines = [];
    let ok = true;
    for (const s of seeded) {
      const mine = photos.filter((p) => isPhotoBy(p, s));
      const stamps = computePassportStamps(mine, CITY);
      const unlocked = stamps.filter((x) => x.unlocked).map((x) => x.id);
      // Independent derivation straight from the rows: categories of NY gems this scout photographed
      const mySnaps = snaps.filter((x) => x.scout_id === s.id || (!x.scout_id && x.scout_handle.toLowerCase() === s.handle.toLowerCase()));
      const gemById = new Map(allGems.map((g) => [g.id, g]));
      const cats = new Set(mySnaps.map((x) => gemById.get(x.gem_id)).filter((g) => g?.city === CITY).map((g) => g.category));
      for (const g of allGems) if (g.city === CITY && g.scout_id === s.id) cats.add(g.category);
      const catStamps = stamps.filter((x) => !['first-find', 'golden-hr', 'no-traps'].includes(x.id) && x.unlocked).map((x) => x.id);
      const match = catStamps.length === cats.size && catStamps.every((c) => cats.has(c));
      if (!match || stamps.length !== PASSPORT_STAMP_TOTAL) ok = false;
      lines.push(`${s.handle}:${unlocked.length}/${stamps.length}${match ? '' : '(MISMATCH)'}`);
    }
    const runnerStamps = computePassportStamps(photos.filter((p) => isPhotoBy(p, { id: scoutB.id, handle: handleB })), CITY);
    if (runnerStamps.some((x) => x.unlocked)) ok = false;
    return { ok: ok && seeded.length >= 5, evidence: `${lines.join(', ')}; new runner 0 stamps=${!runnerStamps.some((x) => x.unlocked)}` };
  });

  await A.removeChannel(chA);
  await B.removeChannel(chB);

  /* ---------------- Real scouts untouched ---------------- */
  await check('no XP changes to real scouts', async () => {
    const after = must(
      await A.from('scouts').select('id, handle, xp_total, xp_weekly').in('id', realBefore.map((s) => s.id)),
      'after',
    );
    const changed = after.filter((s) => {
      const b = realBefore.find((x) => x.id === s.id);
      return b && (b.xp_total !== s.xp_total || b.xp_weekly !== s.xp_weekly);
    });
    return {
      ok: changed.length === 0,
      evidence: changed.length ? `changed (maybe by concurrent players): ${changed.map((c) => c.handle).join(',')}` : `${after.length} real scouts unchanged`,
    };
  });
}

async function cleanup() {
  if (!ADMIN_TOKEN) {
    console.warn('No SUPABASE_ACCESS_TOKEN(_FILE): e2e rows left behind (prefix e2e_). Clean up manually.');
    return;
  }
  const q = `
    delete from public.trails where title like 'e2e\\_%' escape '\\';
    delete from public.scouts where client_token like 'e2e\\_%' escape '\\' or handle ilike '@e2e\\_%' escape '\\' or handle ilike 'e2e\\_%' escape '\\';
    select (select count(*) from public.trails where title like 'e2e\\_%' escape '\\') as trails_left,
           (select count(*) from public.scouts where client_token like 'e2e\\_%' escape '\\' or handle ilike '@e2e\\_%' escape '\\') as scouts_left;`;
  const r = await adminSql(q);
  console.log(`cleanup: ${JSON.stringify(r)}`);
}

let exitCode = 0;
try {
  await main();
} catch (e) {
  console.error('fatal:', e);
  exitCode = 1;
} finally {
  try {
    await cleanup();
  } catch (e) {
    console.error('cleanup failed:', e.message);
    exitCode = 1;
  }
}
const failed = results.filter((r) => r.status !== 'PASS');
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length || exitCode ? 1 : 0);
