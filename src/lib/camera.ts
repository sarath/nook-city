// Camera helpers: real pixel analysis, Angle Match signatures, camera error
// messages and the analyze-snap request/response contract.
import type { CityBlitz, GemCategory, SnapAnalysisResult, SnapMode } from '../types/nook';
import {
  scoreSnap,
  summarizeNearby,
  type CaptureSourceKind,
  type FrameMetrics,
  type ScoringGem,
  type ScoringTarget,
} from './snapScoring';

export type { CaptureSourceKind, FrameMetrics } from './snapScoring';

/** Downsampled analysis size — enough for stable stats, cheap on phones. */
export const ANALYSIS_WIDTH = 120;
export const ANALYSIS_HEIGHT = 90;
export const SIGNATURE_COLS = 16;
export const SIGNATURE_ROWS = 12;

const round3 = (n: number) => Number(n.toFixed(3));

/** Compute frame statistics from an RGBA pixel buffer (e.g. ImageData.data). */
export function computeFrameMetrics(
  data: ArrayLike<number>,
  width: number,
  height: number,
): FrameMetrics {
  const total = Math.max(1, width * height);
  const lum = new Float32Array(total);
  let lumSum = 0;
  let lumSqSum = 0;
  let satSum = 0;
  let warmSum = 0;
  let highlights = 0;
  let clipped = 0;
  let dark = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = data[idx] ?? 0;
    const g = data[idx + 1] ?? 0;
    const b = data[idx + 2] ?? 0;
    const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    lum[i] = l;
    lumSum += l;
    lumSqSum += l * l;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    satSum += maxC > 0 ? (maxC - minC) / maxC : 0;
    warmSum += (r - b) / 255;
    if (l > 0.85) highlights++;
    if (r >= 250 && g >= 250 && b >= 250) clipped++;
    if (l < 0.04) dark++;
  }

  let edgeSum = 0;
  let edgeCount = 0;
  let flatPairs = 0;
  let comparablePairs = 0;
  const isExtreme = (idx: number) => {
    const r = data[idx] ?? 0;
    const g = data[idx + 1] ?? 0;
    const b = data[idx + 2] ?? 0;
    return (r >= 250 && g >= 250 && b >= 250) || (r <= 4 && g <= 4 && b <= 4);
  };
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x;
      edgeSum += Math.abs(lum[i] - lum[i + 1]) + Math.abs(lum[i] - lum[i + width]);
      edgeCount += 2;
      const p = i * 4;
      if (isExtreme(p)) continue;
      for (const q of [p + 4, p + width * 4]) {
        comparablePairs++;
        if (data[p] === data[q] && data[p + 1] === data[q + 1] && data[p + 2] === data[q + 2]) {
          flatPairs++;
        }
      }
    }
  }

  const brightness = lumSum / total;
  const variance = Math.max(0, lumSqSum / total - brightness * brightness);
  const avgEdge = edgeCount > 0 ? edgeSum / edgeCount : 0;

  return {
    brightness: round3(brightness),
    saturation: round3(satSum / total),
    edgeDetail: round3(Math.min(1, avgEdge * 5.2)),
    contrast: round3(Math.sqrt(variance)),
    warmth: round3(warmSum / total),
    highlightRatio: round3(highlights / total),
    clippedRatio: round3(clipped / total),
    darkRatio: round3(dark / total),
    flatRatio: round3(comparablePairs > 0 ? flatPairs / comparablePairs : 0),
  };
}

/** Coarse luminance grid used to compare composition for Angle Match. */
export function computeFrameSignature(
  data: ArrayLike<number>,
  width: number,
  height: number,
  cols = SIGNATURE_COLS,
  rows = SIGNATURE_ROWS,
): number[] {
  const sums = new Float64Array(cols * rows);
  const counts = new Uint32Array(cols * rows);
  for (let y = 0; y < height; y++) {
    const row = Math.min(rows - 1, Math.floor((y / height) * rows));
    for (let x = 0; x < width; x++) {
      const col = Math.min(cols - 1, Math.floor((x / width) * cols));
      const idx = (y * width + x) * 4;
      const l =
        (0.299 * (data[idx] ?? 0) + 0.587 * (data[idx + 1] ?? 0) + 0.114 * (data[idx + 2] ?? 0)) /
        255;
      sums[row * cols + col] += l;
      counts[row * cols + col]++;
    }
  }
  return Array.from(sums, (s, i) => (counts[i] ? s / counts[i] : 0));
}

/**
 * Similarity (0..1) between two composition signatures: mostly structure
 * (Pearson correlation of the luminance grid), partly exposure closeness.
 */
