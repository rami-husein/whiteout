import { describe, expect, it } from 'vitest';
import { Rng, cyrb128, sfc32 } from '../../src/core/rng';

describe('rng (P1-T02)', () => {
  it('same key gives identical first 1000 u32', () => {
    const a = new Rng('alpha');
    const b = new Rng('alpha');
    const seqA: number[] = [];
    const seqB: number[] = [];
    for (let i = 0; i < 1000; i++) {
      seqA.push(a.u32());
      seqB.push(b.u32());
    }
    expect(seqA).toEqual(seqB);
  });

  it('different keys differ', () => {
    const a = new Rng('alpha');
    const b = new Rng('bravo');
    expect(a.u32()).not.toBe(b.u32());
  });

  it('fork does not depend on how much the parent has drawn', () => {
    const fresh = new Rng('seed');
    const forkFresh = fresh.fork('a');
    const freshOut = Array.from({ length: 20 }, () => forkFresh.u32());

    const used = new Rng('seed');
    for (let i = 0; i < 137; i++) {
      used.u32();
    }
    const forkUsed = used.fork('a');
    const usedOut = Array.from({ length: 20 }, () => forkUsed.u32());

    expect(usedOut).toEqual(freshOut);
  });

  it('fork a and fork b differ', () => {
    const parent = new Rng('seed');
    const a = parent.fork('a');
    const b = parent.fork('b');
    expect(a.u32()).not.toBe(b.u32());
  });

  it('float stays in [0,1) over 100k draws with mean near 0.5', () => {
    const rng = new Rng('float-test');
    let sum = 0;
    for (let i = 0; i < 100000; i++) {
      const v = rng.float();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(Math.abs(sum / 100000 - 0.5)).toBeLessThan(0.01);
  });

  it('int(1,6) hits all of 1..6 and never 0 or 7', () => {
    const rng = new Rng('dice');
    const seen = new Set<number>();
    for (let i = 0; i < 10000; i++) {
      const v = rng.int(1, 6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect([...seen].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('float works when called unbound', () => {
    const f = new Rng('x').float;
    const v = f();
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });

  it('pick, shuffle and chance behave sanely', () => {
    const rng = new Rng('misc');
    const arr = [1, 2, 3, 4, 5];
    expect(arr).toContain(rng.pick(arr));
    const shuffled = rng.shuffle([...arr]);
    expect([...shuffled].sort((x, y) => x - y)).toEqual(arr);
    expect(typeof rng.chance(0.5)).toBe('boolean');
  });

  it('known-answer: first 5 u32 of new Rng("alpha")', () => {
    const rng = new Rng('alpha');
    const first5 = Array.from({ length: 5 }, () => rng.u32());
    expect(first5).toEqual([60762570, 2903251602, 293347771, 305360638, 862582931]);
  });

  it('cyrb128 and sfc32 produce numbers', () => {
    const state = cyrb128('alpha');
    expect(state).toHaveLength(4);
    for (const word of state) {
      expect(Number.isInteger(word)).toBe(true);
      expect(word).toBeGreaterThanOrEqual(0);
      expect(word).toBeLessThan(4294967296);
    }
    const next = sfc32(state[0], state[1], state[2], state[3]);
    expect(Number.isInteger(next())).toBe(true);
  });
});
