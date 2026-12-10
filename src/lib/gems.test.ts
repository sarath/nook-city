import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useGemEconomy } from '../hooks/useGemEconomy';
import { DEMO_GEMS, DEMO_SCOUTS } from './demoSeed';
import {
  FOUND_OUT_MIN_XP,
  GEM_GRADUATION_WEEKLY_THRESHOLD,
  applyFoundOutPenalty,
  applySnapToGem,
  buildDemoGemSnaps,
  canVoteOnGem,
  computeCrowdMeter,
  countWeeklySnaps,
  gemSnapValue,
  getRecentSnappers,
  isMissingBackendObject,
  mergeGemSnaps,
  parseVoteRpcResult,
  resolveGemPhoto,
  shouldGraduate,
  stepToward,
} from './gems';
import { haversineMeters } from './nookUtils';
import type { Gem, GemSnap, Scout, SnapAnalysisResult } from '../types/nook';

vi.mock('./supabase', () => ({ isSupabaseConfigured: false, supabase: null }));

const NOW = Date.parse('2026-12-10T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function makeGem(overrides: Partial<Gem> = {}): Gem {
  return {
    id: 'gem-1',
    scout_id: 'scout-owner',
    scout_handle: '@owner',
    title: 'Quiet Tile Alley',
    caption: '',
    city: 'Lisbon',
    district: 'Alfama',
    category: 'alley',
    lat: 38.7118,
    lng: -9.1292,
    photo_url: null,
    rarity_tier: 'hidden_gem',
    status: 'active',
    base_points: 50,
    multiplier: 2,
    vibe_tags: [],
    bonus_points: 40,
    total_xp: 140,
    snap_count: 1,
    detour_votes: 0,
    is_first_discovery: false,
    created_at: new Date(NOW - 2 * DAY).toISOString(),
    ...overrides,
  };
}

let snapSeq = 0;
function makeSnap(overrides: Partial<GemSnap> = {}): GemSnap {
  snapSeq += 1;
  return {
    id: `snap-${snapSeq}`,
    gem_id: 'gem-1',
    scout_id: 'scout-x',
    scout_handle: '@x',
    mode: 'angle_match',
    photo_url: null,
    caption: '',
    vibe_tags: [],
    xp_awarded: 100,
    created_at: new Date(NOW - DAY).toISOString(),
    ...overrides,
  };
}

const baseAnalysis: SnapAnalysisResult = {
  verified: true,
  rarityTier: 'hidden_gem',
  basePoints: 50,
  multiplier: 2,
  blitzMultiplier: 1,
  bonusPoints: 160,
  totalXp: 260,
  vibeTags: ['Angle match'],
};

describe('gem graduation', () => {
  it('counts only snaps of the gem inside the rolling 7-day window', () => {
    const snaps = [
      makeSnap(),
      makeSnap({ created_at: new Date(NOW - 6 * DAY).toISOString() }),
      makeSnap({ created_at: new Date(NOW - 8 * DAY).toISOString() }),
      makeSnap({ gem_id: 'other' }),
    ];
    expect(countWeeklySnaps(snaps, 'gem-1', NOW)).toBe(2);
  });

  it('graduates exactly at the threshold', () => {
    expect(shouldGraduate(GEM_GRADUATION_WEEKLY_THRESHOLD - 1)).toBe(false);
    expect(shouldGraduate(GEM_GRADUATION_WEEKLY_THRESHOLD)).toBe(true);
  });

  it('applySnapToGem bumps snap_count and graduates with dropped point value', () => {
    const gem = makeGem({ snap_count: 4 });
    const kept = applySnapToGem(gem, { mode: 'angle_match', weeklySnapsAfter: 5 });
    expect(kept.snap_count).toBe(5);
    expect(kept.status).toBe('active');

    const grad = applySnapToGem(gem, {
      mode: 'remix',
      weeklySnapsAfter: GEM_GRADUATION_WEEKLY_THRESHOLD,
    });
    expect(grad.status).toBe('found_out');
    expect(grad.rarity_tier).toBe('tourist_trap');
    expect(grad.multiplier).toBe(0.5);
    expect(grad.base_points).toBe(10);
    expect(gemSnapValue(grad)).toBeLessThan(gemSnapValue(gem));
  });

  it('keeps the discoverer photo and only fills a missing one', () => {
    const withPhoto = makeGem({ photo_url: 'orig.jpg' });
    expect(applySnapToGem(withPhoto, { mode: 'angle_match', weeklySnapsAfter: 1, photoUrl: 'new.jpg' }).photo_url).toBe('orig.jpg');
    expect(applySnapToGem(makeGem(), { mode: 'angle_match', weeklySnapsAfter: 1, photoUrl: 'new.jpg' }).photo_url).toBe('new.jpg');
  });

  it('crowd meter reflects weekly snaps vs threshold', () => {
    const snaps = Array.from({ length: 4 }, () => makeSnap());
    const meter = computeCrowdMeter(makeGem(), snaps, NOW);
    expect(meter.weeklySnaps).toBe(4);
    expect(meter.remaining).toBe(GEM_GRADUATION_WEEKLY_THRESHOLD - 4);
    expect(meter.pct).toBe(Math.round((4 / GEM_GRADUATION_WEEKLY_THRESHOLD) * 100));
    expect(computeCrowdMeter(makeGem({ status: 'found_out' }), [], NOW)).toMatchObject({
      isFoundOut: true,
      pct: 100,
      level: 'found_out',
    });
  });
});

