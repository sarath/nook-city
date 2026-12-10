/**
 * Pure helpers for the Radar area: presence fuzzing, Fresh Footprints,
 * Status Flare expiry, Crossed Paths detection, and Live City Blitz rotation.
 * Everything here is deterministic given its inputs so it can be unit tested.
 */
import { CITIES } from './cities';
import { getSurroundingFogCells, haversineMeters } from './nookUtils';
import type {
  CityBlitz,
  CityName,
  Coordinates,
  GemCategory,
  PresenceExplorer,
} from '../types/nook';

/** Status flares stay visible to others for 20 minutes. */
export const FLARE_DURATION_MS = 20 * 60 * 1000;
/** Fresh Footprints fade out over ~30 minutes. */
export const FOOTPRINT_TTL_MS = 30 * 60 * 1000;
/** Ignore GPS jitter: only drop a new footprint after moving this far. */
export const FOOTPRINT_MIN_STEP_M = 12;
/** Cap on footprints kept locally / sent over presence. */
export const FOOTPRINT_MAX_POINTS = 60;
export const PRESENCE_FOOTPRINT_POINTS = 40;
/** Presence privacy fuzz band (meters). */
export const FUZZ_MIN_M = 100;
export const FUZZ_MAX_M = 150;
/**
 * Crossed Paths range. Live explorers are compared fuzzed-to-fuzzed (both sides
 * see the same two positions, so detection is symmetric); each side carries
 * 100-150m of fuzz so the live range is wider than the demo/raw range.
 */
export const CROSSED_PATHS_RANGE_LIVE_M = 220;
export const CROSSED_PATHS_RANGE_RAW_M = 120;
/** One Crossed Paths bonus per pair every 15 minutes. */
export const CROSSED_PATHS_COOLDOWN_MS = 15 * 60 * 1000;
/** Presence entries older than this are treated as gone. */
export const PRESENCE_STALE_MS = 10 * 60 * 1000;
/** Live City Blitz rotation: one blitz per 2h slot, running for 100 minutes. */
export const BLITZ_SLOT_MS = 2 * 60 * 60 * 1000;
export const BLITZ_DURATION_MS = 100 * 60 * 1000;

export interface Footprint extends Coordinates {
  /** epoch ms when the footprint was dropped */
  t: number;
}

export interface WaveSignal {
  id: string;
  fromScoutId: string;
  fromHandle: string;
  fromAvatar: string;
  toScoutId: string;
  emoji: string;
  city: CityName;
  sentAt: string;
}

export interface FootprintTrail {
  scoutId: string;
  handle: string;
  accentColor: string;
  live: boolean;
  footprints: Footprint[];
}

/* ------------------------------------------------------------------ */
/* Hashing & fuzzing                                                   */
/* ------------------------------------------------------------------ */

