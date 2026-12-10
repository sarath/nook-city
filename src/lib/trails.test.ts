import { describe, expect, it } from 'vitest';
import type { TrailStop } from '../types/nook';
import {
  TRAIL_MAX_STOPS,
  computeTrailAdvance,
  getStopAtStep,
  heartbeatPattern,
  isWithinMeters,
  mysteryClueTitle,
  parseAdvanceRpcResult,
  proximityPulseMs,
  relativeBearing,
  sortTrailStops,
  trailCompletionBonus,
  trailStopXpReward,
  validateTrailDraft,
} from './trails';

function stop(order: number, xp = 75 + (order - 1) * 15): TrailStop {
  return {
    id: `s${order}`,
    trail_id: 't1',
    gem_id: null,
    stop_order: order,
    clue_title: `Clue ${order}`,
    clue_hint: 'hint',
    crop_focus_x: 50,
    crop_focus_y: 50,
    lat: 38.71 + order * 0.001,
    lng: -9.13,
    photo_url: null,
    xp_reward: xp,
  };
}

const STOPS = [stop(3), stop(1), stop(2)];
const NOW = '2026-12-10T12:00:00.000Z';

describe('trail rewards', () => {
  it('scales completion bonus and stop xp like the server', () => {
    expect(trailCompletionBonus(2)).toBe(170);
    expect(trailCompletionBonus(5)).toBe(290);
    expect(trailStopXpReward(0)).toBe(75);
    expect(trailStopXpReward(2)).toBe(105);
  });
});

describe('stop ordering', () => {
  it('sorts stops and finds a step even with gaps in stop_order', () => {
    expect(sortTrailStops(STOPS).map((s) => s.stop_order)).toEqual([1, 2, 3]);
    const gappy = [stop(10), stop(20)];
    expect(getStopAtStep(gappy, 2)?.stop_order).toBe(20);
    expect(getStopAtStep(gappy, 3)).toBeNull();
    expect(getStopAtStep(STOPS, 0)).toBeNull();
  });
});

describe('computeTrailAdvance', () => {
  it('starts a fresh run at stop 1 without awarding XP', () => {
    const r = computeTrailAdvance({ run: null, stops: STOPS, requestedStep: 1, completionBonus: 210 });
    expect(r).toMatchObject({ unlocked_step: 1, completed: false, stopXp: 0, completionBonus: 0, noop: false });
  });

  it('advances one stop and pays that stop xp', () => {
    const r = computeTrailAdvance({
      run: { unlocked_step: 1, completed: false, completed_at: null },
      stops: STOPS,
      completionBonus: 210,
    });
    expect(r.unlocked_step).toBe(2);
    expect(r.stopXp).toBe(75);
    expect(r.best_step).toBe(1);
    expect(r.completed).toBe(false);
  });

  it('completes the trail past the last stop and pays the bonus once', () => {
    const r = computeTrailAdvance({
      run: { unlocked_step: 3, completed: false, completed_at: null, best_step: 2 },
      stops: STOPS,
      requestedStep: 4,
      completionBonus: 210,
      now: NOW,
    });
    expect(r).toMatchObject({
      unlocked_step: 4,
      completed: true,
      completedNow: true,
      completed_at: NOW,
      stopXp: 105,
      completionBonus: 210,
    });
  });

  it('does not re-pay stop xp or completion bonus on a replay', () => {
    const replay = computeTrailAdvance({
      run: { unlocked_step: 4, completed: true, completed_at: NOW, best_step: 3 },
      stops: STOPS,
      requestedStep: 1,
      completionBonus: 210,
    });
    expect(replay).toMatchObject({ unlocked_step: 1, completed: false, completed_at: NOW, best_step: 3 });

    let run = { unlocked_step: 1, completed: false, completed_at: NOW as string | null, best_step: 3 };
    let total = 0;
    for (let i = 0; i < 3; i++) {
      const r = computeTrailAdvance({ run, stops: STOPS, completionBonus: 210 });
      total += r.stopXp + r.completionBonus;
      run = { unlocked_step: r.unlocked_step, completed: r.completed, completed_at: r.completed_at, best_step: r.best_step };
    }
    expect(run.completed).toBe(true);
    expect(total).toBe(0);
  });

  it('treats stale / duplicate advances as no-ops', () => {
    const r = computeTrailAdvance({
      run: { unlocked_step: 3, completed: false, completed_at: null },
      stops: STOPS,
      requestedStep: 2,
      completionBonus: 210,
    });
    expect(r).toMatchObject({ noop: true, unlocked_step: 3, stopXp: 0 });

    const done = computeTrailAdvance({
      run: { unlocked_step: 4, completed: true, completed_at: NOW },
      stops: STOPS,
      requestedStep: 5,
      completionBonus: 210,
    });
    expect(done).toMatchObject({ noop: true, completionBonus: 0 });
  });

  it('pays every skipped stop when jumping (demo / snap unlock)', () => {
    const r = computeTrailAdvance({ run: null, stops: STOPS, requestedStep: 4, completionBonus: 210 });
    expect(r.stopXp).toBe(75 + 90 + 105);
    expect(r.completionBonus).toBe(210);
  });
});