describe('Found Out economy', () => {
  it('re-snapping a Found Out gem pays tourist-trap points', () => {
    const penalized = applyFoundOutPenalty(baseAnalysis, makeGem({ status: 'found_out' }));
    expect(penalized.totalXp).toBeLessThan(baseAnalysis.totalXp);
    expect(penalized.totalXp).toBeGreaterThanOrEqual(FOUND_OUT_MIN_XP);
    expect(penalized.rarityTier).toBe('tourist_trap');
    expect(penalized.vibeTags).toContain('Found Out');
  });

  it('leaves active gems untouched', () => {
    expect(applyFoundOutPenalty(baseAnalysis, makeGem())).toBe(baseAnalysis);
  });
});

describe('detour votes', () => {
  it('blocks own gem and repeat votes', () => {
    const gem = makeGem();
    expect(canVoteOnGem(gem, 'scout-owner', [])).toEqual({ allowed: false, reason: 'own_gem' });
    expect(canVoteOnGem(gem, 'scout-me', ['gem-1'])).toEqual({ allowed: false, reason: 'already_voted' });
    expect(canVoteOnGem(gem, 'scout-me', new Set<string>())).toEqual({ allowed: true });
    expect(canVoteOnGem(null, 'scout-me', [])).toEqual({ allowed: false, reason: 'not_found' });
  });

  it('parses vote RPC payloads', () => {
    expect(parseVoteRpcResult({ ok: true, votes: 7, royalty_xp: 15 })).toEqual({
      ok: true,
      votes: 7,
      reason: undefined,
      royaltyXp: 15,
    });
    expect(parseVoteRpcResult({ ok: false, votes: 7, reason: 'already_voted' })?.reason).toBe(
      'already_voted',
    );
    expect(parseVoteRpcResult({ ok: false, reason: 'weird' })?.reason).toBe('error');
    expect(parseVoteRpcResult(null)).toBeNull();
    expect(parseVoteRpcResult(3)).toBeNull();
  });

  it('detects undeployed RPCs/tables', () => {
    expect(isMissingBackendObject({ code: 'PGRST202' })).toBe(true);
    expect(isMissingBackendObject({ message: 'function public.vote_gem_detour does not exist' })).toBe(true);
    expect(isMissingBackendObject({ code: '23505', message: 'duplicate key' })).toBe(false);
    expect(isMissingBackendObject(null)).toBe(false);
  });
});

