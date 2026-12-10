import type { Coordinates, Gem, TrailRun, TrailStop } from '../types/nook';
import { GEM_CATEGORY_META } from './cities';

/** A mystery trail strings together 2-5 stops. */
export const TRAIL_MIN_STOPS = 2;
export const TRAIL_MAX_STOPS = 5;
/** Within this radius the next clue unlocks automatically. */
export const TRAIL_ARRIVAL_RADIUS_M = 50;
/** Within this radius the scout may manually check in. */
export const TRAIL_CHECKIN_RADIUS_M = 140;
/** Passive XP the trail author earns whenever someone completes their trail (server-side). */
export const TRAIL_COMPLETION_ROYALTY_XP = 30;

export function trailCompletionBonus(stopCount: number): number {
  return 90 + Math.max(0, stopCount) * 40;
}

export function trailStopXpReward(index: number): number {
  return 75 + Math.max(0, index) * 15;
}

export function sortTrailStops(stops: TrailStop[] | undefined | null): TrailStop[] {
  return [...(stops ?? [])].sort((a, b) => a.stop_order - b.stop_order);
}

/**
 * Returns the stop at a 1-based step position (the trail's ordered stop list),
 * tolerating non-contiguous stop_order values.
 */
export function getStopAtStep(stops: TrailStop[], step: number): TrailStop | null {
  const sorted = sortTrailStops(stops);
  if (step < 1 || step > sorted.length) return null;
  return sorted.find((s) => s.stop_order === step) ?? sorted[step - 1] ?? null;
}

export interface TrailAdvanceResult {
  unlocked_step: number;
  best_step: number;
  completed: boolean;
  completed_at: string | null;
  /** True only the first time this scout ever finishes the trail. */
  completedNow: boolean;
  /** XP for stops cleared for the first time in this advance. */
  stopXp: number;
  /** Completion bonus awarded in this advance (0 unless completedNow). */
  completionBonus: number;
  /** True when the request did not change anything (stale/duplicate). */
  noop: boolean;
}

/**
 * Pure state transition for a trail run. Mirrors public.advance_trail_run:
 * - requestedStep <= 1 restarts the hunt (replay) without wiping best_step/completed_at
 * - otherwise moves forward to requestedStep, paying stop XP only for stops never cleared before
 * - passing the last stop completes the trail; the completion bonus is paid once per scout ever
 */
export function computeTrailAdvance(opts: {
  run: Pick<TrailRun, 'unlocked_step' | 'completed' | 'completed_at'> & { best_step?: number | null } | null | undefined;
  stops: TrailStop[];
  requestedStep?: number;
  completionBonus: number;
  now?: string;
}): TrailAdvanceResult {
  const { run, completionBonus } = opts;
  const now = opts.now ?? new Date().toISOString();
  const sorted = sortTrailStops(opts.stops);
  const total = Math.max(1, sorted.length);
  const currentStep = Math.min(total + 1, Math.max(1, run?.unlocked_step ?? 1));
  const bestStep = Math.max(0, run?.best_step ?? (run?.completed ? total : currentStep - 1));
  const everCompleted = Boolean(run?.completed_at) || Boolean(run?.completed);
  const requested = opts.requestedStep ?? currentStep + 1;

  if (requested <= 1) {
    return {
      unlocked_step: 1,
      best_step: bestStep,
      completed: false,
      completed_at: run?.completed_at ?? null,
      completedNow: false,
      stopXp: 0,
      completionBonus: 0,
      noop: Boolean(run) && currentStep === 1 && !run?.completed,
    };
  }

  const nextStep = Math.min(total + 1, requested);
  if (nextStep <= currentStep || (run?.completed && currentStep > total)) {
    return {
      unlocked_step: currentStep,
      best_step: bestStep,
      completed: Boolean(run?.completed) || currentStep > total,
      completed_at: run?.completed_at ?? null,
      completedNow: false,
      stopXp: 0,
      completionBonus: 0,
      noop: true,
    };
  }

  let stopXp = 0;
  for (let step = currentStep; step < nextStep; step++) {
    if (step > bestStep) {
      stopXp += getStopAtStep(sorted, step)?.xp_reward ?? 0;
    }
  }

  const completed = nextStep > total;
  const completedNow = completed && !everCompleted;
  return {
    unlocked_step: nextStep,
    best_step: Math.max(bestStep, nextStep - 1),
    completed,
    completed_at: completed ? run?.completed_at ?? now : run?.completed_at ?? null,
    completedNow,
    stopXp,
    completionBonus: completedNow ? completionBonus : 0,
    noop: false,
  };
}

