import type {
  Coordinates,
  Gem,
  GemSnap,
  Scout,
  SnapAnalysisResult,
  SnapMode,
} from '../types/nook';
import { compassBearingDegrees, haversineMeters } from './nookUtils';

/**
 * Gems & economy rules shared by the client. Keep these in sync with
 * supabase/migrations/20261210000009_gems_economy.sql (nook_graduation_threshold()).
 *
 * Design calls for ~30 snaps/week; the playable demo uses a lower rolling-week
 * threshold so two people can actually watch a gem graduate.
 */
export const GEM_GRADUATION_WEEKLY_THRESHOLD = 10;
export const GEM_CROWD_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const DETOUR_VOTE_ROYALTY_XP = 15;
export const FOUND_OUT_BASE_POINTS = 10;
export const FOUND_OUT_MULTIPLIER = 0.5;
export const FOUND_OUT_MIN_XP = 5;

export type GemVoteBlockReason = 'already_voted' | 'own_gem' | 'syncing' | 'not_found';

export interface GemVoteResult {
  ok: boolean;
  votes: number | null;
  reason?: GemVoteBlockReason | 'error';
  royaltyXp?: number;
}

export interface CrowdMeter {
  weeklySnaps: number;
  threshold: number;
  pct: number;
  remaining: number;
  isFoundOut: boolean;
  /** 'quiet' | 'buzzing' | 'crowded' | 'found_out' */
  level: 'quiet' | 'buzzing' | 'crowded' | 'found_out';
}

export interface RecentSnapper {
  handle: string;
  scoutId: string | null;
  mode: SnapMode;
  photoUrl: string | null;
  createdAt: string;
  snaps: number;
}

function withinWindow(iso: string, now: number, windowMs = GEM_CROWD_WINDOW_MS): boolean {
  const t = Date.parse(iso);
  return Number.isFinite(t) && now - t <= windowMs && t <= now + 60_000;
}

export function isGemFoundOut(gem: Pick<Gem, 'status'>): boolean {
  return gem.status === 'found_out';
}

export function shouldGraduate(weeklySnaps: number): boolean {
  return weeklySnaps >= GEM_GRADUATION_WEEKLY_THRESHOLD;
}

/** Snaps of this gem in the rolling crowd window (discovery included). */
export function countWeeklySnaps(
  snaps: GemSnap[],
  gemId: string,
  now: number = Date.now(),
): number {
  let n = 0;
  for (const s of snaps) {
    if (s.gem_id === gemId && withinWindow(s.created_at, now)) n += 1;
  }
  return n;
}

export function computeCrowdMeter(
  gem: Pick<Gem, 'id' | 'status'>,
  snaps: GemSnap[],
  now: number = Date.now(),
): CrowdMeter {
  const weeklySnaps = countWeeklySnaps(snaps, gem.id, now);
  const threshold = GEM_GRADUATION_WEEKLY_THRESHOLD;
  const isFoundOut = isGemFoundOut(gem);
  const pct = isFoundOut ? 100 : Math.min(100, Math.round((weeklySnaps / threshold) * 100));
  const remaining = Math.max(0, threshold - weeklySnaps);
  let level: CrowdMeter['level'] = 'quiet';
  if (isFoundOut) level = 'found_out';
  else if (pct >= 70) level = 'crowded';
  else if (pct >= 35) level = 'buzzing';
  return { weeklySnaps, threshold, pct, remaining, isFoundOut, level };
}

