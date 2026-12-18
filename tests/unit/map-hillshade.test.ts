import { describe, expect, it } from 'vitest';
import type { Heightfield } from '../../src/contracts/world';
import { GRID_N, HF_OFFSET_M, HF_UNIT_M, WORLD_SIZE_M } from '../../src/core/constants';
import { computeHillshade } from '../../src/ui/map/hillshade';

function makeHf(fn: (eM: number, nM: number) => number): Heightfield {
  const data = new Uint16Array(GRID_N * GRID_N);
  for (let j = 0; j < GRID_N; j++) {
    for (let i = 0; i < GRID_N; i++) {
      const hM = fn(i * 4, j * 4);
      data[j * GRID_N + i] = Math.round((hM + HF_OFFSET_M) / HF_UNIT_M);
    }
  }
  return { n: GRID_N, cellM: 4, offsetM: HF_OFFSET_M, data };
}

describe('computeHillshade (P2-T06)', () => {
  it('flat plane gives a uniform value of round(255 * sin(45 deg)) = 180', () => {
    const hf = makeHf(() => 120);
    const out = computeHillshade(hf);
    expect(out.length).toBe(1600 * 1600);
    const expected = Math.round(255 * Math.sin((45 * Math.PI) / 180));
    expect(expected).toBe(180);
    const first = out[0];
    expect(first).toBe(expected);
    for (let k = 0; k < out.length; k += 997) {
      expect(out[k]).toBe(expected);
    }
    expect(out[out.length - 1]).toBe(expected);
  });

  it('plane rising to the east matches the analytic dot(n, L) shade', () => {
    const hf = makeHf((e) => 100 + 0.5 * e);
    const out = computeHillshade(hf);
    const lx = Math.sin((315 * Math.PI) / 180) * Math.cos((45 * Math.PI) / 180);
    const ly = Math.cos((315 * Math.PI) / 180) * Math.cos((45 * Math.PI) / 180);
    const lz = Math.sin((45 * Math.PI) / 180);
    const dhDe = 0.5;
    const dhDn = 0;
    const len = Math.sqrt(dhDe * dhDe + dhDn * dhDn + 1);
    const expectedShade = (-dhDe * lx - dhDn * ly + lz) / len;
    const expected = Math.round(255 * expectedShade);
    // Check away from the borders (heightAt clamps at the world edge).
    for (const [x, y] of [
      [10, 10],
      [800, 800],
      [1590, 40],
      [40, 1590],
      [1234, 567],
    ] as const) {
      expect(Math.abs(out[y * 1600 + x] - expected)).toBeLessThanOrEqual(1);
    }
  });

  it('a slope facing north-west is brighter than one facing south-east', () => {
    // Rising to the south-east means the normal points north-west (toward light).
    const nwFacing = makeHf((e, n) => 200 + 0.4 * e + 0.4 * (WORLD_SIZE_M - 400) - 0.4 * n);
    // Rising to the north-east means the normal points south-east (away from light).
    const seFacing = makeHf((e, n) => 200 - 0.4 * e + 0.4 * n);
    const bright = computeHillshade(nwFacing)[800 * 1600 + 800];
    const dark = computeHillshade(seFacing)[800 * 1600 + 800];
    expect(bright).toBeGreaterThan(180);
    expect(dark).toBeLessThan(180);
    expect(bright).toBeGreaterThan(dark + 40);
  });

  it('row 0 is north and columns run west to east (bump orientation)', () => {
    // Single smooth bump centred at (E=1000, N=2600).
    const bumpE = 1000;
    const bumpN = 2600;
    const hf = makeHf((e, n) => {
      const de = e - bumpE;
      const dn = n - bumpN;
      return 150 + 80 * Math.exp(-(de * de + dn * dn) / (2 * 60 * 60));
    });
    const out = computeHillshade(hf);
    const cx = Math.floor((bumpE - 1) / 2);
    const cy = Math.floor((WORLD_SIZE_M - bumpN - 1) / 2);
    const flat = Math.round(255 * Math.sin((45 * Math.PI) / 180));
    // NW side of the bump (smaller E, larger N = lower y) faces the light.
    const bright = out[(cy - 6) * 1600 + (cx - 6)];
    const dark = out[(cy + 6) * 1600 + (cx + 6)];
    expect(bright).toBeGreaterThan(flat + 10);
    expect(dark).toBeLessThan(flat - 10);
    // Far from the bump the surface is flat.
    expect(out[10 * 1600 + 10]).toBe(flat);
  });

  it('sea is written as the horizontal-plane shade', () => {
    const hf = makeHf((e) => (e < 1600 ? -20 : 50));
    const out = computeHillshade(hf);
    const flat = Math.round(255 * Math.sin((45 * Math.PI) / 180));
    // Left (west) half is sea; sample away from the coast.
    expect(out[800 * 1600 + 200]).toBe(flat);
  });

  it('computes a 1600 x 1600 bitmap in under 1.5 s', () => {
    const hf = makeHf((e, n) => 200 + 100 * Math.sin(e / 400) + 60 * Math.cos(n / 350));
    const t0 = performance.now();
    const out = computeHillshade(hf);
    const elapsedMs = performance.now() - t0;
    // Keep the measured time visible in the test output.
    expect(out.length).toBe(1600 * 1600);
    expect(elapsedMs).toBeLessThan(1500);
  });
});
