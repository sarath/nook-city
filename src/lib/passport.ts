// Pure passport + leaderboard logic (stamps, photo log, weekly reset, boards).
// Kept free of React/Supabase so it can be unit-tested and reused by views.
import type {
  CityName,
  Gem,
  GemCategory,
  GemSnap,
  Scout,
  SnapMode,
  Trail,
} from '../types/nook';

/* ------------------------------------------------------------------ */
/* Weekly reset                                                        */
/* ------------------------------------------------------------------ */

/** Monday 00:00 UTC of the week containing `now` (matches Postgres date_trunc('week')). */
export function getWeekStartUtc(now: Date = new Date()): Date {
  const day = now.getUTCDay(); // 0 = Sunday
  const diff = (day + 6) % 7; // days since Monday
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diff));
}

/** ISO date (YYYY-MM-DD) of the current week's Monday in UTC. */
export function getWeekStartIsoDate(now: Date = new Date()): string {
  return getWeekStartUtc(now).toISOString().slice(0, 10);
}

/** Next Monday 00:00 UTC (when the weekly board resets). */
export function getNextWeeklyReset(now: Date = new Date()): Date {
  const start = getWeekStartUtc(now);
  return new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
}

/**
 * Weekly XP that is valid for the current week. When the scout's XP bucket
 * belongs to a previous week, it counts as zero (the DB lazily resets it on the
 * next award). Falls back to `updated_at` when the xp_week_start column is not
 * deployed yet.
 */
export function effectiveWeeklyXp(
  scout: Pick<Scout, 'xp_weekly' | 'updated_at'> & { xp_week_start?: string | null },
  now: Date = new Date(),
): number {
  const weekStart = getWeekStartUtc(now);
  if (scout.xp_week_start) {
    const bucket = Date.parse(`${scout.xp_week_start.slice(0, 10)}T00:00:00Z`);
    if (Number.isFinite(bucket) && bucket < weekStart.getTime()) return 0;
    return Math.max(0, scout.xp_weekly);
  }
  const updated = Date.parse(scout.updated_at);
  if (Number.isFinite(updated) && updated < weekStart.getTime()) return 0;
  return Math.max(0, scout.xp_weekly);
}

/* ------------------------------------------------------------------ */
/* Handles                                                             */
/* ------------------------------------------------------------------ */

/** Normalizes a user-typed handle to `@lowercase_safe` (2–24 chars incl. @). */
export function normalizeHandle(raw: string): string {
  const body = raw
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 23);
  return `@${body}`;
}

export function validateHandle(handle: string): string | null {
  const body = handle.replace(/^@/, '');
  if (body.length < 2) return 'Handle needs at least 2 characters.';
  if (handle.length > 24) return 'Handle can be at most 24 characters.';
  return null;
}

export function isHandleTaken(
  handle: string,
  scouts: ReadonlyArray<Pick<Scout, 'id' | 'handle'>>,
  selfId: string,
): boolean {
  const key = handle.toLowerCase();
  return scouts.some((s) => s.id !== selfId && s.handle.toLowerCase() === key);
}

/* ------------------------------------------------------------------ */
/* Photo log (snaps + discovery gems, deduped)                         */
/* ------------------------------------------------------------------ */

export interface PassportPhoto {
  id: string;
  gemId: string;
  scoutId: string | null;
  scoutHandle: string;
  mode: SnapMode;
  photoUrl: string | null;
  caption: string;
  vibeTags: string[];
  xp: number;
  createdAt: string;
  gem: Gem;
}

/**
 * Every photo taken in the game: all gem_snaps whose gem is known, plus the
 * discovery photo of each gem that has no discovery snap row (e.g. seeded gems).
 */
