// Named features stage (TDD P2.2, P2-T04). Determinism-safe operations only
// (TDD 1.5.1): integer heights, ties by cell index, no Math approximations.
//
// Creates summits, saddles, ridges, streams and tarns from the carved
// heightfield and hydrology outputs. Names are left empty for the names stage.
// Ridges are a greedy ascent (strictly highest 8-neighbour, ties by lowest cell
// index) from each key col; a ridge is dropped when the ascent fails to reach
// its summit or when the path is shorter than RIDGE_MIN_LENGTH_M (150 m).

import type { Feature, Polyline, Vec2 } from '../../contracts/world';
import {
  CELL_M,
  GRID_N,
  NAMED_RIDGE_COUNT,
  NAMED_STREAM_COUNT,
  NAMED_SUMMIT_COUNT,
  RIDGE_MAX_STEPS,
  RIDGE_MIN_LENGTH_M,
  SUMMIT_PROMINENCE_M,
  SUMMIT_RADIUS_M,
} from '../constants';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';
import { D8_DI, D8_DJ } from './flood';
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

/** Greedy ascent from colCell to summitCell; returns cell path or null. */
function traceRidge(data: Uint16Array, n: number, colCell: number, summitCell: number): number[] | null {
  if (colCell < 0 || summitCell < 0 || colCell === summitCell) {
    return null;
  }
  const path: number[] = [colCell];
  let cur = colCell;
  for (let step = 0; step < RIDGE_MAX_STEPS; step++) {
    if (cur === summitCell) {
      return path;
    }
    const i = cur % n;
    const j = (cur - i) / n;
    const curH = data[cur] as number;
    let bestCell = -1;
    let bestH = curH;
    for (let k = 0; k < 8; k++) {
      const ni = i + (D8_DI[k] as number);
      const nj = j + (D8_DJ[k] as number);
      if (ni < 0 || ni >= n || nj < 0 || nj >= n) {
        continue;
      }
      const nb = nj * n + ni;
      const h = data[nb] as number;
      // Strictly uphill only; ties go to the lowest cell index.
      if (h <= curH) {
        continue;
      }
      if (bestCell < 0 || h > bestH || (h === bestH && nb < bestCell)) {
        bestH = h;
        bestCell = nb;
      }
    }
    if (bestCell < 0) {
      // Reached a local maximum that is not the summit.
      return null;
    }
    cur = bestCell;
    path.push(cur);
  }
  return cur === summitCell ? path : null;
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
