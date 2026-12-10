import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { AMBIENT_EXPLORER_BLIPS, CITIES } from '../lib/cities';
import { DEMO_BLITZES, DEMO_CROSSED_PATHS, DEMO_GEMS, DEMO_SCOUTS, DEMO_TRAILS } from '../lib/demoSeed';
import {
  analyzeSnapLocally,
  FOG_GRID_COLS,
  FOG_GRID_ROWS,
  fuzzCoordinates,
  getSurroundingFogCells,
  haversineMeters,
  isNearTouristTrap,
} from '../lib/nookUtils';
import type {
  ActiveTab,
  CityBlitz,
  CityName,
  Coordinates,
  CreateTrailInput,
  CrossedPathsEvent,
  Gem,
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

function createLocalDefaultScout(token: string, city: CityName = 'Lisbon'): Scout {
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
  }) => Promise<void>;
  setStatusFlare: (flare: string | null) => Promise<void>;
  playerCoords: Coordinates;
  movePlayerTo: (coords: Coordinates) => void;
  gpsEnabled: boolean;
  toggleGps: () => void;
  clearedFogCells: string[];
  fogClearedPct: number;
  myBreadcrumbs: Coordinates[];
  explorers: PresenceExplorer[];
  gems: Gem[];
  allGems: Gem[];
  trails: Trail[];
  trailRuns: Record<string, TrailRun>;
  activeBlitz: CityBlitz | null;
  recentCrossedPaths: CrossedPathsEvent[];
  crossedPathsToast: CrossedPathsEvent | null;
  dismissCrossedPathsToast: () => void;
  sendEmojiWave: (target: PresenceExplorer, emoji: string) => Promise<void>;
  activeTrailId: string | null;
  setActiveTrailId: (id: string | null) => void;
  selectedGemId: string | null;
  setSelectedGemId: (id: string | null) => void;
  snapTargetGem: Gem | null;
  setSnapTargetGem: (gem: Gem | null) => void;
  submitSnap: (input: SubmitSnapInput) => Promise<SnapSubmissionOutcome | null>;
  voteWorthDetour: (opts: { gemId?: string; trailId?: string }) => Promise<void>;
  startOrAdvanceTrail: (
    trailId: string,
    stepToUnlock?: number,
  ) => Promise<{ completedBonus: number }>;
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
  const [city, setCityState] = useState<CityName>('Lisbon');
  const [activeTab, setActiveTab] = useState<ActiveTab>('radar');
  const [scout, setScout] = useState<Scout>(() =>
    createLocalDefaultScout(clientTokenRef.current, 'Lisbon'),
  );
  const [scouts, setScouts] = useState<Scout[]>(DEMO_SCOUTS);
  const [allGems, setAllGems] = useState<Gem[]>(DEMO_GEMS);
  const [allTrails, setAllTrails] = useState<Trail[]>(DEMO_TRAILS);
  const [trailRuns, setTrailRuns] = useState<Record<string, TrailRun>>({});
  const [blitzes, setBlitzes] = useState<CityBlitz[]>(DEMO_BLITZES);
  const [crossedPaths, setCrossedPaths] = useState<CrossedPathsEvent[]>(DEMO_CROSSED_PATHS);
  const [crossedPathsToast, setCrossedPathsToast] = useState<CrossedPathsEvent | null>(null);

  const [playerCoords, setPlayerCoords] = useState<Coordinates>(CITIES.Lisbon.center);
  const [gpsEnabled, setGpsEnabled] = useState<boolean>(false);
  const [clearedFogByCity, setClearedFogByCity] = useState<Record<CityName, string[]>>({
    Lisbon: getSurroundingFogCells(CITIES.Lisbon.center, 'Lisbon'),
    Kyoto: getSurroundingFogCells(CITIES.Kyoto.center, 'Kyoto'),
    'San Francisco': getSurroundingFogCells(CITIES['San Francisco'].center, 'San Francisco'),
  });
  const [myBreadcrumbs, setMyBreadcrumbs] = useState<Coordinates[]>([CITIES.Lisbon.center]);
  const [livePresence, setLivePresence] = useState<PresenceExplorer[]>([]);

  const [activeTrailId, setActiveTrailId] = useState<string | null>(null);
  const [selectedGemId, setSelectedGemId] = useState<string | null>(null);
  const [snapTargetGem, setSnapTargetGem] = useState<Gem | null>(null);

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
  const lastCrossedScoutRef = useRef<Record<string, number>>({});
  const isMountedRef = useRef(true);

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

      // Upsert or read our anonymous scout
      const { data: existingScout } = await supabase
        .from('scouts')
        .select('*')
        .eq('client_token', token)
        .maybeSingle();

      let currentScout = existingScout as Scout | null;
      if (!currentScout) {
        const defaultScout = createLocalDefaultScout(token, city);
        const { data: createdScout } = await supabase
          .from('scouts')
          .insert({
            client_token: token,
            handle: defaultScout.handle,
            avatar_emoji: defaultScout.avatar_emoji,
            accent_color: defaultScout.accent_color,
            city,
            status_flare: defaultScout.status_flare,
            flare_expires_at: defaultScout.flare_expires_at,
            xp_total: 120,
            xp_weekly: 120,
          })
          .select('*')
          .single();

        if (createdScout) {
          currentScout = createdScout as Scout;
        }
      }

      if (currentScout && isMountedRef.current) {
        setScout(currentScout);
        setCityState((currentScout.city as CityName) || 'Lisbon');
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
      ] = await Promise.all([
        supabase.from('scouts').select('*').order('xp_weekly', { ascending: false }).limit(50),
        supabase.from('gems').select('*').order('created_at', { ascending: false }).limit(120),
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
      ]);

      if (!isMountedRef.current) return;

      if (Array.isArray(scoutsRes.data) && scoutsRes.data.length > 0) {
        setScouts(scoutsRes.data as Scout[]);
      }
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
      if (Array.isArray(blitzRes.data) && blitzRes.data.length > 0) {
        setBlitzes(blitzRes.data as CityBlitz[]);
      }
      if (Array.isArray(crossedRes.data)) {
        setCrossedPaths(crossedRes.data as CrossedPathsEvent[]);
      }
      if (Array.isArray(fogRes.data) && fogRes.data.length > 0) {
        setClearedFogByCity((prev) => {
          const next = { ...prev };
          for (const row of fogRes.data as Array<{ city: CityName; cell_key: string }>) {
            const c = row.city;
            if (c in next && !next[c].includes(row.cell_key)) {
              next[c] = [...next[c], row.cell_key];
            }
          }
          return next;
        });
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

    const dbChannel = client
      .channel('nook-realtime-db')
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
        { event: '*', schema: 'public', table: 'trails' },
        (payload) => {
          if (!active || !isMountedRef.current) return;
          setLastEventAt(payload.commit_timestamp || new Date().toISOString());
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const incoming = payload.new as Trail;
            setAllTrails((prev) => {
              const existing = prev.find((t) => t.id === incoming.id);
              const merged = { ...incoming, stops: existing?.stops ?? [] };
              return [merged, ...prev.filter((t) => t.id !== incoming.id)];
            });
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
            setCrossedPathsToast(ev);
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

  // Realtime Presence channel for live explorers in the active city
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return;
    }

    const client = supabase;
    const channelName = `nook:city:${city.toLowerCase().replace(/\s+/g, '-')}`;
    const presenceChannel = client.channel(channelName, {
      config: { presence: { key: scout.id } },
    });

    presenceChannelRef.current = presenceChannel;

    const syncState = () => {
      const raw = presenceChannel.presenceState<PresenceExplorer>();
      const list: PresenceExplorer[] = [];
      for (const entries of Object.values(raw)) {
        const entry = entries[0];
        if (entry && entry.scoutId !== scout.id && !entry.ghostMode) {
          list.push(entry);
        }
      }
      if (isMountedRef.current) {
        setLivePresence(list);
      }
    };

    presenceChannel
      .on('presence', { event: 'sync' }, syncState)
      .on('presence', { event: 'join' }, syncState)
      .on('presence', { event: 'leave' }, syncState)
      .on('broadcast', { event: 'wave' }, ({ payload }) => {
        if (!isMountedRef.current) return;
        const ev = payload as CrossedPathsEvent | undefined;
        if (ev && (ev.scout_b_id === scout.id || ev.scout_a_id === scout.id)) {
          setCrossedPathsToast(ev);
        }
      })
      .subscribe(async (status) => {
        if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
          const fuzzed = fuzzCoordinates(playerCoords, scout.id);
          await presenceChannel.track({
            scoutId: scout.id,
            handle: scout.handle,
            avatarEmoji: scout.avatar_emoji,
            accentColor: scout.accent_color,
            city,
            lat: fuzzed.lat,
            lng: fuzzed.lng,
            ghostMode: scout.ghost_mode,
            statusFlare: scout.status_flare,
            trailBreadcrumbs: myBreadcrumbs.slice(-8),
            updatedAt: new Date().toISOString(),
          });
        }
      });

    return () => {
      presenceChannelRef.current = null;
      void client.removeChannel(presenceChannel);
    };
    // Rebind when city or scout identity changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, scout.id, scout.handle, scout.avatar_emoji, scout.ghost_mode, scout.status_flare]);

  // Combine live Realtime Presence explorers + ambient city scouts
  const explorers = useMemo<PresenceExplorer[]>(() => {
    const ambient: PresenceExplorer[] = AMBIENT_EXPLORER_BLIPS.filter(
      (a) => a.city === city && !livePresence.some((p) => p.handle === a.handle),
    ).map((a) => ({
      scoutId: a.id,
      handle: a.handle,
      avatarEmoji: a.avatarEmoji,
      accentColor: a.accentColor,
      city: a.city,
      lat: a.lat,
      lng: a.lng,
      ghostMode: false,
      statusFlare: a.statusFlare,
      trailBreadcrumbs: a.trailBreadcrumbs,
      updatedAt: new Date().toISOString(),
    }));
    return [...livePresence, ...ambient];
  }, [city, livePresence]);

  const sendEmojiWave = useCallback(
    async (target: PresenceExplorer, emoji: string): Promise<void> => {
      const event: CrossedPathsEvent = {
        id: `wave-${Date.now()}`,
        city,
        scout_a_id: scout.id,
        scout_a_handle: scout.handle,
        scout_b_id: target.scoutId.startsWith('ambient-') ? null : target.scoutId,
        scout_b_handle: target.handle,
        gem_id: null,
        bonus_xp: 50,
        emoji_wave: emoji,
        created_at: new Date().toISOString(),
      };

      setCrossedPaths((prev) => [event, ...prev].slice(0, 20));
      setCrossedPathsToast(event);
      setScout((prev) => ({
        ...prev,
        xp_total: prev.xp_total + 50,
        xp_weekly: prev.xp_weekly + 50,
        crossed_paths_count: prev.crossed_paths_count + 1,
      }));

      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        const targetId = target.scoutId.startsWith('ambient-') ? null : target.scoutId;
        await supabase.rpc('record_crossed_paths', {
          p_city: city,
          p_scout_a_id: scout.id,
          p_scout_a_handle: scout.handle,
          p_scout_b_id: targetId,
          p_scout_b_handle: target.handle,
          p_gem_id: null,
          p_emoji: emoji,
        });
        await presenceChannelRef.current?.send({
          type: 'broadcast',
          event: 'wave',
          payload: event,
        });
      }
    },
    [city, scout.handle, scout.id],
  );

  const movePlayerTo = useCallback(
    (coords: Coordinates) => {
      setPlayerCoords(coords);
      setMyBreadcrumbs((prev) => [...prev.slice(-11), coords]);

      const newCells = getSurroundingFogCells(coords, city);
      setClearedFogByCity((prev) => {
        const existing = prev[city] ?? [];
        const added = newCells.filter((c) => !existing.includes(c));
        if (added.length === 0) return prev;

        if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
          void supabase
            .from('fog_cells')
            .upsert(
              added.map((cell_key) => ({
                scout_id: scout.id,
                city,
                cell_key,
              })),
              { onConflict: 'scout_id,city,cell_key' },
            );
        }

        return {
          ...prev,
          [city]: [...existing, ...added],
        };
      });

      if (presenceChannelRef.current) {
        const fuzzed = fuzzCoordinates(coords, scout.id);
        void presenceChannelRef.current.track({
          scoutId: scout.id,
          handle: scout.handle,
          avatarEmoji: scout.avatar_emoji,
          accentColor: scout.accent_color,
          city,
          lat: fuzzed.lat,
          lng: fuzzed.lng,
          ghostMode: scout.ghost_mode,
          statusFlare: scout.status_flare,
          trailBreadcrumbs: [...myBreadcrumbs.slice(-7), coords],
          updatedAt: new Date().toISOString(),
        });
      }

      // Crossed Paths proximity check (~110m)
      const now = Date.now();
      for (const other of explorers) {
        const lastTriggered = lastCrossedScoutRef.current[other.scoutId] ?? 0;
        if (now - lastTriggered > 45_000 && haversineMeters(coords, other) <= 115) {
          lastCrossedScoutRef.current[other.scoutId] = now;
          void sendEmojiWave(other, '🙌');
          break;
        }
      }
    },
    [
      city,
      explorers,
      myBreadcrumbs,
      scout.accent_color,
      scout.avatar_emoji,
      scout.ghost_mode,
      scout.handle,
      scout.id,
      scout.status_flare,
      sendEmojiWave,
    ],
  );

  // Real GPS geolocation toggle
  useEffect(() => {
    if (!gpsEnabled || typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        movePlayerTo({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (geoErr) => {
        setError(`GPS unavailable (${geoErr.message}). Tap anywhere on the radar map to walk.`);
        setGpsEnabled(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [gpsEnabled, movePlayerTo]);

  const toggleGps = useCallback(() => {
    setGpsEnabled((prev) => !prev);
  }, []);

  const setCity = useCallback(
    (nextCity: CityName) => {
      setCityState(nextCity);
      const center = CITIES[nextCity].center;
      setPlayerCoords(center);
      setMyBreadcrumbs([center]);
      setSelectedGemId(null);
      setActiveTrailId(null);

      setScout((prev) => ({ ...prev, city: nextCity }));
      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        void supabase.from('scouts').update({ city: nextCity }).eq('id', scout.id);
      }
    },
    [scout.id],
  );

  const updateScoutProfile = useCallback(
    async (updates: {
      handle?: string;
      avatarEmoji?: string;
      accentColor?: string;
      ghostMode?: boolean;
    }): Promise<void> => {
      const normalizedHandle = updates.handle
        ? updates.handle.trim().startsWith('@')
          ? updates.handle.trim().slice(0, 24)
          : `@${updates.handle.trim().slice(0, 23)}`
        : undefined;

      setScout((prev) => ({
        ...prev,
        handle: normalizedHandle ?? prev.handle,
        avatar_emoji: updates.avatarEmoji ?? prev.avatar_emoji,
        accent_color: updates.accentColor ?? prev.accent_color,
        ghost_mode: updates.ghostMode ?? prev.ghost_mode,
      }));

      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (normalizedHandle) dbPatch.handle = normalizedHandle;
        if (updates.avatarEmoji) dbPatch.avatar_emoji = updates.avatarEmoji;
        if (updates.accentColor) dbPatch.accent_color = updates.accentColor;
        if (typeof updates.ghostMode === 'boolean') dbPatch.ghost_mode = updates.ghostMode;

        const { error: updateErr } = await supabase
          .from('scouts')
          .update(dbPatch)
          .eq('id', scout.id);
        if (updateErr) {
          setError(updateErr.message);
        }
      }
    },
    [scout.id],
  );

  const setStatusFlare = useCallback(
    async (flare: string | null): Promise<void> => {
      const expiresAt = flare ? new Date(Date.now() + 20 * 60 * 1000).toISOString() : null;
      setScout((prev) => ({
        ...prev,
        status_flare: flare,
        flare_expires_at: expiresAt,
      }));

      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        await supabase
          .from('scouts')
          .update({
            status_flare: flare,
            flare_expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          })
          .eq('id', scout.id);
      }
    },
    [scout.id],
  );

  const activeBlitz = useMemo<CityBlitz | null>(() => {
    return (
      blitzes.find(
        (b) => b.city === city && b.active && Date.parse(b.ends_at) > Date.now(),
      ) ?? null
    );
  }, [blitzes, city]);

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

  const startOrAdvanceTrail = useCallback(
    async (trailId: string, stepToUnlock?: number): Promise<{ completedBonus: number }> => {
      const trail = allTrails.find((t) => t.id === trailId);
      const totalStops = trail?.stops?.length ?? 3;
      const existing = trailRuns[trailId];
      const currentStep = existing?.unlocked_step ?? 1;
      const nextStep = stepToUnlock ?? currentStep + 1;
      const completed = nextStep > totalStops;

      const updatedRun: TrailRun = {
        id: existing?.id ?? `run-${trailId}`,
        trail_id: trailId,
        scout_id: scout.id,
        unlocked_step: Math.min(totalStops + 1, nextStep),
        completed,
        completed_at: completed ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      };

      setTrailRuns((prev) => ({ ...prev, [trailId]: updatedRun }));

      let completedBonus = 0;
      if (completed && !existing?.completed) {
        completedBonus = trail?.completion_bonus ?? 150;
        setAllTrails((prev) =>
          prev.map((t) =>
            t.id === trailId ? { ...t, completions_count: t.completions_count + 1 } : t,
          ),
        );
        setScout((prev) => ({
          ...prev,
          xp_total: prev.xp_total + completedBonus,
          xp_weekly: prev.xp_weekly + completedBonus,
        }));
      }

      if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
        if (completed) {
          await supabase.rpc('complete_trail_run', {
            p_trail_id: trailId,
            p_scout_id: scout.id,
          });
        } else {
          await supabase.from('trail_runs').upsert(
            {
              trail_id: trailId,
              scout_id: scout.id,
              unlocked_step: updatedRun.unlocked_step,
              completed: false,
              updated_at: updatedRun.updated_at,
            },
            { onConflict: 'trail_id,scout_id' },
          );
        }
      }

      return { completedBonus };
    },
    [allTrails, scout.id, trailRuns],
  );

  const submitSnap = useCallback(
    async (input: SubmitSnapInput): Promise<SnapSubmissionOutcome | null> => {
      setSubmitting(true);
      setError(null);

      try {
        const nearTrap = isNearTouristTrap(input.coords, city);
        const nearbyCount = cityGems.filter(
          (g) => haversineMeters(input.coords, g) <= 150,
        ).length;
        const blitzMultiplier =
          activeBlitz &&
          (!activeBlitz.target_category || activeBlitz.target_category === input.category)
            ? activeBlitz.bonus_multiplier
            : 1;

        let analysis: SnapAnalysisResult | null = null;
        if (isSupabaseConfigured && supabase) {
          try {
            const { data } = await supabase.functions.invoke('analyze-snap', {
              body: {
                title: input.title,
                category: input.category,
                city,
                mode: input.mode,
                nearbyGemCount: nearbyCount,
                nearTouristTrap: nearTrap,
                isFirstDiscovery: input.mode === 'discovery' && nearbyCount === 0,
                blitzMultiplier,
                brightness: input.brightness ?? 0.62,
                saturation: input.saturation ?? 0.65,
                edgeDetail: input.edgeDetail ?? 0.58,
                hourOfDay: new Date().getHours(),
              },
            });
            if (data && typeof data.verified === 'boolean') {
              analysis = data as SnapAnalysisResult;
            }
          } catch {
            // Fall back to local deterministic analyzer
          }
        }

        if (!analysis) {
          analysis = analyzeSnapLocally({
            category: input.category,
            city,
            coords: input.coords,
            existingGems: allGems,
            mode: input.mode,
            blitzMultiplier,
            brightness: input.brightness,
            saturation: input.saturation,
            edgeDetail: input.edgeDetail,
          });
        }

        if (!analysis.verified) {
          setError(analysis.reason ?? 'Snap could not be verified.');
          return null;
        }

        // Upload photo to Supabase Storage if available
        let finalPhotoUrl = input.photoDataUrl ?? null;
        if (isSupabaseConfigured && supabase && input.photoBlob) {
          const ext = input.photoBlob.type === 'image/png' ? 'png' : 'jpg';
          const path = `${city.toLowerCase().replace(/\s+/g, '-')}/${scout.id}-${Date.now()}.${ext}`;
          const { error: uploadErr } = await supabase.storage
            .from('nook-snaps')
            .upload(path, input.photoBlob, {
              contentType: input.photoBlob.type || 'image/jpeg',
              upsert: false,
            });
          if (!uploadErr) {
            const { data: pub } = supabase.storage.from('nook-snaps').getPublicUrl(path);
            if (pub?.publicUrl) {
              finalPhotoUrl = pub.publicUrl;
            }
          }
        }

        let resultingGem: Gem;

        if (input.mode !== 'discovery' && input.targetGemId) {
          const target = allGems.find((g) => g.id === input.targetGemId);
          if (!target) {
            setError('Target gem not found.');
            return null;
          }

          const nextSnapCount = target.snap_count + 1;
          const graduated = nextSnapCount >= 10;
          resultingGem = {
            ...target,
            snap_count: nextSnapCount,
            status: graduated ? 'found_out' : target.status,
            rarity_tier: graduated ? 'tourist_trap' : target.rarity_tier,
            multiplier: graduated ? 0.5 : target.multiplier,
            photo_url: finalPhotoUrl ?? target.photo_url,
          };

          setAllGems((prev) => prev.map((g) => (g.id === target.id ? resultingGem : g)));

          if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
            await supabase.from('gem_snaps').insert({
              gem_id: target.id,
              scout_id: scout.id,
              scout_handle: scout.handle,
              mode: input.mode,
              photo_url: finalPhotoUrl,
              caption: input.caption.trim(),
              vibe_tags: analysis.vibeTags,
              xp_awarded: analysis.totalXp,
            });
            await supabase.rpc('award_scout_xp', {
              p_scout_id: scout.id,
              p_xp: analysis.totalXp,
              p_is_royalty: false,
              p_is_crossed: false,
            });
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
            is_first_discovery: analysis.rarityTier === 'uncharted',
          };

          if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
            const { data: insertedGem, error: gemErr } = await supabase
              .from('gems')
              .insert(newGemPayload)
              .select('*')
              .single();
            if (gemErr || !insertedGem) {
              setError(gemErr?.message ?? 'Failed to save hidden gem.');
              return null;
            }
            resultingGem = insertedGem as Gem;

            await supabase.from('gem_snaps').insert({
              gem_id: resultingGem.id,
              scout_id: scout.id,
              scout_handle: scout.handle,
              mode: 'discovery',
              photo_url: finalPhotoUrl,
              caption: input.caption.trim(),
              vibe_tags: analysis.vibeTags,
              xp_awarded: analysis.totalXp,
            });
            await supabase.rpc('award_scout_xp', {
              p_scout_id: scout.id,
              p_xp: analysis.totalXp,
              p_is_royalty: false,
              p_is_crossed: false,
            });
          } else {
            resultingGem = {
              ...newGemPayload,
              id: `gem-${Date.now()}`,
              created_at: new Date().toISOString(),
            };
          }

          setAllGems((prev) => [resultingGem, ...prev]);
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
      scout.handle,
      scout.id,
      startOrAdvanceTrail,
      trailRuns,
    ],
  );

  const voteWorthDetour = useCallback(
    async ({ gemId, trailId }: { gemId?: string; trailId?: string }): Promise<void> => {
      if (gemId) {
        setAllGems((prev) =>
          prev.map((g) => (g.id === gemId ? { ...g, detour_votes: g.detour_votes + 1 } : g)),
        );
      }
      if (trailId) {
        setAllTrails((prev) =>
          prev.map((t) => (t.id === trailId ? { ...t, detour_votes: t.detour_votes + 1 } : t)),
        );
      }

      if (isSupabaseConfigured && supabase) {
        await supabase.rpc('vote_worth_detour', {
          p_gem_id: gemId ?? null,
          p_trail_id: trailId ?? null,
        });
      }
    },
    [],
  );

  const createTrail = useCallback(
    async (input: CreateTrailInput): Promise<Trail | null> => {
      if (input.stops.length < 2) {
        setError('Add at least 2 stops to publish a mystery trail.');
        return null;
      }
      setSubmitting(true);
      try {
        const completionBonus = 90 + input.stops.length * 40;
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
            xp_reward: 75 + idx * 15,
          })),
        };

        if (isSupabaseConfigured && supabase && !scout.id.startsWith('local-')) {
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
            setError(trailErr?.message ?? 'Could not create trail.');
            return null;
          }

          const stopPayloads = input.stops.map((s, idx) => ({
            trail_id: trailRow.id,
            gem_id: s.gemId,
            stop_order: idx + 1,
            clue_title: s.clueTitle,
            clue_hint: s.clueHint,
            crop_focus_x: s.cropFocusX,
            crop_focus_y: s.cropFocusY,
            lat: s.lat,
            lng: s.lng,
            photo_url: s.photoUrl,
            xp_reward: 75 + idx * 15,
          }));

          const { data: insertedStops } = await supabase
            .from('trail_stops')
            .insert(stopPayloads)
            .select('*');

          createdTrail = {
            ...(trailRow as Trail),
            stops: (insertedStops as TrailStop[]) ?? [],
          };
        }

        setAllTrails((prev) => [createdTrail, ...prev]);
        setActiveTrailId(createdTrail.id);
        return createdTrail;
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
    setStatusFlare,
    playerCoords,
    movePlayerTo,
    gpsEnabled,
    toggleGps,
    clearedFogCells,
    fogClearedPct,
    myBreadcrumbs,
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
    setSnapTargetGem,
    submitSnap,
    voteWorthDetour,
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
