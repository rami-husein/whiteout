import { describe, expect, it } from 'vitest';

import { Surface } from '../../src/contracts/world';
import { fatigueStrideFactor, slopeStrideFactor, strideM } from '../../src/core/sim/stride';

describe('P3-A1 stride table', () => {
  it('Grass flat, F = 0 gives 1.538 m', () => {
    const s = strideM({ g: 0, surface: Surface.Grass, fatigue: 0 });
    console.log(`P3-A1 grass flat: ${s.toFixed(6)} m`);
    expect(Math.abs(s - 1.538)).toBeLessThanOrEqual(0.001);
  });

  it('Grass g = 0.3 uphill gives 1.130 m', () => {
    const s = strideM({ g: 0.3, surface: Surface.Grass, fatigue: 0 });
    console.log(`P3-A1 grass g=0.3: ${s.toFixed(6)} m`);
    expect(Math.abs(s - 1.130)).toBeLessThanOrEqual(0.01);
  });

  it('Bog flat gives 1.354 m', () => {
    const s = strideM({ g: 0, surface: Surface.Bog, fatigue: 0 });
    console.log(`P3-A1 bog flat: ${s.toFixed(6)} m`);
    expect(Math.abs(s - 1.354)).toBeLessThanOrEqual(0.001);
  });

  it('Scree g = -0.2, F = 0.5 gives 1.339 m', () => {
    const s = strideM({ g: -0.2, surface: Surface.Scree, fatigue: 0.5 });
    console.log(`P3-A1 scree g=-0.2 F=0.5: ${s.toFixed(6)} m`);
    expect(Math.abs(s - 1.339)).toBeLessThanOrEqual(0.005);
  });

  it('slope stride factor saturates downhill at DOWNHILL_STRIDE_MAX', () => {
    expect(slopeStrideFactor(0)).toBeCloseTo(1, 12);
    expect(slopeStrideFactor(-0.2)).toBeCloseTo(1.1, 12);
    expect(slopeStrideFactor(-0.8)).toBeCloseTo(1.1, 12);
    expect(slopeStrideFactor(0.4)).toBeCloseTo(1 / (1 + 1.2 * 0.4), 12);
  });

  it('fatigue stride factor is 1 - 0.18 * F', () => {
    expect(fatigueStrideFactor(0)).toBeCloseTo(1, 12);
    expect(fatigueStrideFactor(1)).toBeCloseTo(0.82, 12);
  });
});
