import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { createNoise2D, fbm } from '../../src/core/noise';

describe('noise (P1-T03)', () => {
  it('same key gives identical outputs', () => {
    const a = createNoise2D(new Rng('n').float);
    const b = createNoise2D(new Rng('n').float);
    const points: Array<[number, number]> = [
      [0, 0],
      [0.5, 0.25],
      [10.1, -3.7],
      [-123.45, 678.9],
    ];
    for (const [x, y] of points) {
      expect(a(x, y)).toBe(b(x, y));
    }
    const gridA: number[] = [];
    const gridB: number[] = [];
    for (let i = 0; i < 100; i++) {
      for (let j = 0; j < 100; j++) {
        const x = (i - 50) * 0.713;
        const y = (j - 50) * 0.713;
        gridA.push(a(x, y));
        gridB.push(b(x, y));
      }
    }
    expect(gridA).toEqual(gridB);
  });

  it('2D noise stays in [-1, 1] over a 100x100 grid', () => {
    const noise = createNoise2D(new Rng('n').float);
    for (let i = 0; i < 100; i++) {
      for (let j = 0; j < 100; j++) {
        const v = noise((i - 50) * 0.713, (j - 50) * 0.713);
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('fbm with 3 octaves stays in [-1, 1]', () => {
    const noise = createNoise2D(new Rng('n').float);
    for (let i = 0; i < 100; i++) {
      for (let j = 0; j < 100; j++) {
        const v = fbm(noise, (i - 50) * 0.173, (j - 50) * 0.173, 3);
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('known-answer: noise(0.5, 0.25) and noise(10.1, -3.7) for key "n"', () => {
    const noise = createNoise2D(new Rng('n').float);
    expect(noise(0.5, 0.25)).toBe(0.4484859404299048);
    expect(noise(10.1, -3.7)).toBe(-0.03680214459116596);
  });
});