describe('recent snappers & photos', () => {
  it('lists distinct snappers newest first and includes the discoverer', () => {
    const snaps = [
      makeSnap({ scout_handle: '@a', created_at: new Date(NOW - 3 * 3600_000).toISOString() }),
      makeSnap({ scout_handle: '@b', created_at: new Date(NOW - 1 * 3600_000).toISOString() }),
      makeSnap({ scout_handle: '@a', created_at: new Date(NOW - 2 * 3600_000).toISOString() }),
    ];
    const list = getRecentSnappers(makeGem(), snaps);
    expect(list.map((s) => s.handle)).toEqual(['@b', '@a', '@owner']);
    expect(list[1].snaps).toBe(2);
  });

  it('falls back to the newest snap photo when the gem has none', () => {
    const snaps = [
      makeSnap({ photo_url: 'old.jpg', created_at: new Date(NOW - 2 * DAY).toISOString() }),
      makeSnap({ photo_url: 'new.jpg', created_at: new Date(NOW - DAY).toISOString() }),
    ];
    expect(resolveGemPhoto(makeGem(), snaps)).toBe('new.jpg');
    expect(resolveGemPhoto(makeGem({ photo_url: 'gem.jpg' }), snaps)).toBe('gem.jpg');
  });

  it('merges snaps by id and drops ones outside the window', () => {
    const a = makeSnap({ id: 'same' });
    const old = makeSnap({ created_at: new Date(NOW - 9 * DAY).toISOString() });
    const merged = mergeGemSnaps([a, old], [{ ...a, caption: 'updated' }], NOW);
    expect(merged).toHaveLength(1);
    expect(merged[0].caption).toBe('updated');
  });

  it('builds demo snap history consistent with snap_count', () => {
    const gem = makeGem({ snap_count: 4 });
    const snaps = buildDemoGemSnaps([gem], [{ id: 'scout-owner', handle: '@owner' }, { id: 's2', handle: '@two' }], NOW);
    expect(snaps.filter((s) => s.gem_id === gem.id)).toHaveLength(4);
    expect(snaps.filter((s) => s.mode === 'discovery')).toHaveLength(1);
    expect(snaps.filter((s) => s.mode !== 'discovery').every((s) => s.scout_handle === '@two')).toBe(true);
    expect(countWeeklySnaps(snaps, gem.id, NOW)).toBe(4);
  });
});

describe('navigation', () => {
  it('stepToward moves the requested distance and clamps to the target', () => {
    const from = { lat: 38.71, lng: -9.14 };
    const to = { lat: 38.715, lng: -9.13 };
    const step = stepToward(from, to, 40);
    expect(Math.abs(haversineMeters(from, step) - 40)).toBeLessThan(2);
    expect(haversineMeters(step, to)).toBeLessThan(haversineMeters(from, to));
    expect(stepToward(from, to, 1_000_000)).toEqual(to);
  });
});

describe('useGemEconomy (demo mode)', () => {
  function setup(scoutId: string) {
    return renderHook(() => {
      const [gems, setGems] = useState<Gem[]>(DEMO_GEMS);
      const [scouts, setScouts] = useState<Scout[]>(DEMO_SCOUTS);
      const eco = useGemEconomy({ scoutId, allGems: gems, setAllGems: setGems, setScouts });
      return { eco, gems, scouts };
    });
  }

  it('allows one vote per scout per gem and pays royalty to the discoverer', async () => {
    window.localStorage.clear();
    const { result } = setup('local-tester');
    const gem = DEMO_GEMS.find((g) => g.scout_id)!;
    const owner = DEMO_SCOUTS.find((s) => s.id === gem.scout_id)!;

    let first: Awaited<ReturnType<typeof result.current.eco.voteGem>> | undefined;
    await act(async () => {
      first = await result.current.eco.voteGem(gem.id);
    });
    expect(first?.ok).toBe(true);
    expect(result.current.gems.find((g) => g.id === gem.id)!.detour_votes).toBe(gem.detour_votes + 1);
    expect(result.current.scouts.find((s) => s.id === owner.id)!.detour_royalties).toBe(
      owner.detour_royalties + 15,
    );

    let second: typeof first;
    await act(async () => {
      second = await result.current.eco.voteGem(gem.id);
    });
    expect(second).toMatchObject({ ok: false, reason: 'already_voted' });
    expect(result.current.gems.find((g) => g.id === gem.id)!.detour_votes).toBe(gem.detour_votes + 1);
    expect(result.current.eco.votedGemIds).toContain(gem.id);
  });

  it('seeds crowd snaps from demo data and records local snaps', () => {
    const { result } = setup('local-tester');
    const gem = DEMO_GEMS[0];
    const before = result.current.eco.weeklySnapCount(gem.id);
    expect(before).toBeGreaterThan(0);
    act(() => {
      result.current.eco.recordLocalSnap({
        gem_id: gem.id,
        scout_id: 'local-tester',
        scout_handle: '@me',
        mode: 'angle_match',
        photo_url: null,
        caption: '',
        vibe_tags: [],
        xp_awarded: 10,
      });
    });
    expect(result.current.eco.weeklySnapCount(gem.id)).toBe(before + 1);
  });
});
