import { describe, expect, it } from 'vitest';
import type { World } from '../../src/contracts/world';
import {
  CELL_M,
  GRID_N,
  HF_OFFSET_M,
  HF_UNIT_M,
  NAMED_RIDGE_COUNT,
  NAMED_STREAM_COUNT,
  NAMED_SUMMIT_COUNT,
  RIDGE_MIN_LENGTH_M,
  SUMMIT_PROMINENCE_M,
  SUMMIT_RADIUS_M,
} from '../../src/core/constants';
import { MaxHeap } from '../../src/core/worldgen/heap';
import { computeProminence } from '../../src/core/worldgen/prominence';
import { generateWorld } from '../../src/core/worldgen/index';
import { validateWorld } from '../../src/core/worldgen/validate';

let cachedAlpha: World | null = null;

function alpha(): World {
  if (cachedAlpha === null) {
    cachedAlpha = generateWorld('alpha');
  }
  return cachedAlpha;
}

function polylineLengthM(pts: Float32Array): number {
  let sum = 0;
  for (let k = 0; k + 3 < pts.length; k += 2) {
    const dx = (pts[k + 2] as number) - (pts[k] as number);
    const dy = (pts[k + 3] as number) - (pts[k + 1] as number);
    sum += Math.sqrt(dx * dx + dy * dy);
  }
  return sum;
}

function polygonAreaM2(pts: Float32Array): number {
  const count = pts.length / 2;
  let area2 = 0;
  for (let k = 0; k < count; k++) {
    const next = (k + 1) % count;
    const x0 = pts[k * 2] as number;
    const y0 = pts[k * 2 + 1] as number;
    const x1 = pts[next * 2] as number;
    const y1 = pts[next * 2 + 1] as number;
    area2 += x0 * y1 - x1 * y0;
  }
  return Math.abs(area2) / 2;
}

