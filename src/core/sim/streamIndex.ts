// Stream proximity index (TDD P3.2, P3-A12): an 8 m grid over the world
// storing, for each cell, the nearest streamMask cell (2 m cells). The build
// runs an exact separable squared-distance transform from all stream-mask
// cells: for each target row, pick the nearest stream cell in every mask
// column and lower-envelope those per-column parabolas along the row. This
// keeps, for every 8 m cell, the stream cell truly closest to its centre
// (a single-candidate 8-neighbour BFS approximation leaves up to 5.66 m error).

import type { Vec2, World } from '../../contracts/world';
import {
  STREAM_INDEX_CELL_M,
  STREAM_INDEX_N,
  STREAM_MASK_N,
} from '../constants';
import { clamp, wrapDeg } from '../math';

export interface StreamReading {
  distM: number;
  bearingDeg: number;
}

export interface StreamIndex {
  readonly cellM: number;
  readonly n: number;
  readonly hasStreams: boolean;
  // Nearest streamMask cell linear index (sj * STREAM_MASK_N + si), or -1.
  readonly candidates: Int32Array;
  // Centre of that streamMask cell in metres, or -1.
  readonly srcE: Int16Array;
  readonly srcN: Int16Array;
}

const MASK_CELL_M = 2;
const MASK_CENTRE_M = 1;
const GRID_CENTRE_M = STREAM_INDEX_CELL_M / 2;
const RAD_TO_DEG = 180 / Math.PI;

export function buildStreamIndex(world: World): StreamIndex {
  const n = STREAM_INDEX_N;
  const cellM = STREAM_INDEX_CELL_M;
  const total = n * n;
  const candidates = new Int32Array(total);
  const srcE = new Int16Array(total);
  const srcN = new Int16Array(total);
  candidates.fill(-1);
  srcE.fill(-1);
  srcN.fill(-1);

  const mask = world.streamMask;
  if (mask.length < STREAM_MASK_N * STREAM_MASK_N) {
    return { cellM, n, hasStreams: false, candidates, srcE, srcN };
  }

  // Sorted stream-mask rows per mask column (row-major scan keeps them sorted).
  const colRows: number[][] = new Array(STREAM_MASK_N);
  let hasStreams = false;
  for (let si = 0; si < STREAM_MASK_N; si++) {
    colRows[si] = [];
  }
  for (let sj = 0; sj < STREAM_MASK_N; sj++) {
    const row = sj * STREAM_MASK_N;
    for (let si = 0; si < STREAM_MASK_N; si++) {
      if (mask[row + si] === 1) {
        hasStreams = true;
        colRows[si].push(sj);
      }
    }
  }
  if (!hasStreams) {
    return { cellM, n, hasStreams: false, candidates, srcE, srcN };
  }

  // Lower envelope over mask columns for each target row.
  const envX = new Float64Array(STREAM_MASK_N);
  const envW = new Float64Array(STREAM_MASK_N);
  const envSy = new Int32Array(STREAM_MASK_N);
  const envSrc = new Int32Array(STREAM_MASK_N);
  const envStart = new Float64Array(STREAM_MASK_N);

  for (let gy = 0; gy < n; gy++) {
    const ty = gy * cellM + GRID_CENTRE_M;
    let m = 0;
    for (let si = 0; si < STREAM_MASK_N; si++) {
      const rows = colRows[si];
      const count = rows.length;
      if (count === 0) {
        continue;
      }
      // Nearest stream row in this column to ty (sy = 2 * sj + 1).
      const targetRow = (ty - MASK_CENTRE_M) / MASK_CELL_M;
      let lo = 0;
      let hi = count;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (rows[mid] < targetRow) {
          lo = mid + 1;
        } else {
          hi = mid;
        }
      }
      let bestSj = lo < count ? rows[lo] : rows[count - 1];
      let bestDy = Math.abs(bestSj * MASK_CELL_M + MASK_CENTRE_M - ty);
      if (lo > 0) {
        const prevSj = rows[lo - 1];
        const prevDy = Math.abs(prevSj * MASK_CELL_M + MASK_CENTRE_M - ty);
        if (prevDy < bestDy) {
          bestSj = prevSj;
          bestDy = prevDy;
        }
      }
      const sx = si * MASK_CELL_M + MASK_CENTRE_M;
      const sy = bestSj * MASK_CELL_M + MASK_CENTRE_M;
      const w = bestDy * bestDy;
      const src = bestSj * STREAM_MASK_N + si;

      let start = -Infinity;
      while (m > 0) {
        const p = m - 1;
        const prevX = envX[p];
        const xint =
          (sx * sx + w - prevX * prevX - envW[p]) / (2 * (sx - prevX));
        if (xint <= envStart[p]) {
          m -= 1;
        } else {
          start = xint;
          break;
        }
      }
      if (m === 0) {
        start = -Infinity;
      }
      envX[m] = sx;
      envW[m] = w;
      envSy[m] = sy;
      envSrc[m] = src;
      envStart[m] = start;
      m += 1;
    }

    let p = 0;
    for (let gx = 0; gx < n; gx++) {
      const tx = gx * cellM + GRID_CENTRE_M;
      while (p + 1 < m && tx >= envStart[p + 1]) {
        p += 1;
      }
      const g = gy * n + gx;
      candidates[g] = envSrc[p];
      srcE[g] = envX[p];
      srcN[g] = envSy[p];
    }
  }

  return { cellM, n, hasStreams: true, candidates, srcE, srcN };
}

// Nearest stream point to pos: look up the 8 m cell, then compare the stored
// candidates of that cell and its 8 neighbours, taking the closest in exact
// Euclidean distance to the candidate mask cell centre.
export function nearestStream(index: StreamIndex, pos: Vec2): StreamReading {
  if (!index.hasStreams) {
    return { distM: Infinity, bearingDeg: 0 };
  }
  const n = index.n;
  const gx = clamp(Math.floor(pos.e / index.cellM), 0, n - 1);
  const gy = clamp(Math.floor(pos.n / index.cellM), 0, n - 1);
  let bestD2 = Infinity;
  let bestE = 0;
  let bestN = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const ny = gy + dy;
    if (ny < 0 || ny >= n) {
      continue;
    }
    for (let dx = -1; dx <= 1; dx++) {
      const nx = gx + dx;
      if (nx < 0 || nx >= n) {
        continue;
      }
      const g = ny * n + nx;
      if (index.candidates[g] < 0) {
        continue;
      }
      const sE = index.srcE[g];
      const sN = index.srcN[g];
      const dE = sE - pos.e;
      const dN = sN - pos.n;
      const d2 = dE * dE + dN * dN;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestE = sE;
        bestN = sN;
      }
    }
  }
  if (!Number.isFinite(bestD2)) {
    return { distM: Infinity, bearingDeg: 0 };
  }
  const distM = Math.sqrt(bestD2);
  const bearingDeg = wrapDeg(Math.atan2(bestE - pos.e, bestN - pos.n) * RAD_TO_DEG);
  return { distM, bearingDeg };
}

// Exposed for tests: coordinates of a streamMask cell centre.
export function streamMaskCellCentre(maskIdx: number): { e: number; n: number } {
  const si = maskIdx % STREAM_MASK_N;
  const sj = Math.floor(maskIdx / STREAM_MASK_N);
  return {
    e: si * MASK_CELL_M + MASK_CENTRE_M,
    n: sj * MASK_CELL_M + MASK_CENTRE_M,
  };
}
