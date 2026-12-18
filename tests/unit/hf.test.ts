import { describe, expect, it } from 'vitest';
import { createHeightfield, gradientAt, gradientAtCell, heightAt, heightAtCell, idx, quantizeHeightM } from '../../src/core/hf';
import { GRID_N } from '../../src/core/constants';

function fillPlane(slope: number): ReturnType<typeof createHeightfield> {
  const hf = createHeightfield();
  for (let j = 0; j < hf.n; j++) {
    for (let i = 0; i < hf.n; i++) {
      hf.data[idx(i, j)] = quantizeHeightM(slope * i * hf.cellM);
    }
  }
  return hf;
}

describe('heightfield helpers (P1-T04)', () => {
  it('createHeightfield has expected dimensions and grid', () => {
    const hf = createHeightfield();
    expect(hf.n).toBe(GRID_N);
    expect(hf.cellM).toBe(4);
    expect(hf.offsetM).toBe(64);
    expect(hf.data.length).toBe(GRID_N * GRID_N);
    expect(idx(3, 5)).toBe(5 * GRID_N + 3);
  });

  it('exact-representable plane h = 0.3125 * E: gradient and bilinear height match', () => {
    const hf = fillPlane(0.3125);
    expect(Math.abs(gradientAtCell(hf, 400, 400) - 0.3125)).toBeLessThan(1e-3);
    expect(Math.abs(gradientAt(hf, 400, 400) - 0.3125)).toBeLessThan(1e-3);
    for (const e of [0, 13.5, 400, 1234.25, 3200]) {
      expect(Math.abs(heightAt(hf, e, 1600) - 0.3125 * e)).toBeLessThanOrEqual(1 / 16);
    }
  });

  it('plane h = 0.3 * E: gradient within quantization bound and height within 1/16 m', () => {
    const hf = fillPlane(0.3);
    // Heights quantize to 1/16 m, so a central difference over 8 m has error up to 1/128.
    expect(Math.abs(gradientAtCell(hf, 400, 400) - 0.3)).toBeLessThanOrEqual(1 / 128);
    expect(Math.abs(gradientAt(hf, 400, 400) - 0.3)).toBeLessThanOrEqual(1 / 128);
    for (const e of [0, 13.5, 400, 1234.25, 3200]) {
      expect(Math.abs(heightAt(hf, e, 1600) - 0.3 * e)).toBeLessThanOrEqual(1 / 16);
    }
  });

  it('quantize round-trip within 1/16 m and clamps at extremes', () => {
    const samples = [-64, -63.5, 0, 0.0625, 12.3125, 123.4375, 4031.9375];
    for (const h of samples) {
      const hf = createHeightfield();
      hf.data[idx(0, 0)] = quantizeHeightM(h);
      expect(heightAtCell(hf, 0, 0)).toBeCloseTo(h, 10);
    }
    expect(quantizeHeightM(-1000)).toBe(0);
    expect(quantizeHeightM(100000)).toBe(65535);
  });

  it('clamps cell and world lookups to the heightfield bounds', () => {
    const hf = createHeightfield();
    hf.data[idx(0, 0)] = quantizeHeightM(10);
    hf.data[idx(1, 0)] = quantizeHeightM(20);
    expect(heightAtCell(hf, -5, -5)).toBe(10);
    expect(heightAtCell(hf, 9999, 9999)).toBe(-64);
    expect(heightAt(hf, -100, 1600)).toBeCloseTo(heightAt(hf, 0, 1600), 10);
    expect(heightAt(hf, 3200, 1600)).toBeCloseTo(heightAtCell(hf, hf.n - 1, Math.floor(hf.n / 2)), 10);
  });
});
