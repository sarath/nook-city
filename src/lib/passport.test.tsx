import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UseNookGameResult } from '../hooks/useNookGame';
import { LeaderboardView } from '../components/nook/LeaderboardView';
import { PassportView } from '../components/nook/PassportView';
import type { Gem, GemSnap, Scout, Trail } from '../types/nook';

vi.mock('./supabase', () => ({
  isSupabaseConfigured: false,
  supabase: null,
  supabaseConfigInfo: { isConfigured: false, hasUrl: false, hasAnonKey: false, host: null, maskedHost: null },
}));
import {
  buildPhotoLog,
  computeDeepestCut,
  computeNeighborhoodScouts,
  computePassportStamps,
  computeTrailblazers,
  computeWeeklyExplorers,
  effectiveWeeklyXp,
  getNextWeeklyReset,
  getWeekStartIsoDate,
  getWeekStartUtc,
  isHandleTaken,
  isPhotoBy,
  normalizeHandle,
  offPathScore,
  PASSPORT_STAMP_TOTAL,
  validateHandle,
} from './passport';
import { mergeIncomingSnap } from './passportSync';

function gem(over: Partial<Gem> = {}): Gem {
  return {
    id: 'g1',
    scout_id: 's1',
    scout_handle: '@me',
    title: 'Spot',
    caption: '',
    city: 'Lisbon',
    district: 'Alfama',
    category: 'alley',
    lat: 0,
    lng: 0,
    photo_url: 'https://x/g.jpg',
    rarity_tier: 'hidden_gem',
    status: 'active',
    base_points: 50,
    multiplier: 2,
    vibe_tags: [],
    bonus_points: 0,
    total_xp: 140,
    snap_count: 1,
    detour_votes: 0,
    is_first_discovery: false,
    created_at: '2026-12-09T12:00:00Z',
    ...over,
  };
}

function snap(over: Partial<GemSnap> = {}): GemSnap {
  return {
    id: 'sn1',
    gem_id: 'g1',
    scout_id: 's1',
    scout_handle: '@me',
    mode: 'discovery',
    photo_url: 'https://x/s.jpg',
    caption: '',
    vibe_tags: [],
    xp_awarded: 100,
    created_at: '2026-12-09T12:00:00Z',
    ...over,
  };
}

function scout(over: Partial<Scout> = {}): Scout {
  return {
    id: 's1',
    client_token: 't',
    handle: '@me',
    avatar_emoji: '🧭',
    accent_color: '#000',
    city: 'Lisbon',
    ghost_mode: false,
    status_flare: null,
    flare_expires_at: null,
    xp_total: 500,
    xp_weekly: 300,
    detour_royalties: 0,
    crossed_paths_count: 0,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-09T00:00:00Z',
    ...over,
  };
}

function trail(over: Partial<Trail> = {}): Trail {
  return {
    id: 't1',
    creator_scout_id: 's1',
    creator_handle: '@me',
    title: 'Trail',
    description: '',
    city: 'Lisbon',
    district: 'Alfama',
    difficulty: 'wander',
    completion_bonus: 150,
    completions_count: 0,
    detour_votes: 0,
    created_at: '2026-12-09T00:00:00Z',
    ...over,
  };
}

