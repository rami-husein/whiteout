import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { createWorldDraft } from '../../src/core/worldgen/draft';
import {
  accumulate,
  flowDirections,
  priorityFlood,
  priorityFloodWithParents,
} from '../../src/core/worldgen/flood';
import { hydrologyStage } from '../../src/core/worldgen/hydrology';
import { worldSeedString } from '../../src/core/worldgen/index';
import { terrainStage } from '../../src/core/worldgen/terrain';

function runHydrology(seedKey: string) {
  const root = new Rng(worldSeedString(seedKey));
  let d = createWorldDraft(seedKey, null);
  d = terrainStage(d, root, {});
  return hydrologyStage(d, root, {});
}

describe('hydrology determinism (P2-T01/T02)', () => {
  it('same seed gives identical hf, streamMask, streams, widths and lakes', () => {
    const a = runHydrology('alpha');
    const b = runHydrology('alpha');
    expect(a.hf.data).toEqual(b.hf.data);
    expect(a.streamMask).toEqual(b.streamMask);
    expect(a.streamWidthM).toEqual(b.streamWidthM);
    expect(a.streams.length).toBe(b.streams.length);
    expect(a.streams.length).toBeGreaterThan(0);
    for (let k = 0; k < a.streams.length; k++) {
      const sa = a.streams[k];
      const sb = b.streams[k];
      expect(sa?.closed).toBe(false);
      expect(sb?.closed).toBe(false);
      expect(sa?.pts).toEqual(sb?.pts);
    }
    expect(a.lakes.length).toBe(b.lakes.length);
    for (let k = 0; k < a.lakes.length; k++) {
      const la = a.lakes[k];
      const lb = b.lakes[k];
      expect(la?.surfaceM).toBe(lb?.surfaceM);
      expect(la?.outline.pts).toEqual(lb?.outline.pts);
      expect(la?.outline.closed).toBe(true);
      expect(lb?.outline.closed).toBe(true);
    }
  }, 120000);
});

describe('synthetic D8 flow and Priority-Flood checks (P2.1 steps 2-4)', () => {
  it('a tilted plane draining east gives parallel D8 flow and increasing accumulation', () => {
    const n = 8;
    const heights = new Int32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        heights[j * n + i] = 3000 - i * 100;
      }
    }
    const filled = priorityFlood(heights, n);
    expect(filled).toEqual(heights);

    const receiver = flowDirections(filled, n);
    const acc = accumulate(filled, receiver, n);
    const row = 3;
    for (let i = 1; i <= n - 2; i++) {
      const cell = row * n + i;
      expect(receiver[cell], `receiver at i=${i}`).toBe(cell + 1);
    }
    expect(receiver[row * n + 0]).toBe(-1);
    expect(receiver[row * n + (n - 1)]).toBe(-1);
    expect(acc[row * n + 0]).toBe(1);
    for (let i = 1; i <= n - 1; i++) {
      const accHere = acc[row * n + i] as number;
      const accWest = acc[row * n + i - 1] as number;
      expect(accHere, `accumulation at i=${i}`).toBe(i);
      if (i >= 2) {
        expect(accHere, `accumulation increases at i=${i}`).toBeGreaterThan(accWest);
      }
    }
  });

  it('a single closed pit is raised by Priority-Flood and drains out east', () => {
    const n = 9;
    const heights = new Int32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        heights[j * n + i] = 3000 - i * 100;
      }
    }
    const center = 4 * n + 4;
    heights[center] = 1500; // dry land pit (above sea data 1024)
    const minNeighbor = 3000 - 5 * 100;

    const filled = priorityFlood(heights, n);
    expect(filled[center]).toBe(minNeighbor + 1);
    expect(filled[center]).toBeGreaterThan(1500);

    const receiver = flowDirections(filled, n);
    expect(receiver[center]).toBe(center + 1);
    let cur = center;
    let steps = 0;
    while ((receiver[cur] as number) >= 0 && steps < n * n) {
      cur = receiver[cur] as number;
      steps++;
    }
    expect(receiver[cur]).toBe(-1);
    expect(steps).toBeLessThanOrEqual(n);
    const ci = cur % n;
    expect(ci === 0 || ci === n - 1).toBe(true);
  });

  it('records flood parents and pop order consistent with receivers (ADR 0010)', () => {
    const n = 9;
    const heights = new Int32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        heights[j * n + i] = 3000 - i * 100;
      }
    }
    const center = 4 * n + 4;
    heights[center] = 1500;
    const flood = priorityFloodWithParents(heights, n);
    expect(flood.popOrder.length).toBe(n * n);
    // East and south-east neighbours share height 2500; ties pick cell 32.
    expect(flood.parent[center]).toBe(3 * n + 5);
    expect(flood.filled[center]).toBeGreaterThan(heights[center] as number);

    const popIndex = new Int32Array(n * n);
    for (let q = 0; q < flood.popOrder.length; q++) {
      popIndex[flood.popOrder[q] as number] = q;
    }
    for (let cell = 0; cell < n * n; cell++) {
      const parent = flood.parent[cell] as number;
      if (parent >= 0) {
        expect(popIndex[parent] as number).toBeLessThan(popIndex[cell] as number);
      }
    }

    const receiver = flowDirections(flood.filled, n);
    const counting = accumulate(flood.filled, receiver, n);
    const popOrdered = accumulate(flood.filled, receiver, n, flood.popOrder);
    expect(popOrdered).toEqual(counting);
  });
});
