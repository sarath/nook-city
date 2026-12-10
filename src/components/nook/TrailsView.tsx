import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Footprints,
  Lock,
  Navigation,
  Plus,
  Smartphone,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { computeHotColdMetrics } from '../../lib/nookUtils';
import {
  TRAIL_ARRIVAL_RADIUS_M,
  TRAIL_CHECKIN_RADIUS_M,
  TRAIL_COMPLETION_ROYALTY_XP,
  getStopAtStep,
  heartbeatPattern,
  proximityPulseMs,
  relativeBearing,
  sortTrailStops,
} from '../../lib/trails';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import type { Gem, Trail, TrailDifficulty } from '../../types/nook';
import { NookIcon } from '../icons/NookIcons';
import { GemPhotoFrame } from './NookPrimitives';
import { TrailCreatorModal } from './TrailCreatorModal';

interface TrailsViewProps {
  game: UseNookGameResult;
}

const DIFFICULTY_META: Record<
  TrailDifficulty,
  { label: string; bg: string; fg: string }
> = {
  quick: {
    label: 'QUICK',
    bg: 'var(--nook-moss)',
    fg: 'var(--nook-accent-ink)',
  },
  wander: {
    label: 'WANDER',
    bg: 'var(--nook-amber)',
    fg: '#1C1B18',
  },
  deep_cut: {
    label: 'DEEP CUT',
    bg: 'var(--nook-dusk)',
    fg: '#FFFDF8',
  },
};

const VOTED_TRAILS_KEY = 'nook-trail-detour-votes';

function readVotedTrails(): string[] {
  try {
    const raw = window.localStorage.getItem(VOTED_TRAILS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function writeVotedTrails(ids: string[]): void {
  try {
    window.localStorage.setItem(VOTED_TRAILS_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    // storage unavailable: vote still counts, just not remembered
  }
}

function getZoneBadgeStyle(zoneLabel: string): { bg: string; fg: string } {
  switch (zoneLabel) {
    case 'RIGHT HERE!':
      return { bg: 'var(--nook-moss)', fg: 'var(--nook-accent-ink)' };
    case 'BURNING HOT':
      return { bg: 'var(--nook-accent)', fg: 'var(--nook-accent-ink)' };
    case 'HOTTER':
      return { bg: 'var(--nook-amber)', fg: '#1C1B18' };
    case 'WARM':
      return { bg: 'var(--nook-dusk)', fg: '#FFFDF8' };
    default:
      return { bg: 'var(--nook-surface-alt)', fg: 'var(--nook-muted)' };
  }
}

function playSonarChime(audioCtx: AudioContext, warmthPct: number): void {
  try {
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    const frequency = 360 + (warmthPct / 100) * 520;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(frequency * 1.18, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } catch {
    // Ignore audio playback errors in restricted environments
  }
}

const canVibrate = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

type OrientationEventWithCompass = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
};

type OrientationPermissionCtor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

/**
 * Live phone compass heading (degrees clockwise from north) where supported.
 * iOS needs an explicit permission tap; Android/Chrome streams deviceorientationabsolute.
 */
function useDeviceHeading(): {
  heading: number | null;
  needsPermission: boolean;
  requestPermission: () => void;
} {
  const [heading, setHeading] = useState<number | null>(null);
  const [enabled, setEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return false;
    return typeof (DeviceOrientationEvent as OrientationPermissionCtor).requestPermission !== 'function';
  });
  const needsPermission =
    !enabled &&
    typeof window !== 'undefined' &&
    typeof DeviceOrientationEvent !== 'undefined' &&
    typeof (DeviceOrientationEvent as OrientationPermissionCtor).requestPermission === 'function';

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const handler = (event: Event) => {
      const e = event as OrientationEventWithCompass;
      if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        setHeading(e.webkitCompassHeading);
      } else if (e.absolute && typeof e.alpha === 'number') {
        setHeading((360 - e.alpha) % 360);
      }
    };
    const absoluteEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(absoluteEvent, handler);
    return () => window.removeEventListener(absoluteEvent, handler);
  }, [enabled]);

  const requestPermission = useCallback(() => {
    const ctor = DeviceOrientationEvent as OrientationPermissionCtor;
    if (typeof ctor.requestPermission !== 'function') {
      setEnabled(true);
      return;
    }
    ctor
      .requestPermission()
      .then((res) => setEnabled(res === 'granted'))
      .catch(() => setEnabled(false));
  }, []);

  return { heading, needsPermission, requestPermission };
}

