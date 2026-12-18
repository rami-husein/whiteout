import { describe, expect, it } from 'vitest';

import { beadsLit } from '../../src/ui/hud/beads';

describe('visual pace beads state (P3-T09)', () => {
  it('lights one bead per chime and resets after 10', () => {
    expect(beadsLit(0)).toBe(0);
    expect(beadsLit(1)).toBe(1);
    expect(beadsLit(2)).toBe(2);
    expect(beadsLit(9)).toBe(9);
    expect(beadsLit(10)).toBe(10);
    expect(beadsLit(11)).toBe(1);
    expect(beadsLit(12)).toBe(2);
    expect(beadsLit(20)).toBe(10);
    expect(beadsLit(21)).toBe(1);
  });

  it('never lights beads for non-positive counts', () => {
    expect(beadsLit(-1)).toBe(0);
    expect(beadsLit(-10)).toBe(0);
    expect(beadsLit(NaN)).toBe(0);
  });
});