/** Distinct recent snappers for a gem, newest first. */
export function getRecentSnappers(
  gem: Pick<Gem, 'id' | 'scout_id' | 'scout_handle' | 'photo_url' | 'created_at'>,
  snaps: GemSnap[],
  limit = 6,
): RecentSnapper[] {
  const ordered = snaps
    .filter((s) => s.gem_id === gem.id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  const byHandle = new Map<string, RecentSnapper>();
  for (const s of ordered) {
    const existing = byHandle.get(s.scout_handle);
    if (existing) {
      existing.snaps += 1;
      continue;
    }
    byHandle.set(s.scout_handle, {
      handle: s.scout_handle,
      scoutId: s.scout_id,
      mode: s.mode,
      photoUrl: s.photo_url,
      createdAt: s.created_at,
      snaps: 1,
    });
  }

  if (!byHandle.has(gem.scout_handle)) {
    byHandle.set(gem.scout_handle, {
      handle: gem.scout_handle,
      scoutId: gem.scout_id,
      mode: 'discovery',
      photoUrl: gem.photo_url,
      createdAt: gem.created_at,
      snaps: 1,
    });
  }

  return [...byHandle.values()]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}

/** Best photo to show for a gem: the gem's own photo, else the newest snap photo. */
export function resolveGemPhoto(gem: Pick<Gem, 'id' | 'photo_url'>, snaps: GemSnap[]): string | null {
  if (gem.photo_url) return gem.photo_url;
  const withPhoto = snaps
    .filter((s) => s.gem_id === gem.id && s.photo_url)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return withPhoto[0]?.photo_url ?? null;
}

/** Field changes applied when a gem graduates to Found Out (mirrors the SQL trigger). */
export function graduateGem<T extends Gem>(gem: T): T {
  return {
    ...gem,
    status: 'found_out',
    rarity_tier: 'tourist_trap',
    base_points: Math.min(gem.base_points, FOUND_OUT_BASE_POINTS),
    multiplier: Math.min(gem.multiplier, FOUND_OUT_MULTIPLIER),
  };
}

/**
 * Optimistic mirror of handle_gem_snap_insert(): bump snap_count for re-snaps,
 * keep the discoverer's photo (fill it if missing), graduate when the rolling
 * week crosses the threshold.
 */
export function applySnapToGem<T extends Gem>(
  gem: T,
  opts: { mode: SnapMode; weeklySnapsAfter: number; photoUrl?: string | null },
): T {
  let next: T = {
    ...gem,
    snap_count: gem.snap_count + (opts.mode === 'discovery' ? 0 : 1),
    photo_url: gem.photo_url ?? opts.photoUrl ?? null,
  };
  if (!isGemFoundOut(next) && shouldGraduate(opts.weeklySnapsAfter)) {
    next = graduateGem(next);
  }
  return next;
}

/** XP a scout should expect for snapping this gem next (before style bonuses). */
export function gemSnapValue(gem: Pick<Gem, 'status' | 'base_points' | 'multiplier'>): number {
  if (isGemFoundOut(gem)) {
    return Math.max(FOUND_OUT_MIN_XP, Math.round(FOUND_OUT_BASE_POINTS * FOUND_OUT_MULTIPLIER));
  }
  return Math.round(gem.base_points * gem.multiplier);
}

/** Found Out gems pay out tourist-trap points for re-snaps. */
export function applyFoundOutPenalty(
  analysis: SnapAnalysisResult,
  target: Pick<Gem, 'status'> | null | undefined,
): SnapAnalysisResult {
  if (!target || !isGemFoundOut(target) || !analysis.verified) return analysis;
  const blitz = Math.max(1, analysis.blitzMultiplier);
  const bonusPoints = Math.round(analysis.bonusPoints / 4);
  const totalXp = Math.max(
    FOUND_OUT_MIN_XP,
    Math.round(FOUND_OUT_BASE_POINTS * FOUND_OUT_MULTIPLIER * blitz) + bonusPoints,
  );
  return {
    ...analysis,
    rarityTier: 'tourist_trap',
    basePoints: FOUND_OUT_BASE_POINTS,
    multiplier: FOUND_OUT_MULTIPLIER,
    bonusPoints,
    totalXp,
    vibeTags: analysis.vibeTags.includes('Found Out')
      ? analysis.vibeTags
      : [...analysis.vibeTags, 'Found Out'],
  };
}

export function canVoteOnGem(
  gem: Pick<Gem, 'id' | 'scout_id'> | null | undefined,
  scoutId: string,
  votedGemIds: ReadonlySet<string> | readonly string[],
): { allowed: boolean; reason?: GemVoteBlockReason } {
  if (!gem) return { allowed: false, reason: 'not_found' };
  if (gem.scout_id && gem.scout_id === scoutId) return { allowed: false, reason: 'own_gem' };
  const voted =
    votedGemIds instanceof Set
      ? votedGemIds.has(gem.id)
      : (votedGemIds as readonly string[]).includes(gem.id);
  if (voted) return { allowed: false, reason: 'already_voted' };
  return { allowed: true };
}

/** Move `meters` from `from` toward `to` (stops on the target). */
export function stepToward(from: Coordinates, to: Coordinates, meters: number): Coordinates {
  const dist = haversineMeters(from, to);
  if (dist <= meters || dist === 0) return { lat: to.lat, lng: to.lng };
  const f = meters / dist;
  return {
    lat: from.lat + (to.lat - from.lat) * f,
    lng: from.lng + (to.lng - from.lng) * f,
  };
}

/** Rotation (deg, clockwise from up) for an arrow pointing from player to gem. */
export function arrowRotationDeg(from: Coordinates, to: Coordinates): number {
  return Math.round(compassBearingDegrees(from, to));
}

function seededUnit(seed: string, i: number): number {
  let h = 2166136261;
  const s = `${seed}:${i}`;
  for (let k = 0; k < s.length; k += 1) {
    h ^= s.charCodeAt(k);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10_000) / 10_000;
}

/**
 * Deterministic snap history for demo mode so the crowd meter and recent
 * snappers reflect each gem's snap_count without a backend.
 */
export function buildDemoGemSnaps(
  gems: Gem[],
  scouts: Pick<Scout, 'id' | 'handle'>[],
  now: number = Date.now(),
): GemSnap[] {
  const out: GemSnap[] = [];
  for (const gem of gems) {
    const created = Date.parse(gem.created_at);
    const createdAt = Number.isFinite(created) ? created : now;
    out.push({
      id: `demo-snap-${gem.id}-0`,
      gem_id: gem.id,
      scout_id: gem.scout_id,
      scout_handle: gem.scout_handle,
      mode: 'discovery',
      photo_url: gem.photo_url,
      caption: gem.caption,
      vibe_tags: gem.vibe_tags,
      xp_awarded: gem.total_xp,
      created_at: new Date(createdAt).toISOString(),
    });
    const others = scouts.filter((s) => s.id !== gem.scout_id);
    const span = Math.max(60_000, Math.min(now - createdAt, GEM_CROWD_WINDOW_MS - 3_600_000));
    for (let i = 1; i < gem.snap_count; i += 1) {
      const who = others.length > 0 ? others[(i - 1) % others.length] : null;
      const at = now - Math.round(seededUnit(gem.id, i) * span);
      out.push({
        id: `demo-snap-${gem.id}-${i}`,
        gem_id: gem.id,
        scout_id: who?.id ?? null,
        scout_handle: who?.handle ?? '@wanderer',
        mode: i % 3 === 0 ? 'remix' : 'angle_match',
        photo_url: null,
        caption: '',
        vibe_tags: [],
        xp_awarded: 0,
        created_at: new Date(at).toISOString(),
      });
    }
  }
  return out.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** Merge snaps by id, newest first, drop anything outside the crowd window. */
export function mergeGemSnaps(
  prev: GemSnap[],
  incoming: GemSnap[],
  now: number = Date.now(),
  max = 2000,
): GemSnap[] {
  const byId = new Map<string, GemSnap>();
  for (const s of prev) byId.set(s.id, s);
  for (const s of incoming) byId.set(s.id, s);
  return [...byId.values()]
    .filter((s) => withinWindow(s.created_at, now))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, max);
}

/** Map RPC JSON from vote_gem_detour() into a GemVoteResult. */
export function parseVoteRpcResult(data: unknown): GemVoteResult | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (typeof d.ok !== 'boolean') return null;
  const reason = typeof d.reason === 'string' ? d.reason : undefined;
  return {
    ok: d.ok,
    votes: typeof d.votes === 'number' ? d.votes : null,
    reason:
      reason === 'already_voted' ||
      reason === 'own_gem' ||
      reason === 'not_found' ||
      reason === 'syncing'
        ? reason
        : reason
          ? 'error'
          : undefined,
    royaltyXp: typeof d.royalty_xp === 'number' ? d.royalty_xp : undefined,
  };
}

/** True when a PostgREST/Postgres error means the RPC/table isn't deployed yet. */
export function isMissingBackendObject(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = err.code ?? '';
  return (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    code === '42883' ||
    code === '42P01' ||
    /could not find|does not exist/i.test(err.message ?? '')
  );
}
