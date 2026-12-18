import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Loop } from '../../src/app/loop';
import { MAX_STEPS_PER_FRAME, SIM_DT_S } from '../../src/core/constants';
import { clock, setClock } from '../../src/platform/clock';

type FrameCallback = (time: number) => void;
type RafStore = { requestAnimationFrame?: (cb: FrameCallback) => number; cancelAnimationFrame?: (id: number) => void };

describe('P1-T13 fixed-step loop', () => {
  const store = globalThis as unknown as RafStore;
  const originalRaf = store.requestAnimationFrame;
  const originalCancel = store.cancelAnimationFrame;
  const realClock = clock;

  let nowMs = 0;
  let nextId = 1;
  let pending = new Map<number, FrameCallback>();

  beforeEach(() => {
    nowMs = 0;
    nextId = 1;
    pending = new Map();
    setClock({ nowMs: () => nowMs, utcMs: () => 0 });
    store.requestAnimationFrame = (cb: FrameCallback): number => {
      const id = nextId++;
      pending.set(id, cb);
      return id;
    };
    store.cancelAnimationFrame = (id: number): void => {
      pending.delete(id);
    };
  });

  afterEach(() => {
    if (originalRaf === undefined) {
      delete store.requestAnimationFrame;
    } else {
      store.requestAnimationFrame = originalRaf;
    }
    if (originalCancel === undefined) {
      delete store.cancelAnimationFrame;
    } else {
      store.cancelAnimationFrame = originalCancel;
    }
    setClock(realClock);
  });

  function frame(dtMs: number): void {
    nowMs += dtMs;
    const callbacks = Array.from(pending.values());
    pending.clear();
    for (const cb of callbacks) cb(nowMs);
  }

  it('runs ~60 fixed sim steps per real second and passes alpha in 0..1', () => {
    let steps = 0;
    const alphas: number[] = [];
    const loop = new Loop(
      () => {
        steps++;
      },
      (alpha) => {
        alphas.push(alpha);
      },
    );
    loop.start();
    for (let i = 0; i < 60; i++) frame(1000 / 60);
    expect(Math.abs(steps - 60)).toBeLessThanOrEqual(1);
    expect(alphas.length).toBe(60);
    for (const a of alphas) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1 + 1e-9);
    }
    loop.stop();
  });

  it('caps a single frame dt at 0.25 s, runs at most 5 steps per frame and discards excess', () => {
    let steps = 0;
    const loop = new Loop(
      () => {
        steps++;
      },
      () => undefined,
    );
    loop.start();
    frame(10_000);
    expect(steps).toBe(MAX_STEPS_PER_FRAME);
    frame(20);
    expect(steps).toBe(MAX_STEPS_PER_FRAME + 1);
    loop.stop();
  });

  it('does not step or accumulate while paused, and does not catch up after resume', () => {
    let steps = 0;
    let renders = 0;
    let lastAlpha = 0;
    const loop = new Loop(
      () => {
        steps++;
      },
      (alpha) => {
        renders++;
        lastAlpha = alpha;
      },
    );
    loop.start();
    frame(20);
    const stepsBeforePause = steps;
    const alphaBeforePause = lastAlpha;
    loop.paused = true;
    for (let i = 0; i < 60; i++) frame(20);
    expect(steps).toBe(stepsBeforePause);
    expect(lastAlpha).toBeCloseTo(alphaBeforePause, 9);
    expect(renders).toBe(61);

    loop.paused = false;
    frame(20);
    expect(steps).toBe(stepsBeforePause + 1);
    expect(SIM_DT_S).toBeCloseTo(1 / 60, 12);
    loop.stop();
  });

  it('stops scheduling frames when stopped', () => {
    let renders = 0;
    const loop = new Loop(() => undefined, () => renders++);
    loop.start();
    expect(pending.size).toBe(1);
    loop.stop();
    expect(pending.size).toBe(0);
    frame(1000 / 60);
    expect(renders).toBe(0);
  });
});