export function buildPhotoLog(snaps: readonly GemSnap[], gems: readonly Gem[]): PassportPhoto[] {
  const gemById = new Map(gems.map((g) => [g.id, g] as const));
  const discoveryGemIds = new Set<string>();
  const photos: PassportPhoto[] = [];
  const seen = new Set<string>();

  for (const s of snaps) {
    if (seen.has(s.id)) continue;
    const gem = gemById.get(s.gem_id);
    if (!gem) continue;
    seen.add(s.id);
    if (s.mode === 'discovery') discoveryGemIds.add(s.gem_id);
    photos.push({
      id: s.id,
      gemId: s.gem_id,
      scoutId: s.scout_id,
      scoutHandle: s.scout_handle,
      mode: s.mode,
      photoUrl: s.photo_url ?? gem.photo_url,
      caption: s.caption || gem.caption,
      vibeTags: s.vibe_tags ?? [],
      xp: s.xp_awarded,
      createdAt: s.created_at,
      gem,
    });
  }

  for (const gem of gems) {
    if (discoveryGemIds.has(gem.id)) continue;
    photos.push({
      id: `gem-photo-${gem.id}`,
      gemId: gem.id,
      scoutId: gem.scout_id,
      scoutHandle: gem.scout_handle,
      mode: 'discovery',
      photoUrl: gem.photo_url,
      caption: gem.caption,
      vibeTags: gem.vibe_tags ?? [],
      xp: gem.total_xp,
      createdAt: gem.created_at,
      gem,
    });
  }

  return photos.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function isPhotoBy(
  photo: Pick<PassportPhoto, 'scoutId' | 'scoutHandle'>,
  scout: Pick<Scout, 'id' | 'handle'>,
): boolean {
  if (photo.scoutId) return photo.scoutId === scout.id;
  return photo.scoutHandle.toLowerCase() === scout.handle.toLowerCase();
}

function hasTag(photo: PassportPhoto, re: RegExp): boolean {
  return photo.vibeTags.some((t) => re.test(t));
}

export function isTouristTrapPhoto(photo: PassportPhoto): boolean {
  if (hasTag(photo, /tourist\s*trap/i)) return true;
  // A gem discovered *as* a trap keeps its tiny base points (graduated gems keep 50).
  return (
    photo.mode === 'discovery' &&
    photo.gem.rarity_tier === 'tourist_trap' &&
    photo.gem.base_points <= 10
  );
}

export function isFirstFindPhoto(photo: PassportPhoto): boolean {
  if (photo.mode !== 'discovery') return false;
  return photo.gem.is_first_discovery || hasTag(photo, /first\s*discovery/i);
}

export function isGoldenHourPhoto(photo: PassportPhoto): boolean {
  if (hasTag(photo, /golden\s*h/i)) return true;
  const d = new Date(photo.createdAt);
  if (Number.isNaN(d.getTime())) return false;
  const h = d.getHours();
  return (h >= 6 && h < 8) || (h >= 17 && h < 20);
}

/**
 * Off-path score (multiplier-like, 0.5–3) for a single photo, using the rarity
 * the photo was earned at rather than the gem's current (possibly graduated) state.
 */
export function offPathScore(photo: PassportPhoto): number {
  if (isTouristTrapPhoto(photo)) return 0.5;
  if (isFirstFindPhoto(photo)) return 3;
  const gem = photo.gem;
  if (gem.status === 'found_out') {
    // Discovery photo of a gem that later graduated: credit the original hidden tier.
    return photo.mode === 'discovery' ? 2 : 0.5;
  }
  const m = Number(gem.multiplier);
  return Number.isFinite(m) && m > 0 ? m : 1;
}

/* ------------------------------------------------------------------ */
/* Sticker book                                                        */
/* ------------------------------------------------------------------ */

export type StampIcon = GemCategory | 'golden-hr' | 'first-find' | 'no-traps';

export interface PassportStamp {
  id: string;
  label: string;
  icon: StampIcon;
  hint: string;
  unlocked: boolean;
  count: number;
  unlockedAt: string | null;
}

const CATEGORY_STAMPS: ReadonlyArray<{ category: GemCategory; label: string; hint: string }> = [
  { category: 'alley', label: 'Alley Runner', hint: 'Discover a secret alley' },
  { category: 'espresso', label: 'Espresso Scout', hint: 'Find an espresso nook' },
  { category: 'mural', label: 'Mural Hunter', hint: 'Capture a street mural' },
  { category: 'courtyard', label: 'Courtyard Key', hint: 'Find a hidden courtyard' },
  { category: 'bookshop', label: 'Bookworm', hint: 'Log an indie bookshop' },
  { category: 'rooftop', label: 'Skyline', hint: 'Snap a quiet overlook' },
  { category: 'street-cat', label: 'Street Cat', hint: 'Spot a street cat' },
  { category: 'noodles', label: 'Night Noodles', hint: 'Find late-night broth' },
  { category: 'quirky-spot', label: 'Quirky Spot', hint: 'Log something delightfully odd' },
];

export const PASSPORT_STAMP_TOTAL = CATEGORY_STAMPS.length + 3;

function stampFrom(
  id: string,
  label: string,
  icon: StampIcon,
  hint: string,
  matches: PassportPhoto[],
): PassportStamp {
  const earliest = matches.reduce<string | null>(
    (min, p) => (min === null || Date.parse(p.createdAt) < Date.parse(min) ? p.createdAt : min),
    null,
  );
  return { id, label, icon, hint, unlocked: matches.length > 0, count: matches.length, unlockedAt: earliest };
}

/** 12 stamps: 9 gem categories + First Find + Golden Hour + Tourist Trap. */
export function computePassportStamps(
  myPhotos: readonly PassportPhoto[],
  city: CityName | 'all' = 'all',
): PassportStamp[] {
  const photos = city === 'all' ? [...myPhotos] : myPhotos.filter((p) => p.gem.city === city);
  return [
    ...CATEGORY_STAMPS.map((c) =>
      stampFrom(c.category, c.label, c.category, c.hint, photos.filter((p) => p.gem.category === c.category)),
    ),
    stampFrom('first-find', 'First Find', 'first-find', 'Be first to log an uncharted spot', photos.filter(isFirstFindPhoto)),
    stampFrom('golden-hr', 'Golden Hour', 'golden-hr', 'Snap in golden light', photos.filter(isGoldenHourPhoto)),
    stampFrom('no-traps', 'Tourist Trap +5', 'no-traps', 'Snap a crowded landmark (cheeky!)', photos.filter(isTouristTrapPhoto)),
  ];
}

/* ------------------------------------------------------------------ */
/* Leaderboards                                                        */
/* ------------------------------------------------------------------ */

export type BoardCity = CityName | 'all';

export interface WeeklyRow {
  scout: Scout;
  weeklyXp: number;
}

export function computeWeeklyExplorers(
  scouts: readonly Scout[],
  city: BoardCity,
  now: Date = new Date(),
): WeeklyRow[] {
  return scouts
    .filter((s) => city === 'all' || s.city === city)
    .map((scout) => ({ scout, weeklyXp: effectiveWeeklyXp(scout, now) }))
    .sort(
      (a, b) =>
        b.weeklyXp - a.weeklyXp ||
        b.scout.xp_total - a.scout.xp_total ||
        a.scout.handle.localeCompare(b.scout.handle),
    );
}

/** Royalty values paid by the DB: 30 XP per completion, 25 XP per trail upvote. */
export const TRAILBLAZER_COMPLETION_POINTS = 30;
export const TRAILBLAZER_UPVOTE_POINTS = 25;

export interface TrailblazerRow {
  key: string;
  scoutId: string | null;
  handle: string;
  avatarEmoji: string;
  trails: number;
  completions: number;
  upvotes: number;
  score: number;
}

export function computeTrailblazers(
  trails: readonly Trail[],
  scouts: readonly Scout[],
  city: BoardCity,
): TrailblazerRow[] {
  const byId = new Map(scouts.map((s) => [s.id, s] as const));
  const byHandle = new Map(scouts.map((s) => [s.handle.toLowerCase(), s] as const));
  const rows = new Map<string, TrailblazerRow>();

  for (const t of trails) {
    if (city !== 'all' && t.city !== city) continue;
    const scout =
      (t.creator_scout_id ? byId.get(t.creator_scout_id) : undefined) ??
      byHandle.get(t.creator_handle.toLowerCase());
    const key = scout?.id ?? t.creator_scout_id ?? `handle:${t.creator_handle.toLowerCase()}`;
    const row = rows.get(key) ?? {
      key,
      scoutId: scout?.id ?? t.creator_scout_id,
      handle: scout?.handle ?? t.creator_handle,
      avatarEmoji: scout?.avatar_emoji ?? '🧭',
      trails: 0,
      completions: 0,
      upvotes: 0,
      score: 0,
    };
    row.trails += 1;
    row.completions += Math.max(0, t.completions_count);
    row.upvotes += Math.max(0, t.detour_votes);
    row.score =
      row.completions * TRAILBLAZER_COMPLETION_POINTS + row.upvotes * TRAILBLAZER_UPVOTE_POINTS;
    rows.set(key, row);
  }

  return [...rows.values()].sort(
    (a, b) =>
      b.score - a.score ||
      b.completions - a.completions ||
      b.trails - a.trails ||
      a.handle.localeCompare(b.handle),
  );
}

export const DEEPEST_CUT_MIN_PHOTOS = 2;

export interface DeepestCutRow {
  key: string;
  scoutId: string | null;
  handle: string;
  avatarEmoji: string;
  photos: number;
  avgOffPath: number;
  qualified: boolean;
}

export function computeDeepestCut(
  photos: readonly PassportPhoto[],
  scouts: readonly Scout[],
  city: BoardCity,
  minPhotos: number = DEEPEST_CUT_MIN_PHOTOS,
): DeepestCutRow[] {
  const byId = new Map(scouts.map((s) => [s.id, s] as const));
  const byHandle = new Map(scouts.map((s) => [s.handle.toLowerCase(), s] as const));
  const acc = new Map<string, { scout?: Scout; scoutId: string | null; handle: string; n: number; sum: number }>();

  for (const p of photos) {
    if (city !== 'all' && p.gem.city !== city) continue;
    const scout = (p.scoutId ? byId.get(p.scoutId) : undefined) ?? byHandle.get(p.scoutHandle.toLowerCase());
    const key = scout?.id ?? p.scoutId ?? `handle:${p.scoutHandle.toLowerCase()}`;
    const cur = acc.get(key) ?? { scout, scoutId: scout?.id ?? p.scoutId, handle: scout?.handle ?? p.scoutHandle, n: 0, sum: 0 };
    cur.n += 1;
    cur.sum += offPathScore(p);
    acc.set(key, cur);
  }

  return [...acc.entries()]
    .map(([key, v]) => ({
      key,
      scoutId: v.scoutId,
      handle: v.handle,
      avatarEmoji: v.scout?.avatar_emoji ?? '🧭',
      photos: v.n,
      avgOffPath: Math.round((v.sum / v.n) * 100) / 100,
      qualified: v.n >= minPhotos,
    }))
    .sort(
      (a, b) =>
        Number(b.qualified) - Number(a.qualified) ||
        b.avgOffPath - a.avgOffPath ||
        b.photos - a.photos ||
        a.handle.localeCompare(b.handle),
    );
}

export interface DistrictRow {
  district: string;
  photos: number;
  gems: number;
  topScout: { key: string; scoutId: string | null; handle: string; avatarEmoji: string; xp: number; photos: number } | null;
  topGem: Gem | null;
}

const RARITY_RANK: Record<Gem['rarity_tier'], number> = {
  uncharted: 4,
  hidden_gem: 3,
  local_pick: 2,
  tourist_trap: 1,
};

/** Top scout per district (by XP earned from photos there) for one city. */
export function computeNeighborhoodScouts(
  districts: readonly string[],
  photos: readonly PassportPhoto[],
  scouts: readonly Scout[],
  city: CityName,
): DistrictRow[] {
  const byId = new Map(scouts.map((s) => [s.id, s] as const));
  const byHandle = new Map(scouts.map((s) => [s.handle.toLowerCase(), s] as const));
  const cityPhotos = photos.filter((p) => p.gem.city === city);

  return districts.map((district) => {
    const inDistrict = cityPhotos.filter((p) => p.gem.district === district);
    const scores = new Map<string, { scoutId: string | null; handle: string; avatarEmoji: string; xp: number; photos: number }>();
    const gemMap = new Map<string, Gem>();
    for (const p of inDistrict) {
      gemMap.set(p.gem.id, p.gem);
      const scout = (p.scoutId ? byId.get(p.scoutId) : undefined) ?? byHandle.get(p.scoutHandle.toLowerCase());
      const key = scout?.id ?? p.scoutId ?? `handle:${p.scoutHandle.toLowerCase()}`;
      const cur = scores.get(key) ?? {
        scoutId: scout?.id ?? p.scoutId,
        handle: scout?.handle ?? p.scoutHandle,
        avatarEmoji: scout?.avatar_emoji ?? '🧭',
        xp: 0,
        photos: 0,
      };
      cur.xp += Math.max(0, p.xp);
      cur.photos += 1;
      scores.set(key, cur);
    }
    const top = [...scores.entries()].sort(
      (a, b) => b[1].xp - a[1].xp || b[1].photos - a[1].photos || a[1].handle.localeCompare(b[1].handle),
    )[0];
    let topGem: Gem | null = null;
    for (const g of gemMap.values()) {
      if (
        !topGem ||
        RARITY_RANK[g.rarity_tier] > RARITY_RANK[topGem.rarity_tier] ||
        (RARITY_RANK[g.rarity_tier] === RARITY_RANK[topGem.rarity_tier] && g.total_xp > topGem.total_xp)
      ) {
        topGem = g;
      }
    }
    return {
      district,
      photos: inDistrict.length,
      gems: gemMap.size,
      topScout: top ? { key: top[0], ...top[1] } : null,
      topGem,
    };
  });
}
