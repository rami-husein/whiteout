import { describe, expect, it } from 'vitest';

import type { SimInput } from '../../src/contracts/sim';
import {
  CAMERA_TILT_GAIN,
  CAMERA_TILT_MAX_DEG,
  CAMERA_TILT_TAU_S,
  SIM_DT_S,
} from '../../src/core/constants';
import { createSim } from '../../src/core/sim/run';
import { tiltTargetRad } from '../../src/core/sim/tilt';
import { synthWorld } from './synthWorld';

const H = SIM_DT_S;
const RAD_TO_DEG = 180 / Math.PI;

function input(partial: Partial<SimInput> = {}): SimInput {
  return {
    dtS: H,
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

function runFor(sim: ReturnType<typeof createSim>, seconds: number, partial: Partial<SimInput> = {}): void {
  const steps = Math.round(seconds / H);
  const inp = input(partial);
  for (let i = 0; i < steps; i++) {
    sim.step(inp);
  }
}

const slopeWorld = (): ReturnType<typeof synthWorld> =>
  synthWorld((_e, n) => 50 + 0.3 * n);
const flatWorld = (): ReturnType<typeof synthWorld> => synthWorld(() => 50);

describe('P3-A13 camera tilt (terrain sense)', () => {
  it('clamps target to 7 degrees on a 0.3 slope', () => {
    const rawDeg = CAMERA_TILT_GAIN * Math.atan(0.3) * RAD_TO_DEG;
    expect(rawDeg).toBeGreaterThan(CAMERA_TILT_MAX_DEG);
    expect(tiltTargetRad(0.3) * RAD_TO_DEG).toBeCloseTo(CAMERA_TILT_MAX_DEG, 9);
    expect(tiltTargetRad(-0.3) * RAD_TO_DEG).toBeCloseTo(-CAMERA_TILT_MAX_DEG, 9);
    expect(tiltTargetRad(0)).toBe(0);
  });

  it('facing uphill converges to +7 degrees and reaches 63% in 0.25 s ± 0.05 s', () => {
    const sim = createSim(slopeWorld(), { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    const targetDeg = CAMERA_TILT_MAX_DEG;
    let t63: number | null = null;
    const steps = Math.round(2 / H);
    for (let i = 0; i < steps; i++) {
      sim.step(input());
      const deg = sim.view().tiltRad * RAD_TO_DEG;
      if (t63 === null && deg >= 0.63 * targetDeg) {
        t63 = (i + 1) * H;
      }
    }
    const settledDeg = sim.view().tiltRad * RAD_TO_DEG;
    console.log(
      `P3-A13 uphill: settled=${settledDeg.toFixed(4)} deg t63=${t63?.toFixed(4)} s tau=${CAMERA_TILT_TAU_S} s`,
    );
    expect(t63).not.toBeNull();
    expect(t63 as number).toBeGreaterThanOrEqual(0.25 - 0.05);
    expect(t63 as number).toBeLessThanOrEqual(0.25 + 0.05);
    expect(Math.abs(settledDeg - 7)).toBeLessThan(0.2);
  });

  it('facing downhill converges to -7 degrees', () => {
    const sim = createSim(slopeWorld(), { startPos: { e: 1600, n: 1600 }, startYawDeg: 180 });
    runFor(sim, 2);
    const deg = sim.view().tiltRad * RAD_TO_DEG;
    console.log(`P3-A13 downhill: settled=${deg.toFixed(4)} deg`);
    expect(Math.abs(deg - -7)).toBeLessThan(0.2);
  });

  it('facing across the slope converges to ~0 after starting uphill', () => {
    const sim = createSim(slopeWorld(), { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    runFor(sim, 2);
    expect(sim.view().tiltRad * RAD_TO_DEG).toBeCloseTo(7, 1);
    // Turn 90 degrees to face +E, where the slope is flat across the contour.
    sim.step(input({ yawDeltaRad: Math.PI / 2 }));
    runFor(sim, 2);
    const deg = sim.view().tiltRad * RAD_TO_DEG;
    console.log(`P3-A13 across: settled=${deg.toFixed(4)} deg`);
    expect(Math.abs(deg)).toBeLessThan(0.2);
  });

  it('flat ground stays at 0', () => {
    const sim = createSim(flatWorld(), { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    runFor(sim, 2);
    expect(Math.abs(sim.view().tiltRad)).toBeLessThan(1e-12);
  });

  it('teleport resets tilt to 0 and lets it converge to the new target', () => {
    const world = slopeWorld();
    const sim = createSim(world, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    runFor(sim, 2);
    expect(sim.view().tiltRad * RAD_TO_DEG).toBeCloseTo(7, 1);

    sim.teleport(1600, 1600, 180);
    expect(sim.view().tiltRad).toBe(0);

    runFor(sim, 2);
    const deg = sim.view().tiltRad * RAD_TO_DEG;
    console.log(`P3-A13 after teleport downhill: settled=${deg.toFixed(4)} deg`);
    expect(Math.abs(deg - -7)).toBeLessThan(0.2);
  });

  it('tilt is display-only and leaves aim, pitch, yaw and position untouched', () => {
    const sim = createSim(slopeWorld(), { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    runFor(sim, 2);
    const v = sim.view();
    expect(v.tiltRad * RAD_TO_DEG).toBeCloseTo(7, 1);
    expect(v.pitchRad).toBe(0);
    expect(v.yawRad).toBe(0);
    expect(v.pos).toEqual({ e: 1600, n: 1600 });
    expect(v.moving).toBe(false);
  });
});
