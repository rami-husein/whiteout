import { beforeAll, describe, expect, it } from 'vitest';

import type { SimEvent, SimInput } from '../../src/contracts/sim';
import type { World } from '../../src/contracts/world';
import { SIM_DT_S, STREAM_AUDIBLE_M, STREAM_MASK_N } from '../../src/core/constants';
import { Rng } from '../../src/core/rng';
import { createSim } from '../../src/core/sim/run';
import { buildStreamIndex, nearestStream } from '../../src/core/sim/streamIndex';
import { generateWorld } from '../../src/core/worldgen/index';
import { synthWorld } from './synthWorld';

function input(partial: Partial<SimInput> = {}): SimInput {
  return {
    dtS: SIM_DT_S,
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

function collectStreamCells(world: World): { es: number[]; ns: number[] } {
  const es: number[] = [];
  const ns: number[] = [];
  const mask = world.streamMask;
  for (let sj = 0; sj < STREAM_MASK_N; sj++) {
    const row = sj * STREAM_MASK_N;
    for (let si = 0; si < STREAM_MASK_N; si++) {
      if (mask[row + si] === 1) {
        es.push(si * 2 + 1);
        ns.push(sj * 2 + 1);
      }
    }
  }
  return { es, ns };
}

function bruteDist(es: number[], ns: number[], e: number, n: number): number {
  let best = Infinity;
  for (let k = 0; k < es.length; k++) {
    const dE = es[k] - e;
    const dN = ns[k] - n;
    const d2 = dE * dE + dN * dN;
    if (d2 < best) {
      best = d2;
    }
  }
  return Math.sqrt(best);
}

describe('P3-A12 stream proximity index', () => {
  let world: World;
  let index: ReturnType<typeof buildStreamIndex>;
  let streamCells: { es: number[]; ns: number[] };

  beforeAll(() => {
    world = generateWorld('alpha');
    index = buildStreamIndex(world);
    streamCells = collectStreamCells(world);
  });

  it('alpha has stream mask cells', () => {
    expect(index.hasStreams).toBe(true);
    expect(streamCells.es.length).toBeGreaterThan(0);
    console.log(`P3-A12 alpha streamMask cells=${streamCells.es.length}`);
  }, 120000);

  it('nearestStream agrees with brute force on 1000 random points within 4 m', () => {
    const rng = new Rng('test/stream-index/points');
    const points = 1000;
    let maxError = 0;
    let sumError = 0;
    let maxAt = '';
    const t0 = Date.now();
    for (let k = 0; k < points; k++) {
      const e = rng.range(0, 3200);
      const n = rng.range(0, 3200);
      const got = nearestStream(index, { e, n }).distM;
      const expected = bruteDist(streamCells.es, streamCells.ns, e, n);
      const err = Math.abs(got - expected);
      sumError += err;
      if (err > maxError) {
        maxError = err;
        maxAt = `(${e.toFixed(1)}, ${n.toFixed(1)}) got=${got.toFixed(3)} brute=${expected.toFixed(3)}`;
      }
      expect(Math.abs(got - expected), `point ${k} at (${e}, ${n})`).toBeLessThan(4);
    }
    const ms = Date.now() - t0;
    console.log(
      `P3-A12 brute force: points=${points} maxError=${maxError.toFixed(4)} m ` +
        `meanError=${(sumError / points).toFixed(4)} m (${maxAt}) in ${ms} ms`,
    );
    expect(maxError).toBeLessThan(4);
  }, 120000);

  it('streamNear fires at 10 Hz ±1 over 10 s standing within 45 m', () => {
    const cellE = streamCells.es[Math.floor(streamCells.es.length / 2)];
    const cellN = streamCells.ns[Math.floor(streamCells.ns.length / 2)];
    const pos = { e: cellE + 20, n: cellN + 5 };
    const reading = nearestStream(index, pos);
    expect(reading.distM).toBeLessThanOrEqual(STREAM_AUDIBLE_M);
    const sim = createSim(world, { startPos: pos, startYawDeg: 0 });
    expect(sim.nearestStream().distM).toBeLessThanOrEqual(STREAM_AUDIBLE_M);

    const events: SimEvent[] = [];
    const inp = input();
    const steps = 10 * 60;
    for (let i = 0; i < steps; i++) {
      events.push(...sim.step(inp));
    }
    const streamEvents = events.filter(
      (ev): ev is Extract<SimEvent, { type: 'streamNear' }> => ev.type === 'streamNear',
    );
    console.log(
      `P3-A12 streamNear inside: events=${streamEvents.length} over 10 s ` +
        `standing at dist=${reading.distM.toFixed(3)} m`,
    );
    expect(streamEvents.length).toBeGreaterThanOrEqual(99);
    expect(streamEvents.length).toBeLessThanOrEqual(101);
    for (const ev of streamEvents) {
      expect(ev.distM).toBeLessThanOrEqual(STREAM_AUDIBLE_M);
      expect(ev.bearingDeg).toBeGreaterThanOrEqual(0);
      expect(ev.bearingDeg).toBeLessThan(360);
    }
  }, 120000);

  it('never emits streamNear outside 45 m', () => {
    // Find a grid cell centre with nearest stream farther than 45 m.
    let far: { e: number; n: number } | null = null;
    const gridN = index.n;
    const cellM = index.cellM;
    for (let gy = 0; gy < gridN && far === null; gy++) {
      for (let gx = 0; gx < gridN; gx++) {
        const p = { e: gx * cellM + cellM / 2, n: gy * cellM + cellM / 2 };
        if (nearestStream(index, p).distM > STREAM_AUDIBLE_M + 5) {
          far = p;
          break;
        }
      }
    }
    expect(far).not.toBeNull();
    const pos = far as { e: number; n: number };
    const reading = nearestStream(index, pos);
    const sim = createSim(world, { startPos: pos, startYawDeg: 0 });
    const events: SimEvent[] = [];
    const inp = input();
    for (let i = 0; i < 10 * 60; i++) {
      events.push(...sim.step(inp));
    }
    const streamEvents = events.filter((ev) => ev.type === 'streamNear');
    console.log(
      `P3-A12 streamNear outside: events=${streamEvents.length} standing at dist=${reading.distM.toFixed(2)} m`,
    );
    expect(streamEvents.length).toBe(0);
  }, 120000);

  it('returns Infinity distance on a world without streams', () => {
    const flat = synthWorld(() => 50);
    const emptyIndex = buildStreamIndex(flat);
    expect(emptyIndex.hasStreams).toBe(false);
    expect(nearestStream(emptyIndex, { e: 1600, n: 1600 }).distM).toBe(Infinity);
    const sim = createSim(flat, { startPos: { e: 1600, n: 1600 } });
    expect(sim.nearestStream().distM).toBe(Infinity);
    const events: SimEvent[] = [];
    for (let i = 0; i < 60; i++) {
      events.push(...sim.step(input()));
    }
    expect(events.filter((ev) => ev.type === 'streamNear').length).toBe(0);
  });
});