/** Parses the jsonb returned by public.advance_trail_run. */
export function parseAdvanceRpcResult(data: unknown): {
  unlocked_step: number;
  best_step: number;
  completed: boolean;
  completed_at: string | null;
  stopXp: number;
  completionBonus: number;
} | null {
  if (!data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  if (typeof row.unlocked_step !== 'number') return null;
  return {
    unlocked_step: row.unlocked_step,
    best_step: typeof row.best_step === 'number' ? row.best_step : 0,
    completed: Boolean(row.completed),
    completed_at: typeof row.completed_at === 'string' ? row.completed_at : null,
    stopXp: typeof row.stop_xp === 'number' ? row.stop_xp : 0,
    completionBonus: typeof row.completion_bonus === 'number' ? row.completion_bonus : 0,
  };
}

/**
 * Hot & Cold pulse cadence: the closer you are, the faster the ring pulses,
 * the haptic heartbeat thumps and the sonar chimes. Returns milliseconds.
 */
export function proximityPulseMs(distanceMeters: number): number {
  const d = Math.max(0, Math.min(750, distanceMeters));
  return Math.round(320 + (d / 750) * (2200 - 320));
}

/** A "lub-dub" vibration pattern that gets stronger as you warm up. */
export function heartbeatPattern(warmthPct: number): number[] {
  const w = Math.max(0, Math.min(100, warmthPct));
  const beat = Math.round(18 + (w / 100) * 42);
  return [beat, Math.round(beat * 1.8), Math.round(beat * 0.7)];
}

/** Arrow rotation relative to where the phone is facing (null heading = north-up). */
export function relativeBearing(bearingDeg: number, headingDeg: number | null | undefined): number {
  const h = typeof headingDeg === 'number' && Number.isFinite(headingDeg) ? headingDeg : 0;
  return (((bearingDeg - h) % 360) + 360) % 360;
}

/** A spoiler-free default clue title for a gem stop. */
export function mysteryClueTitle(gem: Pick<Gem, 'category' | 'district'> | null, index: number): string {
  if (!gem) return `Stop ${index + 1}: follow the signal`;
  const label = GEM_CATEGORY_META[gem.category]?.label ?? 'Hidden corner';
  return `A ${label.toLowerCase()} somewhere in ${gem.district}`;
}

export interface TrailDraftStopLike {
  clueHint: string;
  lat: number;
  lng: number;
}

export function validateTrailDraft(draft: { title: string; stops: TrailDraftStopLike[] }): string | null {
  const title = draft.title.trim();
  if (title.length < 2) return 'Give your mystery trail a punchy title.';
  if (title.length > 80) return 'Keep the trail title under 80 characters.';
  if (draft.stops.length < TRAIL_MIN_STOPS || draft.stops.length > TRAIL_MAX_STOPS) {
    return `Pick ${TRAIL_MIN_STOPS} to ${TRAIL_MAX_STOPS} stops to build your trail.`;
  }
  if (draft.stops.some((s) => !s.clueHint.trim())) {
    return 'Every stop needs a short clue hint for hunters.';
  }
  if (draft.stops.some((s) => !Number.isFinite(s.lat) || !Number.isFinite(s.lng))) {
    return 'One of the stops is missing a location.';
  }
  return null;
}

/** True when two coordinates are within `meters` of each other (cheap equirectangular). */
export function isWithinMeters(a: Coordinates, b: Coordinates, meters: number): boolean {
  const R = 6371000;
  const x = ((b.lng - a.lng) * Math.PI) / 180 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const y = ((b.lat - a.lat) * Math.PI) / 180;
  return Math.sqrt(x * x + y * y) * R <= meters;
}