describe('named features (TDD P2.2, P2-T04)', () => {
  it('keeps the start cairn and hut and appends uniquely identified named features', () => {
    const w = alpha();
    expect(validateWorld(w)).toEqual([]);
    const start = w.features[0];
    const hut = w.features[1];
    expect(start?.id).toBe('start');
    expect(start?.name).toBe('Start Cairn');
    expect(hut?.id).toBe('hut-0');
    expect(hut?.name).toBe('Fell Bothy');

    const ids = new Set<string>();
    const names = new Set<string>();
    for (const f of w.features) {
      expect(f.id.length).toBeGreaterThan(0);
      expect(ids.has(f.id), `duplicate id ${f.id}`).toBe(false);
      ids.add(f.id);
      expect(f.name.length).toBeGreaterThan(0);
      expect(/^[\x20-\x7E]+$/.test(f.name), `name ${f.name}`).toBe(true);
      expect(names.has(f.name), `duplicate name ${f.name}`).toBe(false);
      names.add(f.name);
    }
    const kinds = new Set(w.features.map((f) => f.kind));
    expect(kinds.has('summit')).toBe(true);
    expect(kinds.has('saddle')).toBe(true);
    expect(kinds.has('stream')).toBe(true);
    expect(kinds.has('tarn')).toBe(true);
  }, 120000);

  it('names the top 8 summits by prominence with cell-centre positions and 30 m radius', () => {
    const w = alpha();
    const summits = w.features.filter((f) => f.kind === 'summit');
    const expected = computeProminence(w.hf)
      .peaks.filter((p) => p.prominenceM >= SUMMIT_PROMINENCE_M)
      .sort((a, b) => (b.prominenceM !== a.prominenceM ? b.prominenceM - a.prominenceM : a.cell - b.cell))
      .slice(0, NAMED_SUMMIT_COUNT);
    expect(summits).toHaveLength(expected.length);
    expect(summits.length).toBeLessThanOrEqual(NAMED_SUMMIT_COUNT);
    for (let k = 0; k < summits.length; k++) {
      const f = summits[k];
      const p = expected[k];
      expect(f?.id).toBe(`summit-${k}`);
      expect(f?.radiusM).toBe(SUMMIT_RADIUS_M);
      const pCell = p?.cell as number;
      const pi = pCell % GRID_N;
      const pj = (pCell - pi) / GRID_N;
      expect(f?.pos).toEqual({ e: pi * CELL_M, n: pj * CELL_M });
    }
  });

  it('names key-col saddles without duplicates and ridge geometry >= 150 m', () => {
    const w = alpha();
    const saddles = w.features.filter((f) => f.kind === 'saddle');
    const saddlePos = new Set<string>();
    for (const s of saddles) {
      const key = `${s.pos.e},${s.pos.n}`;
      expect(saddlePos.has(key), `duplicate saddle at ${key}`).toBe(false);
      saddlePos.add(key);
      expect(s.pos.e % CELL_M).toBe(0);
      expect(s.pos.n % CELL_M).toBe(0);
      expect(s.radiusM).toBe(0);
    }
    const ridges = w.features.filter((f) => f.kind === 'ridge');
    expect(ridges.length).toBeGreaterThan(0);
    expect(ridges.length).toBeLessThanOrEqual(NAMED_RIDGE_COUNT);
    const summitCells = new Set(
      w.features
        .filter((f) => f.kind === 'summit')
        .map((f) => `${f.pos.e},${f.pos.n}`),
    );
    for (const r of ridges) {
      expect(r.geom).toBeDefined();
      expect(r.geom?.closed).toBe(false);
      expect(r.radiusM).toBe(0);
      const pts = r.geom?.pts ?? new Float32Array(0);
      expect(pts.length % 2).toBe(0);
      expect(pts.length).toBeGreaterThanOrEqual(4);
      expect(polylineLengthM(pts)).toBeGreaterThanOrEqual(RIDGE_MIN_LENGTH_M);
      let isVertex = false;
      let pathMin = Infinity;
      for (let k = 0; k + 1 < pts.length; k += 2) {
        const e = pts[k] as number;
        const n = pts[k + 1] as number;
        if (e === r.pos.e && n === r.pos.n) {
          isVertex = true;
        }
        const ci = Math.round(e / CELL_M);
        const cj = Math.round(n / CELL_M);
        const hM = (w.hf.data[cj * GRID_N + ci] as number) * HF_UNIT_M - HF_OFFSET_M;
        if (hM < pathMin) {
          pathMin = hM;
        }
        if (k + 3 < pts.length) {
          const ni = Math.round((pts[k + 2] as number) / CELL_M);
          const nj = Math.round((pts[k + 3] as number) / CELL_M);
          expect(Math.max(Math.abs(ni - ci), Math.abs(nj - cj)), `ridge ${r.id} 8-connected`).toBe(1);
        }
      }
      expect(isVertex, `ridge ${r.id} pos is a path vertex`).toBe(true);
      // The col (first vertex) is the path's minimum by construction: the
      // maximin path has minimum equal to the col height.
      const firstH =
        (w.hf.data[
          Math.round((pts[1] as number) / CELL_M) * GRID_N + Math.round((pts[0] as number) / CELL_M)
        ] as number) * HF_UNIT_M - HF_OFFSET_M;
      expect(pathMin).toBeCloseTo(firstH, 6);
      const last = `${pts[pts.length - 2] as number},${pts[pts.length - 1] as number}`;
      expect(summitCells.has(last), `ridge ${r.id} ends at a named summit`).toBe(true);
    }
  });

  it('MaxHeap orders by key descending, steps ascending, cell ascending', () => {
    const heap = new MaxHeap(4);
    heap.push(5, 2, 10);
    heap.push(5, 1, 9);
    heap.push(7, 3, 3);
    heap.push(5, 1, 2);
    const out: Array<[number, number, number]> = [];
    for (;;) {
      const e = heap.pop();
      if (e === null) {
        break;
      }
      out.push([e.key, e.steps, e.cell]);
    }
    expect(out).toEqual([
      [7, 3, 3],
      [5, 1, 2],
      [5, 1, 9],
      [5, 2, 10],
    ]);
  });

  it('names up to 6 streams with midpoint positions and polyline geometry', () => {
    const w = alpha();
    const streams = w.features.filter((f) => f.kind === 'stream');
    expect(streams).toHaveLength(Math.min(NAMED_STREAM_COUNT, w.streams.length));
    for (let k = 0; k < streams.length; k++) {
      const f = streams[k];
      expect(f?.id).toBe(`stream-${k}`);
      expect(f?.geom?.closed).toBe(false);
      expect(f?.radiusM).toBe(0);
      const pts = f?.geom?.pts ?? new Float32Array(0);
      expect(pts.length).toBeGreaterThanOrEqual(2);
      // Midpoint lies inside the polyline's bounding box.
      let minE = Infinity;
      let maxE = -Infinity;
      let minN = Infinity;
      let maxN = -Infinity;
      for (let p = 0; p + 1 < pts.length; p += 2) {
        const e = pts[p] as number;
        const n = pts[p + 1] as number;
        if (e < minE) minE = e;
        if (e > maxE) maxE = e;
        if (n < minN) minN = n;
        if (n > maxN) maxN = n;
      }
      expect(f?.pos.e).toBeGreaterThanOrEqual(minE);
      expect(f?.pos.e).toBeLessThanOrEqual(maxE);
      expect(f?.pos.n).toBeGreaterThanOrEqual(minN);
      expect(f?.pos.n).toBeLessThanOrEqual(maxN);
    }
  });

  it('names every lake as a tarn with lake outline, cell-centre centroid and equivalent radius', () => {
    const w = alpha();
    const tarns = w.features.filter((f) => f.kind === 'tarn');
    expect(tarns.length).toBe(w.lakes.length);
    for (let k = 0; k < tarns.length; k++) {
      const f = tarns[k];
      const lake = w.lakes[k];
      expect(f?.id).toBe(`tarn-${k}`);
      expect(f?.geom).toBe(lake?.outline);
      expect(f?.geom?.closed).toBe(true);
      expect(f?.pos.e % CELL_M).toBe(0);
      expect(f?.pos.n % CELL_M).toBe(0);
      const areaM2 = polygonAreaM2(f?.geom?.pts ?? new Float32Array(0));
      const expectedRadius = Math.sqrt(areaM2 / Math.PI);
      expect(f?.radiusM).toBeCloseTo(expectedRadius, 3);
    }
  });
});
