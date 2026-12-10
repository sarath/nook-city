import { describe, expect, it } from 'vitest';
import {
  buildAnalyzeSnapRequest,
  computeBlitzMultiplier,
  computeFrameMetrics,
  computeFrameSignature,
  getCameraErrorMessage,
  parseAnalyzeSnapResponse,
  scoreSnapLocally,
  signatureSimilarity,
  type SnapScoringContext,
} from './camera';
import {
  assessFrameQuality,
  scoreSnap,
  summarizeNearby,
  type NearbySummary,
  type ScoreSnapInput,
} from './snapScoring';

import clientScoringSource from './snapScoring.ts?raw';
import edgeScoringSource from '../../supabase/functions/analyze-snap/scoring.ts?raw';
import edgeIndexSource from '../../supabase/functions/analyze-snap/index.ts?raw';

/** Build an RGBA buffer from a per-pixel colour function. */
function makePixels(
  w: number,
  h: number,
  fn: (x: number, y: number) => [number, number, number],
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * w + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return data;
}

// Deterministic pseudo-noise so "photos" have sensor-like variation.
function noise(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

const W = 60;
const H = 45;

const photoLike = makePixels(W, H, (x, y) => {
  const n = noise(x, y) * 60;
  const stripe = (Math.floor(x / 6) + Math.floor(y / 6)) % 2 ? 60 : 0;
  return [120 + n + stripe, 100 + n, 80 + n * 0.5];
});

const NONE: NearbySummary = { nearbyGemCount: 0, crowded: false, isFirstDiscovery: false };

function baseInput(overrides: Partial<ScoreSnapInput> = {}): ScoreSnapInput {
  return {
    category: 'alley',
    mode: 'discovery',
    hourOfDay: 13,
    metrics: { brightness: 0.55, saturation: 0.4, edgeDetail: 0.3, warmth: 0 },
    source: 'live',
    nearTouristTrap: false,
    nearby: NONE,
    blitzMultiplier: 1,
    ...overrides,
  };
}

describe('analyze-snap contract parity', () => {
  it('keeps the Edge Function scoring core byte-identical to src/lib/snapScoring.ts', () => {
    const client = clientScoringSource.replace(/\r\n/g, '\n');
    const edge = edgeScoringSource.replace(/\r\n/g, '\n');
    expect(edge).toBe(client);
  });

  it('sends only fields the Edge Function reads (title is informational)', () => {
    const edgeSource = edgeIndexSource;
    const ctx: SnapScoringContext & { title: string; city: string } = {
      title: 'Tiled stairs',
      city: 'Lisbon',
      category: 'alley',
      district: 'Alfama',
      mode: 'discovery',
      coords: { lat: 38.71, lng: -9.13 },
      cityGems: [],
      nearTouristTrap: false,
      blitzMultiplier: 1,
      metrics: { brightness: 0.5, saturation: 0.5, edgeDetail: 0.5 },
    };
    const body = buildAnalyzeSnapRequest(ctx, scoreSnapLocally(ctx));
    for (const key of Object.keys(body).filter((k) => k !== 'title')) {
      expect(edgeSource).toContain(`payload.${key}`);
    }
  });
});

describe('computeFrameMetrics', () => {
  it('measures real pixel brightness, saturation, contrast and warmth', () => {
    const black = computeFrameMetrics(makePixels(W, H, () => [0, 0, 0]), W, H);
    expect(black.brightness).toBe(0);
    expect(black.darkRatio).toBe(1);

    const warm = computeFrameMetrics(makePixels(W, H, () => [230, 150, 60]), W, H);
    expect(warm.warmth).toBeGreaterThan(0.5);
    expect(warm.saturation).toBeGreaterThan(0.6);
    expect(warm.contrast).toBe(0);

    const photo = computeFrameMetrics(photoLike, W, H);
    expect(photo.edgeDetail).toBeGreaterThan(0.1);
    expect(photo.contrast).toBeGreaterThan(0.05);
    expect(photo.flatRatio).toBeLessThan(0.3);
  });

  it('flags flat digital graphics via flatRatio', () => {
    const graphic = makePixels(W, H, (x) => (x < W / 2 ? [40, 90, 200] : [240, 240, 235]));
    const m = computeFrameMetrics(graphic, W, H);
    expect(m.flatRatio).toBeGreaterThan(0.9);
  });
});

describe('assessFrameQuality (anti-cheat)', () => {
  it('rejects dark, blank, blown-out and screen-like frames with friendly copy', () => {
    const dark = assessFrameQuality(computeFrameMetrics(makePixels(W, H, () => [3, 3, 3]), W, H));
    expect(dark).toMatchObject({ ok: false, code: 'dark' });
    expect(dark.reason).toMatch(/too dark or blank/i);

    const grey = assessFrameQuality(computeFrameMetrics(makePixels(W, H, () => [128, 128, 128]), W, H));
    expect(grey).toMatchObject({ ok: false, code: 'blank' });

    expect(assessFrameQuality({ brightness: 0.9, edgeDetail: 0.3, clippedRatio: 0.8 })).toMatchObject({
      ok: false,
      code: 'overexposed',
    });

    const screenshot = makePixels(W, H, (x, y) =>
      y % 10 === 0 ? [20, 20, 20] : x < W / 2 ? [40, 90, 200] : [200, 60, 60],
    );
    const sm = computeFrameMetrics(screenshot, W, H);
    expect(assessFrameQuality(sm, 'upload')).toMatchObject({ ok: false, code: 'screen' });
    expect(assessFrameQuality(sm, 'upload').reason).toMatch(/screen/i);
    // The procedural Snap Scene fallback is synthetic by design.
    expect(assessFrameQuality(sm, 'scene').ok).toBe(true);
  });

  it('accepts a textured camera-like frame', () => {
    expect(assessFrameQuality(computeFrameMetrics(photoLike, W, H), 'live').ok).toBe(true);
  });

  it('accepts legacy callers that only send brightness/saturation/edgeDetail', () => {
    expect(assessFrameQuality({}).ok).toBe(true);
  });
});

describe('Angle Match similarity', () => {
  const sig = computeFrameSignature(photoLike, W, H);

  it('is 1 for the same frame and low for an inverted frame', () => {
    expect(signatureSimilarity(sig, sig)).toBe(1);
    const inverted = makePixels(W, H, (x, y) => {
      const i = (y * W + x) * 4;
      return [255 - photoLike[i], 255 - photoLike[i + 1], 255 - photoLike[i + 2]];
    });
    expect(signatureSimilarity(sig, computeFrameSignature(inverted, W, H))).toBeLessThan(0.3);
  });

  it('scores a slightly brighter re-shot of the same composition highly', () => {
    const brighter = makePixels(W, H, (x, y) => {
      const i = (y * W + x) * 4;
      return [photoLike[i] + 15, photoLike[i + 1] + 15, photoLike[i + 2] + 15];
    });
    expect(signatureSimilarity(sig, computeFrameSignature(brighter, W, H))).toBeGreaterThan(0.85);
  });

  it('scores an unrelated composition lower than a matching one', () => {
    const other = makePixels(W, H, (x) => (x < W / 3 ? [30, 30, 30] : [200, 200, 190]));
    const otherSim = signatureSimilarity(sig, computeFrameSignature(other, W, H));
    expect(otherSim).toBeLessThan(0.6);
  });
});

describe('scoreSnap rarity', () => {
  it('Uncharted 3x when no gems are nearby', () => {
    const r = scoreSnap(baseInput());
    expect(r.rarityTier).toBe('uncharted');
    expect(r.multiplier).toBe(3);
    expect(r.totalXp).toBe(150 + r.bonusPoints);
  });

  it('Hidden gem 2x with 1–2 nearby, Local pick 1.5x with 3–5', () => {
    expect(scoreSnap(baseInput({ nearby: { ...NONE, nearbyGemCount: 2 } })).multiplier).toBe(2);
    const local = scoreSnap(baseInput({ nearby: { ...NONE, nearbyGemCount: 4 } }));
    expect(local.rarityTier).toBe('local_pick');
    expect(local.multiplier).toBe(1.5);
  });

  it('Tourist Trap is a flat +5 near landmarks and in crowded blocks, ignoring blitz', () => {
    const trap = scoreSnap(baseInput({ nearTouristTrap: true, blitzMultiplier: 2, category: 'street-cat' }));
    expect(trap).toMatchObject({ rarityTier: 'tourist_trap', totalXp: 5, bonusPoints: 0, blitzMultiplier: 1 });
    expect(trap.vibeTags).toEqual(['Tourist Trap']);
    const crowded = scoreSnap(baseInput({ nearby: { nearbyGemCount: 7, crowded: true, isFirstDiscovery: false } }));
    expect(crowded.totalXp).toBe(5);
  });

  it('First Discovery adds +30 and tags the snap', () => {
    const r = scoreSnap(baseInput({ nearby: { ...NONE, isFirstDiscovery: true } }));
    expect(r.isFirstDiscovery).toBe(true);
    expect(r.vibeTags).toContain('First Discovery');
    expect(r.bonusBreakdown).toContainEqual({ label: 'First Discovery', points: 30 });
  });

  it('re-snaps inherit the target tier (uncharted becomes hidden gem; found out is a trap)', () => {
    expect(
      scoreSnap(baseInput({ mode: 'remix', target: { rarity_tier: 'uncharted', snap_count: 1 } })).rarityTier,
    ).toBe('hidden_gem');
    expect(
      scoreSnap(baseInput({ mode: 'angle_match', target: { rarity_tier: 'hidden_gem', status: 'found_out' } }))
        .totalXp,
    ).toBe(5);
  });

  it('applies the City Blitz multiplier to the rarity subtotal', () => {
    const r = scoreSnap(baseInput({ blitzMultiplier: 2 }));
    expect(r.blitzMultiplier).toBe(2);
    expect(r.totalXp).toBe(300 + r.bonusPoints);
  });
});

describe('scoreSnap vibe bonuses', () => {
  it('Zero tourists +40 only in quiet spots', () => {
    expect(scoreSnap(baseInput()).bonusBreakdown).toContainEqual({ label: 'Zero tourists', points: 40 });
    expect(
      scoreSnap(baseInput({ nearby: { ...NONE, nearbyGemCount: 3 } })).vibeTags,
    ).not.toContain('Zero tourists in frame');
  });

  it('Hidden detail +25 from real edge detail', () => {
    expect(scoreSnap(baseInput({ metrics: { brightness: 0.5, saturation: 0.4, edgeDetail: 0.6 } })).vibeTags).toContain(
      'Hidden detail',
    );
  });

  it('Night glow +30 after dark or for lit-up dark frames', () => {
    const night = scoreSnap(baseInput({ hourOfDay: 22, metrics: { brightness: 0.3, saturation: 0.3, edgeDetail: 0.3 } }));
    expect(night.bonusBreakdown).toContainEqual({ label: 'Night glow', points: 30 });
    const lamps = scoreSnap(
      baseInput({ hourOfDay: 14, metrics: { brightness: 0.2, saturation: 0.3, edgeDetail: 0.3, highlightRatio: 0.05 } }),
    );
    expect(lamps.vibeTags).toContain('Night glow');
  });

  it('Golden hour +35 needs golden time + warm light (or strongly golden light)', () => {
    const golden = scoreSnap(baseInput({ hourOfDay: 18, metrics: { brightness: 0.6, saturation: 0.5, edgeDetail: 0.3, warmth: 0.08 } }));
    expect(golden.bonusBreakdown).toContainEqual({ label: 'Golden hour', points: 35 });
    const noonBlue = scoreSnap(baseInput({ hourOfDay: 12, metrics: { brightness: 0.6, saturation: 0.7, edgeDetail: 0.3, warmth: -0.1 } }));
    expect(noonBlue.vibeTags).not.toContain('Golden hour');
  });

  it('Street cat +50 for the street-cat category', () => {
    expect(scoreSnap(baseInput({ category: 'street-cat' })).bonusBreakdown).toContainEqual({
      label: 'Street cat',
      points: 50,
    });
  });

  it('bonusPoints is the sum of the breakdown', () => {
    const r = scoreSnap(baseInput({ category: 'street-cat', hourOfDay: 18, nearby: { ...NONE, isFirstDiscovery: true }, metrics: { brightness: 0.6, saturation: 0.5, edgeDetail: 0.6, warmth: 0.1 } }));
    expect(r.bonusPoints).toBe(r.bonusBreakdown.reduce((s, l) => s + l.points, 0));
    expect(r.bonusPoints).toBe(30 + 40 + 25 + 35 + 50);
  });
});

describe('Angle Match & Remix bonuses', () => {
  const target = { rarity_tier: 'hidden_gem', snap_count: 2 };

  it('scales the Angle Match bonus with the real similarity score', () => {
    const perfect = scoreSnap(baseInput({ mode: 'angle_match', target, similarity: 0.9 }));
    const mid = scoreSnap(baseInput({ mode: 'angle_match', target, similarity: 0.6 }));
    const miss = scoreSnap(baseInput({ mode: 'angle_match', target, similarity: 0.2 }));
    const pts = (r: ReturnType<typeof scoreSnap>) =>
      r.bonusBreakdown.find((l) => l.label.startsWith('Angle match'))?.points ?? -1;
    expect(pts(perfect)).toBe(90);
    expect(pts(mid)).toBe(40);
    expect(pts(miss)).toBe(0);
    expect(perfect.similarity).toBe(0.9);
    expect(perfect.bonusBreakdown.find((l) => l.label.startsWith('Angle'))?.label).toBe('Angle match 90%');
    expect(pts(scoreSnap(baseInput({ mode: 'angle_match', target, similarity: null })))).toBe(45);
  });

  it('gives Remix +65 only for night or rainy/overcast conditions', () => {
    const nightRemix = scoreSnap(baseInput({ mode: 'remix', target, hourOfDay: 23, metrics: { brightness: 0.25, saturation: 0.3, edgeDetail: 0.3 } }));
    expect(nightRemix.bonusBreakdown).toContainEqual({ label: 'Night remix', points: 65 });
    const rainRemix = scoreSnap(baseInput({ mode: 'remix', target, metrics: { brightness: 0.5, saturation: 0.15, edgeDetail: 0.3, contrast: 0.1 } }));
    expect(rainRemix.bonusBreakdown).toContainEqual({ label: 'Weather remix', points: 65 });
    const sunnyRemix = scoreSnap(baseInput({ mode: 'remix', target, metrics: { brightness: 0.6, saturation: 0.6, edgeDetail: 0.3, contrast: 0.3 } }));
    expect(sunnyRemix.bonusBreakdown).toContainEqual({ label: 'Remix', points: 20 });
  });
});

describe('summarizeNearby', () => {
  const gems = [
    { id: 'a', lat: 38.7118, lng: -9.1292, category: 'espresso', district: 'Alfama' },
    { id: 'b', lat: 38.7119, lng: -9.1293, category: 'alley', district: 'Alfama' },
    { id: 'c', lat: 38.75, lng: -9.2, category: 'mural', district: 'Graça' },
  ];

  it('counts gems within 150m and excludes the re-snap target', () => {
    const p = { lat: 38.7118, lng: -9.1292, category: 'mural', district: 'Alfama', mode: 'discovery' as const };
    expect(summarizeNearby(gems, p).nearbyGemCount).toBe(2);
    expect(summarizeNearby(gems, { ...p, mode: 'angle_match', targetGemId: 'a' }).nearbyGemCount).toBe(1);
  });

  it('First Discovery = first of that category in the district', () => {
    const base = { lat: 0, lng: 0, district: 'Alfama', mode: 'discovery' as const };
    expect(summarizeNearby(gems, { ...base, category: 'mural' }).isFirstDiscovery).toBe(true);
    expect(summarizeNearby(gems, { ...base, category: 'espresso' }).isFirstDiscovery).toBe(false);
  });
});

describe('client helpers', () => {
  it('maps getUserMedia errors to friendly messages', () => {
    expect(getCameraErrorMessage({ name: 'NotAllowedError' })).toMatch(/permission/i);
    expect(getCameraErrorMessage({ name: 'NotFoundError' })).toMatch(/no camera/i);
    expect(getCameraErrorMessage({ name: 'NotReadableError' })).toMatch(/busy/i);
    expect(getCameraErrorMessage({ name: 'SecurityError' })).toMatch(/https/i);
    expect(getCameraErrorMessage(new Error('boom'))).toMatch(/Upload Photo/);
  });

  it('applies the active blitz only for matching categories and before it ends', () => {
    const blitz = {
      bonus_multiplier: 2,
      target_category: 'alley' as const,
      ends_at: new Date(Date.now() + 60_000).toISOString(),
      active: true,
    };
    expect(computeBlitzMultiplier(blitz, 'alley')).toBe(2);
    expect(computeBlitzMultiplier(blitz, 'mural')).toBe(1);
    expect(computeBlitzMultiplier({ ...blitz, target_category: null }, 'mural')).toBe(2);
    expect(computeBlitzMultiplier({ ...blitz, ends_at: new Date(Date.now() - 1).toISOString() }, 'alley')).toBe(1);
    expect(computeBlitzMultiplier(null, 'alley')).toBe(1);
  });

  it('parses current, legacy and rejection analyze-snap responses; rejects malformed ones', () => {
    const legacy = parseAnalyzeSnapResponse({
      verified: true,
      rarityTier: 'uncharted',
      basePoints: 50,
      multiplier: 3,
      blitzMultiplier: 1,
      bonusPoints: 65,
      totalXp: 215,
      vibeTags: ['Zero tourists in frame'],
    });
    expect(legacy).toMatchObject({ verified: true, totalXp: 215, scoredBy: 'edge' });
    expect(legacy?.bonusBreakdown).toBeUndefined();

    const current = parseAnalyzeSnapResponse({
      ...scoreSnap(baseInput({ category: 'street-cat' })),
      serverChecked: true,
    });
    expect(current?.bonusBreakdown?.length).toBeGreaterThan(0);

    const rejected = parseAnalyzeSnapResponse({ verified: false, reason: 'That looks like a screen' });
    expect(rejected).toMatchObject({ verified: false, reason: 'That looks like a screen', totalXp: 0 });

    expect(parseAnalyzeSnapResponse({ error: 'Invalid snap payload' })).toBeNull();
    expect(parseAnalyzeSnapResponse({ verified: true, rarityTier: 'legendary', totalXp: 9, vibeTags: [] })).toBeNull();
    expect(parseAnalyzeSnapResponse(null)).toBeNull();
  });

  it('scoreSnapLocally derives density/first-discovery from the city gems', () => {
    const ctx: SnapScoringContext = {
      category: 'alley',
      district: 'Alfama',
      mode: 'discovery',
      coords: { lat: 38.7118, lng: -9.1292 },
      cityGems: [{ id: 'g1', lat: 38.7118, lng: -9.1292, category: 'espresso', district: 'Alfama' }],
      nearTouristTrap: false,
      blitzMultiplier: 1,
      metrics: { brightness: 0.5, saturation: 0.4, edgeDetail: 0.3 },
      hourOfDay: 12,
    };
    const r = scoreSnapLocally(ctx);
    expect(r).toMatchObject({ rarityTier: 'hidden_gem', isFirstDiscovery: true, nearbyGemCount: 1, scoredBy: 'local' });
  });
});
