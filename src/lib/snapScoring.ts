// nook snap scoring core — the single source of truth for rarity, vibe bonuses,
// anti-cheat frame checks and XP totals.
//
// This file is MIRRORED byte-for-byte at supabase/functions/analyze-snap/scoring.ts
// so the analyze-snap Edge Function and the on-device fallback always agree.
// src/lib/camera.test.ts fails if the two copies drift. Keep it dependency-free
// (no imports) so it runs unchanged in both Vite and Deno.

export type ScoringRarityTier = 'uncharted' | 'hidden_gem' | 'local_pick' | 'tourist_trap';
export type ScoringSnapMode = 'discovery' | 'angle_match' | 'remix';
export type CaptureSourceKind = 'live' | 'upload' | 'scene';

/** Pixel statistics measured from the actual captured frame (all 0..1 except warmth: -1..1). */
export interface FrameMetrics {
  brightness: number;
  saturation: number;
  edgeDetail: number;
  /** Standard deviation of luminance. */
  contrast?: number;
  /** (R - B) / 255 averaged: positive = warm/golden, negative = cool/blue. */
  warmth?: number;
  /** Share of bright point lights (lum > 0.85) — street lamps, neon, windows. */
  highlightRatio?: number;
  /** Share of fully blown-out pixels. */
  clippedRatio?: number;
  /** Share of near-black pixels. */
  darkRatio?: number;
  /** Share of neighbouring pixel pairs with identical RGB (screenshots / flat graphics). */
  flatRatio?: number;
}

export interface ScoringGem {
  id: string;
  lat: number;
  lng: number;
  category: string;
  district: string;
  status?: string;
  rarity_tier?: string;
  snap_count?: number;
}

export interface ScoringTarget {
  rarity_tier?: string;
  status?: string;
  snap_count?: number;
}

export interface NearbySummary {
  /** Gems within NEARBY_RADIUS_M, excluding the re-snap target itself. */
  nearbyGemCount: number;
  /** Too many gems packed around this spot — scored like a tourist trap. */
  crowded: boolean;
  /** First gem of this category ever logged in this district. */
  isFirstDiscovery: boolean;
}

export interface BonusLine {
  label: string;
  points: number;
}

export interface ScoreSnapInput {
  category: string;
  mode: ScoringSnapMode;
  hourOfDay: number;
  metrics: Partial<FrameMetrics>;
  source?: CaptureSourceKind;
  nearTouristTrap: boolean;
  nearby: NearbySummary;
  target?: ScoringTarget | null;
  blitzMultiplier: number;
  /** Angle Match similarity vs the ghost frame (0..1), null when no reference. */
  similarity?: number | null;
}

export interface ScoreSnapResult {
  verified: boolean;
  reason?: string;
  rarityTier: ScoringRarityTier;
  basePoints: number;
  multiplier: number;
  blitzMultiplier: number;
  bonusPoints: number;
  totalXp: number;
  vibeTags: string[];
  bonusBreakdown: BonusLine[];
  similarity: number | null;
  isFirstDiscovery: boolean;
  nearbyGemCount: number;
}

export const SCORING_RULES = {
  basePoints: 50,
  nearbyRadiusMeters: 150,
  crowdedGemCount: 6,
  touristTrapBase: 10,
  touristTrapMultiplier: 0.5,
  touristTrapFlatXp: 5,
  tierMultiplier: {
    uncharted: 3,
    hidden_gem: 2,
    local_pick: 1.5,
    tourist_trap: 0.5,
  },
  bonus: {
    zeroTourists: 40,
    hiddenDetail: 25,
    nightGlow: 30,
    goldenHour: 35,
    streetCat: 50,
    firstDiscovery: 30,
    angleMatchMax: 90,
    angleMatchNoReference: 45,
    remixConditions: 65,
    remixPlain: 20,
  },
} as const;

export const VIBE_TAGS = {
  touristTrap: 'Tourist Trap',
  zeroTourists: 'Zero tourists in frame',
  hiddenDetail: 'Hidden detail',
  nightGlow: 'Night glow',
  goldenHour: 'Golden hour',
  streetCat: 'Street cat spotted',
  firstDiscovery: 'First Discovery',
  angleMatch: 'Angle match',
  remixConditions: 'Night/Weather remix',
  remixPlain: 'Remix',
} as const;