export function signatureSimilarity(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < n; i++) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= n;
  meanB /= n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  let absDiff = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    cov += da * db;
    varA += da * da;
    varB += db * db;
    absDiff += Math.abs(a[i] - b[i]);
  }
  const denom = Math.sqrt(varA * varB);
  // Two perfectly flat frames: structure is undefined, rely on exposure only.
  const structure = denom > 1e-9 ? Math.max(0, cov / denom) : varA === varB ? 1 : 0;
  const exposure = Math.max(0, 1 - (absDiff / n) * 2.5);
  return round3(Math.max(0, Math.min(1, structure * 0.8 + exposure * 0.2)));
}

export interface CanvasAnalysis {
  metrics: FrameMetrics;
  signature: number[];
}

/** Read real pixels from any drawable source (canvas / video / image). */
export function analyzeDrawable(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
): CanvasAnalysis | null {
  try {
    if (!srcWidth || !srcHeight) return null;
    const canvas = document.createElement('canvas');
    canvas.width = ANALYSIS_WIDTH;
    canvas.height = ANALYSIS_HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    const { data } = ctx.getImageData(0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
    return {
      metrics: computeFrameMetrics(data, ANALYSIS_WIDTH, ANALYSIS_HEIGHT),
      signature: computeFrameSignature(data, ANALYSIS_WIDTH, ANALYSIS_HEIGHT),
    };
  } catch {
    // Tainted canvas (cross-origin image) or no 2D context (jsdom).
    return null;
  }
}

/** Load a remote/data image and return its signature, or null if unreadable (CORS etc.). */
export function loadImageSignature(url: string): Promise<number[] | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      if (!url.startsWith('data:') && !url.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        const res = analyzeDrawable(img, img.naturalWidth, img.naturalHeight);
        resolve(res ? res.signature : null);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}

/** Friendly copy for getUserMedia failures. */
export function getCameraErrorMessage(err: unknown): string {
  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Camera permission was blocked. Allow camera access in your browser settings, or use Upload Photo / Snap Scene.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'No camera found on this device. Use Upload Photo or Snap Scene instead.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Your camera is busy in another app. Close it and tap Live Cam again.';
    case 'SecurityError':
      return 'Live camera needs a secure (https) connection. Use Upload Photo or Snap Scene.';
    case 'AbortError':
      return 'Camera start was interrupted. Tap Live Cam to try again.';
    default:
      return 'Unable to start the live camera. Use Upload Photo or Snap Scene instead.';
  }
}

export function isLiveCameraSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

/** Rear camera on phones, sensible resolution, no audio. */
export const LIVE_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1280 },
    height: { ideal: 960 },
  },
};

export function computeBlitzMultiplier(
  blitz: Pick<CityBlitz, 'bonus_multiplier' | 'target_category' | 'ends_at' | 'active'> | null,
  category: GemCategory,
  now = Date.now(),
): number {
  if (!blitz || !blitz.active) return 1;
  if (Date.parse(blitz.ends_at) <= now) return 1;
  if (blitz.target_category && blitz.target_category !== category) return 1;
  const m = Number(blitz.bonus_multiplier);
  return Number.isFinite(m) && m > 1 ? m : 1;
}

export interface SnapScoringContext {
  category: GemCategory;
  district: string;
  mode: SnapMode;
  coords: { lat: number; lng: number };
  cityGems: readonly ScoringGem[];
  target?: (ScoringTarget & { id: string }) | null;
  nearTouristTrap: boolean;
  blitzMultiplier: number;
  metrics: Partial<FrameMetrics>;
  source?: CaptureSourceKind;
  similarity?: number | null;
  hourOfDay?: number;
}

/** On-device scoring — identical rules to the analyze-snap Edge Function. */
export function scoreSnapLocally(ctx: SnapScoringContext): SnapAnalysisResult {
  const nearby = summarizeNearby(ctx.cityGems, {
    lat: ctx.coords.lat,
    lng: ctx.coords.lng,
    category: ctx.category,
    district: ctx.district,
    mode: ctx.mode,
    targetGemId: ctx.mode === 'discovery' ? null : (ctx.target?.id ?? null),
  });
  const res = scoreSnap({
    category: ctx.category,
    mode: ctx.mode,
    hourOfDay: ctx.hourOfDay ?? new Date().getHours(),
    metrics: ctx.metrics,
    source: ctx.source,
    nearTouristTrap: ctx.nearTouristTrap,
    nearby,
    target: ctx.target ?? null,
    blitzMultiplier: ctx.blitzMultiplier,
    similarity: ctx.similarity,
  });
  return { ...res, scoredBy: 'local' };
}

