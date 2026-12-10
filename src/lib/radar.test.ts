import { describe, expect, it } from 'vitest';
import { CITIES } from './cities';
import { haversineMeters } from './nookUtils';
import {
  appendFootprint,
  blitzMultiplierFor,
  BLITZ_DURATION_MS,
  BLITZ_SLOT_MS,
  buildRotatingBlitz,
  CROSSED_PATHS_COOLDOWN_MS,
  findCrossedPathsCandidates,
  flareExpiryIso,
  FLARE_DURATION_MS,
  footprintOpacity,
  FOOTPRINT_TTL_MS,
  fuzzWithSessionJitter,
  FUZZ_MAX_M,
  FUZZ_MIN_M,
  initialFogCells,
  isFlareActive,
  mergeFogCells,
  pickActiveBlitz,
  pruneFootprints,
  resolveCityForCoords,
  sanitizeExplorer,
  shouldInitiateCrossedPaths,
  type Footprint,
} from './radar';
import type { CityBlitz, PresenceExplorer } from '../types/nook';

const NOW = Date.parse('2026-12-10T18:10:00.000Z');
const LISBON = CITIES.Lisbon.center;

function explorer(overrides: Partial<PresenceExplorer> = {}): PresenceExplorer {
  return {
    scoutId: 'scout-b',
    handle: '@b',
    avatarEmoji: '🦊',
    accentColor: '#FF5A36',
    city: 'Lisbon',
    lat: LISBON.lat,
    lng: LISBON.lng,
    ghostMode: false,
    statusFlare: null,
    trailBreadcrumbs: [],
    updatedAt: new Date(NOW).toISOString(),
    ...overrides,
  };
}

describe('fuzzWithSessionJitter', () => {
  it('offsets by 100-150m, stable within a session, different across sessions', () => {
    const a1 = fuzzWithSessionJitter(LISBON, 'scout-a', 'salt-1');
    const a2 = fuzzWithSessionJitter(LISBON, 'scout-a', 'salt-1');
    const a3 = fuzzWithSessionJitter(LISBON, 'scout-a', 'salt-2');
    expect(a1).toEqual(a2);
    expect(a3).not.toEqual(a1);
    for (const salt of ['x', 'y', 'z', 'q', 'w', 'e', 'r']) {
      const d = haversineMeters(LISBON, fuzzWithSessionJitter(LISBON, `scout-${salt}`, salt));
      expect(d).toBeGreaterThanOrEqual(FUZZ_MIN_M - 1);
      expect(d).toBeLessThanOrEqual(FUZZ_MAX_M + 1);
    }
  });

  it('applies the same offset to every point so trail shape is preserved', () => {
    const p2 = { lat: LISBON.lat + 0.001, lng: LISBON.lng };
    const f1 = fuzzWithSessionJitter(LISBON, 's', 'salt');
    const f2 = fuzzWithSessionJitter(p2, 's', 'salt');
    expect(f2.lat - f1.lat).toBeCloseTo(0.001, 6);
  });
});

describe('Fresh Footprints', () => {
  it('appends only after a meaningful step and drops points older than 30 min', () => {
    let fp: Footprint[] = [{ ...LISBON, t: NOW - FOOTPRINT_TTL_MS - 1000 }];
    fp = appendFootprint(fp, LISBON, NOW);
    expect(fp).toEqual([{ ...LISBON, t: NOW }]);
    const jitter = { lat: LISBON.lat + 0.00002, lng: LISBON.lng };
    expect(appendFootprint(fp, jitter, NOW + 1000)).toHaveLength(1);
    const step = { lat: LISBON.lat + 0.001, lng: LISBON.lng };
    expect(appendFootprint(fp, step, NOW + 1000)).toHaveLength(2);
  });

  it('caps the number of points', () => {
    let fp: Footprint[] = [];
    for (let i = 0; i < 100; i++) {
      fp = appendFootprint(fp, { lat: LISBON.lat + i * 0.001, lng: LISBON.lng }, NOW + i, {
        maxPoints: 10,
      });
    }
    expect(fp).toHaveLength(10);
    expect(fp[9]!.t).toBe(NOW + 99);
  });

  it('fades opacity linearly to zero at the TTL', () => {
    expect(footprintOpacity(NOW, NOW)).toBe(1);
    expect(footprintOpacity(NOW - FOOTPRINT_TTL_MS / 2, NOW)).toBeCloseTo(0.5);
    expect(footprintOpacity(NOW - FOOTPRINT_TTL_MS, NOW)).toBe(0);
    expect(pruneFootprints([{ t: NOW - FOOTPRINT_TTL_MS - 1 }, { t: NOW }], NOW)).toHaveLength(1);
  });
});

describe('Status flares', () => {
  it('are active for 20 minutes only', () => {
    const exp = flareExpiryIso(NOW);
    expect(Date.parse(exp) - NOW).toBe(FLARE_DURATION_MS);
    expect(isFlareActive('☕ Espresso hunt', exp, NOW + FLARE_DURATION_MS - 1)).toBe(true);
    expect(isFlareActive('☕ Espresso hunt', exp, NOW + FLARE_DURATION_MS)).toBe(false);
    expect(isFlareActive(null, exp, NOW)).toBe(false);
    expect(isFlareActive('x', null, NOW)).toBe(false);
  });

  it('sanitizeExplorer hides expired flares and old footprints', () => {
    const e = explorer({
      statusFlare: '🎨 Mural run',
      flareExpiresAt: new Date(NOW - 1).toISOString(),
      trailBreadcrumbs: [
        { ...LISBON, t: NOW - FOOTPRINT_TTL_MS - 5 },
        { ...LISBON, t: NOW - 1000 },
      ],
    });
    const s = sanitizeExplorer(e, NOW);
    expect(s.statusFlare).toBeNull();
    expect(s.trailBreadcrumbs).toHaveLength(1);
    const fresh = sanitizeExplorer(
      { ...e, flareExpiresAt: new Date(NOW + 60_000).toISOString() },
      NOW,
    );
    expect(fresh.statusFlare).toBe('🎨 Mural run');
  });
});