export const FRAME_REJECTION_MESSAGES = {
  dark: 'Frame looks too dark or blank — aim at a street corner, sign, or storefront.',
  blank: 'Frame looks too dark or blank — there is no detail to verify. Point at the actual spot.',
  overexposed: 'Frame is blown out — step out of direct glare and snap again.',
  screen:
    'That looks like a screen or screenshot — snap the real spot with your camera, not a photo of it.',
} as const;

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function finiteOr(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function scoringDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Count gems around a snap location. `gems` should already be limited to the snap's city. */
export function summarizeNearby(
  gems: readonly ScoringGem[],
  params: {
    lat: number;
    lng: number;
    category: string;
    district: string;
    mode: ScoringSnapMode;
    targetGemId?: string | null;
  },
): NearbySummary {
  const others = gems.filter((g) => g.id !== params.targetGemId);
  const nearbyGemCount = others.filter(
    (g) => scoringDistanceMeters(params, g) <= SCORING_RULES.nearbyRadiusMeters,
  ).length;
  const isFirstDiscovery =
    params.mode === 'discovery' &&
    !others.some((g) => g.category === params.category && g.district === params.district);
  return {
    nearbyGemCount,
    crowded: nearbyGemCount >= SCORING_RULES.crowdedGemCount,
    isFirstDiscovery,
  };
}

/** Anti-cheat: reject dark, blank, blown-out and screen-like frames with a friendly message. */
export function assessFrameQuality(
  metrics: Partial<FrameMetrics>,
  source?: CaptureSourceKind,
): { ok: boolean; reason?: string; code?: keyof typeof FRAME_REJECTION_MESSAGES } {
  const brightness = finiteOr(metrics.brightness, 0.62);
  const edgeDetail = finiteOr(metrics.edgeDetail, 0.58);
  const contrast = metrics.contrast === undefined ? null : finiteOr(metrics.contrast, 0.2);
  const darkRatio = finiteOr(metrics.darkRatio, 0);
  const clippedRatio = finiteOr(metrics.clippedRatio, 0);
  const flatRatio = finiteOr(metrics.flatRatio, 0);

  if (brightness < 0.06 || darkRatio > 0.94) {
    return { ok: false, code: 'dark', reason: FRAME_REJECTION_MESSAGES.dark };
  }
  if (edgeDetail < 0.05 || (contrast !== null && contrast < 0.03)) {
    return { ok: false, code: 'blank', reason: FRAME_REJECTION_MESSAGES.blank };
  }
  if (clippedRatio > 0.6) {
    return { ok: false, code: 'overexposed', reason: FRAME_REJECTION_MESSAGES.overexposed };
  }
  // Real camera sensors add noise; screenshots and flat digital graphics do not.
  // The procedural scene fallback is synthetic by design, so it is exempt.
  if (source !== 'scene' && flatRatio > 0.72) {
    return { ok: false, code: 'screen', reason: FRAME_REJECTION_MESSAGES.screen };
  }
  return { ok: true };
}

export function isNightHour(hour: number): boolean {
  return hour >= 20 || hour < 6;
}

export function isGoldenHourWindow(hour: number): boolean {
  return (hour >= 6 && hour < 9) || (hour >= 17 && hour < 20);
}

function rejected(reason: string, nearby: NearbySummary): ScoreSnapResult {
  return {
    verified: false,
    reason,
    rarityTier: 'local_pick',
    basePoints: 0,
    multiplier: 1,
    blitzMultiplier: 1,
    bonusPoints: 0,
    totalXp: 0,
    vibeTags: [],
    bonusBreakdown: [],
    similarity: null,
    isFirstDiscovery: false,
    nearbyGemCount: nearby.nearbyGemCount,
  };
}

export function scoreSnap(input: ScoreSnapInput): ScoreSnapResult {
  const quality = assessFrameQuality(input.metrics, input.source);
  if (!quality.ok) {
    return rejected(quality.reason ?? FRAME_REJECTION_MESSAGES.blank, input.nearby);
  }

  const m = input.metrics;
  const brightness = finiteOr(m.brightness, 0.62);
  const saturation = finiteOr(m.saturation, 0.65);
  const edgeDetail = finiteOr(m.edgeDetail, 0.58);
  const contrast = finiteOr(m.contrast, 0.2);
  const warmth = finiteOr(m.warmth, 0.04);
  const highlightRatio = finiteOr(m.highlightRatio, 0);
  const hour = ((Math.floor(finiteOr(input.hourOfDay, 12)) % 24) + 24) % 24;
  const blitz = Math.max(1, Math.min(5, finiteOr(input.blitzMultiplier, 1)));
  const target = input.mode === 'discovery' ? null : (input.target ?? null);
  const similarity =
    input.mode === 'angle_match' && input.similarity !== null && input.similarity !== undefined
      ? clamp01(finiteOr(input.similarity, 0))
      : null;
  const { nearby } = input;

  const isTrap =
    input.nearTouristTrap ||
    nearby.crowded ||
    target?.status === 'found_out' ||
    target?.rarity_tier === 'tourist_trap';

  if (isTrap) {
    return {
      verified: true,
      rarityTier: 'tourist_trap',
      basePoints: SCORING_RULES.touristTrapBase,
      multiplier: SCORING_RULES.touristTrapMultiplier,
      blitzMultiplier: 1,
      bonusPoints: 0,
      totalXp: SCORING_RULES.touristTrapFlatXp,
      vibeTags: [VIBE_TAGS.touristTrap],
      bonusBreakdown: [],
      similarity,
      isFirstDiscovery: false,
      nearbyGemCount: nearby.nearbyGemCount,
    };
  }

  let rarityTier: ScoringRarityTier;
  if (input.mode === 'discovery') {
    if (nearby.nearbyGemCount === 0) rarityTier = 'uncharted';
    else if (nearby.nearbyGemCount <= 2) rarityTier = 'hidden_gem';
    else rarityTier = 'local_pick';
  } else if (target?.rarity_tier === 'local_pick') {
    rarityTier = 'local_pick';
  } else if (target?.rarity_tier === 'hidden_gem' || target?.rarity_tier === 'uncharted') {
    // A re-snapped gem is already on the map, so it can no longer be "uncharted".
    rarityTier = 'hidden_gem';
  } else {
    rarityTier = nearby.nearbyGemCount <= 2 ? 'hidden_gem' : 'local_pick';
  }

  const basePoints = SCORING_RULES.basePoints;
  const multiplier = SCORING_RULES.tierMultiplier[rarityTier];
  const vibeTags: string[] = [];
  const bonusBreakdown: BonusLine[] = [];
  const add = (tag: string, label: string, points: number) => {
    if (!vibeTags.includes(tag)) vibeTags.push(tag);
    bonusBreakdown.push({ label, points });
  };
  const B = SCORING_RULES.bonus;

  const isFirstDiscovery = input.mode === 'discovery' && nearby.isFirstDiscovery;
  if (isFirstDiscovery) {
    add(VIBE_TAGS.firstDiscovery, 'First Discovery', B.firstDiscovery);
  }

  if (nearby.nearbyGemCount <= 2 && finiteOr(target?.snap_count, 0) < 5) {
    add(VIBE_TAGS.zeroTourists, 'Zero tourists', B.zeroTourists);
  }
  if (edgeDetail >= 0.45) {
    add(VIBE_TAGS.hiddenDetail, 'Hidden detail', B.hiddenDetail);
  }

  const nightFrame =
    (isNightHour(hour) && brightness < 0.55) || (brightness < 0.3 && highlightRatio >= 0.01);
  if (nightFrame) {
    add(VIBE_TAGS.nightGlow, 'Night glow', B.nightGlow);
  } else if (
    (isGoldenHourWindow(hour) && warmth >= 0.03) ||
    (warmth >= 0.14 && saturation >= 0.45)
  ) {
    add(VIBE_TAGS.goldenHour, 'Golden hour', B.goldenHour);
  }

  if (input.category === 'street-cat') {
    add(VIBE_TAGS.streetCat, 'Street cat', B.streetCat);
  }

  if (input.mode === 'angle_match') {
    if (similarity === null) {
      add(VIBE_TAGS.angleMatch, 'Angle match', B.angleMatchNoReference);
    } else {
      const pts =
        similarity >= 0.85
          ? B.angleMatchMax
          : Math.round(B.angleMatchMax * clamp01((similarity - 0.4) / 0.45));
      add(VIBE_TAGS.angleMatch, `Angle match ${Math.round(similarity * 100)}%`, pts);
    }
  } else if (input.mode === 'remix') {
    if (isNightHour(hour) || brightness < 0.35) {
      add(VIBE_TAGS.remixConditions, 'Night remix', B.remixConditions);
    } else if (saturation < 0.28 && contrast < 0.2) {
      add(VIBE_TAGS.remixConditions, 'Weather remix', B.remixConditions);
    } else {
      add(VIBE_TAGS.remixPlain, 'Remix', B.remixPlain);
    }
  }

  const bonusPoints = bonusBreakdown.reduce((sum, line) => sum + line.points, 0);
  const totalXp = Math.round(basePoints * multiplier * blitz) + bonusPoints;

  return {
    verified: true,
    rarityTier,
    basePoints,
    multiplier,
    blitzMultiplier: blitz,
    bonusPoints,
    totalXp,
    vibeTags,
    bonusBreakdown,
    similarity,
    isFirstDiscovery,
    nearbyGemCount: nearby.nearbyGemCount,
  };
}
