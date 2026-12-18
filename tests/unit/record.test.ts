import { describe, expect, it } from 'vitest';

import type { SimInput } from '../../src/contracts/sim';
import { SIM_DT_S } from '../../src/core/constants';
import { TrackRecorder } from '../../src/core/score/record';
import { createSim } from '../../src/core/sim/run';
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

function angleDiffDeg(a: number, b: number): number {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return Math.abs(d);
}

describe('track recorder', () => {
  it('records 10 s of walking at 2 Hz and round-trips to Int32', () => {
    const world = synthWorld(() => 50);
    const sim = createSim(world, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    const views: { tS: number; e: number; n: number; yawDeg: number }[] = [];
    for (let i = 0; i < 10 * 60; i++) {
      sim.step(input({ moveFwd: 1, yawDeltaRad: 0.001 }));
      const v = sim.view();
      views.push({
        tS: v.tS,
        e: v.pos.e,
        n: v.pos.n,
        yawDeg: v.yawRad * RAD_TO_DEG,
      });
    }
    const rec = sim.recorder();
    const count = rec.count;
    console.log(`recorder: ${count} samples over 10 s`);
    expect(Math.abs(count - 21)).toBeLessThanOrEqual(1);

    const bytes = rec.toInt32();
    expect(bytes).toBeInstanceOf(Int32Array);
    expect(bytes.length).toBe(count * 4);
    const decoded = TrackRecorder.decode(bytes);
    expect(decoded.length).toBe(count);

    // Sample k was taken at tS = k * 0.5 s, i.e. after substep 30k.
    for (let k = 0; k < decoded.length; k++) {
      const s = decoded[k];
      const expected =
        k === 0
          ? { tS: 0, e: 1600, n: 1600, yawDeg: 0 }
          : views[k * 30 - 1];
      expect(Math.abs(expected.tS - s.tS)).toBeLessThanOrEqual(0.0501);
      expect(Math.abs(expected.e - s.e)).toBeLessThanOrEqual(0.0501);
      expect(Math.abs(expected.n - s.n)).toBeLessThanOrEqual(0.0501);
      expect(angleDiffDeg(expected.yawDeg, s.yawDeg)).toBeLessThanOrEqual(0.0501);
    }

    // First and last sample times are 0 and 10 s.
    expect(decoded[0].tS).toBe(0);
    expect(decoded[decoded.length - 1].tS).toBeCloseTo(10, 6);
  });

  it('finish() always appends a final sample', () => {
    const rec = new TrackRecorder(2);
    rec.sample(0, { e: 1600, n: 1600 }, 0);
    rec.sample(0.5, { e: 1600.7, n: 1600 }, 0.1);
    expect(rec.count).toBe(2);
    rec.finish(0.6, { e: 1600.84, n: 1600 }, 0.12);
    expect(rec.count).toBe(3);
    const decoded = TrackRecorder.decode(rec.toInt32());
    expect(decoded[2].tS).toBeCloseTo(0.6, 6);
    expect(decoded[2].e).toBeCloseTo(1600.8, 6);
    expect(decoded[2].yawDeg).toBeCloseTo(6.9, 6); // 0.12 rad = 6.875 deg, rounded to tenths
    // finish() on the same timestamp still appends.
    rec.finish(0.6, { e: 1600.84, n: 1600 }, 0.12);
    expect(rec.count).toBe(4);
  });

  it('sample() respects the 2 Hz schedule', () => {
    const rec = new TrackRecorder(2);
    for (let i = 0; i <= 10 * 60; i++) {
      rec.sample(i * H, { e: 1600 + i * 0.02, n: 1600 }, 0);
    }
    expect(rec.count).toBe(21);
  });
});