interface ActiveTrailRunnerProps {
  trail: Trail;
  game: UseNookGameResult;
}

function ActiveTrailRunner({ trail, game }: ActiveTrailRunnerProps) {
  const [sonarOn, setSonarOn] = useState(false);
  const [hapticsOn, setHapticsOn] = useState<boolean>(canVibrate);
  const [completionBanner, setCompletionBanner] = useState<number | null>(null);
  const [unlockBanner, setUnlockBanner] = useState<{ step: number; xp: number } | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const autoUnlockKeyRef = useRef<string | null>(null);
  const { heading, needsPermission, requestPermission } = useDeviceHeading();

  const stops = useMemo(() => sortTrailStops(trail.stops), [trail.stops]);
  const totalStops = stops.length;
  const run = game.trailRuns[trail.id];
  const currentStep = run?.unlocked_step ?? 1;
  const isCompleted = Boolean(
    run?.completed || (totalStops > 0 && currentStep > totalStops),
  );
  const isAuthor = Boolean(trail.creator_scout_id && trail.creator_scout_id === game.scout.id);

  const activeStop = useMemo(() => {
    if (isCompleted || totalStops === 0) return null;
    return getStopAtStep(stops, Math.min(currentStep, totalStops));
  }, [currentStep, isCompleted, stops, totalStops]);

  const metrics = useMemo(() => {
    if (!activeStop) return null;
    return computeHotColdMetrics(game.playerCoords, activeStop);
  }, [activeStop, game.playerCoords]);

  const matchedGem: Gem | null = useMemo(() => {
    if (!activeStop?.gem_id) return null;
    return game.allGems.find((g) => g.id === activeStop.gem_id) ?? null;
  }, [activeStop?.gem_id, game.allGems]);

  // The clue frame never exposes the real gem title (alt text included): only the cropped detail.
  const clueFrameGem: Pick<
    Gem,
    'title' | 'category' | 'photo_url' | 'rarity_tier' | 'total_xp'
  > | null = useMemo(() => {
    if (!activeStop) return null;
    return {
      title: `Cropped clue for stop ${activeStop.stop_order}`,
      category: matchedGem?.category ?? 'quirky-spot',
      photo_url: activeStop.photo_url ?? matchedGem?.photo_url ?? null,
      rarity_tier: 'hidden_gem',
      total_xp: activeStop.xp_reward,
    };
  }, [activeStop, matchedGem]);

  // Latest proximity values for the feedback loop (avoids restarting timers on every GPS tick)
  const feedbackRef = useRef<{ warmth: number; pulseMs: number }>({ warmth: 0, pulseMs: 2200 });
  useEffect(() => {
    feedbackRef.current = metrics
      ? { warmth: metrics.warmthPct, pulseMs: proximityPulseMs(metrics.distanceMeters) }
      : { warmth: 0, pulseMs: 2200 };
  }, [metrics]);

  // Hot & Cold heartbeat: haptic "lub-dub" + optional sonar chime, faster as you close in
  useEffect(() => {
    if ((!sonarOn && !hapticsOn) || !activeStop || isCompleted) return;

    if (sonarOn && (!audioCtxRef.current || audioCtxRef.current.state === 'closed')) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        try {
          audioCtxRef.current = new AudioCtor();
        } catch {
          audioCtxRef.current = null;
        }
      }
    }

    let timeoutId: number | null = null;
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const { warmth, pulseMs } = feedbackRef.current;
      const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
      if (visible) {
        if (sonarOn && audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          playSonarChime(audioCtxRef.current, warmth);
        }
        if (hapticsOn && canVibrate()) {
          try {
            navigator.vibrate(heartbeatPattern(warmth));
          } catch {
            // vibration blocked (no user activation yet)
          }
        }
      }
      timeoutId = window.setTimeout(tick, pulseMs);
    };
    tick();

    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (canVibrate()) {
        try {
          navigator.vibrate(0);
        } catch {
          // ignore
        }
      }
    };
  }, [activeStop, hapticsOn, isCompleted, sonarOn]);

  // Clean up AudioContext on unmount
  useEffect(() => {
    return () => {
      try {
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          void audioCtxRef.current.close();
        }
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  const completedCount = isCompleted
    ? totalStops
    : Math.max(0, Math.min(currentStep - 1, totalStops));
  const progressPct =
    totalStops > 0 ? Math.round((completedCount / totalStops) * 100) : 0;

  const advanceStop = useCallback(async () => {
    if (advancing) return;
    setAdvancing(true);
    try {
      const clearedStep = currentStep;
      const res = await game.startOrAdvanceTrail(trail.id, currentStep + 1);
      if ((res.unlockedStep ?? clearedStep) <= clearedStep) return;
      if (res.completedBonus > 0) {
        setCompletionBanner(res.completedBonus);
        setUnlockBanner(null);
        setSonarOn(false);
      } else {
        setUnlockBanner({ step: clearedStep + 1, xp: res.stopXp ?? 0 });
      }
      if (canVibrate()) {
        try {
          navigator.vibrate([80, 60, 160]);
        } catch {
          // ignore
        }
      }
    } finally {
      setAdvancing(false);
    }
  }, [advancing, currentStep, game, trail.id]);

  // Arriving within range unlocks the next clue automatically (once per step)
  useEffect(() => {
    if (!metrics || !activeStop || isCompleted) return;
    if (metrics.distanceMeters > TRAIL_ARRIVAL_RADIUS_M) return;
    const key = `${trail.id}:${currentStep}`;
    if (autoUnlockKeyRef.current === key) return;
    autoUnlockKeyRef.current = key;
    void advanceStop();
  }, [activeStop, advanceStop, currentStep, isCompleted, metrics, trail.id]);

  useEffect(() => {
    if (!unlockBanner) return;
    const id = window.setTimeout(() => setUnlockBanner(null), 4000);
    return () => window.clearTimeout(id);
  }, [unlockBanner]);

  const handleSnapClue = () => {
    if (activeStop?.gem_id) {
      const target =
        game.allGems.find((g) => g.id === activeStop.gem_id) ?? null;
      game.setSnapTargetGem(target);
    } else {
      game.setSnapTargetGem(null);
    }
    game.setActiveTab('camera');
  };

  // Demo / no-GPS: walk the simulated scout ~55% of the way toward the clue
  const handleWalkCloser = () => {
    if (!activeStop || !metrics) return;
    if (metrics.distanceMeters <= 70) {
      game.movePlayerTo({ lat: activeStop.lat, lng: activeStop.lng });
      return;
    }
    const f = 0.55;
    game.movePlayerTo({
      lat: game.playerCoords.lat + (activeStop.lat - game.playerCoords.lat) * f,
      lng: game.playerCoords.lng + (activeStop.lng - game.playerCoords.lng) * f,
    });
  };

  const zoneStyle = metrics ? getZoneBadgeStyle(metrics.zoneLabel) : null;
  const canCheckIn = Boolean(metrics && metrics.distanceMeters <= TRAIL_CHECKIN_RADIUS_M);
  const pulseMs = metrics ? proximityPulseMs(metrics.distanceMeters) : 2200;
  const arrowDeg = metrics ? relativeBearing(metrics.bearingDeg, heading) : 0;

  return (
    <section
      aria-label="Active Trail Runner"
      className="nook-card overflow-hidden border-2 border-[var(--nook-border)]"
    >
      {/* Runner Header */}
      <div className="border-b-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-accent)] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--nook-accent-ink)]">
                Active Hunt
              </span>
              <span className="text-xs font-bold text-[var(--nook-muted)]">
                by {trail.creator_handle}
              </span>
            </div>
            <h2 className="mt-1 text-lg font-extrabold tracking-tight text-[var(--nook-ink)]">
              {trail.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => game.setActiveTrailId(null)}
            aria-label="Close active trail runner"
            className="nook-pill flex h-8 w-8 shrink-0 items-center justify-center bg-[var(--nook-surface)] text-[var(--nook-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Stop Progress Bar */}
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-xs font-extrabold">
            <span className="text-[var(--nook-ink)]">
              {isCompleted
                ? 'Completed!'
                : `Stop ${Math.min(currentStep, Math.max(1, totalStops))} of ${totalStops}`}
            </span>
            <span className="font-mono-tabular text-[var(--nook-muted)]">
              {progressPct}%
            </span>
          </div>
          <div
            className="h-2.5 w-full overflow-hidden rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={isCompleted ? 100 : progressPct}
          >
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${isCompleted ? 100 : Math.max(4, progressPct)}%`,
                backgroundColor: isCompleted
                  ? 'var(--nook-moss)'
                  : 'var(--nook-accent)',
              }}
            />
          </div>
        </div>

        {/* Breadcrumbs: cleared stops revealed, only the next one active, the rest a mystery */}
        {stops.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {stops.map((stop, idx) => {
              const step = idx + 1;
              const done = isCompleted || step < currentStep;
              const isCurrent = !isCompleted && step === currentStep;
              if (done) {
                return (
                  <span
                    key={stop.id}
                    className="font-mono-tabular inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-moss)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--nook-accent-ink)]"
                  >
                    <Check className="h-3 w-3" />
                    <span>
                      #{step} {stop.clue_title}
                    </span>
                  </span>
                );
              }
              if (isCurrent) {
                return (
                  <span
                    key={stop.id}
                    className="font-mono-tabular inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-amber)] px-2.5 py-0.5 text-[11px] font-extrabold text-[#1C1B18]"
                  >
                    <NookIcon name="compass" size={12} />
                    <span>Stop #{step} Active</span>
                  </span>
                );
              }
              return (
                <span
                  key={stop.id}
                  className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--nook-border)] bg-[var(--nook-surface)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--nook-muted)]"
                >
                  <Lock className="h-3 w-3" />
                  <span>??? Mystery Stop</span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Body: Completed State or Active Stop Card */}
      <div className="space-y-4 p-4">
        {unlockBanner && !isCompleted && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border-2 border-[var(--nook-border)] bg-[var(--nook-moss)] px-3 py-2 text-xs font-extrabold text-[var(--nook-accent-ink)] shadow-[0_2px_0_var(--nook-shadow)]"
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              Stop #{unlockBanner.step - 1} cleared
              {unlockBanner.xp > 0 ? ` · +${unlockBanner.xp} XP` : ''} — clue #{unlockBanner.step} unlocked!
            </span>
          </div>
        )}

        {isCompleted ? (
          <div className="rounded-2xl border-2 border-[var(--nook-border)] bg-[var(--nook-moss)]/15 p-4 text-center">
            <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-[var(--nook-border)] bg-[var(--nook-moss)] text-[var(--nook-accent-ink)] shadow-[0_2px_0_var(--nook-shadow)]">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="text-base font-extrabold text-[var(--nook-ink)]">
              Trail Complete!
            </h3>
            <p className="mt-1 text-xs font-medium text-[var(--nook-muted)]">
              You unlocked all {totalStops} stops on {trail.title}
              {completionBanner
                ? ` and earned +${completionBanner} XP!`
                : '. Completion bonus already banked.'}
            </p>
            {!isAuthor && (
              <p className="mt-1 text-[11px] font-bold text-[var(--nook-muted)]">
                {trail.creator_handle} earned +{TRAIL_COMPLETION_ROYALTY_XP} XP in trail royalties.
              </p>
            )}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => game.setActiveTrailId(null)}
                className="nook-pill bg-[var(--nook-surface)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--nook-ink)]"
              >
                Browse More Trails
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompletionBanner(null);
                  autoUnlockKeyRef.current = null;
                  void game.startOrAdvanceTrail(trail.id, 1);
                }}
                className="nook-pill bg-[var(--nook-amber)] px-3.5 py-1.5 text-xs font-extrabold text-[#1C1B18]"
              >
                Replay Hunt
              </button>
            </div>
          </div>
        ) : activeStop && clueFrameGem && metrics && zoneStyle ? (
          <>
            {/* Cropped Photo Clue */}
            <div className="space-y-2">
              <div className="relative">
                <GemPhotoFrame
                  gem={clueFrameGem}
                  zoomed
                  cropFocusX={activeStop.crop_focus_x}
                  cropFocusY={activeStop.crop_focus_y}
                  showBadges={false}
                  heightClass="h-36"
                />
                <span className="font-mono-tabular pointer-events-none absolute left-2.5 top-2.5 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface)]/95 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[var(--nook-ink)] shadow-[0_2px_0_var(--nook-shadow)]">
                  CROPPED CLUE
                </span>
                <span className="font-mono-tabular pointer-events-none absolute right-2.5 top-2.5 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-accent)] px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--nook-accent-ink)] shadow-[0_2px_0_var(--nook-shadow)]">
                  +{activeStop.xp_reward} XP
                </span>
                <span className="font-mono-tabular pointer-events-none absolute bottom-2.5 left-2.5 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-ink)] px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--nook-surface)]">
                  {metrics.distanceMeters}m away
                </span>
              </div>

              <div>
                <h3 className="text-base font-extrabold tracking-tight text-[var(--nook-ink)]">
                  {activeStop.clue_title}
                </h3>
                <p className="mt-0.5 text-sm leading-snug text-[var(--nook-muted)]">
                  {activeStop.clue_hint}
                </p>
              </div>
            </div>

            {/* Hot & Cold Proximity Compass */}
            <div className="rounded-2xl border-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {/* Proximity ring pulses faster as you close in; arrow points at the clue */}
                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="animate-radar-ring absolute inset-1 rounded-full border-2"
                      style={{ borderColor: zoneStyle.bg, animationDuration: `${pulseMs}ms` }}
                    />
                    <span
                      aria-hidden="true"
                      className="animate-radar-ring absolute inset-1 rounded-full border-2"
                      style={{
                        borderColor: zoneStyle.bg,
                        animationDuration: `${pulseMs}ms`,
                        animationDelay: `${Math.round(pulseMs / 2)}ms`,
                      }}
                    />
                    <div
                      className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[var(--nook-border)] bg-[var(--nook-surface)] shadow-[0_2px_0_var(--nook-shadow)]"
                      role="img"
                      aria-label={`Clue is ${metrics.distanceMeters} meters ${metrics.cardinal}`}
                    >
                      <div
                        className="transition-transform duration-300"
                        style={{ transform: `rotate(${arrowDeg}deg)` }}
                      >
                        <Navigation
                          className="h-5 w-5"
                          style={{
                            color: 'var(--nook-accent)',
                            fill: 'var(--nook-accent)',
                            transform: 'rotate(-45deg)',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="font-mono-tabular inline-flex items-center rounded-full border-[1.5px] border-[var(--nook-border)] px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider shadow-[0_1px_0_var(--nook-shadow)]"
                        style={{
                          backgroundColor: zoneStyle.bg,
                          color: zoneStyle.fg,
                        }}
                      >
                        {metrics.zoneLabel}
                      </span>
                      <span className="font-mono-tabular text-sm font-extrabold text-[var(--nook-ink)]">
                        {metrics.distanceMeters}m {metrics.cardinal}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-[var(--nook-muted)]">
                      {heading !== null
                        ? 'Arrow follows your phone compass.'
                        : 'Arrow is north-up.'}{' '}
                      Clue unlocks within {TRAIL_ARRIVAL_RADIUS_M}m.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {canVibrate() && (
                    <button
                      type="button"
                      onClick={() => setHapticsOn((prev) => !prev)}
                      aria-pressed={hapticsOn}
                      className={`nook-pill inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold ${
                        hapticsOn
                          ? 'bg-[var(--nook-accent)] text-[var(--nook-accent-ink)]'
                          : 'bg-[var(--nook-surface)] text-[var(--nook-ink)]'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      <span>Heartbeat</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSonarOn((prev) => !prev)}
                    aria-pressed={sonarOn}
                    className={`nook-pill inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-extrabold ${
                      sonarOn
                        ? 'bg-[var(--nook-accent)] text-[var(--nook-accent-ink)]'
                        : 'bg-[var(--nook-surface)] text-[var(--nook-ink)]'
                    }`}
                  >
                    {sonarOn ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span>Sonar</span>
                  </button>
                  {needsPermission && (
                    <button
                      type="button"
                      onClick={requestPermission}
                      className="nook-pill inline-flex items-center gap-1.5 bg-[var(--nook-surface)] px-3 py-1.5 text-xs font-extrabold text-[var(--nook-ink)]"
                    >
                      <NookIcon name="compass" size={14} />
                      <span>Compass</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Warmth Progress Bar */}
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[var(--nook-muted)]">
                  <span>Signal Warmth</span>
                  <span className="font-mono-tabular text-[var(--nook-ink)]">
                    {metrics.warmthPct}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface)]">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${metrics.warmthPct}%`,
                      backgroundColor: zoneStyle.bg,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => game.setActiveTab('radar')}
                className="nook-button inline-flex items-center justify-center gap-2 bg-[var(--nook-surface-alt)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--nook-ink)]"
              >
                <NookIcon name="radar" size={16} />
                <span>Ping on Radar</span>
              </button>

              <button
                type="button"
                onClick={handleSnapClue}
                className="nook-button inline-flex items-center justify-center gap-2 bg-[var(--nook-amber)] px-3.5 py-2.5 text-xs font-extrabold text-[#1C1B18]"
              >
                <NookIcon name="shutter" size={16} />
                <span>Snap Clue to Unlock</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canCheckIn || advancing}
                onClick={() => void advanceStop()}
                className="nook-button inline-flex flex-1 items-center justify-center gap-1.5 bg-[var(--nook-moss)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--nook-accent-ink)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Check className="h-4 w-4" />
                <span>
                  {canCheckIn
                    ? `Check-in Stop (+${activeStop.xp_reward} XP)`
                    : `Get within ${TRAIL_CHECKIN_RADIUS_M}m to check in`}
                </span>
              </button>

              {!game.gpsEnabled && (
                <button
                  type="button"
                  disabled={advancing}
                  onClick={handleWalkCloser}
                  className="nook-pill inline-flex items-center gap-1 bg-[var(--nook-surface-alt)] px-3 py-2 text-[11px] font-extrabold text-[var(--nook-ink)]"
                  title="GPS is off: move your simulated scout toward the clue"
                >
                  <Footprints className="h-3.5 w-3.5" />
                  <span>Walk closer</span>
                </button>
              )}
            </div>

            {/* Locked Future Stops */}
            {totalStops > currentStep && (
              <div className="space-y-1.5 pt-1">
                {stops.slice(currentStep).map((futureStop, idx) => (
                  <div
                    key={futureStop.id}
                    className="flex items-center justify-between rounded-xl border border-dashed border-[var(--nook-border)] bg-[var(--nook-surface-alt)]/60 px-3 py-2 text-xs font-bold text-[var(--nook-muted)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Lock className="h-3.5 w-3.5" />
                      <span>??? Mystery Stop</span>
                    </span>
                    <span className="font-mono-tabular text-[10px]">
                      Stop #{currentStep + idx + 1} · +{futureStop.xp_reward} XP
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-xs font-medium text-[var(--nook-muted)]">
            Loading this trail&apos;s stops…
          </p>
        )}
      </div>
    </section>
  );
}

export function TrailsView({ game }: TrailsViewProps) {
  const [showCreator, setShowCreator] = useState(false);
  const [votedTrailIds, setVotedTrailIds] = useState<string[]>(readVotedTrails);

  const activeTrail = useMemo(
    () =>
      game.activeTrailId
        ? game.trails.find((t) => t.id === game.activeTrailId) ?? null
        : null,
    [game.activeTrailId, game.trails],
  );

  const myTrails = useMemo(
    () => game.trails.filter((t) => t.creator_scout_id && t.creator_scout_id === game.scout.id),
    [game.scout.id, game.trails],
  );
  const myTrailCompletions = myTrails.reduce((sum, t) => sum + t.completions_count, 0);
  const myTrailVotes = myTrails.reduce((sum, t) => sum + t.detour_votes, 0);

  const startHunt = (trail: Trail) => {
    game.setActiveTrailId(trail.id);
    if (!game.trailRuns[trail.id] && (trail.stops?.length ?? 0) > 0) {
      // Persist the run (trail_runs) at stop 1 so progress survives reloads/devices
      void game.startOrAdvanceTrail(trail.id, 1);
    }
  };

  const handleVote = (trail: Trail) => {
    if (votedTrailIds.includes(trail.id)) return;
    const next = [...votedTrailIds, trail.id];
    setVotedTrailIds(next);
    writeVotedTrails(next);
    void game.voteWorthDetour({ trailId: trail.id });
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border-2 border-[var(--nook-border)] bg-[var(--nook-amber)] text-[#1C1B18] shadow-[0_2px_0_var(--nook-shadow)]">
            <NookIcon name="trail" size={20} />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--nook-ink)]">
              Mystery Trails
            </h1>
            <p className="text-xs font-medium text-[var(--nook-muted)]">
              Follow cropped photo clues across {game.city}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreator(true)}
          className="nook-button inline-flex items-center gap-1.5 bg-[var(--nook-accent)] px-3.5 py-2 text-xs font-extrabold text-[var(--nook-accent-ink)]"
        >
          <Plus className="h-4 w-4" />
          <span>Drop Trail</span>
        </button>
      </div>

      {/* Trail Royalties summary for authors */}
      {(myTrails.length > 0 || game.scout.detour_royalties > 0) && (
        <div className="nook-card flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <NookIcon name="crown" size={18} />
            <span className="text-xs font-extrabold text-[var(--nook-ink)]">Trail Royalties</span>
          </div>
          <div className="font-mono-tabular flex flex-wrap items-center gap-3 text-[11px] font-bold text-[var(--nook-muted)]">
            <span>
              {myTrails.length} {myTrails.length === 1 ? 'trail' : 'trails'} dropped
            </span>
            <span>{myTrailCompletions} completions</span>
            <span>↑ {myTrailVotes}</span>
            <span className="rounded-full border border-[var(--nook-border)] bg-[var(--nook-moss)] px-2 py-0.5 text-[var(--nook-accent-ink)]">
              +{game.scout.detour_royalties} XP earned
            </span>
          </div>
        </div>
      )}

      {/* Active Trail Runner */}
      {activeTrail && <ActiveTrailRunner key={activeTrail.id} trail={activeTrail} game={game} />}

      {/* Available Mystery Trails */}
      <section aria-label="Available Mystery Trails" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--nook-muted)]">
            Available Mystery Trails ({game.trails.length})
          </h2>
          <span className="font-mono-tabular text-[11px] font-bold text-[var(--nook-muted)]">
            {game.city}
          </span>
        </div>

        {game.trails.length === 0 ? (
          <div className="nook-card p-6 text-center">
            <p className="text-sm font-bold text-[var(--nook-ink)]">
              No mystery trails in {game.city} yet.
            </p>
            <p className="mt-1 text-xs text-[var(--nook-muted)]">
              String together 2–5 hidden corners and challenge other scouts.
            </p>
            <button
              type="button"
              onClick={() => setShowCreator(true)}
              className="nook-button mt-3 inline-flex items-center gap-1.5 bg-[var(--nook-accent)] px-4 py-2 text-xs font-extrabold text-[var(--nook-accent-ink)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Drop Trail</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {game.trails.map((trail) => {
              const diff = DIFFICULTY_META[trail.difficulty] ?? DIFFICULTY_META.wander;
              const stopCount = trail.stops?.length ?? 0;
              const existingRun = game.trailRuns[trail.id];
              const isActive = game.activeTrailId === trail.id;
              const isMine = Boolean(trail.creator_scout_id && trail.creator_scout_id === game.scout.id);
              const hasVoted = votedTrailIds.includes(trail.id);
              const runDone = Boolean(existingRun?.completed);
              const everDone = runDone || Boolean(existingRun?.completed_at);
              const runStep = existingRun ? Math.min(existingRun.unlocked_step, Math.max(1, stopCount)) : 0;

              return (
                <article
                  key={trail.id}
                  className={`nook-card p-4 transition-colors ${
                    isActive ? 'ring-2 ring-[var(--nook-accent)]' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="font-mono-tabular inline-flex items-center rounded-full border-[1.5px] border-[var(--nook-border)] px-2 py-0.5 text-[10px] font-extrabold tracking-wider"
                          style={{ backgroundColor: diff.bg, color: diff.fg }}
                        >
                          {diff.label}
                        </span>
                        <span className="rounded-full border border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-2 py-0.5 text-[10px] font-bold text-[var(--nook-ink)]">
                          {trail.district}
                        </span>
                        <span className="font-mono-tabular text-[11px] font-bold text-[var(--nook-muted)]">
                          {isMine ? 'your trail' : trail.creator_handle}
                        </span>
                        {everDone && (
                          <span className="font-mono-tabular inline-flex items-center gap-1 rounded-full border border-[var(--nook-border)] bg-[var(--nook-moss)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--nook-accent-ink)]">
                            <Check className="h-3 w-3" /> DONE
                          </span>
                        )}
                        {existingRun && !runDone && stopCount > 0 && (
                          <span className="font-mono-tabular rounded-full border border-dashed border-[var(--nook-border)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--nook-ink)]">
                            STOP {runStep}/{stopCount}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-1.5 text-base font-extrabold tracking-tight text-[var(--nook-ink)]">
                        {trail.title}
                      </h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--nook-muted)]">
                        {trail.description}
                      </p>
                    </div>

                    <span className="font-mono-tabular shrink-0 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-accent)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--nook-accent-ink)] shadow-[0_2px_0_var(--nook-shadow)]">
                      +{trail.completion_bonus} XP
                    </span>
                  </div>

                  {/* Metadata & Actions */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--nook-border)]/25 pt-3">
                    <div className="font-mono-tabular flex flex-wrap items-center gap-3 text-[11px] font-bold text-[var(--nook-muted)]">
                      <span>
                        {stopCount} {stopCount === 1 ? 'stop' : 'stops'}
                      </span>
                      <span>
                        {trail.completions_count} {trail.completions_count === 1 ? 'completion' : 'completions'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={hasVoted || isMine}
                        aria-pressed={hasVoted}
                        onClick={() => handleVote(trail)}
                        title={isMine ? 'You cannot upvote your own trail' : undefined}
                        className={`nook-pill inline-flex items-center gap-1 px-3 py-1.5 text-xs font-extrabold disabled:cursor-default ${
                          hasVoted
                            ? 'bg-[var(--nook-moss)] text-[var(--nook-accent-ink)]'
                            : 'bg-[var(--nook-surface-alt)] text-[var(--nook-ink)]'
                        } ${isMine ? 'opacity-60' : ''}`}
                      >
                        <NookIcon name="detour-up" size={14} />
                        <span>Worth the detour ({trail.detour_votes})</span>
                      </button>

                      <button
                        type="button"
                        disabled={stopCount === 0}
                        onClick={() => startHunt(trail)}
                        className="nook-button inline-flex items-center gap-1.5 bg-[var(--nook-accent)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--nook-accent-ink)] disabled:opacity-50"
                      >
                        <NookIcon name="compass" size={14} />
                        <span>
                          {isActive
                            ? 'Hunting'
                            : runDone
                              ? 'View'
                              : existingRun
                                ? 'Resume'
                                : 'Start Hunt'}
                        </span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {showCreator && (
        <TrailCreatorModal game={game} onClose={() => setShowCreator(false)} />
      )}
    </div>
  );
}
