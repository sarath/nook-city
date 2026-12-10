import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES, CITY_LIST } from './cities';
import {
  FOG_GRID_COLS,
  FOG_GRID_ROWS,
  analyzeSnapLocally,
  bearingToCardinal,
  compassBearingDegrees,
  computeHotColdMetrics,
  coordsToMapXY,
  formatCountdown,
  formatRelativeTime,
  fuzzCoordinates,
  getFogCellKey,
  getSurroundingFogCells,
  haversineMeters,
  isNearTouristTrap,
  mapXYToCoords,
} from './nookUtils';
import type { Coordinates, Gem } from '../types/nook';

function makeGem(overrides: Partial<Gem> = {}): Gem {
  return {
    id: 'gem-test-1',
    scout_id: 'scout-1',
    scout_handle: '@tester',
    title: 'Test Gem',
    caption: 'Quiet corner',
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
    bonus_points: 0,
    total_xp: 100,
    snap_count: 1,
    detour_votes: 0,
    is_first_discovery: false,
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function offsetByMeters(origin: Coordinates, northMeters: number, eastMeters: number): Coordinates {
  const latPerMeter = 180 / (Math.PI * 6371000);
  const lngPerMeter = latPerMeter / Math.cos((origin.lat * Math.PI) / 180);
  return {
    lat: origin.lat + northMeters * latPerMeter,
    lng: origin.lng + eastMeters * lngPerMeter,
  };
}

describe('haversineMeters', () => {
  it('returns 0 for identical coordinates', () => {
    const pt = { lat: 38.7124, lng: -9.1335 };
    expect(haversineMeters(pt, pt)).toBe(0);
  });

  it('returns ~111km for 1 degree of latitude', () => {
    const dist = haversineMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(dist).toBeGreaterThan(111_000);
    expect(dist).toBeLessThan(111_400);
  });

  it('computes realistic Lisbon gem distances symmetrically', () => {
    const mossyLantern = { lat: 38.7118, lng: -9.1292 };
    const tram28 = { lat: 38.7098, lng: -9.1369 };
    const lisbonCenter = CITIES.Lisbon.center;

    const d1 = haversineMeters(mossyLantern, tram28);
    const d2 = haversineMeters(tram28, mossyLantern);
    expect(d1).toBeCloseTo(d2, 6);
    expect(d1).toBeGreaterThan(650);
    expect(d1).toBeLessThan(760);

    const dCenter = haversineMeters(mossyLantern, lisbonCenter);
    expect(dCenter).toBeGreaterThan(300);
    expect(dCenter).toBeLessThan(450);
  });
});

describe('compassBearingDegrees & bearingToCardinal', () => {
  it('computes accurate bearings for N, E, S, W, and NE', () => {
    const origin = { lat: 0, lng: 0 };

    const north = compassBearingDegrees(origin, { lat: 1, lng: 0 });
    const east = compassBearingDegrees(origin, { lat: 0, lng: 1 });
    const south = compassBearingDegrees(origin, { lat: -1, lng: 0 });
    const west = compassBearingDegrees(origin, { lat: 0, lng: -1 });
    const northeast = compassBearingDegrees(origin, { lat: 1, lng: 1 });

    expect(north).toBeCloseTo(0, 5);
    expect(east).toBeCloseTo(90, 5);
    expect(south).toBeCloseTo(180, 5);
    expect(west).toBeCloseTo(270, 5);
    expect(northeast).toBeCloseTo(45, 1);

    expect(bearingToCardinal(north)).toBe('N');
    expect(bearingToCardinal(east)).toBe('E');
    expect(bearingToCardinal(south)).toBe('S');
    expect(bearingToCardinal(west)).toBe('W');
    expect(bearingToCardinal(northeast)).toBe('NE');
  });

  it('maps boundary angles across all 8 cardinal directions', () => {
    expect(bearingToCardinal(0)).toBe('N');
    expect(bearingToCardinal(359)).toBe('N');
    expect(bearingToCardinal(45)).toBe('NE');
    expect(bearingToCardinal(90)).toBe('E');
    expect(bearingToCardinal(135)).toBe('SE');
    expect(bearingToCardinal(180)).toBe('S');
    expect(bearingToCardinal(225)).toBe('SW');
    expect(bearingToCardinal(270)).toBe('W');
    expect(bearingToCardinal(315)).toBe('NW');
  });
});

describe('computeHotColdMetrics', () => {
  const target = CITIES.Lisbon.center;

  it('classifies all five proximity zone labels accurately', () => {
    const rightHere = computeHotColdMetrics(offsetByMeters(target, 30, 0), target);
    expect(rightHere.distanceMeters).toBeLessThanOrEqual(45);
    expect(rightHere.zoneLabel).toBe('RIGHT HERE!');

    const burningHot = computeHotColdMetrics(offsetByMeters(target, 90, 0), target);
    expect(burningHot.distanceMeters).toBeGreaterThan(45);
    expect(burningHot.distanceMeters).toBeLessThanOrEqual(120);
    expect(burningHot.zoneLabel).toBe('BURNING HOT');

    const hotter = computeHotColdMetrics(offsetByMeters(target, 200, 0), target);
    expect(hotter.distanceMeters).toBeGreaterThan(120);
    expect(hotter.distanceMeters).toBeLessThanOrEqual(260);
    expect(hotter.zoneLabel).toBe('HOTTER');

    const warm = computeHotColdMetrics(offsetByMeters(target, 380, 0), target);
    expect(warm.distanceMeters).toBeGreaterThan(260);
    expect(warm.distanceMeters).toBeLessThanOrEqual(460);
    expect(warm.zoneLabel).toBe('WARM');

    const cold = computeHotColdMetrics(offsetByMeters(target, 600, 0), target);
    expect(cold.distanceMeters).toBeGreaterThan(460);
    expect(cold.zoneLabel).toBe('COLD');
  });

  it('respects exact zone thresholds (45, 120, 260, 460m)', () => {
    expect(computeHotColdMetrics(offsetByMeters(target, 45, 0), target).zoneLabel).toBe(
      'RIGHT HERE!',
    );
    expect(computeHotColdMetrics(offsetByMeters(target, 120, 0), target).zoneLabel).toBe(
      'BURNING HOT',
    );
    expect(computeHotColdMetrics(offsetByMeters(target, 260, 0), target).zoneLabel).toBe('HOTTER');
    expect(computeHotColdMetrics(offsetByMeters(target, 460, 0), target).zoneLabel).toBe('WARM');
    expect(computeHotColdMetrics(offsetByMeters(target, 462, 0), target).zoneLabel).toBe('COLD');
  });

  it('keeps warmthPct monotonic within [5..100] and includes bearing/cardinal', () => {
    const distances = [0, 45, 120, 260, 460, 750, 1500];
    const results = distances.map((d) => computeHotColdMetrics(offsetByMeters(target, -d, 0), target));

    expect(results[0].warmthPct).toBe(100);
    expect(results[0].distanceMeters).toBe(0);
    expect(results[results.length - 1].warmthPct).toBe(5);
    expect(results[results.length - 2].warmthPct).toBe(5);

    for (let i = 0; i < results.length; i++) {
      expect(results[i].warmthPct).toBeGreaterThanOrEqual(5);
      expect(results[i].warmthPct).toBeLessThanOrEqual(100);
      if (i > 0) {
        expect(results[i].warmthPct).toBeLessThanOrEqual(results[i - 1].warmthPct);
      }
    }

    // Player is south of target -> bearing should be North
    expect(results[3].cardinal).toBe('N');
    expect(results[3].bearingDeg).toBeCloseTo(0, 1);
  });
});

describe('fuzzCoordinates', () => {
  it('returns a deterministic privacy offset ~90-160m from the original point', () => {
    const origin = CITIES.Lisbon.center;
    const fuzzedA1 = fuzzCoordinates(origin, 'scout-alpha');
    const fuzzedA2 = fuzzCoordinates(origin, 'scout-alpha');
    const fuzzedB = fuzzCoordinates(origin, 'scout-beta-99');

    expect(fuzzedA1).toEqual(fuzzedA2);
    expect(fuzzedA1).not.toEqual(fuzzedB);

    for (const seed of ['a', 'scout-1', 'scout-2', '@mika_roam', '@aya', 'seed-xyz-777']) {
      for (const cityName of CITY_LIST) {
        const pt = CITIES[cityName].center;
        const fuzzed = fuzzCoordinates(pt, seed);
        const dist = haversineMeters(pt, fuzzed);
        expect(dist).toBeGreaterThanOrEqual(90);
        expect(dist).toBeLessThanOrEqual(160);
      }
    }
  });
});

describe('coordsToMapXY & mapXYToCoords', () => {
  it.each(CITY_LIST)('round-trips coordinates within bounds for %s', (cityName) => {
    const city = CITIES[cityName];
    const sample: Coordinates = {
      lat: city.center.lat + (city.bounds.maxLat - city.bounds.minLat) * 0.12,
      lng: city.center.lng - (city.bounds.maxLng - city.bounds.minLng) * 0.15,
    };

    const { x, y } = coordsToMapXY(sample, city, 360, 340);
    expect(x).toBeGreaterThanOrEqual(12);
    expect(x).toBeLessThanOrEqual(348);
    expect(y).toBeGreaterThanOrEqual(12);
    expect(y).toBeLessThanOrEqual(328);

    const back = mapXYToCoords(x, y, city, 360, 340);
    expect(back.lat).toBeCloseTo(sample.lat, 5);
    expect(back.lng).toBeCloseTo(sample.lng, 5);
  });

  it('clamps out-of-bounds coordinates and pixel inputs safely', () => {
    const lisbon = CITIES.Lisbon;
    const farOut = { lat: lisbon.bounds.maxLat + 1, lng: lisbon.bounds.minLng - 1 };
    const clampedXY = coordsToMapXY(farOut, lisbon, 360, 340);
    expect(clampedXY).toEqual({ x: 12, y: 12 });

    const clampedCoords = mapXYToCoords(-100, 999, lisbon, 360, 340);
    expect(clampedCoords.lat).toBeGreaterThanOrEqual(lisbon.bounds.minLat);
    expect(clampedCoords.lat).toBeLessThanOrEqual(lisbon.bounds.maxLat);
    expect(clampedCoords.lng).toBeGreaterThanOrEqual(lisbon.bounds.minLng);
    expect(clampedCoords.lng).toBeLessThanOrEqual(lisbon.bounds.maxLng);
  });
});

describe('getFogCellKey & getSurroundingFogCells', () => {
  it('clamps cell coordinates within 0..7 grid bounds', () => {
    const bounds = CITIES.Lisbon.bounds;

    expect(getFogCellKey({ lat: bounds.maxLat + 0.5, lng: bounds.minLng - 0.5 }, 'Lisbon')).toBe(
      '0:0',
    );
    expect(getFogCellKey({ lat: bounds.minLat - 0.5, lng: bounds.maxLng + 0.5 }, 'Lisbon')).toBe(
      `${FOG_GRID_COLS - 1}:${FOG_GRID_ROWS - 1}`,
    );

    const centerKey = getFogCellKey(CITIES.Kyoto.center, 'Kyoto');
    const [col, row] = centerKey.split(':').map(Number);
    expect(col).toBeGreaterThanOrEqual(0);
    expect(col).toBeLessThan(FOG_GRID_COLS);
    expect(row).toBeGreaterThanOrEqual(0);
    expect(row).toBeLessThan(FOG_GRID_ROWS);
  });

  it('yields 4 cells at corners, 6 at edges, and 9 in the interior, all within 0..7', () => {
    const bounds = CITIES['San Francisco'].bounds;

    const cornerCells = getSurroundingFogCells(
      { lat: bounds.maxLat + 0.1, lng: bounds.minLng - 0.1 },
      'San Francisco',
    );
    expect(cornerCells).toHaveLength(4);
    expect(cornerCells).toContain('0:0');

    const edgeCells = getSurroundingFogCells(
      { lat: CITIES['San Francisco'].center.lat, lng: bounds.minLng - 0.1 },
      'San Francisco',
    );
    expect(edgeCells).toHaveLength(6);

    const interiorCells = getSurroundingFogCells(CITIES['San Francisco'].center, 'San Francisco');
    expect(interiorCells).toHaveLength(9);
    expect(new Set(interiorCells).size).toBe(9);

    for (const cells of [cornerCells, edgeCells, interiorCells]) {
      for (const cell of cells) {
        const [c, r] = cell.split(':').map(Number);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThan(FOG_GRID_COLS);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThan(FOG_GRID_ROWS);
      }
    }
  });
});

describe('isNearTouristTrap', () => {
  it('returns true at Tram 28 Selfie Queue and false at Mossy Lantern Espresso', () => {
    expect(isNearTouristTrap({ lat: 38.7098, lng: -9.1369 }, 'Lisbon')).toBe(true);
    expect(isNearTouristTrap({ lat: 38.7118, lng: -9.1292 }, 'Lisbon')).toBe(false);
  });

  it('checks Kyoto and San Francisco trap zones as well', () => {
    expect(isNearTouristTrap({ lat: 34.9978, lng: 135.7745 }, 'Kyoto')).toBe(true);
    expect(isNearTouristTrap(CITIES.Kyoto.center, 'Kyoto')).toBe(false);

    expect(isNearTouristTrap({ lat: 37.8075, lng: -122.4102 }, 'San Francisco')).toBe(true);
    expect(isNearTouristTrap(CITIES['San Francisco'].center, 'San Francisco')).toBe(false);
  });
});

describe('analyzeSnapLocally', () => {
  const safeCoords = { lat: 38.7118, lng: -9.1292 }; // Mossy Lantern Espresso (not a trap)
  const trapCoords = { lat: 38.7098, lng: -9.1369 }; // Tram 28 Selfie Queue

  it('rejects dark or flat frames', () => {
    const dark = analyzeSnapLocally({
      category: 'espresso',
      city: 'Lisbon',
      coords: safeCoords,
      existingGems: [],
      mode: 'discovery',
      blitzMultiplier: 1,
      brightness: 0.02,
    });
    expect(dark.verified).toBe(false);
    expect(dark.totalXp).toBe(0);
    expect(dark.bonusPoints).toBe(0);
    expect(dark.vibeTags).toEqual([]);
    expect(dark.reason).toContain('too dark or blank');

    const flat = analyzeSnapLocally({
      category: 'espresso',
      city: 'Lisbon',
      coords: safeCoords,
      existingGems: [],
      mode: 'discovery',
      blitzMultiplier: 1,
      edgeDetail: 0.02,
    });
    expect(flat.verified).toBe(false);
    expect(flat.totalXp).toBe(0);
  });

  it('scores tourist_trap with totalXp: 5 near tourist traps', () => {
    const result = analyzeSnapLocally({
      category: 'street-cat',
      city: 'Lisbon',
      coords: trapCoords,
      existingGems: [],
      mode: 'angle_match',
      blitzMultiplier: 2,
    });

    expect(result.verified).toBe(true);
    expect(result.rarityTier).toBe('tourist_trap');
    expect(result.basePoints).toBe(10);
    expect(result.multiplier).toBe(0.5);
    expect(result.bonusPoints).toBe(0);
    expect(result.totalXp).toBe(5);
    expect(result.vibeTags).toEqual(['Tourist Trap']);
  });

  it('scores uncharted (3x) when no gems are nearby in discovery mode', () => {
    const farGem = makeGem({ lat: 38.717, lng: -9.145 }); // well over 150m away
    const result = analyzeSnapLocally({
      category: 'alley',
      city: 'Lisbon',
      coords: safeCoords,
      existingGems: [farGem],
      mode: 'discovery',
      blitzMultiplier: 1,
      brightness: 0.62,
      saturation: 0.65,
      edgeDetail: 0.58,
    });

    expect(result.verified).toBe(true);
    expect(result.rarityTier).toBe('uncharted');
    expect(result.basePoints).toBe(50);
    expect(result.multiplier).toBe(3.0);
    // Zero tourists (+40) + Hidden detail (+25) + Golden hour (+35) = 100
    expect(result.bonusPoints).toBe(100);
    expect(result.totalXp).toBe(50 * 3 + 100);
    expect(result.vibeTags).toContain('First Discovery');
    expect(result.vibeTags).toContain('Zero tourists in frame');
    expect(result.vibeTags).toContain('Hidden detail');
    expect(result.vibeTags).toContain('Golden hour');
  });

  it('scores hidden_gem (2x) and local_pick (1.5x) based on nearby gem density', () => {
    const nearby1 = makeGem({ id: 'g1', lat: safeCoords.lat, lng: safeCoords.lng });
    const nearby2 = makeGem({ id: 'g2', lat: safeCoords.lat, lng: safeCoords.lng });
    const nearby3 = makeGem({ id: 'g3', lat: safeCoords.lat, lng: safeCoords.lng });

    const hidden = analyzeSnapLocally({
      category: 'alley',
      city: 'Lisbon',
      coords: safeCoords,
      existingGems: [nearby1, nearby2],
      mode: 'discovery',
      blitzMultiplier: 1,
      saturation: 0.4,
      edgeDetail: 0.3,
    });
    expect(hidden.rarityTier).toBe('hidden_gem');
    expect(hidden.multiplier).toBe(2.0);
    expect(hidden.bonusPoints).toBe(40); // Zero tourists only
    expect(hidden.totalXp).toBe(140);

    const localPick = analyzeSnapLocally({
      category: 'alley',
      city: 'Lisbon',
      coords: safeCoords,
      existingGems: [nearby1, nearby2, nearby3],
      mode: 'discovery',
      blitzMultiplier: 1,
      saturation: 0.4,
      edgeDetail: 0.3,
    });
    expect(localPick.rarityTier).toBe('local_pick');
    expect(localPick.multiplier).toBe(1.5);
    expect(localPick.totalXp).toBe(115);
  });

  it('awards street-cat (+50), angle_match (+90), remix (+65), and applies blitzMultiplier', () => {
    const catAngle = analyzeSnapLocally({
      category: 'street-cat',
      city: 'Lisbon',
      coords: safeCoords,
      existingGems: [],
      mode: 'angle_match',
      blitzMultiplier: 2,
      brightness: 0.25, // < 0.35 -> Night glow (+30) when saturation < 0.65
      saturation: 0.4,
      edgeDetail: 0.3, // < 0.45 -> no Hidden detail
    });

    // Not discovery mode -> hidden_gem (50 * 2.0) * blitz (2) = 200
    // Bonuses: Zero tourists (40) + Street cat (50) + Night glow (30) + Angle match (90) = 210
    expect(catAngle.rarityTier).toBe('hidden_gem');
    expect(catAngle.blitzMultiplier).toBe(2);
    expect(catAngle.bonusPoints).toBe(210);
    expect(catAngle.totalXp).toBe(410);
    expect(catAngle.vibeTags).toEqual([
      'Zero tourists in frame',
      'Street cat spotted',
      'Night glow',
      'Angle match',
    ]);

    const remix = analyzeSnapLocally({
      category: 'mural',
      city: 'Lisbon',
      coords: safeCoords,
      existingGems: [],
      mode: 'remix',
      blitzMultiplier: 0.5, // clamped to >= 1
      brightness: 0.5,
      saturation: 0.5,
      edgeDetail: 0.3,
    });

    expect(remix.blitzMultiplier).toBe(1);
    // Bonuses: Zero tourists (40) + Night/Weather remix (65) = 105
    expect(remix.bonusPoints).toBe(105);
    expect(remix.totalXp).toBe(50 * 2 * 1 + 105);
    expect(remix.vibeTags).toContain('Night/Weather remix');
  });
});

describe('formatRelativeTime & formatCountdown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats relative timestamps across seconds, minutes, hours, and days', () => {
    vi.useFakeTimers();
    const now = new Date('2026-06-01T12:00:00.000Z');
    vi.setSystemTime(now);

    expect(formatRelativeTime(new Date(now.getTime() - 5_000).toISOString())).toBe('just now');
    expect(formatRelativeTime(new Date(now.getTime() - 42_000).toISOString())).toBe('42s ago');
    expect(formatRelativeTime(new Date(now.getTime() - 5 * 60_000).toISOString())).toBe('5m ago');
    expect(formatRelativeTime(new Date(now.getTime() - 3 * 3600_000).toISOString())).toBe('3h ago');
    expect(formatRelativeTime(new Date(now.getTime() - 2 * 86400_000).toISOString())).toBe('2d ago');
  });

  it('formats countdowns for sub-hour, multi-hour, and expired durations', () => {
    vi.useFakeTimers();
    const now = new Date('2026-06-01T12:00:00.000Z');
    vi.setSystemTime(now);

    expect(formatCountdown(new Date(now.getTime() - 10_000).toISOString())).toBe('0m 00s');
    expect(formatCountdown(new Date(now.getTime() + (4 * 60 + 7) * 1000).toISOString())).toBe(
      '4m 07s',
    );
    expect(formatCountdown(new Date(now.getTime() + (90 * 60 + 5) * 1000).toISOString())).toBe(
      '1h 30m',
    );
  });
});