describe('weekly reset', () => {
  it('finds Monday 00:00 UTC', () => {
    // 2026-12-10 is a Thursday
    expect(getWeekStartIsoDate(new Date('2026-12-10T15:00:00Z'))).toBe('2026-12-07');
    expect(getWeekStartIsoDate(new Date('2026-12-07T00:00:00Z'))).toBe('2026-12-07');
    // Sunday belongs to the previous Monday
    expect(getWeekStartIsoDate(new Date('2026-12-13T23:59:00Z'))).toBe('2026-12-07');
    expect(getWeekStartUtc(new Date('2026-12-14T00:00:01Z')).toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(getNextWeeklyReset(new Date('2026-12-10T15:00:00Z')).toISOString()).toBe('2026-12-14T00:00:00.000Z');
  });

  it('zeroes weekly XP from a previous week bucket', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    expect(effectiveWeeklyXp(scout({ xp_week_start: '2026-12-07' }), now)).toBe(300);
    expect(effectiveWeeklyXp(scout({ xp_week_start: '2026-11-30' }), now)).toBe(0);
    // Fallback without the column: stale updated_at means stale bucket
    expect(effectiveWeeklyXp(scout({ updated_at: '2026-12-05T00:00:00Z' }), now)).toBe(0);
    expect(effectiveWeeklyXp(scout({ updated_at: '2026-12-08T00:00:00Z' }), now)).toBe(300);
  });

  it('ranks weekly explorers by effective XP and filters by city', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const rows = computeWeeklyExplorers(
      [
        scout({ id: 'a', handle: '@a', xp_weekly: 900, xp_week_start: '2026-11-30' }),
        scout({ id: 'b', handle: '@b', xp_weekly: 200, xp_week_start: '2026-12-07' }),
        scout({ id: 'c', handle: '@c', xp_weekly: 500, xp_week_start: '2026-12-07', city: 'Kyoto' }),
      ],
      'all',
      now,
    );
    expect(rows.map((r) => [r.scout.id, r.weeklyXp])).toEqual([
      ['c', 500],
      ['b', 200],
      ['a', 0],
    ]);
    expect(computeWeeklyExplorers(rows.map((r) => r.scout), 'Kyoto', now).map((r) => r.scout.id)).toEqual(['c']);
  });
});

describe('handles', () => {
  it('normalizes and validates', () => {
    expect(normalizeHandle('  Mika Roam! ')).toBe('@mika_roam');
    expect(normalizeHandle('@@aya')).toBe('@aya');
    expect(validateHandle('@a')).toMatch(/at least 2/);
    expect(validateHandle('@ab')).toBeNull();
  });

  it('detects case-insensitive collisions except self', () => {
    const list = [scout({ id: 'x', handle: '@Aya' }), scout({ id: 'me', handle: '@me' })];
    expect(isHandleTaken('@aya', list, 'me')).toBe(true);
    expect(isHandleTaken('@me', list, 'me')).toBe(false);
  });
});

describe('photo log', () => {
  it('dedupes discovery gems that already have a discovery snap', () => {
    const gems = [gem({ id: 'g1' }), gem({ id: 'g2', scout_id: 's2', scout_handle: '@x' })];
    const snaps = [
      snap({ id: 'a', gem_id: 'g1' }),
      snap({ id: 'b', gem_id: 'g2', mode: 'angle_match', xp_awarded: 200 }),
      snap({ id: 'c', gem_id: 'missing' }),
    ];
    const photos = buildPhotoLog(snaps, gems);
    expect(photos.map((p) => p.id).sort()).toEqual(['a', 'b', 'gem-photo-g2']);
    const mine = photos.filter((p) => isPhotoBy(p, { id: 's1', handle: '@me' }));
    expect(mine.map((p) => p.id).sort()).toEqual(['a', 'b']);
    expect(mine.find((p) => p.id === 'a')?.photoUrl).toBe('https://x/s.jpg');
  });

  it('scores off-path by the rarity the photo earned', () => {
    const [first] = buildPhotoLog([], [gem({ is_first_discovery: true, multiplier: 3 })]);
    expect(offPathScore(first)).toBe(3);
    const [trap] = buildPhotoLog([], [gem({ rarity_tier: 'tourist_trap', base_points: 10, multiplier: 0.5 })]);
    expect(offPathScore(trap)).toBe(0.5);
    // Discovered as hidden gem, later graduated: keeps its discovery credit
    const [grad] = buildPhotoLog([], [gem({ status: 'found_out', rarity_tier: 'tourist_trap', multiplier: 0.5 })]);
    expect(offPathScore(grad)).toBe(2);
  });
});

