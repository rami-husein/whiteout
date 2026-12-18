// Named features stage (TDD P2.2, P2-T04). Determinism-safe operations only
// (TDD 1.5.1): integer heights, ties by cell index, no Math approximations.
//
// Creates summits, saddles, ridges, streams and tarns from the carved
// heightfield and hydrology outputs. Names are left empty for the names stage.
// Ridges are maximin ("widest") 8-connected paths from each key col to its
// summit, maximising the minimum height along the path (ties: shorter path,
// then lower cell indices; ADR 0011), searched inside a bounding box around
// col and summit expanded by RIDGE_SEARCH_MARGIN_M. A ridge is dropped when
// its path is shorter than RIDGE_MIN_LENGTH_M (150 m).

import type { Feature, Polyline, Vec2 } from '../../contracts/world';
import {
  CELL_M,
  GRID_N,
  NAMED_RIDGE_COUNT,
  NAMED_STREAM_COUNT,
  NAMED_SUMMIT_COUNT,
  RIDGE_MIN_LENGTH_M,
  RIDGE_SEARCH_MARGIN_M,
  SUMMIT_PROMINENCE_M,
  SUMMIT_RADIUS_M,
} from '../constants';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';
import { D8_DI, D8_DJ } from './flood';
import { MaxHeap } from './heap';
import { computeProminence, type ProminencePeak } from './prominence';

interface NamedPeak extends ProminencePeak {
  id: string;
  rank: number;
}

