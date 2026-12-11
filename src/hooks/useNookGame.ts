import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { AMBIENT_EXPLORER_BLIPS, CITIES } from '../lib/cities';
import { DEMO_BLITZES, DEMO_CROSSED_PATHS, DEMO_GEMS, DEMO_SCOUTS, DEMO_TRAILS } from '../lib/demoSeed';
import {
  computeTrailAdvance,
  parseAdvanceRpcResult,
  sortTrailStops,
  trailCompletionBonus,
  trailStopXpReward,
  validateTrailDraft,
} from '../lib/trails';
import { isHandleTaken, normalizeHandle, validateHandle } from '../lib/passport';
import {
  applyFoundOutPenalty,
  applySnapToGem,
  isMissingBackendObject,
  parseVoteRpcResult,
  type GemVoteResult,
} from '../lib/gems';
import { useGemEconomy } from './useGemEconomy';
import type { SnapMode as GemSnapMode } from '../types/nook';
import {
  claimHandle,
  fetchSnapsForPassport,
  loadOrCreateScout,
  mergeIncomingSnap,
  resetStaleWeeklyXp,
  storeScoutId,
} from '../lib/passportSync';
import {
  buildAnalyzeSnapRequest,
  computeBlitzMultiplier,
  parseAnalyzeSnapResponse,
  scoreSnapLocally,
} from '../lib/camera';
import {
  FOG_GRID_COLS,
  FOG_GRID_ROWS,
  getSurroundingFogCells,
  haversineMeters,
  isNearTouristTrap,
} from '../lib/nookUtils';
import {
  appendFootprint,
  buildRotatingBlitz,
  createSessionSalt,
  findCrossedPathsCandidates,
  flareExpiryIso,
  fogStorageKey,
  fuzzWithSessionJitter,
  initialFogCells,
  isAmbientExplorerId,
  isFlareActive,
  mergeFogCells,
  pickActiveBlitz,
  PRESENCE_FOOTPRINT_POINTS,
  pruneFootprints,
  resolveCityForCoords,
  sanitizeExplorer,
  shouldInitiateCrossedPaths,
  type Footprint,
  type FootprintTrail,
  type WaveSignal,
} from '../lib/radar';
import type {
  ActiveTab,
  CityBlitz,
  CityName,
  Coordinates,
  CreateTrailInput,
  CrossedPathsEvent,
  Gem,
  GemSnap,
  NookTheme,
  PresenceExplorer,
  RealtimeConnectionState,
  Scout,
  SnapAnalysisResult,
  SubmitSnapInput,
  Trail,
  TrailRun,
  TrailStop,
} from '../types/nook';

const CLIENT_TOKEN_KEY = 'nook_client_token_v1';
const THEME_STORAGE_KEY = 'nook_theme_v1';
const ONBOARDING_KEY = 'nook_onboarded_v1';

