import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { CITIES } from '../lib/cities';
import type {
  CityBlitz,
  CrossedPathsEvent,
  Gem,
  Scout,
  Trail,
  TrailRun,
  TrailStop,
} from '../types/nook';

type PostgresChangeFilter = {
  event: string;
  schema: string;
  table: string;
};

type ChannelListener = {
  type: 'postgres_changes' | 'presence' | 'broadcast';
  filter: PostgresChangeFilter | { event: string };
  callback: (payload: Record<string, unknown>) => void;
};

interface MockChannel {
  name: string;
  options?: unknown;
  listeners: ChannelListener[];
  subscribeCallback?: (status: REALTIME_SUBSCRIBE_STATES) => void | Promise<void>;
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  track: ReturnType<typeof vi.fn>;
  send: ReturnType<typeof vi.fn>;
  presenceState: ReturnType<typeof vi.fn>;
  emitPostgresChange: (table: string, eventType: 'INSERT' | 'UPDATE' | 'DELETE', record: unknown, oldRecord?: unknown) => void;
  emitSubscribeStatus: (status: REALTIME_SUBSCRIBE_STATES) => Promise<void>;
}

function createMockChannel(name: string, options?: unknown): MockChannel {
  const listeners: ChannelListener[] = [];
  const channel: MockChannel = {
    name,
    options,
    listeners,
    on: vi.fn((type: ChannelListener['type'], filter: ChannelListener['filter'], callback: ChannelListener['callback']) => {
      listeners.push({ type, filter, callback });
      return channel;
    }),
    subscribe: vi.fn((cb?: (status: REALTIME_SUBSCRIBE_STATES) => void | Promise<void>) => {
      channel.subscribeCallback = cb;
      return channel;
    }),
    track: vi.fn().mockResolvedValue('ok'),
    send: vi.fn().mockResolvedValue('ok'),
    presenceState: vi.fn().mockReturnValue({}),
    emitPostgresChange(table, eventType, record, oldRecord = {}) {
      for (const listener of listeners) {
        if (listener.type === 'postgres_changes') {
          const f = listener.filter as PostgresChangeFilter;
          if (f.table === table && (f.event === '*' || f.event === eventType)) {
            listener.callback({
              eventType,
              new: record,
              old: oldRecord,
              commit_timestamp: '2026-12-10T18:00:00.000Z',
            });
          }
        }
      }
    },
    async emitSubscribeStatus(status) {
      if (channel.subscribeCallback) {
        await channel.subscribeCallback(status);
      }
    },
  };
  return channel;
}

interface MockTableConfig {
  selectRows?: unknown[];
  maybeSingleRow?: unknown;
  insertSingleRow?: unknown;
  insertRows?: unknown[];
  insertError?: { message: string } | null;
  updateError?: { message: string } | null;
}

