import { describe, expect, it } from 'vitest';

import type { SimInput } from '../../src/contracts/sim';
import { SIM_DT_S } from '../../src/core/constants';
import { crestExposure } from '../../src/core/sim/exposure';
import { createSim } from '../../src/core/sim/run';
import { synthWorld } from './synthWorld';

function input(partial: Partial<SimInput> = {}): SimInput {
  return {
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
    ...partial,
  };
}

const CENTRE = { e: 1600, n: 1600 };

function coneWorld(slope: number): ReturnType<typeof synthWorld> {
  return synthWorld(
    (e, n) => 200 - slope * Math.hypot(e - CENTRE.e, n - CENTRE.n),
  );
}

describe('P3.2 crest exposure', () => {
  it('is positive (≈ 0.96) on a cone hill top', () => {
    const world = coneWorld(0.2);
    const exposure = crestExposure(world.hf, CENTRE);
    console.log(`exposure cone top: ${exposure.toFixed(4)}`);
    expect(exposure).toBeGreaterThan(0);
    expect(exposure).toBeCloseTo(0.96, 1);
  });

  it('clamps to 1 on a steep cone top', () => {
    const world = coneWorld(0.5);
    const exposure = crestExposure(world.hf, CENTRE);
    console.log(`exposure steep cone top: ${exposure.toFixed(4)}`);
    expect(exposure).toBe(1);
  });

  it('is negative (≈ -0.96) in a bowl', () => {
    const world = synthWorld(
      (e, n) => 50 + 0.2 * Math.hypot(e - CENTRE.e, n - CENTRE.n),
    );
    const exposure = crestExposure(world.hf, CENTRE);
    console.log(`exposure bowl: ${exposure.toFixed(4)}`);
    expect(exposure).toBeLessThan(0);
    expect(exposure).toBeCloseTo(-0.96, 1);
  });

  it('is 0 on a flat plane', () => {
    const world = synthWorld(() => 50);
    expect(crestExposure(world.hf, CENTRE)).toBe(0);
    const sim = createSim(world, { startPos: CENTRE });
    expect(sim.view().exposure).toBe(0);
  });

  it('SimView.exposure reports the latest value and updates every 0.25 s', () => {
    const world = synthWorld((e, n) => {
      const d = Math.hypot(e - CENTRE.e, n - CENTRE.n);
      return d < 100 ? 50 + 50 * (1 - d / 100) : 50;
    });
    const sim = createSim(world, { startPos: CENTRE });
    expect(sim.view().exposure).toBeCloseTo(1, 6);
    sim.teleport(600, 600, 0);
    // Teleport does not immediately recompute: the next tick is at t = 0.25 s.
    for (let i = 0; i < 14; i++) {
      sim.step(input());
    }
    expect(sim.view().exposure).toBeCloseTo(1, 6);
    sim.step(input());
    console.log(`exposure after 0.25 s tick at flat point: ${sim.view().exposure.toFixed(4)}`);
    expect(sim.view().tS).toBeCloseTo(0.25, 9);
    expect(Math.abs(sim.view().exposure)).toBeLessThan(0.01);
  });
});
