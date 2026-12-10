import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Lock,
  Navigation,
  Plus,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { computeHotColdMetrics } from '../../lib/nookUtils';
import type { UseNookGameResult } from '../../hooks/useNookGame';
import type { Gem, Trail, TrailDifficulty, TrailStop } from '../../types/nook';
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

interface ActiveTrailRunnerProps {
  trail: Trail;
  game: UseNookGameResult;
}

function ActiveTrailRunner({ trail, game }: ActiveTrailRunnerProps) {
  const [sonarOn, setSonarOn] = useState(false);
  const [completionBanner, setCompletionBanner] = useState<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const stops = useMemo(
    () => [...(trail.stops ?? [])].sort((a, b) => a.stop_order - b.stop_order),
    [trail.stops],
  );
  const totalStops = stops.length;
  const run = game.trailRuns[trail.id];
  const currentStep = run?.unlocked_step ?? 1;
  const isCompleted = Boolean(
    run?.completed || (totalStops > 0 && currentStep > totalStops),
  );

  const activeStop: TrailStop | null = useMemo(() => {
    if (isCompleted || totalStops === 0) return null;
    return (
      stops.find((s) => s.stop_order === currentStep) ??
      stops[Math.min(currentStep - 1, totalStops - 1)] ??
      null
    );
  }, [currentStep, isCompleted, stops, totalStops]);

  const metrics = useMemo(() => {
    if (!activeStop) return null;
    return computeHotColdMetrics(game.playerCoords, activeStop);
  }, [activeStop, game.playerCoords]);

  const matchedGem: Gem | null = useMemo(() => {
    if (!activeStop?.gem_id) return null;
    return game.allGems.find((g) => g.id === activeStop.gem_id) ?? null;
  }, [activeStop?.gem_id, game.allGems]);

  const clueFrameGem: Pick<
    Gem,
    'title' | 'category' | 'photo_url' | 'rarity_tier' | 'total_xp'
  > | null = useMemo(() => {
    if (!activeStop) return null;
    if (matchedGem) return matchedGem;
    return {
      title: activeStop.clue_title,
      category: 'quirky-spot',
      photo_url: activeStop.photo_url,
      rarity_tier: 'hidden_gem',
      total_xp: activeStop.xp_reward,
    };
  }, [activeStop, matchedGem]);

  // Manage Web Audio sonar chime loop when enabled
  useEffect(() => {
    if (!sonarOn || !metrics || isCompleted) {
      return;
    }

    let intervalId: number | null = null;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) {
        setSonarOn(false);
        return;
      }
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtor();
      }
      const ctx = audioCtxRef.current;
      playSonarChime(ctx, metrics.warmthPct);

      const cadenceMs = Math.max(450, 2100 - metrics.warmthPct * 15);
      intervalId = window.setInterval(() => {
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          playSonarChime(audioCtxRef.current, metrics.warmthPct);
        }
      }, cadenceMs);
    } catch {
      setSonarOn(false);
    }

    return () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
    };
  }, [isCompleted, metrics, sonarOn]);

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

  const handleAdvanceStop = async () => {
    const res = await game.startOrAdvanceTrail(trail.id, currentStep + 1);
    if (res.completedBonus > 0) {
      setCompletionBanner(res.completedBonus);
      setSonarOn(false);
    }
  };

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

  const zoneStyle = metrics ? getZoneBadgeStyle(metrics.zoneLabel) : null;
  const canCheckIn = Boolean(metrics && metrics.distanceMeters <= 140);

  return (
    <section
      aria-label="Active Trail Runner"
      className="nook-card overflow-hidden border-2 border-[var(--nook-border)]"
    >
      {/* Runner Header */}
      <div className="border-b-2 border-[var(--nook-border)] bg-[var(--nook-surface-alt)] px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div>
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
          <div className="h-2.5 w-full overflow-hidden rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-surface)]">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${isCompleted ? 100 : Math.max(8, progressPct)}%`,
                backgroundColor: isCompleted
                  ? 'var(--nook-moss)'
                  : 'var(--nook-accent)',
              }}
            />
          </div>
        </div>

        {/* Progressive Mystery Reveal Pills */}
        {stops.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {stops.map((stop) => {
              const done = isCompleted || stop.stop_order < currentStep;
              const isCurrent = !isCompleted && stop.stop_order === currentStep;
              if (done) {
                return (
                  <span
                    key={stop.id}
                    className="font-mono-tabular inline-flex items-center gap-1 rounded-full border-[1.5px] border-[var(--nook-border)] bg-[var(--nook-moss)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--nook-accent-ink)]"
                  >
                    <Check className="h-3 w-3" />
                    <span>
                      #{stop.stop_order} {stop.clue_title}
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
                    <span>Stop #{stop.stop_order} Active</span>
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
                : ` (+${trail.completion_bonus} XP completion bonus).`}
            </p>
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
                  {/* Pulsing Proximity Ring + Rotating Compass Arrow */}
                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="animate-radar-ring absolute inset-1 rounded-full border-2"
                      style={{ borderColor: zoneStyle.bg }}
                    />
                    <div
                      className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[var(--nook-border)] bg-[var(--nook-surface)] shadow-[0_2px_0_var(--nook-shadow)]"
                      aria-label={`Compass bearing ${Math.round(metrics.bearingDeg)} degrees ${metrics.cardinal}`}
                    >
                      <div
                        className="transition-transform duration-300"
                        style={{ transform: `rotate(${metrics.bearingDeg}deg)` }}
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
                      Tap the Radar map to walk closer or match the cropped detail.
                    </p>
                  </div>
                </div>

                {/* Sonar Beep Toggle */}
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
                  <span>Sonar Beep</span>
                </button>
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
                disabled={!canCheckIn || game.submitting}
                onClick={() => void handleAdvanceStop()}
                className="nook-button inline-flex flex-1 items-center justify-center gap-1.5 bg-[var(--nook-moss)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--nook-accent-ink)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Check className="h-4 w-4" />
                <span>Check-in Stop (+{activeStop.xp_reward} XP)</span>
              </button>

              <button
                type="button"
                disabled={game.submitting}
                onClick={() => void handleAdvanceStop()}
                className="nook-pill bg-[var(--nook-surface-alt)] px-3 py-2 text-[11px] font-extrabold text-[var(--nook-ink)]"
              >
                Simulate Arrival
              </button>
            </div>

            {/* Locked Future Stops */}
            {stops.filter((s) => s.stop_order > currentStep).length > 0 && (
              <div className="space-y-1.5 pt-1">
                {stops
                  .filter((s) => s.stop_order > currentStep)
                  .map((futureStop) => (
                    <div
                      key={futureStop.id}
                      className="flex items-center justify-between rounded-xl border border-dashed border-[var(--nook-border)] bg-[var(--nook-surface-alt)]/60 px-3 py-2 text-xs font-bold text-[var(--nook-muted)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Lock className="h-3.5 w-3.5" />
                        <span>??? Mystery Stop</span>
                      </span>
                      <span className="font-mono-tabular text-[10px]">
                        Stop #{futureStop.stop_order} · +{futureStop.xp_reward} XP
                      </span>
                    </div>
                  ))}
              </div>
            )}
          </>
        ) : (
          <p className="text-xs font-medium text-[var(--nook-muted)]">
            This trail has no stops configured yet.
          </p>
        )}
      </div>
    </section>
  );
}

export function TrailsView({ game }: TrailsViewProps) {
  const [showCreator, setShowCreator] = useState(false);

  const activeTrail = useMemo(
    () =>
      game.activeTrailId
        ? game.trails.find((t) => t.id === game.activeTrailId) ?? null
        : null,
    [game.activeTrailId, game.trails],
  );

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

      {/* Active Trail Runner */}
      {activeTrail && <ActiveTrailRunner trail={activeTrail} game={game} />}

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
              String together 2–4 hidden corners and challenge other scouts.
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
              const diff = DIFFICULTY_META[trail.difficulty];
              const stopCount = trail.stops?.length ?? 0;
              const existingRun = game.trailRuns[trail.id];
              const isActive = game.activeTrailId === trail.id;
              const hasProgress = Boolean(existingRun) || isActive;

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
                          {trail.creator_handle}
                        </span>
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
                      <span>{trail.completions_count} completions</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void game.voteWorthDetour({ trailId: trail.id })
                        }
                        className="nook-pill inline-flex items-center gap-1 bg-[var(--nook-surface-alt)] px-3 py-1.5 text-xs font-extrabold text-[var(--nook-ink)]"
                      >
                        <NookIcon name="detour-up" size={14} />
                        <span>↑ Worth the detour ({trail.detour_votes})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => game.setActiveTrailId(trail.id)}
                        className="nook-button inline-flex items-center gap-1.5 bg-[var(--nook-accent)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--nook-accent-ink)]"
                      >
                        <NookIcon name="compass" size={14} />
                        <span>{hasProgress ? 'Resume' : 'Start Hunt'}</span>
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