function createMockSupabase(tableConfigs: Record<string, MockTableConfig> = {}) {
  const channels: MockChannel[] = [];
  const insertPayloads: Record<string, unknown[]> = {};
  const upsertPayloads: Record<string, unknown[]> = {};
  const updatePayloads: Record<string, unknown[]> = {};

  const uploadMock = vi.fn().mockResolvedValue({ data: { path: 'lisbon/photo.jpg' }, error: null });
  const getPublicUrlMock = vi.fn((path: string) => ({
    data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/nook-snaps/${path}` },
  }));

  const createQueryBuilder = (table: string) => {
    const cfg = tableConfigs[table] ?? {};
    let mode: 'select' | 'insert' | 'update' | 'upsert' = 'select';
    let lastSingle = false;
    let lastMaybeSingle = false;

    const getResult = () => {
      if (mode === 'insert') {
        if (cfg.insertError) {
          return { data: null, error: cfg.insertError };
        }
        if (lastSingle) {
          return { data: cfg.insertSingleRow ?? null, error: null };
        }
        return { data: cfg.insertRows ?? [], error: null };
      }
      if (mode === 'update') {
        return { data: null, error: cfg.updateError ?? null };
      }
      if (mode === 'upsert') {
        return { data: null, error: null };
      }
      if (lastMaybeSingle) {
        return { data: cfg.maybeSingleRow ?? null, error: null };
      }
      if (lastSingle) {
        return { data: (cfg.selectRows ?? [])[0] ?? null, error: null };
      }
      return { data: cfg.selectRows ?? [], error: null };
    };

    const builder: Record<string, unknown> = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      order: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      maybeSingle: vi.fn(() => {
        lastMaybeSingle = true;
        return Promise.resolve(getResult());
      }),
      single: vi.fn(() => {
        lastSingle = true;
        return Promise.resolve(getResult());
      }),
      insert: vi.fn((payload: unknown) => {
        mode = 'insert';
        insertPayloads[table] = [...(insertPayloads[table] ?? []), payload];
        return builder;
      }),
      update: vi.fn((payload: unknown) => {
        mode = 'update';
        updatePayloads[table] = [...(updatePayloads[table] ?? []), payload];
        return builder;
      }),
      upsert: vi.fn((payload: unknown) => {
        mode = 'upsert';
        upsertPayloads[table] = [...(upsertPayloads[table] ?? []), payload];
        return builder;
      }),
      then: (onFulfilled: (val: unknown) => unknown, onRejected?: (err: unknown) => unknown) =>
        Promise.resolve(getResult()).then(onFulfilled, onRejected),
    };

    return builder;
  };

  const client = {
    from: vi.fn((table: string) => createQueryBuilder(table)),
    channel: vi.fn((name: string, options?: unknown) => {
      const ch = createMockChannel(name, options);
      channels.push(ch);
      return ch;
    }),
    removeChannel: vi.fn().mockResolvedValue('ok'),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    functions: {
      invoke: vi.fn().mockResolvedValue({
        data: {
          verified: true,
          rarityTier: 'uncharted',
          basePoints: 50,
          multiplier: 3.0,
          blitzMultiplier: 2.0,
          bonusPoints: 65,
          totalXp: 365,
          vibeTags: ['Zero tourists in frame', 'First Discovery'],
        },
        error: null,
      }),
    },
    storage: {
      from: vi.fn(() => ({
        upload: uploadMock,
        getPublicUrl: getPublicUrlMock,
      })),
    },
  };

  return {
    client,
    channels,
    insertPayloads,
    upsertPayloads,
    updatePayloads,
    uploadMock,
    getPublicUrlMock,
    getLatestChannel(name: string): MockChannel | undefined {
      // The DB channel topic carries a per-subscription suffix (nook-realtime-db:<scout>:<nonce>).
      return [...channels]
        .reverse()
        .find((c) => c.name === name || (name === 'nook-realtime-db' && c.name.startsWith(`${name}:`)));
    },
  };
}

async function setupHook(supabaseMock: {
  isSupabaseConfigured: boolean;
  supabase: ReturnType<typeof createMockSupabase>['client'] | null;
}) {
  vi.doMock('../lib/supabase', () => supabaseMock);
  const { renderHook, act, waitFor } = await import('@testing-library/react');
  const { useNookGame } = await import('./useNookGame');
  const demoSeed = await import('../lib/demoSeed');
  return { renderHook, act, waitFor, useNookGame, demoSeed };
}

describe('useNookGame', () => {
  beforeEach(() => {
    vi.resetModules();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  describe('unconfigured mode fallback', () => {
    it('loads demo seed data and sets connectionStatus to unconfigured', async () => {
      const { renderHook, waitFor, useNookGame, demoSeed } = await setupHook({
        isSupabaseConfigured: false,
        supabase: null,
      });

      const { result } = renderHook(() => useNookGame());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.connectionStatus).toBe('unconfigured');
      expect(result.current.city).toBe('New York');
      expect(result.current.scouts).toEqual(demoSeed.DEMO_SCOUTS);
      expect(result.current.allGems).toEqual(demoSeed.DEMO_GEMS);
      expect(result.current.gems).toEqual(demoSeed.DEMO_GEMS.filter((g) => g.city === 'New York'));
      expect(result.current.trails).toEqual(demoSeed.DEMO_TRAILS.filter((t) => t.city === 'New York'));
      expect(result.current.activeBlitz?.id).toBe(demoSeed.DEMO_BLITZES[0].id);
      expect(result.current.recentCrossedPaths).toEqual(
        demoSeed.DEMO_CROSSED_PATHS.filter((e) => e.city === 'New York'),
      );
      expect(result.current.scout.id).toMatch(/^local-/);
    });

    it('movePlayerTo clears surrounding Fog of War cells and appends breadcrumbs', async () => {
      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: false,
        supabase: null,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      const initialFogCount = result.current.clearedFogCells.length;
      const initialBreadcrumbsCount = result.current.myBreadcrumbs.length;
      expect(initialFogCount).toBeGreaterThan(0);
      expect(initialBreadcrumbsCount).toBe(1);

      // Move to north-east corner of Lisbon bounds so new fog cells are revealed
      const destination = {
        lat: CITIES.Lisbon.bounds.maxLat - 0.0005,
        lng: CITIES.Lisbon.bounds.maxLng - 0.0005,
      };

      act(() => {
        result.current.movePlayerTo(destination);
      });

      expect(result.current.playerCoords).toEqual(destination);
      expect(result.current.myBreadcrumbs).toHaveLength(2);
      expect(result.current.myBreadcrumbs[1]).toEqual(destination);
      expect(result.current.clearedFogCells.length).toBeGreaterThan(initialFogCount);
      expect(result.current.fogClearedPct).toBeGreaterThan(0);
    });

    it('submitSnap adds a new gem locally and increments scout XP', async () => {
      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: false,
        supabase: null,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      const initialXpTotal = result.current.scout.xp_total;
      const initialXpWeekly = result.current.scout.xp_weekly;
      const initialGemCount = result.current.gems.length;

      let outcome: Awaited<ReturnType<typeof result.current.submitSnap>> = null;
      await act(async () => {
        outcome = await result.current.submitSnap({
          title: 'Sunlit Tile Alley',
          caption: 'Quiet blue staircase tucked behind Graça',
          category: 'espresso',
          district: 'Graça',
          mode: 'discovery',
          coords: { lat: 38.7165, lng: -9.1265 },
          brightness: 0.7,
          saturation: 0.72,
          edgeDetail: 0.68,
        });
      });

      expect(outcome).not.toBeNull();
      expect(outcome!.analysis.verified).toBe(true);
      expect(outcome!.gem.title).toBe('Sunlit Tile Alley');
      expect(result.current.gems).toHaveLength(initialGemCount + 1);
      expect(result.current.gems[0].title).toBe('Sunlit Tile Alley');
      expect(result.current.scout.xp_total).toBe(initialXpTotal + outcome!.analysis.totalXp);
      expect(result.current.scout.xp_weekly).toBe(initialXpWeekly + outcome!.analysis.totalXp);
    });

    it('voteWorthDetour increments detour_votes for both gems and trails', async () => {
      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: false,
        supabase: null,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      const targetGem = result.current.gems[0];
      const targetTrail = result.current.trails[0];
      const initialGemVotes = targetGem.detour_votes;
      const initialTrailVotes = targetTrail.detour_votes;

      await act(async () => {
        await result.current.voteWorthDetour({ gemId: targetGem.id, trailId: targetTrail.id });
      });

      const updatedGem = result.current.gems.find((g) => g.id === targetGem.id);
      const updatedTrail = result.current.trails.find((t) => t.id === targetTrail.id);
      expect(updatedGem?.detour_votes).toBe(initialGemVotes + 1);
      expect(updatedTrail?.detour_votes).toBe(initialTrailVotes + 1);
    });

    it('startOrAdvanceTrail progresses steps and awards completion bonus on finish', async () => {
      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: false,
        supabase: null,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      const trail = result.current.trails[0]; // Lisbon trail with 3 stops, completion_bonus 180
      const stopCount = trail.stops?.length ?? 3;
      const initialXp = result.current.scout.xp_total;
      const initialCompletions = trail.completions_count;

      // Advance from step 1 -> step 2 (not yet completed)
      let step1Res: { completedBonus: number } = { completedBonus: -1 };
      await act(async () => {
        step1Res = await result.current.startOrAdvanceTrail(trail.id);
      });

      expect(step1Res.completedBonus).toBe(0);
      expect(result.current.trailRuns[trail.id]?.unlocked_step).toBe(2);
      expect(result.current.trailRuns[trail.id]?.completed).toBe(false);
      // Clearing stop 1 pays that stop's xp_reward (once)
      const sortedStops = [...(trail.stops ?? [])].sort((a, b) => a.stop_order - b.stop_order);
      const stop1Xp = sortedStops[0]?.xp_reward ?? 0;
      const remainingStopXp = sortedStops.slice(1).reduce((sum, s) => sum + s.xp_reward, 0);
      expect(result.current.scout.xp_total).toBe(initialXp + stop1Xp);

      // Advance past final stop (stepToUnlock = stopCount + 1)
      let finishRes: { completedBonus: number } = { completedBonus: 0 };
      await act(async () => {
        finishRes = await result.current.startOrAdvanceTrail(trail.id, stopCount + 1);
      });

      expect(finishRes.completedBonus).toBe(trail.completion_bonus);
      expect(result.current.trailRuns[trail.id]?.completed).toBe(true);
      const expectedXp = initialXp + stop1Xp + remainingStopXp + trail.completion_bonus;
      expect(result.current.scout.xp_total).toBe(expectedXp);
      expect(result.current.scout.xp_weekly).toBe(expectedXp);
      const updatedTrail = result.current.trails.find((t) => t.id === trail.id);
      expect(updatedTrail?.completions_count).toBe(initialCompletions + 1);
    });

    it('rejects unverified dark snaps and supports switching cities', async () => {
      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: false,
        supabase: null,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      let outcome: Awaited<ReturnType<typeof result.current.submitSnap>> = null;
      await act(async () => {
        outcome = await result.current.submitSnap({
          title: 'Too Dark',
          caption: 'Pitch black lens',
          category: 'alley',
          district: 'Alfama',
          mode: 'discovery',
          coords: CITIES.Lisbon.center,
          brightness: 0.01,
          edgeDetail: 0.01,
        });
      });

      expect(outcome).toBeNull();
      expect(result.current.error).toMatch(/too dark or blank/i);

      act(() => {
        result.current.setCity('Kyoto');
      });

      expect(result.current.city).toBe('Kyoto');
      expect(result.current.playerCoords).toEqual(CITIES.Kyoto.center);
      expect(result.current.gems.every((g) => g.city === 'Kyoto')).toBe(true);
      expect(result.current.trails.every((t) => t.city === 'Kyoto')).toBe(true);
      expect(result.current.activeBlitz?.city).toBe('Kyoto');
    });
  });

  describe('configured Supabase mode', () => {
    const dbScout: Scout = {
      id: 'scout-db-1',
      client_token: 'test-token-1234',
      handle: '@nook_tester',
      avatar_emoji: '🦊',
      accent_color: '#FF5A36',
      city: 'Lisbon',
      ghost_mode: false,
      status_flare: '☕ Espresso hunt',
      flare_expires_at: '2026-12-10T20:00:00.000Z',
      xp_total: 500,
      xp_weekly: 250,
      detour_royalties: 40,
      crossed_paths_count: 2,
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-10T10:00:00.000Z',
    };

    const dbGem: Gem = {
      id: 'gem-db-1',
      scout_id: dbScout.id,
      scout_handle: dbScout.handle,
      title: 'Hidden Tile Steps',
      caption: 'Quiet ceramic steps in Alfama',
      city: 'Lisbon',
      district: 'Alfama',
      category: 'alley',
      lat: 38.712,
      lng: -9.131,
      photo_url: null,
      rarity_tier: 'uncharted',
      status: 'active',
      base_points: 50,
      multiplier: 3,
      vibe_tags: ['First Discovery'],
      bonus_points: 40,
      total_xp: 190,
      snap_count: 1,
      detour_votes: 5,
      is_first_discovery: true,
      created_at: '2026-12-10T12:00:00.000Z',
    };

    const dbTrail: Trail = {
      id: 'trail-db-1',
      creator_scout_id: dbScout.id,
      creator_handle: dbScout.handle,
      title: 'Alfama Morning Walk',
      description: 'Backstreet espresso & murals',
      city: 'Lisbon',
      district: 'Alfama',
      difficulty: 'quick',
      completion_bonus: 160,
      completions_count: 3,
      detour_votes: 7,
      created_at: '2026-12-09T09:00:00.000Z',
    };

    const dbStop: TrailStop = {
      id: 'stop-db-1',
      trail_id: dbTrail.id,
      gem_id: dbGem.id,
      stop_order: 1,
      clue_title: 'Blue Tile Corner',
      clue_hint: 'Turn left past the bakery',
      crop_focus_x: 50,
      crop_focus_y: 50,
      lat: 38.712,
      lng: -9.131,
      photo_url: null,
      xp_reward: 80,
    };

    const dbBlitz: CityBlitz = {
      id: 'blitz-db-1',
      city: 'Lisbon',
      title: 'Espresso Hour Blitz',
      subtitle: '2x XP on espresso spots',
      bonus_multiplier: 2,
      target_category: 'espresso',
      starts_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      ends_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      active: true,
    };

    const dbCrossedPath: CrossedPathsEvent = {
      id: 'cp-db-1',
      city: 'Lisbon',
      scout_a_id: dbScout.id,
      scout_a_handle: dbScout.handle,
      scout_b_id: 'scout-other',
      scout_b_handle: '@other',
      gem_id: dbGem.id,
      bonus_xp: 50,
      emoji_wave: '🙌',
      created_at: '2026-12-10T11:00:00.000Z',
    };

    const dbTrailRun: TrailRun = {
      id: 'run-db-1',
      trail_id: dbTrail.id,
      scout_id: dbScout.id,
      unlocked_step: 1,
      completed: false,
      completed_at: null,
      updated_at: '2026-12-10T11:30:00.000Z',
    };

    function createConfiguredTables(): Record<string, MockTableConfig> {
      return {
        scouts: { maybeSingleRow: dbScout, selectRows: [dbScout] },
        gems: {
          selectRows: [dbGem],
          insertSingleRow: {
            ...dbGem,
            id: 'gem-db-new',
            title: 'Uploaded Nook Gem',
            category: 'espresso',
            total_xp: 365,
          },
        },
        trails: { selectRows: [dbTrail] },
        trail_stops: { selectRows: [dbStop] },
        city_blitzes: { selectRows: [dbBlitz] },
        crossed_paths_events: { selectRows: [dbCrossedPath] },
        fog_cells: { selectRows: [{ city: 'Lisbon', cell_key: '0:0' }] },
        trail_runs: { selectRows: [dbTrailRun] },
        gem_snaps: { insertRows: [] },
      };
    }

    it('fetches initial scout, gems, trails, blitzes, and crossed paths from Supabase', async () => {
      window.localStorage.setItem('nook_client_token_v1', dbScout.client_token);
      const mock = createMockSupabase(createConfiguredTables());

      const { renderHook, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: true,
        supabase: mock.client,
      });

      const { result } = renderHook(() => useNookGame());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(mock.client.from).toHaveBeenCalledWith('scouts');
      expect(mock.client.from).toHaveBeenCalledWith('gems');
      expect(mock.client.from).toHaveBeenCalledWith('trails');
      expect(mock.client.from).toHaveBeenCalledWith('trail_stops');
      expect(mock.client.from).toHaveBeenCalledWith('city_blitzes');
      expect(mock.client.from).toHaveBeenCalledWith('crossed_paths_events');
      expect(mock.client.from).toHaveBeenCalledWith('fog_cells');
      expect(mock.client.from).toHaveBeenCalledWith('trail_runs');

      expect(result.current.scout).toEqual(dbScout);
      expect(result.current.gems).toEqual([dbGem]);
      expect(result.current.trails).toEqual([{ ...dbTrail, stops: [dbStop] }]);
      expect(result.current.activeBlitz).toEqual(dbBlitz);
      expect(result.current.recentCrossedPaths).toEqual([dbCrossedPath]);
      expect(result.current.clearedFogCells).toContain('0:0');
      expect(result.current.trailRuns[dbTrail.id]).toEqual(dbTrailRun);
    });

    it('subscribes to nook-realtime-db and city presence channel and sets connectionStatus to connected on SUBSCRIBED', async () => {
      window.localStorage.setItem('nook_client_token_v1', dbScout.client_token);
      const mock = createMockSupabase(createConfiguredTables());

      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: true,
        supabase: mock.client,
      });

      const { result } = renderHook(() => useNookGame());

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.connectionStatus).toBe('connecting');

      const dbChannel = mock.getLatestChannel('nook-realtime-db');
      const presenceChannel = mock.getLatestChannel('nook:city:lisbon');

      expect(dbChannel).toBeDefined();
      expect(presenceChannel).toBeDefined();
      expect(presenceChannel?.options).toEqual({
        config: { presence: { key: dbScout.id } },
      });

      await act(async () => {
        await dbChannel!.emitSubscribeStatus(REALTIME_SUBSCRIBE_STATES.SUBSCRIBED);
        await presenceChannel!.emitSubscribeStatus(REALTIME_SUBSCRIBE_STATES.SUBSCRIBED);
      });

      expect(result.current.connectionStatus).toBe('connected');
      expect(presenceChannel!.track).toHaveBeenCalledWith(
        expect.objectContaining({
          scoutId: dbScout.id,
          handle: dbScout.handle,
          city: 'Lisbon',
        }),
      );

      await act(async () => {
        await dbChannel!.emitSubscribeStatus(REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR);
      });
      expect(result.current.connectionStatus).toBe('disconnected');
    });

    it('creates a new scout record when none exists for the client token', async () => {
      const createdScout: Scout = {
        ...dbScout,
        id: 'scout-created-1',
        handle: '@scout_new',
      };
      const tables = createConfiguredTables();
      tables.scouts = {
        maybeSingleRow: null,
        insertSingleRow: createdScout,
        selectRows: [createdScout],
      };
      const mock = createMockSupabase(tables);

      const { renderHook, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: true,
        supabase: mock.client,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(mock.insertPayloads.scouts).toHaveLength(1);
      expect(result.current.scout).toEqual(createdScout);
    });

    it('handles incoming postgres_changes INSERT on gems and crossed_paths_events', async () => {
      window.localStorage.setItem('nook_client_token_v1', dbScout.client_token);
      const mock = createMockSupabase(createConfiguredTables());

      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: true,
        supabase: mock.client,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      const dbChannel = mock.getLatestChannel('nook-realtime-db')!;
      await act(async () => {
        await dbChannel.emitSubscribeStatus(REALTIME_SUBSCRIBE_STATES.SUBSCRIBED);
      });

      const incomingGem: Gem = {
        ...dbGem,
        id: 'gem-realtime-2',
        title: 'Realtime Courtyard Mural',
        created_at: '2026-12-10T18:05:00.000Z',
      };

      const incomingCrossed: CrossedPathsEvent = {
        id: 'cp-realtime-2',
        city: 'Lisbon',
        scout_a_id: 'scout-friend',
        scout_a_handle: '@friend',
        scout_b_id: dbScout.id,
        scout_b_handle: dbScout.handle,
        gem_id: incomingGem.id,
        bonus_xp: 50,
        emoji_wave: '✨',
        created_at: '2026-12-10T18:06:00.000Z',
      };

      act(() => {
        dbChannel.emitPostgresChange('gems', 'INSERT', incomingGem);
        dbChannel.emitPostgresChange('crossed_paths_events', 'INSERT', incomingCrossed);
      });

      expect(result.current.gems.some((g) => g.id === 'gem-realtime-2')).toBe(true);
      expect(result.current.recentCrossedPaths[0]).toEqual(incomingCrossed);
      expect(result.current.crossedPathsToast).toEqual(incomingCrossed);
      expect(result.current.lastEventAt).toBe('2026-12-10T18:00:00.000Z');

      act(() => {
        result.current.dismissCrossedPathsToast();
      });
      expect(result.current.crossedPathsToast).toBeNull();
    });

    it('handles submitSnap by invoking analyze-snap, uploading to nook-snaps storage, inserting gem, and calling award_scout_xp RPC', async () => {
      window.localStorage.setItem('nook_client_token_v1', dbScout.client_token);
      const mock = createMockSupabase(createConfiguredTables());

      const { renderHook, act, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: true,
        supabase: mock.client,
      });

      const { result } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      const photoBlob = new Blob(['fake-jpeg-bytes'], { type: 'image/jpeg' });
      const initialXp = result.current.scout.xp_total;

      let outcome: Awaited<ReturnType<typeof result.current.submitSnap>> = null;
      await act(async () => {
        outcome = await result.current.submitSnap({
          title: 'Uploaded Nook Gem',
          caption: 'Tiny espresso bar behind stone arch',
          category: 'espresso',
          district: 'Alfama',
          mode: 'discovery',
          coords: { lat: 38.716, lng: -9.126 },
          photoBlob,
        });
      });

      expect(outcome).not.toBeNull();
      expect(mock.client.functions.invoke).toHaveBeenCalledWith(
        'analyze-snap',
        expect.objectContaining({
          body: expect.objectContaining({
            title: 'Uploaded Nook Gem',
            category: 'espresso',
            city: 'Lisbon',
            mode: 'discovery',
          }),
        }),
      );

      expect(mock.client.storage.from).toHaveBeenCalledWith('nook-snaps');
      expect(mock.uploadMock).toHaveBeenCalledWith(
        expect.stringMatching(/^lisbon\/scout-db-1-\d+\.jpg$/),
        photoBlob,
        expect.objectContaining({ contentType: 'image/jpeg', upsert: false }),
      );
      expect(mock.getPublicUrlMock).toHaveBeenCalled();

      expect(mock.insertPayloads.gems).toHaveLength(1);
      expect(mock.insertPayloads.gems[0]).toEqual(
        expect.objectContaining({
          scout_id: dbScout.id,
          title: 'Uploaded Nook Gem',
          photo_url: expect.stringContaining('https://example.supabase.co/storage/v1/object/public/nook-snaps/lisbon/'),
        }),
      );
      expect(mock.insertPayloads.gem_snaps).toHaveLength(1);

      expect(mock.client.rpc).toHaveBeenCalledWith('award_scout_xp', {
        p_scout_id: dbScout.id,
        p_xp: 365,
        p_is_royalty: false,
        p_is_crossed: false,
      });

      expect(result.current.scout.xp_total).toBe(initialXp + 365);
      expect(result.current.gems[0].id).toBe('gem-db-new');
    });

    it('cleans up realtime channels with removeChannel on unmount', async () => {
      window.localStorage.setItem('nook_client_token_v1', dbScout.client_token);
      const mock = createMockSupabase(createConfiguredTables());

      const { renderHook, waitFor, useNookGame } = await setupHook({
        isSupabaseConfigured: true,
        supabase: mock.client,
      });

      const { result, unmount } = renderHook(() => useNookGame());
      await waitFor(() => expect(result.current.loading).toBe(false));

      const activeDbChannel = mock.getLatestChannel('nook-realtime-db');
      const activePresenceChannel = mock.getLatestChannel('nook:city:lisbon');

      mock.client.removeChannel.mockClear();

      unmount();

      expect(mock.client.removeChannel).toHaveBeenCalledWith(activeDbChannel);
      expect(mock.client.removeChannel).toHaveBeenCalledWith(activePresenceChannel);
      expect(mock.client.removeChannel).toHaveBeenCalledTimes(2);
    });
  });
});