export interface AnalyzeSnapRequestBody {
  title: string;
  category: GemCategory;
  city: string;
  district: string;
  mode: SnapMode;
  targetGemId: string | null;
  lat: number;
  lng: number;
  nearbyGemCount: number;
  nearTouristTrap: boolean;
  isFirstDiscovery: boolean;
  blitzMultiplier: number;
  hourOfDay: number;
  source: CaptureSourceKind | null;
  similarity: number | null;
  targetRarityTier: string | null;
  targetStatus: string | null;
  targetSnapCount: number | null;
  brightness: number;
  saturation: number;
  edgeDetail: number;
  contrast: number | null;
  warmth: number | null;
  highlightRatio: number | null;
  clippedRatio: number | null;
  darkRatio: number | null;
  flatRatio: number | null;
}

export function buildAnalyzeSnapRequest(
  ctx: SnapScoringContext & { title: string; city: string },
  local: SnapAnalysisResult,
): AnalyzeSnapRequestBody {
  const m = ctx.metrics;
  const opt = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    title: ctx.title,
    category: ctx.category,
    city: ctx.city,
    district: ctx.district,
    mode: ctx.mode,
    targetGemId: ctx.mode === 'discovery' ? null : (ctx.target?.id ?? null),
    lat: ctx.coords.lat,
    lng: ctx.coords.lng,
    nearbyGemCount: local.nearbyGemCount ?? 0,
    nearTouristTrap: ctx.nearTouristTrap,
    isFirstDiscovery: Boolean(local.isFirstDiscovery),
    blitzMultiplier: ctx.blitzMultiplier,
    hourOfDay: ctx.hourOfDay ?? new Date().getHours(),
    source: ctx.source ?? null,
    similarity: ctx.similarity ?? null,
    targetRarityTier: ctx.target?.rarity_tier ?? null,
    targetStatus: ctx.target?.status ?? null,
    targetSnapCount: ctx.target?.snap_count ?? null,
    brightness: opt(m.brightness) ?? 0.62,
    saturation: opt(m.saturation) ?? 0.65,
    edgeDetail: opt(m.edgeDetail) ?? 0.58,
    contrast: opt(m.contrast),
    warmth: opt(m.warmth),
    highlightRatio: opt(m.highlightRatio),
    clippedRatio: opt(m.clippedRatio),
    darkRatio: opt(m.darkRatio),
    flatRatio: opt(m.flatRatio),
  };
}

const RARITY_TIERS = new Set(['uncharted', 'hidden_gem', 'local_pick', 'tourist_trap']);

/** Validate an analyze-snap response; returns null if it doesn't match the contract. */
export function parseAnalyzeSnapResponse(data: unknown): SnapAnalysisResult | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d.verified !== 'boolean') return null;
  if (!d.verified) {
    return {
      verified: false,
      reason: typeof d.reason === 'string' ? d.reason : 'Snap could not be verified.',
      rarityTier: 'local_pick',
      basePoints: 0,
      multiplier: 1,
      blitzMultiplier: 1,
      bonusPoints: 0,
      totalXp: 0,
      vibeTags: [],
      bonusBreakdown: [],
      scoredBy: 'edge',
    };
  }
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const totalXp = num(d.totalXp);
  if (
    typeof d.rarityTier !== 'string' ||
    !RARITY_TIERS.has(d.rarityTier) ||
    totalXp === null ||
    totalXp < 0 ||
    !Array.isArray(d.vibeTags)
  ) {
    return null;
  }
  const breakdown = Array.isArray(d.bonusBreakdown)
    ? (d.bonusBreakdown as unknown[])
        .filter(
          (l): l is { label: string; points: number } =>
            !!l &&
            typeof (l as { label?: unknown }).label === 'string' &&
            typeof (l as { points?: unknown }).points === 'number',
        )
        .map((l) => ({ label: l.label, points: l.points }))
    : undefined;
  return {
    verified: true,
    rarityTier: d.rarityTier as SnapAnalysisResult['rarityTier'],
    basePoints: num(d.basePoints) ?? 0,
    multiplier: num(d.multiplier) ?? 1,
    blitzMultiplier: num(d.blitzMultiplier) ?? 1,
    bonusPoints: num(d.bonusPoints) ?? 0,
    totalXp: Math.round(totalXp),
    vibeTags: (d.vibeTags as unknown[]).filter((t): t is string => typeof t === 'string'),
    bonusBreakdown: breakdown,
    similarity: num(d.similarity),
    isFirstDiscovery: typeof d.isFirstDiscovery === 'boolean' ? d.isFirstDiscovery : undefined,
    nearbyGemCount: num(d.nearbyGemCount) ?? undefined,
    scoredBy: 'edge',
  };
}