describe('parseAdvanceRpcResult', () => {
  it('maps the jsonb payload', () => {
    expect(
      parseAdvanceRpcResult({
        unlocked_step: 2,
        best_step: 1,
        completed: false,
        completed_at: null,
        stop_xp: 75,
        completion_bonus: 0,
      }),
    ).toEqual({ unlocked_step: 2, best_step: 1, completed: false, completed_at: null, stopXp: 75, completionBonus: 0 });
    expect(parseAdvanceRpcResult(null)).toBeNull();
    expect(parseAdvanceRpcResult({ foo: 1 })).toBeNull();
  });
});

describe('hot & cold feedback', () => {
  it('pulses faster as distance shrinks', () => {
    expect(proximityPulseMs(0)).toBe(320);
    expect(proximityPulseMs(750)).toBe(2200);
    expect(proximityPulseMs(5000)).toBe(2200);
    expect(proximityPulseMs(100)).toBeLessThan(proximityPulseMs(400));
  });

  it('beats harder when warmer', () => {
    expect(heartbeatPattern(100)[0]).toBeGreaterThan(heartbeatPattern(0)[0]);
    expect(heartbeatPattern(50)).toHaveLength(3);
  });

  it('rotates the arrow relative to the phone heading', () => {
    expect(relativeBearing(90, null)).toBe(90);
    expect(relativeBearing(90, 90)).toBe(0);
    expect(relativeBearing(10, 350)).toBe(20);
    expect(relativeBearing(350, 10)).toBe(340);
  });
});

describe('trail creator helpers', () => {
  const okStop = { clueHint: 'look up', lat: 1, lng: 2 };
  it('validates title, 2-5 stops, hints and coordinates', () => {
    expect(validateTrailDraft({ title: ' ', stops: [okStop, okStop] })).toMatch(/title/);
    expect(validateTrailDraft({ title: 'Doors', stops: [okStop] })).toMatch(/2 to 5/);
    expect(
      validateTrailDraft({ title: 'Doors', stops: Array.from({ length: TRAIL_MAX_STOPS + 1 }, () => okStop) }),
    ).toMatch(/2 to 5/);
    expect(validateTrailDraft({ title: 'Doors', stops: [okStop, { ...okStop, clueHint: '' }] })).toMatch(/hint/);
    expect(validateTrailDraft({ title: 'Doors', stops: [okStop, { ...okStop, lat: Number.NaN }] })).toMatch(
      /location/,
    );
    expect(validateTrailDraft({ title: 'Doors', stops: Array.from({ length: 5 }, () => okStop) })).toBeNull();
  });

  it('builds spoiler-free clue titles', () => {
    expect(mysteryClueTitle({ category: 'mural', district: 'Alfama' }, 0)).toMatch(/Alfama/);
    expect(mysteryClueTitle(null, 2)).toBe('Stop 3: follow the signal');
  });

  it('detects nearby duplicates', () => {
    const a = { lat: 38.7118, lng: -9.1292 };
    expect(isWithinMeters(a, { lat: 38.7119, lng: -9.1292 }, 25)).toBe(true);
    expect(isWithinMeters(a, { lat: 38.7128, lng: -9.1292 }, 25)).toBe(false);
  });
});