export function hashString(input: string): number {
  // FNV-1a 32-bit
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function createSessionSalt(): string {
  try {
    return crypto.randomUUID().slice(0, 8);
  } catch {
    return Math.random().toString(36).slice(2, 10);
  }
}

/**
 * Stable per-session privacy offset: the same (scoutId, salt) always yields the
 * same 100-150m offset, so a blip doesn't jump around, while a new session
 * (new salt) gets a fresh offset so the true position can't be triangulated
 * across sessions.
 */
export function getFuzzOffset(
  scoutId: string,
  sessionSalt: string,
): { bearingRad: number; distanceM: number } {
  const h1 = hashString(`${scoutId}:${sessionSalt}:bearing`);
  const h2 = hashString(`${scoutId}:${sessionSalt}:distance`);
  const bearingRad = ((h1 % 3600) / 3600) * Math.PI * 2;
  const distanceM = FUZZ_MIN_M + ((h2 % 1000) / 1000) * (FUZZ_MAX_M - FUZZ_MIN_M);
  return { bearingRad, distanceM };
}

export function fuzzWithSessionJitter(
  coords: Coordinates,
  scoutId: string,
  sessionSalt: string,
): Coordinates {
  const { bearingRad, distanceM } = getFuzzOffset(scoutId, sessionSalt);
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((coords.lat * Math.PI) / 180);
  return {
    lat: coords.lat + (Math.sin(bearingRad) * distanceM) / metersPerDegLat,
    lng: coords.lng + (Math.cos(bearingRad) * distanceM) / Math.max(1, metersPerDegLng),
  };
}

/* ------------------------------------------------------------------ */
/* Fresh Footprints                                                    */
/* ------------------------------------------------------------------ */

export function pruneFootprints<T extends { t?: number }>(
  footprints: readonly T[],
  now: number,
  ttlMs = FOOTPRINT_TTL_MS,
): T[] {
  return footprints.filter((f) => typeof f.t === 'number' && now - f.t <= ttlMs);
}

export function appendFootprint(
  footprints: readonly Footprint[],
  coords: Coordinates,
  now: number,
  opts: { minStepM?: number; maxPoints?: number; ttlMs?: number } = {},
): Footprint[] {
  const minStep = opts.minStepM ?? FOOTPRINT_MIN_STEP_M;
  const maxPoints = opts.maxPoints ?? FOOTPRINT_MAX_POINTS;
  const fresh = pruneFootprints(footprints, now, opts.ttlMs);
  const last = fresh[fresh.length - 1];
  if (last && haversineMeters(last, coords) < minStep) {
    return fresh;
  }
  return [...fresh, { lat: coords.lat, lng: coords.lng, t: now }].slice(-maxPoints);
}

/** 1 for a brand-new footprint, fading linearly to 0 at the TTL. */
export function footprintOpacity(t: number | undefined, now: number, ttlMs = FOOTPRINT_TTL_MS): number {
  if (typeof t !== 'number') return 0.5;
  const age = now - t;
  if (age <= 0) return 1;
  if (age >= ttlMs) return 0;
  return 1 - age / ttlMs;
}

/* ------------------------------------------------------------------ */
/* Status flares                                                       */
/* ------------------------------------------------------------------ */

export function isFlareActive(
  flare: string | null | undefined,
  expiresAt: string | null | undefined,
  now: number,
): boolean {
  if (!flare) return false;
  if (!expiresAt) return false;
  const ends = Date.parse(expiresAt);
  return Number.isFinite(ends) && ends > now;
}

export function flareExpiryIso(now: number): string {
  return new Date(now + FLARE_DURATION_MS).toISOString();
}

export function formatFlareRemaining(expiresAt: string | null | undefined, now: number): string {
  if (!expiresAt) return '';
  const ms = Math.max(0, Date.parse(expiresAt) - now);
  const min = Math.ceil(ms / 60000);
  return `${min}m`;
}

/* ------------------------------------------------------------------ */
/* Presence                                                            */
/* ------------------------------------------------------------------ */

export function isPresenceFresh(explorer: Pick<PresenceExplorer, 'updatedAt'>, now: number): boolean {
  const ts = Date.parse(explorer.updatedAt);
  return Number.isFinite(ts) ? now - ts <= PRESENCE_STALE_MS : true;
}

/** Normalise a raw presence entry for display: expired flares hidden, old footprints dropped. */
export function sanitizeExplorer(explorer: PresenceExplorer, now: number): PresenceExplorer {
  const flareOk =
    explorer.flareExpiresAt === undefined
      ? Boolean(explorer.statusFlare)
      : isFlareActive(explorer.statusFlare, explorer.flareExpiresAt, now);
  return {
    ...explorer,
    statusFlare: flareOk ? explorer.statusFlare : null,
    trailBreadcrumbs: (explorer.trailBreadcrumbs ?? []).filter(
      (p) => typeof p.t !== 'number' || now - p.t <= FOOTPRINT_TTL_MS,
    ),
  };
}

export function isAmbientExplorerId(id: string): boolean {
  return id.startsWith('ambient-');
}

/* ------------------------------------------------------------------ */
/* Crossed Paths                                                       */
/* ------------------------------------------------------------------ */

export function crossedPathsPairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * For two live scouts only one side records the event (the lexicographically
 * smaller id) so the bonus isn't double-awarded; the server dedupes as well.
 */
export function shouldInitiateCrossedPaths(myId: string, otherId: string): boolean {
  if (isAmbientExplorerId(otherId)) return true;
  return myId < otherId;
}

export function findCrossedPathsCandidates(params: {
  myId: string;
  myRawCoords: Coordinates;
  myFuzzedCoords: Coordinates;
  explorers: readonly PresenceExplorer[];
  lastCrossedAt: Readonly<Record<string, number>>;
  now: number;
}): PresenceExplorer[] {
  const out: PresenceExplorer[] = [];
  for (const other of params.explorers) {
    if (other.scoutId === params.myId || other.ghostMode) continue;
    const last = params.lastCrossedAt[other.scoutId] ?? 0;
    if (params.now - last < CROSSED_PATHS_COOLDOWN_MS) continue;
    const ambient = isAmbientExplorerId(other.scoutId);
    const dist = ambient
      ? haversineMeters(params.myRawCoords, other)
      : haversineMeters(params.myFuzzedCoords, other);
    const range = ambient ? CROSSED_PATHS_RANGE_RAW_M : CROSSED_PATHS_RANGE_LIVE_M;
    if (dist <= range) out.push(other);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Live City Blitz                                                     */
/* ------------------------------------------------------------------ */

export function isBlitzLive(blitz: CityBlitz, now: number): boolean {
  if (!blitz.active) return false;
  const start = Date.parse(blitz.starts_at);
  const end = Date.parse(blitz.ends_at);
  return (!Number.isFinite(start) || start <= now) && Number.isFinite(end) && end > now;
}

export function pickActiveBlitz(
  blitzes: readonly CityBlitz[],
  city: CityName,
  now: number,
): CityBlitz | null {
  const live = blitzes
    .filter((b) => b.city === city && isBlitzLive(b, now))
    .sort((a, b) => Date.parse(b.ends_at) - Date.parse(a.ends_at));
  return live[0] ?? null;
}

export function blitzMultiplierFor(blitz: CityBlitz | null, category: GemCategory): number {
  if (!blitz) return 1;
  if (blitz.target_category && blitz.target_category !== category) return 1;
  return Math.max(1, Number(blitz.bonus_multiplier) || 1);
}

/** Fixed order used to stagger template rotation between cities (mirrors SQL). */
export const BLITZ_CITY_ORDER: readonly CityName[] = ['Lisbon', 'Kyoto', 'San Francisco', 'New York'];

/** Templates mirror ensure_city_blitz() in 20261210000006_radar_presence.sql. */
type BlitzTemplate = { title: string; subtitle: string; multiplier: number; category: GemCategory };

export const DEFAULT_BLITZ_TEMPLATES: ReadonlyArray<BlitzTemplate> = [
  { title: 'Hidden Alley Hour', subtitle: '2x XP on hidden alleys', multiplier: 2, category: 'alley' },
  { title: 'Mural Dash', subtitle: '2x XP on street murals', multiplier: 2, category: 'mural' },
  { title: 'Espresso Window Hunt', subtitle: '2x XP on espresso spots', multiplier: 2, category: 'espresso' },
];

export const BLITZ_TEMPLATES: Partial<Record<CityName, ReadonlyArray<BlitzTemplate>>> = {
  'New York': [
    { title: 'Pocket Park Sprint', subtitle: '2x XP on hidden courtyards', multiplier: 2, category: 'courtyard' },
    { title: 'Basement Noodle Crawl', subtitle: '2x XP on late-night noodles', multiplier: 2, category: 'noodles' },
    { title: 'Bodega Cat Census', subtitle: '2x XP on street cats', multiplier: 2, category: 'street-cat' },
  ],
  Lisbon: [
    { title: 'Golden Hour Alleyways', subtitle: '2x XP on espresso windows', multiplier: 2, category: 'espresso' },
    { title: 'Azulejo Mural Sprint', subtitle: '2x XP on hidden murals & tiles', multiplier: 2, category: 'mural' },
    { title: 'Miradouro Rooftop Rush', subtitle: '2x XP on secret rooftops', multiplier: 2, category: 'rooftop' },
  ],
  Kyoto: [
    { title: 'After Hours Lantern Hunt', subtitle: '2x XP on back-alley night noodles', multiplier: 2, category: 'noodles' },
    { title: 'Quiet Courtyard Zen', subtitle: '2x XP on hidden courtyards', multiplier: 2, category: 'courtyard' },
    { title: 'Back-Alley Cat Patrol', subtitle: '2x XP on street cats', multiplier: 2, category: 'street-cat' },
  ],
  'San Francisco': [
    { title: 'Fog-Line Stairway Blitz', subtitle: '2x XP on hidden steps & courtyards', multiplier: 2, category: 'courtyard' },
    { title: 'Mission Mural Dash', subtitle: '2x XP on alley murals', multiplier: 2, category: 'mural' },
    { title: 'Indie Bookshop Crawl', subtitle: '2x XP on indie bookshops', multiplier: 2, category: 'bookshop' },
  ],
};

/**
 * Deterministic rotating blitz for a city at a given time (used in demo mode;
 * the live backend runs the same schedule in ensure_city_blitz()).
 * Returns null during the 20-minute cool-down at the end of each slot.
 */
export function buildRotatingBlitz(city: CityName, now: number): CityBlitz | null {
  const slot = Math.floor(now / BLITZ_SLOT_MS);
  const start = slot * BLITZ_SLOT_MS;
  const end = start + BLITZ_DURATION_MS;
  if (now >= end) return null;
  const cityIdx = Math.max(0, BLITZ_CITY_ORDER.indexOf(city));
  const templates = BLITZ_TEMPLATES[city] ?? DEFAULT_BLITZ_TEMPLATES;
  const tpl = templates[(slot + cityIdx) % templates.length]!;
  return {
    id: `blitz-${city.toLowerCase().replace(/\s+/g, '-')}-${slot}`,
    city,
    title: tpl.title,
    subtitle: tpl.subtitle,
    bonus_multiplier: tpl.multiplier,
    target_category: tpl.category,
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(end).toISOString(),
    active: true,
  };
}

/** When the next blitz begins (for the "next blitz in" hint). */
export function nextBlitzStart(now: number): number {
  return (Math.floor(now / BLITZ_SLOT_MS) + 1) * BLITZ_SLOT_MS;
}

/* ------------------------------------------------------------------ */
/* City resolution for GPS                                             */
/* ------------------------------------------------------------------ */

export function isWithinCityBounds(coords: Coordinates, city: CityName): boolean {
  const { minLat, maxLat, minLng, maxLng } = CITIES[city].bounds;
  return coords.lat >= minLat && coords.lat <= maxLat && coords.lng >= minLng && coords.lng <= maxLng;
}

export function resolveCityForCoords(coords: Coordinates): CityName | null {
  for (const city of Object.keys(CITIES) as CityName[]) {
    if (isWithinCityBounds(coords, city)) return city;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Local (demo-mode) fog persistence                                   */
/* ------------------------------------------------------------------ */

export function fogStorageKey(token: string): string {
  return `nook_fog_v1:${token}`;
}

export function initialFogCells(): Record<CityName, string[]> {
  const out = {} as Record<CityName, string[]>;
  for (const c of Object.keys(CITIES) as CityName[]) {
    out[c] = getSurroundingFogCells(CITIES[c].center, c);
  }
  return out;
}

export function mergeFogCells(
  base: Record<CityName, string[]>,
  rows: ReadonlyArray<{ city: string; cell_key: string }>,
): Record<CityName, string[]> {
  const next = { ...base } as Record<CityName, string[]>;
  for (const row of rows) {
    const c = row.city as CityName;
    if (!(c in CITIES)) continue;
    if (!Array.isArray(next[c])) next[c] = [];
    if (!next[c].includes(row.cell_key)) {
      next[c] = [...next[c], row.cell_key];
    }
  }
  return next;
}
