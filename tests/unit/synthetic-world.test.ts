import { describe, expect, it } from 'vitest';

import { heightAt } from '../../src/core/hf';
import { syntheticWorldForKey } from '../../src/core/worldgen/synthetic';
import { validateWorld } from '../../src/core/worldgen/validate';

describe('synthetic worlds (P1-T10, A11)', () => {
  it('synthetic:flat is 50 m inside a 200 m margin and sea at -14 m outside', () => {
    const world = syntheticWorldForKey('synthetic:flat');
    expect(world).not.toBeNull();
    if (world === null) return;
    expect(validateWorld(world)).toEqual([]);
    expect(world.spec.seedKey).toBe('synthetic:flat');
    expect(world.hash.length).toBeGreaterThan(0);
    expect(heightAt(world.hf, 1600, 1600)).toBeCloseTo(50, 5);
    expect(heightAt(world.hf, 200, 200)).toBeCloseTo(50, 5);
    expect(heightAt(world.hf, 3000, 3000)).toBeCloseTo(50, 5);
    expect(heightAt(world.hf, 0, 1600)).toBeCloseTo(-14, 5);
    expect(heightAt(world.hf, 3196, 1600)).toBeCloseTo(-14, 5);
  });

  it('synthetic:slope30 rises 0.30 per metre north from 50 m at N=1600, floor 5 m', () => {
    const world = syntheticWorldForKey('synthetic:slope30');
    expect(world).not.toBeNull();
    if (world === null) return;
    expect(validateWorld(world)).toEqual([]);
    expect(world.start.pos).toEqual({ e: 1600, n: 1600 });
    expect(heightAt(world.hf, 1600, 1600)).toBeCloseTo(50, 5);
    expect(heightAt(world.hf, 1600, 1700)).toBeCloseTo(80, 5);
    expect(heightAt(world.hf, 1600, 0)).toBeCloseTo(5, 5);
  });

  it('returns null for unknown synthetic keys', () => {
    expect(syntheticWorldForKey('synthetic:nope')).toBeNull();
    expect(syntheticWorldForKey('alpha')).toBeNull();
  });
});