describe('sticker book', () => {
  it('has 12 stamps that unlock from real photos', () => {
    const photos = buildPhotoLog(
      [
        snap({ id: 'a', gem_id: 'g1', vibe_tags: ['Golden hour'], created_at: '2026-12-09T03:00:00Z' }),
        snap({ id: 'b', gem_id: 'g2', vibe_tags: ['Tourist Trap'], mode: 'angle_match' }),
      ],
      [
        gem({ id: 'g1', category: 'espresso', is_first_discovery: true }),
        gem({ id: 'g2', category: 'mural', scout_id: 'other', scout_handle: '@o', city: 'Kyoto' }),
      ],
    ).filter((p) => isPhotoBy(p, { id: 's1', handle: '@me' }));

    const all = computePassportStamps(photos, 'all');
    expect(all).toHaveLength(PASSPORT_STAMP_TOTAL);
    expect(PASSPORT_STAMP_TOTAL).toBe(12);
    const unlocked = all.filter((s) => s.unlocked).map((s) => s.id).sort();
    expect(unlocked).toEqual(['espresso', 'first-find', 'golden-hr', 'mural', 'no-traps']);

    const lisbon = computePassportStamps(photos, 'Lisbon').filter((s) => s.unlocked).map((s) => s.id).sort();
    expect(lisbon).toEqual(['espresso', 'first-find', 'golden-hr']);
  });

  it('starts fully locked', () => {
    expect(computePassportStamps([], 'all').every((s) => !s.unlocked)).toBe(true);
  });
});

describe('boards', () => {
  it('scores trailblazers from authored trail completions + upvotes', () => {
    const rows = computeTrailblazers(
      [
        trail({ id: 't1', completions_count: 2, detour_votes: 1 }),
        trail({ id: 't2', completions_count: 1, detour_votes: 0 }),
        trail({ id: 't3', creator_scout_id: 's2', creator_handle: '@b', detour_votes: 5 }),
        trail({ id: 't4', creator_scout_id: 's2', creator_handle: '@b', city: 'Kyoto', completions_count: 9 }),
      ],
      [scout(), scout({ id: 's2', handle: '@b' })],
      'Lisbon',
    );
    expect(rows.map((r) => [r.handle, r.trails, r.completions, r.upvotes, r.score])).toEqual([
      ['@b', 1, 0, 5, 125],
      ['@me', 2, 3, 1, 115],
    ]);
  });

  it('requires a minimum photo count for Deepest Cut', () => {
    const photos = buildPhotoLog(
      [],
      [
        gem({ id: 'a1', is_first_discovery: true }),
        gem({ id: 'a2', multiplier: 2 }),
        gem({ id: 'b1', scout_id: 's2', scout_handle: '@b', is_first_discovery: true }),
      ],
    );
    const rows = computeDeepestCut(photos, [scout(), scout({ id: 's2', handle: '@b' })], 'all', 2);
    expect(rows[0]).toMatchObject({ handle: '@me', photos: 2, avgOffPath: 2.5, qualified: true });
    expect(rows[1]).toMatchObject({ handle: '@b', photos: 1, qualified: false });
  });

  it('crowns the top scout per district', () => {
    const photos = buildPhotoLog(
      [],
      [
        gem({ id: 'a', district: 'Alfama', total_xp: 100 }),
        gem({ id: 'b', district: 'Alfama', total_xp: 300, scout_id: 's2', scout_handle: '@b', rarity_tier: 'uncharted' }),
        gem({ id: 'c', district: 'Baixa', total_xp: 50 }),
        gem({ id: 'k', district: 'Gion', city: 'Kyoto' }),
      ],
    );
    const rows = computeNeighborhoodScouts(
      ['Alfama', 'Baixa', 'Graça'],
      photos,
      [scout(), scout({ id: 's2', handle: '@b' })],
      'Lisbon',
    );
    expect(rows.map((r) => [r.district, r.topScout?.handle ?? null, r.gems])).toEqual([
      ['Alfama', '@b', 2],
      ['Baixa', '@me', 1],
      ['Graça', null, 0],
    ]);
    expect(rows[0].topGem?.id).toBe('b');
  });
});

