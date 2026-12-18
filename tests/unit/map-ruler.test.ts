import { describe, expect, it } from 'vitest';
import { gridRef } from '../../src/ui/map/gridref';
import { measure } from '../../src/ui/map/ruler';

describe('ruler measure (P2-T09, P2-A5)', () => {
  it('north 100 m reads bearing 0 and 100 m', () => {
    const m = measure({ e: 0, n: 0 }, { e: 0, n: 100 });
    expect(m.distM).toBeCloseTo(100, 6);
    expect(m.distRoundedM).toBe(100);
    expect(m.gridBearingDeg).toBeCloseTo(0, 6);
    expect(m.gridBearingText).toBe('000');
    expect(m.magneticBearingDeg).toBeNull();
  });

  it('north-east 100 m reads 45 degrees and 140 m rounded to 5', () => {
    const m = measure({ e: 0, n: 0 }, { e: 100, n: 100 });
    expect(m.distM).toBeCloseTo(141.421356, 4);
    expect(m.distRoundedM).toBe(140);
    expect(m.gridBearingDeg).toBeCloseTo(45, 6);
    expect(m.gridBearingText).toBe('045');
  });

  it('cardinal bearings: east 90, south 180, west 270', () => {
    expect(measure({ e: 0, n: 0 }, { e: 100, n: 0 }).gridBearingDeg).toBeCloseTo(90, 6);
    expect(measure({ e: 0, n: 0 }, { e: 0, n: -100 }).gridBearingDeg).toBeCloseTo(180, 6);
    expect(measure({ e: 0, n: 0 }, { e: -100, n: 0 }).gridBearingDeg).toBeCloseTo(270, 6);
    expect(measure({ e: 0, n: 0 }, { e: 100, n: 0 }).gridBearingText).toBe('090');
    expect(measure({ e: 0, n: 0 }, { e: 0, n: -100 }).gridBearingText).toBe('180');
    expect(measure({ e: 0, n: 0 }, { e: -100, n: 0 }).gridBearingText).toBe('270');
  });

  it('bearing text rounds to 3 digits and wraps 359.6 to 000', () => {
    const dE = Math.sin((359.6 * Math.PI) / 180);
    const dN = Math.cos((359.6 * Math.PI) / 180);
    const m = measure({ e: 0, n: 0 }, { e: dE * 100, n: dN * 100 });
    expect(m.gridBearingText).toBe('000');
  });

  it('declination 0 gives null magnetic bearing; declination 5 subtracts and wraps', () => {
    expect(measure({ e: 0, n: 0 }, { e: 100, n: 100 }, 0).magneticBearingDeg).toBeNull();
    const m = measure({ e: 0, n: 0 }, { e: 100, n: 100 }, 5);
    expect(m.magneticBearingDeg).toBeCloseTo(40, 6);
    const wrapped = measure({ e: 0, n: 0 }, { e: 0, n: 100 }, 5);
    expect(wrapped.magneticBearingDeg).toBeCloseTo(355, 6);
  });
});

describe('grid reference (P2-T09, P2-A5)', () => {
  it('examples from TDD P2-A5', () => {
    expect(gridRef({ e: 1250, n: 3150 })).toBe('C1');
    expect(gridRef({ e: 0, n: 0 })).toBe('A7');
    expect(gridRef({ e: 3199, n: 3199 })).toBe('G1');
  });

  it('columns run A..G west to east and rows 1..7 north to south', () => {
    expect(gridRef({ e: 0, n: 3199 })).toBe('A1');
    expect(gridRef({ e: 499, n: 2500 })).toBe('A2');
    expect(gridRef({ e: 500, n: 2500 })).toBe('B2');
    expect(gridRef({ e: 3000, n: 0 })).toBe('G7');
  });

  it('clamps out-of-range points into the map', () => {
    expect(gridRef({ e: -50, n: 4000 })).toBe('A1');
    expect(gridRef({ e: 4000, n: -50 })).toBe('G7');
    expect(gridRef({ e: 3200, n: 3200 })).toBe('G1');
  });
});