describe('Crossed Paths', () => {
  it('only the lexicographically smaller live scout initiates; ambient always', () => {
    expect(shouldInitiateCrossedPaths('a', 'b')).toBe(true);
    expect(shouldInitiateCrossedPaths('b', 'a')).toBe(false);
    expect(shouldInitiateCrossedPaths('z', 'ambient-1')).toBe(true);
  });

  it('detects in-range explorers, respects cooldown and ghost mode', () => {
    const near = explorer({ scoutId: 'near', lat: LISBON.lat + 0.0005 });
    const far = explorer({ scoutId: 'far', lat: LISBON.lat + 0.01 });
    const ghost = explorer({ scoutId: 'ghost', ghostMode: true });
    const cooled = explorer({ scoutId: 'cooled' });
    const result = findCrossedPathsCandidates({
      myId: 'me',
      myRawCoords: LISBON,
      myFuzzedCoords: LISBON,
      explorers: [near, far, ghost, cooled],
      lastCrossedAt: { cooled: NOW - CROSSED_PATHS_COOLDOWN_MS + 1000 },
      now: NOW,
    });
    expect(result.map((r) => r.scoutId)).toEqual(['near']);
  });

  it('compares ambient blips against raw coords with the tighter range', () => {
    const amb = explorer({ scoutId: 'ambient-1', lat: LISBON.lat + 0.0015 }); // ~167m
    const res = findCrossedPathsCandidates({
      myId: 'me',
      myRawCoords: LISBON,
      myFuzzedCoords: { lat: LISBON.lat + 0.0015, lng: LISBON.lng },
      explorers: [amb],
      lastCrossedAt: {},
      now: NOW,
    });
    expect(res).toHaveLength(0);
  });
});

describe('Live City Blitz', () => {
  const base: CityBlitz = {
    id: 'b1',
    city: 'Lisbon',
    title: 't',
    subtitle: 's',
    bonus_multiplier: 2,
    target_category: 'espresso',
    starts_at: new Date(NOW - 60_000).toISOString(),
    ends_at: new Date(NOW + 60_000).toISOString(),
    active: true,
  };

  it('picks only running, active blitzes for the city', () => {
    expect(pickActiveBlitz([base], 'Lisbon', NOW)?.id).toBe('b1');
    expect(pickActiveBlitz([base], 'Kyoto', NOW)).toBeNull();
    expect(pickActiveBlitz([base], 'Lisbon', NOW + 60_000)).toBeNull();
    expect(pickActiveBlitz([{ ...base, active: false }], 'Lisbon', NOW)).toBeNull();
    expect(
      pickActiveBlitz([{ ...base, starts_at: new Date(NOW + 1000).toISOString() }], 'Lisbon', NOW),
    ).toBeNull();
  });

  it('applies the multiplier only to the target category', () => {
    expect(blitzMultiplierFor(base, 'espresso')).toBe(2);
    expect(blitzMultiplierFor(base, 'mural')).toBe(1);
    expect(blitzMultiplierFor({ ...base, target_category: null }, 'mural')).toBe(2);
    expect(blitzMultiplierFor(null, 'mural')).toBe(1);
  });

  it('rotates deterministically per 2h slot with a cool-down', () => {
    const slotStart = Math.floor(NOW / BLITZ_SLOT_MS) * BLITZ_SLOT_MS;
    const b = buildRotatingBlitz('Kyoto', slotStart + 1000)!;
    expect(b).not.toBeNull();
    expect(Date.parse(b.starts_at)).toBe(slotStart);
    expect(Date.parse(b.ends_at)).toBe(slotStart + BLITZ_DURATION_MS);
    expect(buildRotatingBlitz('Kyoto', slotStart + 2000)!.id).toBe(b.id);
    expect(buildRotatingBlitz('Kyoto', slotStart + BLITZ_DURATION_MS)).toBeNull();
    const next = buildRotatingBlitz('Kyoto', slotStart + BLITZ_SLOT_MS + 1000)!;
    expect(next.title).not.toBe(b.title);
  });
});

describe('city & fog helpers', () => {
  it('resolves GPS coords to a play city', () => {
    expect(resolveCityForCoords(CITIES.Kyoto.center)).toBe('Kyoto');
    expect(resolveCityForCoords({ lat: 0, lng: 0 })).toBeNull();
  });

  it('merges persisted fog rows idempotently and ignores unknown cities', () => {
    const base = initialFogCells();
    const merged = mergeFogCells(base, [
      { city: 'Lisbon', cell_key: '0:0' },
      { city: 'Lisbon', cell_key: '0:0' },
      { city: 'Atlantis', cell_key: '1:1' },
    ]);
    expect(merged.Lisbon.filter((c) => c === '0:0')).toHaveLength(1);
    expect('Atlantis' in merged).toBe(false);
    expect(base.Lisbon.includes('0:0')).toBe(base.Lisbon.includes('0:0'));
  });
});
