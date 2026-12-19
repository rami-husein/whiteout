import { describe, expect, it } from 'vitest';

import { SIM_DT_S } from '../../src/core/constants';
import { createSim } from '../../src/core/sim/run';
import {
  computeRunResult,
  formatPaceErrorPercent,
  formatTime,
  paceErrorPercent,
} from '../../src/app/result';
import { synthWorld } from './synthWorld';

describe('result screen formatting (P3-T12)', () => {
  it('formats time as mm:ss', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(59.9)).toBe('00:59');
    expect(formatTime(65)).toBe('01:05');
    expect(formatTime(1500)).toBe('25:00');
    expect(formatTime(1500.0000001)).toBe('25:00');
  });

  it('formats pace error percent with sign, rounded, or n/a', () => {
    expect(paceErrorPercent(100, 100)).toBe(0);
    expect(formatPaceErrorPercent(100, 100)).toBe('+0%');
    expect(formatPaceErrorPercent(105, 100)).toBe('+5%');
    expect(formatPaceErrorPercent(93.4, 100)).toBe('-7%');
    expect(paceErrorPercent(100, 0)).toBeNull();
    expect(formatPaceErrorPercent(100, 0)).toBe('n/a');
  });

  it('computes outcome, rounded distance, time and pace error from the view', () => {
    const world = synthWorld(() => 50);
    const sim = createSim(world, {
      startPos: { e: 2000, n: 1596 + 14 },
      startYawDeg: 180,
    });
    sim.step({
      dtS: SIM_DT_S,
      moveFwd: 0,
      moveStrafe: 0,
      yawDeltaRad: 0,
      pitchDeltaRad: 0,
      sight: false,
      bezelDeltaDeg: 0,
      mapOpen: false,
      walkTarget: null,
      placeFix: null,
      undoFix: false,
    });
    const view = { ...sim.view(), tS: 754, nominalM: 1000, pathM: 950, ended: 'arrived' as const };
    const result = computeRunResult(view, world.door);
    expect(result.outcome).toBe('arrived');
    expect(result.distanceM).toBe(14);
    expect(result.distanceText).toBe('14 m');
    expect(result.timeText).toBe('12:34');
    expect(result.paceErrorPct).toBe(5);
    expect(result.paceErrorText).toBe('+5%');
  });
});