function getOrCreateClientToken(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_TOKEN_KEY);
    if (existing) return existing;
    const next = `scout-${crypto.randomUUID()}`;
    window.localStorage.setItem(CLIENT_TOKEN_KEY, next);
    return next;
  } catch {
    return `scout-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getInitialTheme(): NookTheme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'journal' || saved === 'afterhours' || saved === 'zine') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  const hour = new Date().getHours();
  return hour >= 20 || hour < 6 ? 'afterhours' : 'journal';
}

function createLocalDefaultScout(token: string, city: CityName = 'New York'): Scout {
  const shortTag = token.slice(-4).toUpperCase();
  const now = new Date().toISOString();
  return {
    id: `local-${token}`,
    client_token: token,
    handle: `@scout_${shortTag.toLowerCase()}`,
    avatar_emoji: '🧭',
    accent_color: '#FF5A36',
    city,
    ghost_mode: false,
    status_flare: '☕ Espresso hunt',
    flare_expires_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
    xp_total: 120,
    xp_weekly: 120,
    detour_royalties: 0,
    crossed_paths_count: 0,
    created_at: now,
    updated_at: now,
  };
}

export interface SnapSubmissionOutcome {
  gem: Gem;
  analysis: SnapAnalysisResult;
  newlyUnlockedTrailStep?: number;
  trailCompletedBonus?: number;
}

export interface UseNookGameResult {
  theme: NookTheme;
  setTheme: (theme: NookTheme) => void;
  city: CityName;
  setCity: (city: CityName) => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  scout: Scout;
  scouts: Scout[];
  updateScoutProfile: (updates: {
    handle?: string;
    avatarEmoji?: string;
    accentColor?: string;
    ghostMode?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  /** Every loaded gem snap (recent global + all of mine); live via Realtime. */
  snaps: GemSnap[];
  /** Trails across every city (leaderboards "All cities" filter). */
  allTrailsAllCities: Trail[];
  setStatusFlare: (flare: string | null) => Promise<void>;
  playerCoords: Coordinates;
  movePlayerTo: (coords: Coordinates) => void;
  gpsEnabled: boolean;
  toggleGps: () => void;
  clearedFogCells: string[];
  fogClearedPct: number;
  myBreadcrumbs: Coordinates[];
  /** My Fresh Footprints (raw, last ~30 min) with drop timestamps for fading. */
  myFootprints: Footprint[];
  /** Other explorers' fading footprint trails (live + recently departed). */
  footprintTrails: FootprintTrail[];
  /** True while my status flare is lit and not yet expired (20 min). */
  myFlareActive: boolean;
  /** Ticks every few seconds so time-based UI (flares, blitz, footprints) expires. */
  nowTick: number;
  /** Last emoji wave someone sent me over Realtime Broadcast. */
  incomingWave: WaveSignal | null;
  dismissIncomingWave: () => void;
  explorers: PresenceExplorer[];
  gems: Gem[];
  allGems: Gem[];
  trails: Trail[];
  trailRuns: Record<string, TrailRun>;
  activeBlitz: CityBlitz | null;
  recentCrossedPaths: CrossedPathsEvent[];
  crossedPathsToast: CrossedPathsEvent | null;
  dismissCrossedPathsToast: () => void;
  /** 1-tap emoji wave via Realtime Broadcast (no XP; XP comes from Crossed Paths). */
  sendEmojiWave: (
    target: { scoutId: string | null; handle: string },
    emoji: string,
  ) => Promise<boolean>;
  activeTrailId: string | null;
  setActiveTrailId: (id: string | null) => void;
  selectedGemId: string | null;
  setSelectedGemId: (id: string | null) => void;
  snapTargetGem: Gem | null;
  setSnapTargetGem: (gem: Gem | null) => void;
  submitSnap: (input: SubmitSnapInput) => Promise<SnapSubmissionOutcome | null>;
  voteWorthDetour: (opts: { gemId?: string; trailId?: string }) => Promise<void>;
  /** Gems & economy: one "Worth the detour" vote per scout per gem (server-enforced). */
  voteGemDetour: (gemId: string) => Promise<GemVoteResult>;
  votedGemIds: string[];
  /** gem_snaps in the rolling 7-day crowd window (drives crowd meter + recent snappers). */
  recentGemSnaps: GemSnap[];
  /** Mode the camera should open in for snapTargetGem ('angle_match' | 'remix'). */
  snapTargetMode: GemSnapMode;
  /** Preload the camera with a gem in Angle Match / Remix mode and switch tabs. */
  launchSnapForGem: (gem: Gem, mode: GemSnapMode) => void;
  /** Hot & Cold navigation target gem. */
  huntGemId: string | null;
  setHuntGemId: (gemId: string | null) => void;
  startOrAdvanceTrail: (
    trailId: string,
    stepToUnlock?: number,
  ) => Promise<{ completedBonus: number; stopXp?: number; unlockedStep?: number }>;
  createTrail: (input: CreateTrailInput) => Promise<Trail | null>;
  connectionStatus: RealtimeConnectionState;
  lastEventAt: string | null;
  loading: boolean;
  submitting: boolean;
  error: string | null;
  clearError: () => void;
  showOnboarding: boolean;
  dismissOnboarding: () => void;
  refresh: () => Promise<void>;
}

export function useNookGame(): UseNookGameResult {
  const clientTokenRef = useRef<string>(getOrCreateClientToken());

  const [theme, setThemeState] = useState<NookTheme>(getInitialTheme);
  const [city, setCityState] = useState<CityName>('New York');
  const [activeTab, setActiveTab] = useState<ActiveTab>('radar');
  const [scout, setScout] = useState<Scout>(() =>
    createLocalDefaultScout(clientTokenRef.current, 'New York'),
  );
  const [scouts, setScouts] = useState<Scout[]>(DEMO_SCOUTS);
  const [snaps, setSnaps] = useState<GemSnap[]>([]);
  const [allGems, setAllGems] = useState<Gem[]>(DEMO_GEMS);
  const [allTrails, setAllTrails] = useState<Trail[]>(DEMO_TRAILS);
  const [trailRuns, setTrailRuns] = useState<Record<string, TrailRun>>({});
  const [blitzes, setBlitzes] = useState<CityBlitz[]>(DEMO_BLITZES);
  const [crossedPaths, setCrossedPaths] = useState<CrossedPathsEvent[]>(DEMO_CROSSED_PATHS);
  const [crossedPathsToast, setCrossedPathsToast] = useState<CrossedPathsEvent | null>(null);

  const [playerCoords, setPlayerCoords] = useState<Coordinates>(CITIES['New York'].center);
  const [gpsEnabled, setGpsEnabled] = useState<boolean>(false);
  const [clearedFogByCity, setClearedFogByCity] = useState<Record<CityName, string[]>>(() => {
    const base = initialFogCells();
    // Fog is persisted per scout: in Supabase (fog_cells) and as a local cache
    // so demo/unconfigured mode also remembers what you've explored.
    try {
      const raw = window.localStorage.getItem(fogStorageKey(clientTokenRef.current));
      const parsed = raw ? (JSON.parse(raw) as Partial<Record<CityName, string[]>>) : null;
      if (parsed && typeof parsed === 'object') {
        const rows: Array<{ city: string; cell_key: string }> = [];
        for (const [c, cells] of Object.entries(parsed)) {
          if (Array.isArray(cells)) {
            for (const cell of cells) {
              if (typeof cell === 'string') rows.push({ city: c, cell_key: cell });
            }
          }
        }
        return mergeFogCells(base, rows);
      }
    } catch {
      // ignore storage errors
    }
    return base;
  });
  const [myFootprints, setMyFootprints] = useState<Footprint[]>(() => [
    { lat: playerCoords.lat, lng: playerCoords.lng, t: Date.now() },
  ]);
  const [livePresence, setLivePresence] = useState<PresenceExplorer[]>([]);
  const [departedTrails, setDepartedTrails] = useState<Record<string, FootprintTrail>>({});
  const [incomingWave, setIncomingWave] = useState<WaveSignal | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [presenceReady, setPresenceReady] = useState<boolean>(false);

  const [activeTrailId, setActiveTrailId] = useState<string | null>(null);
  const [selectedGemId, setSelectedGemId] = useState<string | null>(null);
  const [snapTargetGem, setSnapTargetGem] = useState<Gem | null>(null);
  const [snapTargetMode, setSnapTargetMode] = useState<GemSnapMode>('angle_match');
  const gemEconomy = useGemEconomy({ scoutId: scout.id, allGems, setAllGems, setScouts });
  const { ingestGemSnap, recordLocalSnap, weeklySnapCount, voteGem: voteGemDetour } = gemEconomy;
  const launchSnapForGem = useCallback((gem: Gem, mode: GemSnapMode) => {
    setSnapTargetMode(mode === 'discovery' ? 'angle_match' : mode);
    setSnapTargetGem(gem);
    setSelectedGemId(null);
    setActiveTab('camera');
  }, []);
  // Plain target changes (e.g. a trail stop) open in Angle Match; only
  // launchSnapForGem picks Remix.
  const setSnapTarget = useCallback((gem: Gem | null) => {
    setSnapTargetMode('angle_match');
    setSnapTargetGem(gem);
  }, []);

  const [connectionStatus, setConnectionStatus] = useState<RealtimeConnectionState>(
    isSupabaseConfigured && supabase ? 'connecting' : 'unconfigured',
  );
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(isSupabaseConfigured && supabase));
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(ONBOARDING_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const presenceChannelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  // Resolves once the previous presence channel has fully left (see presence effect).
  const presenceTeardownRef = useRef<Promise<unknown>>(Promise.resolve());
  const lastCrossedScoutRef = useRef<Record<string, number>>({});
  // Per-session privacy jitter for presence fuzzing (stable for this page load).
  const sessionSaltRef = useRef<string>(createSessionSalt());
  const isMountedRef = useRef(true);

  // Clock so flares, footprints and blitzes expire without user interaction.
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  // Cache explored fog locally (demo mode persistence + offline cache).
  const clearedFogByCityRef = useRef<Record<CityName, string[]>>(clearedFogByCity);
  useEffect(() => {
    clearedFogByCityRef.current = clearedFogByCity;
    try {
      window.localStorage.setItem(
        fogStorageKey(clientTokenRef.current),
        JSON.stringify(clearedFogByCity),
      );
    } catch {
      // ignore storage errors
    }
  }, [clearedFogByCity]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage failures
    }
  }, [theme]);

  const setTheme = useCallback((next: NookTheme) => {
    setThemeState(next);
  }, []);

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false);
    try {
      window.localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const dismissCrossedPathsToast = useCallback(() => setCrossedPathsToast(null), []);
  const dismissIncomingWave = useCallback(() => setIncomingWave(null), []);

  // Load initial state & ensure current scout exists in Supabase
  const refresh = useCallback(async (): Promise<void> => {
    if (!isSupabaseConfigured || !supabase) {
      setConnectionStatus('unconfigured');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const token = clientTokenRef.current;

      // Load (persisted id / client token) or create our anonymous scout; unique handle retry
      const currentScout = await loadOrCreateScout(
        supabase,
        token,
        createLocalDefaultScout(token, city),
      );
      // Roll stale weekly XP buckets over to this Monday (no-op if migration missing)
      await resetStaleWeeklyXp(supabase);

      if (currentScout && isMountedRef.current) {
        setScout(currentScout);
        const savedCity = (currentScout.city as CityName) || 'New York';
        const resolvedCity: CityName = savedCity in CITIES ? savedCity : 'New York';
        setCityState(resolvedCity);
        if (resolvedCity !== city) {
          // Saved city differs from the boot city: start the radar there.
          const origin = CITIES[resolvedCity].center;
          setPlayerCoords(origin);
          setMyFootprints([{ lat: origin.lat, lng: origin.lng, t: Date.now() }]);
        }
      }

      const [
        scoutsRes,
        gemsRes,
        trailsRes,
        stopsRes,
        blitzRes,
        crossedRes,
        fogRes,
        runsRes,
        snapsList,
      ] = await Promise.all([
        supabase.from('scouts').select('*').order('xp_total', { ascending: false }).limit(200),
        supabase.from('gems').select('*').order('created_at', { ascending: false }).limit(300),
        supabase.from('trails').select('*').order('created_at', { ascending: false }).limit(40),
        supabase.from('trail_stops').select('*').order('stop_order', { ascending: true }),
        supabase.from('city_blitzes').select('*').eq('active', true),
        supabase
          .from('crossed_paths_events')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(20),
        currentScout
          ? supabase.from('fog_cells').select('city, cell_key').eq('scout_id', currentScout.id)
          : Promise.resolve({ data: [] as Array<{ city: string; cell_key: string }> }),
        currentScout
          ? supabase.from('trail_runs').select('*').eq('scout_id', currentScout.id)
          : Promise.resolve({ data: [] as TrailRun[] }),
        fetchSnapsForPassport(supabase, currentScout?.id ?? null).catch(() => [] as GemSnap[]),
      ]);

      if (!isMountedRef.current) return;

      if (Array.isArray(scoutsRes.data) && scoutsRes.data.length > 0) {
        setScouts(scoutsRes.data as Scout[]);
      }
      setSnaps(snapsList);
      if (Array.isArray(gemsRes.data) && gemsRes.data.length > 0) {
        setAllGems(gemsRes.data as Gem[]);
      }
      if (Array.isArray(trailsRes.data) && trailsRes.data.length > 0) {
        const stopsByTrail = new Map<string, TrailStop[]>();
        for (const s of (stopsRes.data ?? []) as TrailStop[]) {
          const list = stopsByTrail.get(s.trail_id) ?? [];
          list.push(s);
          stopsByTrail.set(s.trail_id, list);
        }
        setAllTrails(
          (trailsRes.data as Trail[]).map((t) => ({
            ...t,
            stops: stopsByTrail.get(t.id) ?? [],
          })),
        );
      }
      if (Array.isArray(blitzRes.data)) {
        // Live mode: the DB is the source of truth (an empty list means no
        // blitz right now; ensure_city_blitz() rotates the next one in).
        setBlitzes(blitzRes.data as CityBlitz[]);
      }
      if (Array.isArray(crossedRes.data)) {
        setCrossedPaths(crossedRes.data as CrossedPathsEvent[]);
      }
      if (Array.isArray(fogRes.data) && fogRes.data.length > 0) {
        const fogRows = fogRes.data as Array<{ city: string; cell_key: string }>;
        setClearedFogByCity((prev) => mergeFogCells(prev, fogRows));
      }
      if (Array.isArray(runsRes.data)) {
        const mapped: Record<string, TrailRun> = {};
        for (const r of runsRes.data as TrailRun[]) {
          mapped[r.trail_id] = r;
        }
        setTrailRuns(mapped);
      }
    } catch (err) {
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to sync with Nook backend.');
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [city]);

  useEffect(() => {
    void refresh();
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Postgres Realtime subscriptions for gems, scouts, trails, crossed paths
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setConnectionStatus('unconfigured');
      return;
    }

    const client = supabase;
    let active = true;
    setConnectionStatus('connecting');

    // Unique topic per effect run: realtime-js returns an existing channel with the
    // same topic, and removeChannel() is async, so re-running this effect (scout id
    // local -> synced, StrictMode) with a fixed name would reuse the still-leaving
    // channel, whose subscribe() is then a silent no-op (no live updates at all).
    const dbChannel = client
      .channel(`nook-realtime-db:${scout.id}:${Math.random().toString(36).slice(2, 10)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'gems' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          setLastEventAt(payload.commit_timestamp || new Date().toISOString());
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as Gem;
            setAllGems((prev) => {
              const filtered = prev.filter((g) => g.id !== incoming.id);
              return [incoming, ...filtered].sort(
                (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
              );
            });
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<Gem>)?.id;
            if (oldId) {
              setAllGems((prev) => prev.filter((g) => g.id !== oldId));
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'scouts' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          setLastEventAt(payload.commit_timestamp || new Date().toISOString());
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as Scout;
            setScouts((prev) => {
              const filtered = prev.filter((s) => s.id !== incoming.id);
              return [incoming, ...filtered].sort((a, b) => b.xp_weekly - a.xp_weekly);
            });
            if (incoming.client_token === clientTokenRef.current) {
              setScout(incoming);
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'gem_snaps' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          setLastEventAt(payload.commit_timestamp || new Date().toISOString());
          const incomingSnap = payload.new as GemSnap;
          if (incomingSnap?.id) {
            setSnaps((prev) => mergeIncomingSnap(prev, incomingSnap));
            ingestGemSnap(incomingSnap);
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trails' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          setLastEventAt(payload.commit_timestamp || new Date().toISOString());
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as Trail;
            setAllTrails((prev) => {
              const existing = prev.find((t) => t.id === incoming.id);
              const merged = { ...incoming, stops: existing?.stops ?? [] };
              // UPDATEs (completions / votes) keep list position; new trails go on top
              if (existing) return prev.map((t) => (t.id === incoming.id ? merged : t));
              return [merged, ...prev];
            });
            if (payload.eventType === 'INSERT') {
              // Backfill stops in case trail_stops events raced ahead of / were dropped before the trail row
              window.setTimeout(() => {
                if (!active || !isMountedRef.current) return;
                void client
                  .from('trail_stops')
                  .select('*')
                  .eq('trail_id', incoming.id)
                  .order('stop_order', { ascending: true })
                  .then(({ data }) => {
                    if (!active || !isMountedRef.current || !Array.isArray(data) || data.length === 0) return;
                    setAllTrails((prev) =>
                      prev.map((t) =>
                        t.id === incoming.id && (t.stops?.length ?? 0) < data.length
                          ? { ...t, stops: data as TrailStop[] }
                          : t,
                      ),
                    );
                  });
              }, 600);
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'trail_stops' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          const stop = payload.new as TrailStop;
          setAllTrails((prev) =>
            prev.map((t) => {
              if (t.id !== stop.trail_id) return t;
              const existingStops = t.stops ?? [];
              if (existingStops.some((s) => s.id === stop.id)) return t;
              return {
                ...t,
                stops: [...existingStops, stop].sort((a, b) => a.stop_order - b.stop_order),
              };
            }),
          );
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'crossed_paths_events' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          const ev = payload.new as CrossedPathsEvent;
          setLastEventAt(payload.commit_timestamp || new Date().toISOString());
          setCrossedPaths((prev) => [ev, ...prev.filter((p) => p.id !== ev.id)].slice(0, 20));
          if (ev.scout_a_id === scout.id || ev.scout_b_id === scout.id) {
            const otherId = ev.scout_a_id === scout.id ? ev.scout_b_id : ev.scout_a_id;
            if (otherId) {
              // Start the per-pair cooldown on this side too.
              lastCrossedScoutRef.current[otherId] = Date.now();
            }
            setCrossedPathsToast(ev);
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'city_blitzes' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          setLastEventAt(payload.commit_timestamp || new Date().toISOString());
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as CityBlitz;
            setBlitzes((prev) => [incoming, ...prev.filter((b) => b.id !== incoming.id)]);
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<CityBlitz>)?.id;
            if (oldId) setBlitzes((prev) => prev.filter((b) => b.id !== oldId));
          }
        },
      )
      .subscribe((status) => {
        if (!active || !isMountedRef.current) return;
        if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
          setConnectionStatus('connected');
        } else if (
          status === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR ||
          status === REALTIME_SUBSCRIBE_STATES.TIMED_OUT ||
          status === REALTIME_SUBSCRIBE_STATES.CLOSED
        ) {
          setConnectionStatus('disconnected');
        }
      });

    return () => {
      active = false;
      void client.removeChannel(dbChannel);
    };
  }, [scout.id]);

  // ---- Radar: my Fresh Footprints, flare state & fuzzed presence payload ----
  const myFootprintsFresh = useMemo(
    () => pruneFootprints(myFootprints, nowTick),
    [myFootprints, nowTick],
  );
  const myBreadcrumbs = useMemo<Coordinates[]>(
    () => myFootprintsFresh.map((f) => ({ lat: f.lat, lng: f.lng })),
    [myFootprintsFresh],
  );
  const myFlareActive = isFlareActive(scout.status_flare, scout.flare_expires_at, nowTick);
  const myFuzzedCoords = useMemo(
    () => fuzzWithSessionJitter(playerCoords, scout.id, sessionSaltRef.current),
    [playerCoords, scout.id],
  );

  // What we publish over Presence. Ghost Mode => nothing is published at all.
  const presencePayload = useMemo<PresenceExplorer | null>(() => {
    if (scout.ghost_mode) return null;
    return {
      scoutId: scout.id,
      handle: scout.handle,
      avatarEmoji: scout.avatar_emoji,
      accentColor: scout.accent_color,
      city,
      lat: myFuzzedCoords.lat,
      lng: myFuzzedCoords.lng,
      ghostMode: false,
      statusFlare: myFlareActive ? scout.status_flare : null,
      flareExpiresAt: myFlareActive ? scout.flare_expires_at : null,
      // Footprints are fuzzed with the same per-session offset as the blip.
      trailBreadcrumbs: myFootprintsFresh.slice(-PRESENCE_FOOTPRINT_POINTS).map((f) => ({
        ...fuzzWithSessionJitter(f, scout.id, sessionSaltRef.current),
        t: f.t,
      })),
      updatedAt: new Date().toISOString(),
    };
  }, [
    city,
    myFlareActive,
    myFootprintsFresh,
    myFuzzedCoords,
    scout.accent_color,
    scout.avatar_emoji,
    scout.flare_expires_at,
    scout.ghost_mode,
    scout.handle,
    scout.id,
    scout.status_flare,
  ]);
  const presenceKey = presencePayload
    ? JSON.stringify({ ...presencePayload, updatedAt: null })
    : 'ghost';
  const presencePayloadRef = useRef<PresenceExplorer | null>(null);
  useEffect(() => {
    presencePayloadRef.current = presencePayload;
  }, [presencePayload]);

  // Realtime Presence channel for live explorers in the active city
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return;
    }

    const client = supabase;
    const myId = scout.id;
    const channelName = `nook:city:${city.toLowerCase().replace(/\s+/g, '-')}`;
    // The topic must be shared by every client in the city, so it can't be made
    // unique. realtime-js hands back an existing channel with the same topic and
    // removeChannel() is async, so wait for the previous run's channel to finish
    // leaving before joining again (scout id local -> synced, StrictMode remounts).
    let disposed = false;
    let presenceChannel: ReturnType<typeof client.channel> | null = null;

    const start = () => {
      if (disposed) return;
      const ch = client.channel(channelName, {
        config: { presence: { key: myId } },
      });
      presenceChannel = ch;

      presenceChannelRef.current = ch;
      let previous = new Map<string, PresenceExplorer>();

      const syncState = () => {
        const raw = ch.presenceState<PresenceExplorer>();
        const list: PresenceExplorer[] = [];
        for (const entries of Object.values(raw)) {
          // Same scout in several tabs: newest entry wins.
          const entry = [...entries].sort(
            (a, b) => Date.parse(b.updatedAt ?? '') - Date.parse(a.updatedAt ?? ''),
          )[0];
          if (entry && entry.scoutId && entry.scoutId !== myId && !entry.ghostMode) {
            list.push(entry);
          }
        }
        if (disposed || !isMountedRef.current) return;
        const now = Date.now();
        const currentIds = new Set(list.map((e) => e.scoutId));
        const departed = [...previous.values()].filter((e) => !currentIds.has(e.scoutId));
        previous = new Map(list.map((e) => [e.scoutId, e]));
        setLivePresence(list);
        // Fresh Footprints outlive the session: keep a departed explorer's trail
        // visible until it fades (~30 min).
        setDepartedTrails((prev) => {
          const next: Record<string, FootprintTrail> = { ...prev };
          for (const id of currentIds) delete next[id];
          for (const e of departed) {
            const stamp = Date.parse(e.updatedAt) || now;
            const footprints = pruneFootprints(
              [
                ...(e.trailBreadcrumbs ?? []).map((p) => ({ lat: p.lat, lng: p.lng, t: p.t ?? stamp })),
                { lat: e.lat, lng: e.lng, t: stamp },
              ],
              now,
            );
            if (footprints.length >= 2) {
              next[e.scoutId] = {
                scoutId: e.scoutId,
                handle: e.handle,
                accentColor: e.accentColor,
                live: false,
                footprints,
              };
            }
          }
          return next;
        });
      };

      ch
        .on('presence', { event: 'sync' }, syncState)
        .on('presence', { event: 'join' }, syncState)
        .on('presence', { event: 'leave' }, syncState)
        .on('broadcast', { event: 'emoji-wave' }, ({ payload }) => {
          if (disposed || !isMountedRef.current) return;
          const signal = payload as WaveSignal | undefined;
          if (signal && signal.toScoutId === myId && signal.fromScoutId !== myId) {
            setIncomingWave(signal);
          }
        })
        .on('broadcast', { event: 'ghost' }, ({ payload }) => {
          // A scout went ghost: drop their lingering footprints immediately.
          const ghostId = (payload as { scoutId?: string } | undefined)?.scoutId;
          if (!ghostId || disposed || !isMountedRef.current) return;
          previous.delete(ghostId);
          setDepartedTrails((prev) => {
            if (!(ghostId in prev)) return prev;
            const next = { ...prev };
            delete next[ghostId];
            return next;
          });
        })
        .subscribe(async (status) => {
          if (disposed || !isMountedRef.current) return;
          if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
            setPresenceReady(true);
            const payload = presencePayloadRef.current;
            if (payload) {
              await ch.track({ ...payload, updatedAt: new Date().toISOString() });
            }
          } else if (
            status === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR ||
            status === REALTIME_SUBSCRIBE_STATES.TIMED_OUT ||
            status === REALTIME_SUBSCRIBE_STATES.CLOSED
          ) {
            setPresenceReady(false);
          }
        });
    };

    void presenceTeardownRef.current.then(start, start);

    return () => {
      disposed = true;
      presenceChannelRef.current = null;
      setPresenceReady(false);
      setLivePresence([]);
      setDepartedTrails({});
      if (presenceChannel) {
        const leaving = presenceChannel;
        presenceTeardownRef.current = client.removeChannel(leaving).catch(() => undefined);
      }
    };
  }, [city, scout.id]);

  // (Re)publish presence whenever what we share changes; untrack in Ghost Mode.
  useEffect(() => {
    const channel = presenceChannelRef.current;
    if (!channel || !presenceReady) return;
    const payload = presencePayloadRef.current;
    if (payload) {
      void channel.track({ ...payload, updatedAt: new Date().toISOString() });
    } else {
      void channel.send({ type: 'broadcast', event: 'ghost', payload: { scoutId: scout.id } });
      const maybeUntrack = (channel as { untrack?: () => Promise<unknown> }).untrack;
      if (typeof maybeUntrack === 'function') {
        void maybeUntrack.call(channel);
      }
    }
    // presenceKey captures every published field
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenceKey, presenceReady]);

  // Live Realtime Presence explorers (expired flares / stale footprints stripped).
  // Ambient blips are a demo-mode stand-in only, never mixed into live mode.
  const explorers = useMemo<PresenceExplorer[]>(() => {
    const live = livePresence
      .filter((p) => p.city === city)
      .map((p) => sanitizeExplorer(p, nowTick));
    if (isSupabaseConfigured && supabase) return live;
    const ambient: PresenceExplorer[] = AMBIENT_EXPLORER_BLIPS.filter((a) => a.city === city).map(
      (a) => ({
        scoutId: a.id,
        handle: a.handle,
        avatarEmoji: a.avatarEmoji,
        accentColor: a.accentColor,
        city: a.city,
        lat: a.lat,
        lng: a.lng,
        ghostMode: false,
        statusFlare: a.statusFlare,
        trailBreadcrumbs: a.trailBreadcrumbs.map((p, i, arr) => ({
          ...p,
          t: nowTick - (arr.length - i) * 4 * 60 * 1000,
        })),
        updatedAt: new Date(nowTick).toISOString(),
      }),
    );
    return [...live, ...ambient];
  }, [city, livePresence, nowTick]);

  // Fresh Footprints of everyone else: live explorers + recently departed ones.
  const footprintTrails = useMemo<FootprintTrail[]>(() => {
    const liveTrails: FootprintTrail[] = explorers.map((e) => {
      const stamp = Date.parse(e.updatedAt) || nowTick;
      return {
        scoutId: e.scoutId,
        handle: e.handle,
        accentColor: e.accentColor,
        live: true,
        footprints: [
          ...e.trailBreadcrumbs.map((p) => ({ lat: p.lat, lng: p.lng, t: p.t ?? stamp })),
          { lat: e.lat, lng: e.lng, t: stamp },
        ],
      };
    });
    const gone = Object.values(departedTrails)
      .filter((t) => !explorers.some((e) => e.scoutId === t.scoutId))
      .map((t) => ({ ...t, footprints: pruneFootprints(t.footprints, nowTick) }))
      .filter((t) => t.footprints.length >= 2);
    return [...liveTrails, ...gone];
  }, [departedTrails, explorers, nowTick]);

  // 1-tap emoji wave over Realtime Broadcast (no XP: the bonus is Crossed Paths).
  const sendEmojiWave = useCallback(
    async (target: { scoutId: string | null; handle: string }, emoji: string): Promise<boolean> => {
      if (scout.ghost_mode) {
        setError('Ghost Mode is on — switch back to Scout to wave.');
        return false;
      }
      const targetId = target.scoutId;
      if (!targetId) return false;

      if (isAmbientExplorerId(targetId) || !isSupabaseConfigured || !supabase) {
        // Demo mode: the ambient scout waves back so the loop is testable offline.
        const ambient = AMBIENT_EXPLORER_BLIPS.find((a) => a.id === targetId);
        window.setTimeout(() => {
          if (!isMountedRef.current) return;
          setIncomingWave({
            id: `wave-demo-${Date.now()}`,
            fromScoutId: targetId,
            fromHandle: target.handle,
            fromAvatar: ambient?.avatarEmoji ?? '👋',
            toScoutId: scout.id,
            emoji: emoji === '🙌' ? '👋' : '🙌',
            city,
            sentAt: new Date().toISOString(),
          });
        }, 1400);
        return true;
      }

      const channel = presenceChannelRef.current;
      if (!channel) return false;
      const signal: WaveSignal = {
        id: `wave-${scout.id}-${Date.now()}`,
        fromScoutId: scout.id,
        fromHandle: scout.handle,
        fromAvatar: scout.avatar_emoji,
        toScoutId: targetId,
        emoji,
        city,
        sentAt: new Date().toISOString(),
      };
      try {
        const res = await channel.send({ type: 'broadcast', event: 'emoji-wave', payload: signal });
        return res === 'ok';
      } catch {
        return false;
      }
    },
    [city, scout.avatar_emoji, scout.ghost_mode, scout.handle, scout.id],
  );

  // Crossed Paths: persist via record_crossed_paths (awards +50 XP to both).
  const recordCrossedPaths = useCallback(
    async (other: PresenceExplorer): Promise<void> => {
      const now = Date.now();
      lastCrossedScoutRef.current[other.scoutId] = now;
      const ambient = isAmbientExplorerId(other.scoutId);
      const liveMode = Boolean(isSupabaseConfigured && supabase && !scout.id.startsWith('local-'));
      let eventId = `cp-local-${scout.id}-${now}`;

      if (liveMode && !ambient && supabase) {
        try {
          const { data, error: rpcErr } = await supabase.rpc('record_crossed_paths', {
            p_city: city,
            p_scout_a_id: scout.id,
            p_scout_a_handle: scout.handle,
            p_scout_b_id: other.scoutId,
            p_scout_b_handle: other.handle,
            p_gem_id: null,
            p_emoji: '🙌',
          });
          if (rpcErr) return;
          if (typeof data === 'string' && data) eventId = data;
        } catch {
          return;
        }
      }

      if (!isMountedRef.current) return;
      const event: CrossedPathsEvent = {
        id: eventId,
        city,
        scout_a_id: scout.id,
        scout_a_handle: scout.handle,
        scout_b_id: ambient ? null : other.scoutId,
        scout_b_handle: other.handle,
        gem_id: null,
        bonus_xp: 50,
        emoji_wave: '🙌',
        created_at: new Date(now).toISOString(),
      };
      setCrossedPaths((prev) => [event, ...prev.filter((p) => p.id !== eventId)].slice(0, 20));
      setCrossedPathsToast(event);
      if (!liveMode) {
        // Demo mode: award locally (live mode gets the DB-awarded XP via Realtime).
        setScout((prev) => ({
          ...prev,
          xp_total: prev.xp_total + 50,
          xp_weekly: prev.xp_weekly + 50,
          crossed_paths_count: prev.crossed_paths_count + 1,
        }));
      }
    },
    [city, scout.handle, scout.id],
  );

  // Proximity detection runs whenever I move or someone else's blip updates.
  useEffect(() => {
    if (scout.ghost_mode) return;
    const now = Date.now();
    const candidates = findCrossedPathsCandidates({
      myId: scout.id,
      myRawCoords: playerCoords,
      myFuzzedCoords,
      explorers,
      lastCrossedAt: lastCrossedScoutRef.current,
      now,
    });
    for (const other of candidates) {
      lastCrossedScoutRef.current[other.scoutId] = now;
      // For two live scouts only the smaller id records it; the other side gets
      // the crossed_paths_events INSERT over Realtime (server dedupes too).
      if (shouldInitiateCrossedPaths(scout.id, other.scoutId)) {
        void recordCrossedPaths(other);
      }
    }
  }, [explorers, myFuzzedCoords, playerCoords, recordCrossedPaths, scout.ghost_mode, scout.id]);

  // Walk to coords in a given city: drop a footprint, clear + persist fog.
  // (Presence re-publish and Crossed Paths detection react to the new coords.)
  const moveInCity = useCallback(
    (coords: Coordinates, targetCity: CityName) => {
      const now = Date.now();
      setPlayerCoords(coords);
      setMyFootprints((prev) => appendFootprint(prev, coords, now));

      const newCells = getSurroundingFogCells(coords, targetCity);
      const existing = clearedFogByCityRef.current[targetCity] ?? [];
      const added = newCells.filter((c) => !existing.includes(c));
      if (added.length === 0) return;

      const rows = added.map((cell_key) => ({ city: targetCity, cell_key }));
      clearedFogByCityRef.current = mergeFogCells(clearedFogByCityRef.current, rows);
      setClearedFogByCity((prev) => mergeFogCells(prev, rows));

      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        void Promise.resolve(
          supabase
            .from('fog_cells')
            .upsert(
              added.map((cell_key) => ({ scout_id: scout.id, city: targetCity, cell_key })),
              { onConflict: 'scout_id,city,cell_key', ignoreDuplicates: true },
            ),
        ).catch(() => {
          // Local cache keeps the cleared cells; next move retries new ones.
        });
      }
    },
    [scout.id],
  );

  const movePlayerTo = useCallback(
    (coords: Coordinates) => moveInCity(coords, city),
    [city, moveInCity],
  );

  // Real GPS geolocation (watchPosition); tap-to-walk stays as the fallback.
  const gpsHandlersRef = useRef<{
    city: CityName;
    moveInCity: (coords: Coordinates, c: CityName) => void;
    switchCity: (c: CityName, start?: Coordinates) => void;
  } | null>(null);
  useEffect(() => {
    if (!gpsEnabled) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('GPS is not available on this device. Tap the radar map to walk instead.');
      setGpsEnabled(false);
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const handlers = gpsHandlersRef.current;
        if (!handlers) return;
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const gpsCity = resolveCityForCoords(coords);
        if (!gpsCity) {
          setError(
            `You're outside every nook play area right now — GPS paused. Tap the ${handlers.city} radar map to walk instead.`,
          );
          setGpsEnabled(false);
          return;
        }
        if (gpsCity !== handlers.city) {
          handlers.switchCity(gpsCity, coords);
        }
        handlers.moveInCity(coords, gpsCity);
      },
      (geoErr) => {
        setError(`GPS unavailable (${geoErr.message}). Tap anywhere on the radar map to walk.`);
        setGpsEnabled(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [gpsEnabled]);

  const toggleGps = useCallback(() => {
    setGpsEnabled((prev) => !prev);
  }, []);

  // City switch: new Presence channel (effect keyed on city), fresh footprints,
  // per-city fog/gems/trails/blitz/crossed-paths, and persist scouts.city.
  const switchCity = useCallback(
    (nextCity: CityName, start?: Coordinates) => {
      setCityState(nextCity);
      const origin = start ?? CITIES[nextCity].center;
      setPlayerCoords(origin);
      setMyFootprints([{ lat: origin.lat, lng: origin.lng, t: Date.now() }]);
      setSelectedGemId(null);
      setActiveTrailId(null);
      setIncomingWave(null);

      setScout((prev) => ({ ...prev, city: nextCity }));
      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        void supabase.from('scouts').update({ city: nextCity }).eq('id', scout.id);
      }
    },
    [scout.id],
  );

  const setCity = useCallback((nextCity: CityName) => switchCity(nextCity), [switchCity]);

  useEffect(() => {
    gpsHandlersRef.current = { city, moveInCity, switchCity };
  }, [city, moveInCity, switchCity]);

  const updateScoutProfile = useCallback(
    async (updates: {
      handle?: string;
      avatarEmoji?: string;
      accentColor?: string;
      ghostMode?: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      const isLive = Boolean(isSupabaseConfigured && supabase && !scout.id.startsWith('local-'));

      // Handle: normalize, validate, enforce uniqueness (case-insensitive) before applying
      let nextHandle: string | undefined;
      if (typeof updates.handle === 'string') {
        const normalized = normalizeHandle(updates.handle);
        if (normalized !== scout.handle) {
          const invalid = validateHandle(normalized);
          if (invalid) return { ok: false, error: invalid };
          if (isHandleTaken(normalized, scouts, scout.id)) {
            return { ok: false, error: `${normalized} is already taken.` };
          }
          if (isLive && supabase) {
            const claim = await claimHandle(supabase, scout.id, normalized);
            if (claim.result === 'taken') return { ok: false, error: `${normalized} is already taken.` };
            if (claim.result === 'invalid') return { ok: false, error: 'Handle must be 2–24 characters.' };
            if (claim.result === 'error') return { ok: false, error: claim.message ?? 'Could not save handle.' };
          }
          nextHandle = normalized;
        }
      }

      const applyPatch = (s: Scout): Scout => ({
        ...s,
        handle: nextHandle ?? s.handle,
        avatar_emoji: updates.avatarEmoji ?? s.avatar_emoji,
        accent_color: updates.accentColor ?? s.accent_color,
        ghost_mode: updates.ghostMode ?? s.ghost_mode,
      });
      setScout(applyPatch);
      setScouts((prev) => prev.map((s) => (s.id === scout.id ? applyPatch(s) : s)));

      if (isLive && supabase) {
        storeScoutId(scout.id);
        const dbPatch: Record<string, unknown> = {};
        if (updates.avatarEmoji) dbPatch.avatar_emoji = updates.avatarEmoji;
        if (updates.accentColor) dbPatch.accent_color = updates.accentColor;
        if (typeof updates.ghostMode === 'boolean') dbPatch.ghost_mode = updates.ghostMode;
        if (Object.keys(dbPatch).length > 0) {
          const { error: updateErr } = await supabase
            .from('scouts')
            .update(dbPatch)
            .eq('id', scout.id);
          if (updateErr) {
            setError(updateErr.message);
            return { ok: false, error: updateErr.message };
          }
        }
      }
      return { ok: true };
    },
    [scout.handle, scout.id, scouts],
  );

  const setStatusFlare = useCallback(
    async (flare: string | null): Promise<void> => {
      // Flares last 20 minutes; Presence re-publishes automatically and every
      // client hides it once flareExpiresAt passes.
      const now = Date.now();
      const expiresAt = flare ? flareExpiryIso(now) : null;
      setNowTick(now);
      setScout((prev) => ({
        ...prev,
        status_flare: flare,
        flare_expires_at: expiresAt,
      }));

      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        const { error: flareErr } = await supabase
          .from('scouts')
          .update({
            status_flare: flare,
            flare_expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          })
          .eq('id', scout.id);
        if (flareErr) setError(flareErr.message);
      }
    },
    [scout.id],
  );

  // Live City Blitz: only while starts_at <= now < ends_at (re-evaluated by the
  // clock tick). Demo mode rotates a deterministic blitz once the seed expires.
  const activeBlitz = useMemo<CityBlitz | null>(() => {
    const fromList = pickActiveBlitz(blitzes, city, nowTick);
    if (fromList) return fromList;
    if (!isSupabaseConfigured || !supabase) return buildRotatingBlitz(city, nowTick);
    return null;
  }, [blitzes, city, nowTick]);

  // Live mode: when the city has no running blitz, ask the backend to rotate
  // the next scheduled one in (ensure_city_blitz). Retries every 5 minutes.
  const activeBlitzId = activeBlitz?.id ?? null;
  const blitzRetrySlot = Math.floor(nowTick / (5 * 60 * 1000));
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || loading || activeBlitzId) return;
    const client = supabase;
    let cancelled = false;
    void (async () => {
      try {
        const { data, error: rpcErr } = await client.rpc('ensure_city_blitz', { p_city: city });
        if (cancelled || rpcErr || !data) return;
        const rows = (Array.isArray(data) ? data : [data]) as CityBlitz[];
        if (rows.length === 0 || !isMountedRef.current) return;
        setBlitzes((prev) => [...rows, ...prev.filter((b) => !rows.some((r) => r.id === b.id))]);
      } catch {
        // RPC not deployed yet: no blitz until one is inserted server-side.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeBlitzId, blitzRetrySlot, city, loading]);

  const cityGems = useMemo(
    () => allGems.filter((g) => g.city === city),
    [allGems, city],
  );

  const cityTrails = useMemo(
    () => allTrails.filter((t) => t.city === city),
    [allTrails, city],
  );

  const clearedFogCells = clearedFogByCity[city] ?? [];
  const fogClearedPct = Math.min(
    100,
    Math.round((clearedFogCells.length / (FOG_GRID_COLS * FOG_GRID_ROWS)) * 100),
  );

  const trailAdvanceInFlightRef = useRef<Record<string, boolean>>({});

  const startOrAdvanceTrail = useCallback(
    async (
      trailId: string,
      stepToUnlock?: number,
    ): Promise<{ completedBonus: number; stopXp?: number; unlockedStep?: number }> => {
      const trail = allTrails.find((t) => t.id === trailId);
      const stops = trail?.stops ?? [];
      const existing = trailRuns[trailId];
      if (!trail || stops.length === 0) {
        return { completedBonus: 0, stopXp: 0, unlockedStep: existing?.unlocked_step ?? 1 };
      }
      // Guard against double-fires (auto-arrival + snap unlock racing each other)
      if (trailAdvanceInFlightRef.current[trailId]) {
        return { completedBonus: 0, stopXp: 0, unlockedStep: existing?.unlocked_step ?? 1 };
      }
      trailAdvanceInFlightRef.current[trailId] = true;

      try {
        const local = computeTrailAdvance({
          run: existing,
          stops,
          requestedStep: stepToUnlock,
          completionBonus: trail.completion_bonus ?? 150,
        });

        let next = {
          unlocked_step: local.unlocked_step,
          best_step: local.best_step,
          completed: local.completed,
          completed_at: local.completed_at,
          stopXp: local.stopXp,
          completionBonus: local.completionBonus,
        };
        let serverAuthoritative = false;
        const isLive = Boolean(isSupabaseConfigured && supabase && !scout.id.startsWith('local-'));

        if (isLive && supabase && !(local.noop && existing)) {
          const { data, error: rpcErr } = await supabase.rpc('advance_trail_run', {
            p_trail_id: trailId,
            p_scout_id: scout.id,
            p_step: stepToUnlock ?? (existing?.unlocked_step ?? 1) + 1,
          });
          const parsed = rpcErr ? null : parseAdvanceRpcResult(data);
          if (parsed) {
            next = parsed;
            serverAuthoritative = true;
          } else {
            // advance_trail_run not deployed yet: legacy writes
            if (local.completed && local.completedNow) {
              await supabase.from('trail_runs').upsert(
                {
                  trail_id: trailId,
                  scout_id: scout.id,
                  unlocked_step: stops.length,
                  completed: false,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'trail_id,scout_id' },
              );
              const { data: bonus, error: completeErr } = await supabase.rpc('complete_trail_run', {
                p_trail_id: trailId,
                p_scout_id: scout.id,
              });
              if (!completeErr && typeof bonus === 'number') {
                next.completionBonus = bonus;
                serverAuthoritative = true;
              }
            } else {
              await supabase.from('trail_runs').upsert(
                {
                  trail_id: trailId,
                  scout_id: scout.id,
                  unlocked_step: local.unlocked_step,
                  completed: local.completed,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'trail_id,scout_id' },
              );
            }
          }
        }

        const now = new Date().toISOString();
        const updatedRun: TrailRun = {
          id: existing?.id ?? `run-${trailId}`,
          trail_id: trailId,
          scout_id: scout.id,
          unlocked_step: next.unlocked_step,
          best_step: next.best_step,
          completed: next.completed,
          completed_at: next.completed_at,
          updated_at: now,
        };
        if (isMountedRef.current) {
          setTrailRuns((prev) => ({ ...prev, [trailId]: updatedRun }));
        }

        const completedBonus = next.completionBonus;
        const gainedXp = next.stopXp + completedBonus;

        if (completedBonus > 0 && !serverAuthoritative) {
          // Live mode gets the new completions_count through the trails Realtime UPDATE
          setAllTrails((prev) =>
            prev.map((t) =>
              t.id === trailId ? { ...t, completions_count: t.completions_count + 1 } : t,
            ),
          );
        }

        if (gainedXp > 0) {
          if (serverAuthoritative && supabase) {
            // Pull the authoritative XP totals instead of double-adding over a Realtime update
            const { data: freshScout } = await supabase
              .from('scouts')
              .select('*')
              .eq('id', scout.id)
              .maybeSingle();
            if (freshScout && isMountedRef.current) {
              setScout(freshScout as Scout);
              setScouts((prev) =>
                prev
                  .map((s) => (s.id === scout.id ? (freshScout as Scout) : s))
                  .sort((a, b) => b.xp_weekly - a.xp_weekly),
              );
            }
          } else {
            setScout((prev) => ({
              ...prev,
              xp_total: prev.xp_total + gainedXp,
              xp_weekly: prev.xp_weekly + gainedXp,
            }));
            setScouts((prev) =>
              prev
                .map((s) =>
                  s.id === scout.id
                    ? { ...s, xp_total: s.xp_total + gainedXp, xp_weekly: s.xp_weekly + gainedXp }
                    : s,
                )
                .sort((a, b) => b.xp_weekly - a.xp_weekly),
            );
            // Demo-mode Trail Royalties: credit the author locally too
            if (completedBonus > 0 && trail.creator_scout_id && trail.creator_scout_id !== scout.id) {
              setScouts((prev) =>
                prev.map((s) =>
                  s.id === trail.creator_scout_id
                    ? {
                        ...s,
                        xp_total: s.xp_total + 30,
                        xp_weekly: s.xp_weekly + 30,
                        detour_royalties: s.detour_royalties + 30,
                      }
                    : s,
                ),
              );
            }
          }
        }

        return { completedBonus, stopXp: next.stopXp, unlockedStep: next.unlocked_step };
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update trail progress.');
        return { completedBonus: 0, stopXp: 0, unlockedStep: existing?.unlocked_step ?? 1 };
      } finally {
        trailAdvanceInFlightRef.current[trailId] = false;
      }
    },
    [allTrails, scout.id, trailRuns],
  );

  const submitSnap = useCallback(
    async (input: SubmitSnapInput): Promise<SnapSubmissionOutcome | null> => {
      setSubmitting(true);
      setError(null);

      try {
        // --- Camera & scoring (see src/lib/camera.ts + src/lib/snapScoring.ts) ---
        const isResnap = input.mode !== 'discovery' && Boolean(input.targetGemId);
        const snapMode = isResnap ? input.mode : 'discovery';
        const targetGem = isResnap
          ? (allGems.find((g) => g.id === input.targetGemId) ?? null)
          : null;
        if (isResnap && !targetGem) {
          setError('Target gem not found.');
          return null;
        }
        const scoringCtx = {
          title: input.title,
          city,
          category: input.category,
          district: input.district || CITIES[city].districts[0],
          mode: snapMode,
          coords: input.coords,
          cityGems,
          target: targetGem,
          nearTouristTrap: isNearTouristTrap(input.coords, city),
          blitzMultiplier: computeBlitzMultiplier(activeBlitz, input.category),
          metrics: {
            brightness: input.brightness,
            saturation: input.saturation,
            edgeDetail: input.edgeDetail,
            contrast: input.contrast,
            warmth: input.warmth,
            highlightRatio: input.highlightRatio,
            clippedRatio: input.clippedRatio,
            darkRatio: input.darkRatio,
            flatRatio: input.flatRatio,
          },
          source: input.captureSource,
          similarity: input.similarity ?? null,
          hourOfDay: new Date().getHours(),
        };

        // Always run the on-device scorer first: anti-cheat gate + offline fallback.
        const localAnalysis = scoreSnapLocally(scoringCtx);
        if (!localAnalysis.verified) {
          setError(localAnalysis.reason ?? 'Snap could not be verified.');
          return null;
        }

        let analysis: SnapAnalysisResult = localAnalysis;
        if (isSupabaseConfigured && supabase) {
          try {
            const { data, error: fnErr } = await supabase.functions.invoke('analyze-snap', {
              body: buildAnalyzeSnapRequest(scoringCtx, localAnalysis),
            });
            const parsed = fnErr ? null : parseAnalyzeSnapResponse(data);
            if (parsed) {
              analysis = parsed;
            }
          } catch {
            // Edge Function unreachable — keep the local result.
          }
        }

        if (!analysis.verified) {
          setError(analysis.reason ?? 'Snap could not be verified.');
          return null;
        }

        // Upload the real photo to Storage. The DB only ever stores a Storage URL
        // (never a multi-hundred-KB data: URL that would bloat Realtime payloads);
        // the local optimistic state can show the data URL as a fallback.
        let storedPhotoUrl: string | null = null;
        if (isSupabaseConfigured && supabase && input.photoBlob) {
          const ext = input.photoBlob.type === 'image/png' ? 'png' : 'jpg';
          const path = `${city.toLowerCase().replace(/\s+/g, '-')}/${scout.id}-${Date.now()}.${ext}`;
          for (let attempt = 0; attempt < 2 && !storedPhotoUrl; attempt++) {
            const { error: uploadErr } = await supabase.storage
              .from('nook-snaps')
              .upload(path, input.photoBlob, {
                contentType: input.photoBlob.type || 'image/jpeg',
                upsert: attempt > 0,
              });
            if (!uploadErr) {
              const { data: pub } = supabase.storage.from('nook-snaps').getPublicUrl(path);
              storedPhotoUrl = pub?.publicUrl ?? null;
            }
          }
        }
        const finalPhotoUrl = storedPhotoUrl ?? input.photoDataUrl ?? null;
        const liveScout = isSupabaseConfigured && supabase && !scout.id.startsWith('local-');

        const awardXp = async (xp: number) => {
          if (!liveScout || !supabase || xp <= 0) return;
          const { error: rpcErr } = await supabase.rpc('award_scout_xp', {
            p_scout_id: scout.id,
            p_xp: xp,
            p_is_royalty: false,
            p_is_crossed: false,
          });
          if (rpcErr) {
            // RPC missing/failing: fall back to a direct (public-policy) update.
            const { data: row } = await supabase
              .from('scouts')
              .select('xp_total, xp_weekly')
              .eq('id', scout.id)
              .maybeSingle();
            if (row) {
              await supabase
                .from('scouts')
                .update({
                  xp_total: (row as Scout).xp_total + xp,
                  xp_weekly: (row as Scout).xp_weekly + xp,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', scout.id);
            }
          }
        };

        let resultingGem: Gem;

        if (input.mode !== 'discovery' && input.targetGemId) {
          const target = allGems.find((g) => g.id === input.targetGemId);
          if (!target) {
            setError('Target gem not found.');
            return null;
          }

          // Gems economy: Found Out gems pay tourist-trap points; the snap counts
          // toward the rolling-week crowd meter and may graduate the gem
          // (mirrors handle_gem_snap_insert() in migration 000009).
          analysis = applyFoundOutPenalty(analysis, target);
          resultingGem = applySnapToGem(target, {
            mode: input.mode,
            weeklySnapsAfter: weeklySnapCount(target.id) + 1,
            photoUrl: finalPhotoUrl,
          });
          const liveGemSnap = Boolean(
            isSupabaseConfigured && supabase && !scout.id.startsWith('local-'),
          );
          if (!liveGemSnap) {
            recordLocalSnap({
              gem_id: target.id,
              scout_id: scout.id,
              scout_handle: scout.handle,
              mode: input.mode,
              photo_url: finalPhotoUrl,
              caption: input.caption.trim(),
              vibe_tags: analysis.vibeTags,
              xp_awarded: analysis.totalXp,
            });
          }

          setAllGems((prev) => prev.map((g) => (g.id === target.id ? resultingGem : g)));

          if (liveScout && supabase) {
            const { error: snapErr } = await supabase.from('gem_snaps').insert({
              gem_id: target.id,
              scout_id: scout.id,
              scout_handle: scout.handle,
              mode: input.mode,
              photo_url: storedPhotoUrl,
              caption: input.caption.trim(),
              vibe_tags: analysis.vibeTags,
              xp_awarded: analysis.totalXp,
            });
            if (snapErr) {
              setError(snapErr.message || 'Failed to save your snap.');
              return null;
            }
            await awardXp(analysis.totalXp);
          }
        } else {
          const newGemPayload = {
            scout_id: scout.id.startsWith('local-') ? null : scout.id,
            scout_handle: scout.handle,
            title: input.title.trim() || 'Hidden Corner Snap',
            caption: input.caption.trim(),
            city,
            district: input.district || CITIES[city].districts[0],
            category: input.category,
            lat: input.coords.lat,
            lng: input.coords.lng,
            photo_url: finalPhotoUrl,
            rarity_tier: analysis.rarityTier,
            status: 'active' as const,
            base_points: analysis.basePoints,
            multiplier: analysis.multiplier,
            vibe_tags: analysis.vibeTags,
            bonus_points: analysis.bonusPoints,
            total_xp: analysis.totalXp,
            snap_count: 1,
            detour_votes: 0,
            is_first_discovery:
              analysis.isFirstDiscovery ?? analysis.vibeTags.includes('First Discovery'),
          };

          if (liveScout && supabase) {
            const { data: insertedGem, error: gemErr } = await supabase
              .from('gems')
              .insert({ ...newGemPayload, photo_url: storedPhotoUrl })
              .select('*')
              .single();
            if (gemErr || !insertedGem) {
              setError(gemErr?.message ?? 'Failed to save hidden gem.');
              return null;
            }
            // Show the local preview if the Storage upload failed.
            resultingGem = {
              ...(insertedGem as Gem),
              photo_url: (insertedGem as Gem).photo_url ?? finalPhotoUrl,
            };

            await supabase.from('gem_snaps').insert({
              gem_id: resultingGem.id,
              scout_id: scout.id,
              scout_handle: scout.handle,
              mode: 'discovery',
              photo_url: storedPhotoUrl,
              caption: input.caption.trim(),
              vibe_tags: analysis.vibeTags,
              xp_awarded: analysis.totalXp,
            });
            await awardXp(analysis.totalXp);
          } else {
            resultingGem = {
              ...newGemPayload,
              id: `gem-${Date.now()}`,
              created_at: new Date().toISOString(),
            };
            recordLocalSnap({
              gem_id: resultingGem.id,
              scout_id: newGemPayload.scout_id,
              scout_handle: scout.handle,
              mode: 'discovery',
              photo_url: finalPhotoUrl,
              caption: input.caption.trim(),
              vibe_tags: analysis.vibeTags,
              xp_awarded: analysis.totalXp,
            });
          }

          setAllGems((prev) => [resultingGem, ...prev]);
        }

        // Passport: optimistic snap row (replaced by the Realtime INSERT in live mode)
        {
          const snapMode = input.mode !== 'discovery' && input.targetGemId ? input.mode : 'discovery';
          const optimisticSnap: GemSnap = {
            id: `local-snap-${Date.now()}`,
            gem_id: resultingGem.id,
            scout_id: scout.id,
            scout_handle: scout.handle,
            mode: snapMode,
            photo_url: finalPhotoUrl,
            caption: input.caption.trim(),
            vibe_tags: analysis.vibeTags,
            xp_awarded: analysis.totalXp,
            created_at: new Date().toISOString(),
          };
          setSnaps((prev) =>
            prev.some(
              (s) =>
                !s.id.startsWith('local-snap-') &&
                s.gem_id === optimisticSnap.gem_id &&
                s.scout_id === optimisticSnap.scout_id &&
                s.mode === optimisticSnap.mode &&
                Math.abs(Date.parse(s.created_at) - Date.now()) < 60_000,
            )
              ? prev
              : [optimisticSnap, ...prev],
          );
        }

        // Update local scout XP immediately
        setScout((prev) => ({
          ...prev,
          xp_total: prev.xp_total + analysis!.totalXp,
          xp_weekly: prev.xp_weekly + analysis!.totalXp,
        }));
        setScouts((prev) =>
          prev
            .map((s) =>
              s.id === scout.id
                ? {
                    ...s,
                    xp_total: s.xp_total + analysis!.totalXp,
                    xp_weekly: s.xp_weekly + analysis!.totalXp,
                  }
                : s,
            )
            .sort((a, b) => b.xp_weekly - a.xp_weekly),
        );

        // Check if active trail step matches this snap
        let newlyUnlockedTrailStep: number | undefined;
        let trailCompletedBonus: number | undefined;
        if (activeTrailId) {
          const trail = allTrails.find((t) => t.id === activeTrailId);
          const currentStep = trailRuns[activeTrailId]?.unlocked_step ?? 1;
          const activeStop = trail?.stops?.find((s) => s.stop_order === currentStep);
          if (
            activeStop &&
            (activeStop.gem_id === resultingGem.id ||
              haversineMeters(input.coords, activeStop) <= 130)
          ) {
            const res = await startOrAdvanceTrail(activeTrailId, currentStep + 1);
            newlyUnlockedTrailStep = currentStep + 1;
            if (res.completedBonus > 0) {
              trailCompletedBonus = res.completedBonus;
            }
          }
        }

        return {
          gem: resultingGem,
          analysis,
          newlyUnlockedTrailStep,
          trailCompletedBonus,
        };
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to publish snap.');
        return null;
      } finally {
        if (isMountedRef.current) {
          setSubmitting(false);
        }
      }
    },
    [
      activeBlitz,
      activeTrailId,
      allGems,
      allTrails,
      city,
      cityGems,
      recordLocalSnap,
      scout.handle,
      scout.id,
      startOrAdvanceTrail,
      trailRuns,
      weeklySnapCount,
    ],
  );

  const voteWorthDetour = useCallback(
    async ({ gemId, trailId }: { gemId?: string; trailId?: string }): Promise<void> => {
      if (gemId) {
        // One vote per scout per gem, enforced by vote_gem_detour() (migration 000009).
        const res = await voteGemDetour(gemId);
        if (!res.ok && res.reason === 'error') {
          setError('Could not record your detour vote. Try again.');
        }
      }
      if (!trailId) return;
      const trail = allTrails.find((t) => t.id === trailId);
      // No self-votes: authors can't farm their own trail royalties.
      if (trail?.creator_scout_id && trail.creator_scout_id === scout.id) return;

      const setTrailVotes = (update: (current: number) => number) =>
        setAllTrails((prev) =>
          prev.map((t) =>
            t.id === trailId ? { ...t, detour_votes: Math.max(0, update(t.detour_votes)) } : t,
          ),
        );
      setTrailVotes((v) => v + 1);

      if (!isSupabaseConfigured || !supabase || trailId.startsWith('trail-')) return;
      if (scout.id.startsWith('local-')) return; // scout row not synced yet; keep optimistic

      // vote_worth_detour(p_gem_id, p_trail_id, p_scout_id) (migration 000012) dedupes
      // per scout and blocks self-votes; fall back to the legacy 2-arg RPC if not deployed.
      let { data, error: rpcErr } = await supabase.rpc('vote_worth_detour', {
        p_gem_id: null,
        p_trail_id: trailId,
        p_scout_id: scout.id,
      });
      if (rpcErr && isMissingBackendObject(rpcErr)) {
        ({ data, error: rpcErr } = await supabase.rpc('vote_worth_detour', {
          p_gem_id: null,
          p_trail_id: trailId,
        }));
      }
      if (rpcErr) {
        setTrailVotes((v) => v - 1);
        setError('Could not record your detour vote. Try again.');
        return;
      }
      if (typeof data === 'number') {
        setTrailVotes(() => data as number);
        return;
      }
      const parsed = parseVoteRpcResult(data);
      if (parsed && typeof parsed.votes === 'number') {
        const votes = parsed.votes;
        setTrailVotes(() => votes);
      } else if (parsed && !parsed.ok) {
        setTrailVotes((v) => v - 1);
      }
    },
    [allTrails, scout.id, voteGemDetour],
  );

  const createTrail = useCallback(
    async (input: CreateTrailInput): Promise<Trail | null> => {
      const draftError = validateTrailDraft({ title: input.title, stops: input.stops });
      if (draftError) {
        setError(draftError);
        return null;
      }
      setSubmitting(true);
      setError(null);
      try {
        const completionBonus = trailCompletionBonus(input.stops.length);
        const localTrailId = `trail-${Date.now()}`;
        let createdTrail: Trail = {
          id: localTrailId,
          creator_scout_id: scout.id,
          creator_handle: scout.handle,
          title: input.title.trim(),
          description: input.description.trim(),
          city,
          district: input.district,
          difficulty: input.difficulty,
          completion_bonus: completionBonus,
          completions_count: 0,
          detour_votes: 0,
          created_at: new Date().toISOString(),
          stops: input.stops.map((s, idx) => ({
            id: `stop-${Date.now()}-${idx}`,
            trail_id: localTrailId,
            gem_id: s.gemId,
            stop_order: idx + 1,
            clue_title: s.clueTitle,
            clue_hint: s.clueHint,
            crop_focus_x: s.cropFocusX,
            crop_focus_y: s.cropFocusY,
            lat: s.lat,
            lng: s.lng,
            photo_url: s.photoUrl,
            xp_reward: trailStopXpReward(idx),
          })),
        };

        if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
          const stopPayloads = input.stops.map((s, idx) => ({
            gem_id: s.gemId,
            stop_order: idx + 1,
            clue_title: s.clueTitle,
            clue_hint: s.clueHint,
            crop_focus_x: Math.round(s.cropFocusX),
            crop_focus_y: Math.round(s.cropFocusY),
            lat: s.lat,
            lng: s.lng,
            photo_url: s.photoUrl,
            xp_reward: trailStopXpReward(idx),
          }));

          // Preferred: one atomic RPC (trail + stops in a single transaction)
          const { data: rpcData, error: rpcErr } = await supabase.rpc('create_trail_with_stops', {
            p_creator_scout_id: scout.id,
            p_creator_handle: scout.handle,
            p_title: input.title.trim(),
            p_description: input.description.trim(),
            p_city: city,
            p_district: input.district,
            p_difficulty: input.difficulty,
            p_stops: stopPayloads,
          });

          if (!rpcErr && rpcData && typeof rpcData === 'object' && 'id' in rpcData) {
            const row = rpcData as Trail;
            createdTrail = { ...row, stops: sortTrailStops(row.stops ?? []) };
          } else {
            // Fallback when the RPC is not deployed yet: two inserts
            const { data: trailRow, error: trailErr } = await supabase
              .from('trails')
              .insert({
                creator_scout_id: scout.id,
                creator_handle: scout.handle,
                title: input.title.trim(),
                description: input.description.trim(),
                city,
                district: input.district,
                difficulty: input.difficulty,
                completion_bonus: completionBonus,
              })
              .select('*')
              .single();

            if (trailErr || !trailRow) {
              setError(trailErr?.message ?? rpcErr?.message ?? 'Could not create trail.');
              return null;
            }

            const { data: insertedStops, error: stopsErr } = await supabase
              .from('trail_stops')
              .insert(stopPayloads.map((p) => ({ ...p, trail_id: (trailRow as Trail).id })))
              .select('*');

            if (stopsErr) {
              setError(`Trail saved but its stops failed: ${stopsErr.message}`);
            }

            createdTrail = {
              ...(trailRow as Trail),
              stops: sortTrailStops((insertedStops as TrailStop[] | null) ?? []),
            };
          }
        }

        // Realtime may already have delivered this trail; merge instead of duplicating
        setAllTrails((prev) => {
          const existing = prev.find((t) => t.id === createdTrail.id);
          const merged: Trail = existing
            ? {
                ...existing,
                ...createdTrail,
                stops:
                  (createdTrail.stops?.length ?? 0) >= (existing.stops?.length ?? 0)
                    ? createdTrail.stops
                    : existing.stops,
              }
            : createdTrail;
          return [merged, ...prev.filter((t) => t.id !== createdTrail.id)];
        });
        setActiveTrailId(createdTrail.id);
        return createdTrail;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not create trail.');
        return null;
      } finally {
        if (isMountedRef.current) {
          setSubmitting(false);
        }
      }
    },
    [city, scout.handle, scout.id],
  );

  const recentCrossedPaths = useMemo(
    () => crossedPaths.filter((ev) => ev.city === city),
    [city, crossedPaths],
  );

  return {
    theme,
    setTheme,
    city,
    setCity,
    activeTab,
    setActiveTab,
    scout,
    scouts,
    updateScoutProfile,
    snaps,
    allTrailsAllCities: allTrails,
    setStatusFlare,
    playerCoords,
    movePlayerTo,
    gpsEnabled,
    toggleGps,
    clearedFogCells,
    fogClearedPct,
    myBreadcrumbs,
    myFootprints: myFootprintsFresh,
    footprintTrails,
    myFlareActive,
    nowTick,
    incomingWave,
    dismissIncomingWave,
    explorers,
    gems: cityGems,
    allGems,
    trails: cityTrails,
    trailRuns,
    activeBlitz,
    recentCrossedPaths,
    crossedPathsToast,
    dismissCrossedPathsToast,
    sendEmojiWave,
    activeTrailId,
    setActiveTrailId,
    selectedGemId,
    setSelectedGemId,
    snapTargetGem,
    setSnapTargetGem: setSnapTarget,
    submitSnap,
    voteWorthDetour,
    voteGemDetour,
    votedGemIds: gemEconomy.votedGemIds,
    recentGemSnaps: gemEconomy.recentGemSnaps,
    snapTargetMode,
    launchSnapForGem,
    huntGemId: gemEconomy.huntGemId,
    setHuntGemId: gemEconomy.setHuntGemId,
    startOrAdvanceTrail,
    createTrail,
    connectionStatus,
    lastEventAt,
    loading,
    submitting,
    error,
    clearError,
    showOnboarding,
    dismissOnboarding,
    refresh,
  };
}