function cellCentre(cell: number): Vec2 {
  const i = cell % GRID_N;
  const j = (cell - i) / GRID_N;
  return { e: i * CELL_M, n: j * CELL_M };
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

function polylineMidpoint(pts: Float32Array): Vec2 {
  const count = pts.length / 2;
  if (count === 0) {
    return { e: 0, n: 0 };
  }
  if (count === 1) {
    return { e: pts[0] as number, n: pts[1] as number };
  }
  const total = polylineLengthM(pts);
  const half = total / 2;
  let walked = 0;
  for (let k = 0; k + 3 < pts.length; k += 2) {
    const x0 = pts[k] as number;
    const y0 = pts[k + 1] as number;
    const x1 = pts[k + 2] as number;
    const y1 = pts[k + 3] as number;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const seg = Math.sqrt(dx * dx + dy * dy);
    if (walked + seg >= half && seg > 0) {
      const t = (half - walked) / seg;
      return { e: x0 + dx * t, n: y0 + dy * t };
    }
    walked += seg;
  }
  return { e: pts[pts.length - 2] as number, n: pts[pts.length - 1] as number };
}

/**
 * Maximin ("widest") 8-connected path from colCell to summitCell inside a
 * bounding box expanded by RIDGE_SEARCH_MARGIN_M. Maximises the minimum height
 * along the path; ties prefer fewer steps, then lower cell indices. Dijkstra on
 * a max-heap keyed by (bottleneck height units desc, steps asc, cell index asc).
 */
export function traceRidge(data: Uint16Array, n: number, colCell: number, summitCell: number): number[] | null {
  if (colCell < 0 || summitCell < 0 || colCell === summitCell) {
    return null;
  }
  const colI = colCell % n;
  const colJ = (colCell - colI) / n;
  const sumI = summitCell % n;
  const sumJ = (summitCell - sumI) / n;
  const margin = Math.ceil(RIDGE_SEARCH_MARGIN_M / CELL_M);
  const iLo = Math.max(0, Math.min(colI, sumI) - margin);
  const iHi = Math.min(n - 1, Math.max(colI, sumI) + margin);
  const jLo = Math.max(0, Math.min(colJ, sumJ) - margin);
  const jHi = Math.min(n - 1, Math.max(colJ, sumJ) + margin);
  const w = iHi - iLo + 1;
  const h = jHi - jLo + 1;
  const size = w * h;
  const bestB = new Int32Array(size).fill(-1);
  const bestSteps = new Int32Array(size).fill(0);
  const parent = new Int32Array(size).fill(-1);
  const settled = new Uint8Array(size);

  const startLocal = (colJ - jLo) * w + (colI - iLo);
  const goalLocal = (sumJ - jLo) * w + (sumI - iLo);
  const startB = data[colCell] as number;
  bestB[startLocal] = startB;
  const heap = new MaxHeap(size);
  heap.push(startB, 0, startLocal);

  while (heap.size > 0) {
    const entry = heap.pop();
    if (entry === null) {
      break;
    }
    const local = entry.cell;
    if (settled[local] === 1) {
      continue;
    }
    if (entry.key !== (bestB[local] as number) || entry.steps !== (bestSteps[local] as number)) {
      continue;
    }
    settled[local] = 1;
    if (local === goalLocal) {
      const rev: number[] = [];
      let cur: number = local;
      while (cur >= 0) {
        const li = cur % w;
        const lj = (cur - li) / w;
        const gi = iLo + li;
        const gj = jLo + lj;
        rev.push(gj * n + gi);
        cur = parent[cur] as number;
      }
      const path: number[] = [];
      for (let k = rev.length - 1; k >= 0; k--) {
        path.push(rev[k] as number);
      }
      return path;
    }
    const li = local % w;
    const lj = (local - li) / w;
    const gi = iLo + li;
    const gj = jLo + lj;
    const curB = entry.key;
    const curSteps = entry.steps;
    for (let k = 0; k < 8; k++) {
      const ni = gi + (D8_DI[k] as number);
      const nj = gj + (D8_DJ[k] as number);
      if (ni < iLo || ni > iHi || nj < jLo || nj > jHi) {
        continue;
      }
      const nbLocal = (nj - jLo) * w + (ni - iLo);
      if (settled[nbLocal] === 1) {
        continue;
      }
      const nbCell = nj * n + ni;
      const nbH = data[nbCell] as number;
      const candB = curB < nbH ? curB : nbH;
      const candSteps = curSteps + 1;
      const oldB = bestB[nbLocal] as number;
      let better = false;
      if (oldB < 0) {
        better = true;
      } else if (candB > oldB) {
        better = true;
      } else if (candB === oldB) {
        const oldSteps = bestSteps[nbLocal] as number;
        if (candSteps < oldSteps) {
          better = true;
        } else if (candSteps === oldSteps && local < (parent[nbLocal] as number)) {
          better = true;
        }
      }
      if (!better) {
        continue;
      }
      bestB[nbLocal] = candB;
      bestSteps[nbLocal] = candSteps;
      parent[nbLocal] = local;
      heap.push(candB, candSteps, nbLocal);
    }
  }
  return null;
}

export function featuresStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  void rng;
  void opts;
  const hf = d.hf;
  const n = hf.n;

  const features: Feature[] = d.features.slice();

  // Summits: top NAMED_SUMMIT_COUNT peaks by prominence, each at least
  // SUMMIT_PROMINENCE_M, ties by cell index.
  const { peaks } = computeProminence(hf);
  const candidates = peaks
    .filter((p) => p.prominenceM >= SUMMIT_PROMINENCE_M)
    .slice()
    .sort((a, b) => {
      if (b.prominenceM !== a.prominenceM) {
        return b.prominenceM - a.prominenceM;
      }
      return a.cell - b.cell;
    });
  const named: NamedPeak[] = [];
  const summitCount = candidates.length < NAMED_SUMMIT_COUNT ? candidates.length : NAMED_SUMMIT_COUNT;
  for (let k = 0; k < summitCount; k++) {
    const p = candidates[k] as ProminencePeak;
    named.push({ ...p, id: `summit-${k}`, rank: k });
  }
  for (let k = 0; k < named.length; k++) {
    const p = named[k] as NamedPeak;
    features.push({
      id: p.id,
      kind: 'summit',
      name: '',
      pos: cellCentre(p.cell),
      radiusM: SUMMIT_RADIUS_M,
      history: '',
    });
  }

  // Saddles: key col of each named summit except the highest peak, and
  // deduplicated when two summits share a key col cell.
  const usedCols = new Set<number>();
  let saddleIndex = 0;
  for (let k = 0; k < named.length; k++) {
    const p = named[k] as NamedPeak;
    if (k === 0) {
      continue;
    }
    if (p.colCell < 0 || p.colCell === p.cell || usedCols.has(p.colCell)) {
      continue;
    }
    usedCols.add(p.colCell);
    features.push({
      id: `saddle-${saddleIndex}`,
      kind: 'saddle',
      name: '',
      pos: cellCentre(p.colCell),
      radiusM: 0,
      history: '',
    });
    saddleIndex++;
  }

  // Ridges: greedy ascent from the col to the summit for the top named summits
  // that have a key col.
  const ridgeSources: NamedPeak[] = [];
  for (let k = 1; k < named.length && ridgeSources.length < NAMED_RIDGE_COUNT; k++) {
    const p = named[k] as NamedPeak;
    if (p.colCell >= 0 && p.colCell !== p.cell) {
      ridgeSources.push(p);
    }
  }
  let ridgeIndex = 0;
  for (let r = 0; r < ridgeSources.length; r++) {
    const p = ridgeSources[r] as NamedPeak;
    const path = traceRidge(hf.data, n, p.colCell, p.cell);
    if (path === null) {
      continue;
    }
    const pts = new Float32Array(path.length * 2);
    for (let k = 0; k < path.length; k++) {
      const cell = path[k] as number;
      const i = cell % n;
      const j = (cell - i) / n;
      pts[k * 2] = i * CELL_M;
      pts[k * 2 + 1] = j * CELL_M;
    }
    const geom: Polyline = { pts, closed: false };
    if (polylineLengthM(geom.pts) < RIDGE_MIN_LENGTH_M) {
      continue;
    }
    const mid = path[Math.floor((path.length - 1) / 2)] as number;
    features.push({
      id: `ridge-${ridgeIndex}`,
      kind: 'ridge',
      name: '',
      pos: cellCentre(mid),
      radiusM: 0,
      history: '',
      geom,
    });
    ridgeIndex++;
  }

  // Streams: the NAMED_STREAM_COUNT reaches with the greatest accumulation.
  const streamOrder: number[] = [];
  for (let p = 0; p < d.streams.length; p++) {
    streamOrder.push(p);
  }
  streamOrder.sort((a, b) => {
    const aa = d.streamAcc[a] ?? 0;
    const bb = d.streamAcc[b] ?? 0;
    if (bb !== aa) {
      return bb - aa;
    }
    return a - b;
  });
  const streamCount =
    streamOrder.length < NAMED_STREAM_COUNT ? streamOrder.length : NAMED_STREAM_COUNT;
  for (let k = 0; k < streamCount; k++) {
    const idx = streamOrder[k] as number;
    const poly = d.streams[idx];
    if (poly === undefined) {
      continue;
    }
    features.push({
      id: `stream-${k}`,
      kind: 'stream',
      name: '',
      pos: polylineMidpoint(poly.pts),
      radiusM: 0,
      history: '',
      geom: poly,
    });
  }

  // Tarns: every lake with centroid (rounded to cell centre), outline and
  // equivalent circular radius.
  for (let k = 0; k < d.lakes.length; k++) {
    const lake = d.lakes[k];
    if (lake === undefined) {
      continue;
    }
    const cells = d.lakeCells[k] ?? [];
    let sumI = 0;
    let sumJ = 0;
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c] as number;
      const i = cell % n;
      const j = (cell - i) / n;
      sumI += i;
      sumJ += j;
    }
    const count = cells.length;
    const ci = count > 0 ? Math.round(sumI / count) : 0;
    const cj = count > 0 ? Math.round(sumJ / count) : 0;
    const areaM2 = count * CELL_M * CELL_M;
    const radiusM = Math.sqrt(areaM2 / Math.PI);
    features.push({
      id: `tarn-${k}`,
      kind: 'tarn',
      name: '',
      pos: { e: ci * CELL_M, n: cj * CELL_M },
      radiusM,
      history: '',
      geom: lake.outline,
    });
  }

  d.features = features;
  return d;
}