describe('mergeIncomingSnap', () => {
  it('replaces the optimistic local row and ignores duplicates', () => {
    const local = snap({ id: 'local-snap-1' });
    const real = snap({ id: 'real-1' });
    const merged = mergeIncomingSnap([local], real);
    expect(merged.map((s) => s.id)).toEqual(['real-1']);
    expect(mergeIncomingSnap(merged, real)).toBe(merged);
  });
});

/* ------------------------------------------------------------------ */
/* View smoke tests (fake game object, no Supabase)                    */
/* ------------------------------------------------------------------ */

describe('PassportView & LeaderboardView', () => {
  function fakeGame(over: Record<string, unknown> = {}): UseNookGameResult {
    const me = scout({ id: 'me', handle: '@me', xp_week_start: getWeekStartIsoDate() });
    const other = scout({ id: 's2', handle: '@b', avatar_emoji: '🦊', xp_weekly: 900, xp_week_start: getWeekStartIsoDate() });
    const myGem = gem({ id: 'g-me', scout_id: 'me', scout_handle: '@me', category: 'espresso', title: 'My Espresso', is_first_discovery: true });
    const otherGem = gem({ id: 'g-b', scout_id: 's2', scout_handle: '@b', category: 'mural', title: 'Their Mural' });
    return {
      scout: me,
      scouts: [other],
      city: 'Lisbon',
      allGems: [myGem, otherGem],
      gems: [myGem, otherGem],
      snaps: [snap({ id: 'sn-me', gem_id: 'g-me', scout_id: 'me', scout_handle: '@me', xp_awarded: 215 })],
      allTrailsAllCities: [trail({ creator_scout_id: 's2', creator_handle: '@b', completions_count: 2 })],
      trailRuns: {},
      fogClearedPct: 10,
      connectionStatus: 'unconfigured',
      lastEventAt: null,
      loading: false,
      updateScoutProfile: vi.fn(async () => ({ ok: true })),
      setSelectedGemId: vi.fn(),
      setActiveTab: vi.fn(),
      setCity: vi.fn(),
      refresh: vi.fn(async () => undefined),
      ...over,
    } as unknown as UseNookGameResult;
  }

  it('renders stamps and polaroids from my real snaps', () => {
    render(<PassportView game={fakeGame()} />);
    // espresso + first-find always; golden-hour depends on the runner's local clock
    expect(screen.getByText(new RegExp(`^[23]/${PASSPORT_STAMP_TOTAL}$`))).toBeInTheDocument();
    expect(screen.getByLabelText(/Espresso Scout: unlocked/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Mural Hunter: locked/)).toBeInTheDocument();
    // My Snaps shows my photo with the XP it earned; not the other scout's
    expect(screen.getByText('My Espresso')).toBeInTheDocument();
    expect(screen.getByText('+215 XP')).toBeInTheDocument();
    expect(screen.queryByText('Their Mural')).not.toBeInTheDocument();
  });

  it('shows weekly board with YOU highlighted and trailblazer scores', () => {
    render(<LeaderboardView game={fakeGame()} />);
    expect(screen.getByText("This Week's Explorers")).toBeInTheDocument();
    expect(screen.getByText('YOU')).toBeInTheDocument();
    expect(screen.getByText('900 XP')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trailblazers' }));
    expect(screen.getByText('60 PTS')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Districts' }));
    expect(screen.getByText('Neighborhood Scouts')).toBeInTheDocument();
  });

  it('surfaces a taken handle error on save', async () => {
    const game = fakeGame({
      updateScoutProfile: vi.fn(async () => ({ ok: false, error: '@b is already taken.' })),
    });
    render(<PassportView game={game} />);
    fireEvent.change(screen.getByLabelText('Scout handle'), { target: { value: 'b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('@b is already taken.');
  });
});
