// Stream carving, reach tracing, Chaikin smoothing, stream-mask rasterization
// and lake outlines (TDD P2.1 steps 6-7). Determinism-safe operations only.

import type { Polyline } from '../../contracts/world';
import {
  CELL_M,
  HF_OFFSET_M,
  HF_UNIT_M,
  STREAM_ACC_MIN,
  STREAM_BANK_FACTOR,
  STREAM_CARVE_MAX_M,
  STREAM_CARVE_STEP_M,
  STREAM_MASK_N,
  STREAM_MIN_LAND_M,
  STREAM_WIDTH_BASE_M,
  STREAM_WIDTH_MAX_M,
  STREAM_WIDTH_PER_BIT_M,
} from '../constants';
import { quantizeHeightM } from '../hf';
import { bitLength } from '../math';
import { D8_DI, D8_DJ, SEA_LEVEL_DATA } from './flood';

const CHAIKIN_PASSES = 2;

export function streamWidthM(acc: number): number {
  const level = bitLength(Math.floor(acc / STREAM_ACC_MIN));
  const width = STREAM_WIDTH_BASE_M + STREAM_WIDTH_PER_BIT_M * level;
  return width > STREAM_WIDTH_MAX_M ? STREAM_WIDTH_MAX_M : width;
}

export function streamCarveDepthM(acc: number): number {
  const level = bitLength(Math.floor(acc / STREAM_ACC_MIN));
  const depth = STREAM_CARVE_STEP_M * (1 + level);
  return depth > STREAM_CARVE_MAX_M ? STREAM_CARVE_MAX_M : depth;
}

/**
 * Carves stream cells and lowers their 8 neighbours by 40 percent of the
 * largest adjacent stream depth (TDD P2.1 step 6). Sea cells are never lowered;
 * land cells are kept at or above STREAM_MIN_LAND_M and only ever lowered.
 */
export function carveStreams(
  carved: Int32Array,
  acc: Uint32Array,
  isStream: Uint8Array,
  n: number,
): void {
  const total = n * n;
  const lowerM = new Float64Array(total);
  for (let cell = 0; cell < total; cell++) {
    if (isStream[cell] !== 1) {
      continue;
    }
    const depth = streamCarveDepthM(acc[cell] as number);
    if (depth > (lowerM[cell] as number)) {
      lowerM[cell] = depth;
    }
  }
  for (let j = 0; j < n; j++) {
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const cell = row + i;
      if (isStream[cell] !== 1) {
        continue;
      }
      const bank = streamCarveDepthM(acc[cell] as number) * STREAM_BANK_FACTOR;
      for (let k = 0; k < 8; k++) {
        const ni = i + (D8_DI[k] as number);
        const nj = j + (D8_DJ[k] as number);
        if (ni < 0 || ni >= n || nj < 0 || nj >= n) {
          continue;
        }
        const nb = nj * n + ni;
        if (carved[nb] <= SEA_LEVEL_DATA) {
          continue;
        }
        if (bank > (lowerM[nb] as number)) {
          lowerM[nb] = bank;
        }
      }
    }
  }
  const minLandData = quantizeHeightM(STREAM_MIN_LAND_M);
  for (let cell = 0; cell < total; cell++) {
    const drop = lowerM[cell] as number;
    if (drop <= 0) {
      continue;
    }
    const old = carved[cell] as number;
    if (old <= SEA_LEVEL_DATA) {
      continue;
    }
    const hM = old * HF_UNIT_M - HF_OFFSET_M;
    let next = quantizeHeightM(hM - drop);
    if (next < minLandData) {
      next = minLandData;
    }
    if (next > old) {
      next = old;
    }
    carved[cell] = next;
  }
}

function chaikin(pts: number[], passes: number): number[] {
  let cur = pts;
  for (let pass = 0; pass < passes; pass++) {
    if (cur.length <= 2) {
      break;
    }
    const out: number[] = [];
    out.push(cur[0] as number, cur[1] as number);
    for (let k = 0; k + 3 < cur.length; k += 2) {
      const x0 = cur[k] as number;
      const y0 = cur[k + 1] as number;
      const x1 = cur[k + 2] as number;
      const y1 = cur[k + 3] as number;
      out.push(x0 * 0.75 + x1 * 0.25, y0 * 0.75 + y1 * 0.25);
      out.push(x0 * 0.25 + x1 * 0.75, y0 * 0.25 + y1 * 0.75);
    }
    out.push(cur[cur.length - 2] as number, cur[cur.length - 1] as number);
    cur = out;
  }
  return cur;
}

export interface StreamGeometry {
  polylines: Polyline[];
  widths: number[];
  maxAcc: number[];
}

/**
 * Traces reaches downstream from sources and confluences (TDD P2.1 step 7),
 * smooths each with two Chaikin passes and records its maximum width.
 */
export function buildStreamPolylines(
  isStream: Uint8Array,
  receiver: Int32Array,
  acc: Uint32Array,
  n: number,
): StreamGeometry {
  const total = n * n;
  const inflow = new Uint32Array(total);
  for (let cell = 0; cell < total; cell++) {
    if (isStream[cell] !== 1) {
      continue;
    }
    const r = receiver[cell] as number;
    if (r >= 0 && isStream[r] === 1) {
      inflow[r] = (inflow[r] as number) + 1;
    }
  }

  const polylines: Polyline[] = [];
  const widths: number[] = [];
  const maxAcc: number[] = [];
  for (let startCell = 0; startCell < total; startCell++) {
    if (isStream[startCell] !== 1) {
      continue;
    }
    const inf = inflow[startCell] as number;
    if (inf !== 0 && inf < 2) {
      continue;
    }
    const cells: number[] = [];
    let cur = startCell;
    let guard = 0;
    while (guard <= total) {
      guard++;
      cells.push(cur);
      const r = receiver[cur] as number;
      if (r < 0 || isStream[r] !== 1) {
        break;
      }
      cur = r;
      if ((inflow[cur] as number) >= 2) {
        cells.push(cur);
        break;
      }
    }

    const pts: number[] = [];
    let width = 0;
    let accMax = 0;
    for (let k = 0; k < cells.length; k++) {
      const cell = cells[k] as number;
      const i = cell % n;
      const j = (cell - i) / n;
      pts.push(i * CELL_M, j * CELL_M);
      const a = acc[cell] as number;
      if (a > accMax) {
        accMax = a;
      }
      const w = streamWidthM(a);
      if (w > width) {
        width = w;
      }
    }
    const smoothed = chaikin(pts, CHAIKIN_PASSES);
    polylines.push({ pts: new Float32Array(smoothed), closed: false });
    widths.push(width);
    maxAcc.push(accMax);
  }
  return { polylines, widths, maxAcc };
}

function distSqToSegment(
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = 0;
  if (len2 > 0) {
    t = ((cx - x1) * dx + (cy - y1) * dy) / len2;
    if (t < 0) {
      t = 0;
    } else if (t > 1) {
      t = 1;
    }
  }
  const qx = cx - (x1 + t * dx);
  const qy = cy - (y1 + t * dy);
  return qx * qx + qy * qy;
}

/** Rasterizes stream polylines into the 2 m stream mask (TDD P2.1 step 7). */
export function rasterizeStreams(
  polylines: readonly Polyline[],
  widths: readonly number[],
  maskN = STREAM_MASK_N,
): Uint8Array {
  const mask = new Uint8Array(maskN * maskN);
  for (let p = 0; p < polylines.length; p++) {
    const pts = polylines[p]?.pts;
    if (pts === undefined || pts.length < 2) {
      continue;
    }
    const width = widths[p] ?? 0;
    const half = width / 2;
    const half2 = half * half;
    const pointCount = pts.length / 2;
    const segCount = pointCount > 1 ? pointCount - 1 : 1;
    for (let s = 0; s < segCount; s++) {
      const k0 = s * 2;
      const k1 = pointCount > 1 ? (s + 1) * 2 : s * 2;
      const x1 = pts[k0] as number;
      const y1 = pts[k0 + 1] as number;
      const x2 = pts[k1] as number;
      const y2 = pts[k1 + 1] as number;
      const minX = (x1 < x2 ? x1 : x2) - half;
      const maxX = (x1 > x2 ? x1 : x2) + half;
      const minY = (y1 < y2 ? y1 : y2) - half;
      const maxY = (y1 > y2 ? y1 : y2) + half;
      let aMin = Math.ceil((minX - 1) / 2);
      let aMax = Math.floor((maxX - 1) / 2);
      let bMin = Math.ceil((minY - 1) / 2);
      let bMax = Math.floor((maxY - 1) / 2);
      if (aMin < 0) {
        aMin = 0;
      }
      if (bMin < 0) {
        bMin = 0;
      }
      if (aMax >= maskN) {
        aMax = maskN - 1;
      }
      if (bMax >= maskN) {
        bMax = maskN - 1;
      }
      for (let b = bMin; b <= bMax; b++) {
        const cy = 2 * b + 1;
        const row = b * maskN;
        for (let a = aMin; a <= aMax; a++) {
          const cx = 2 * a + 1;
          if (distSqToSegment(cx, cy, x1, y1, x2, y2) <= half2) {
            mask[row + a] = 1;
          }
        }
      }
    }
  }
  return mask;
}

interface DirEdge {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
}

function cornerKey(x: number, y: number): number {
  return (x + 4) * 8192 + (y + 4);
}

/**
 * Traces the boundary of the lake cell set as closed loops of cell edges and
 * returns the largest loop in metres (corners at cell boundaries).
 */
export function traceLakeOutline(lakeMask: Uint8Array, n: number, cellM = CELL_M): Polyline {
  const edges: DirEdge[] = [];
  const outgoing = new Map<number, number[]>();
  const addEdge = (sx: number, sy: number, ex: number, ey: number): void => {
    const idx = edges.length;
    edges.push({ sx, sy, ex, ey });
    const k = cornerKey(sx, sy);
    const list = outgoing.get(k);
    if (list === undefined) {
      outgoing.set(k, [idx]);
    } else {
      list.push(idx);
    }
  };

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (lakeMask[j * n + i] !== 1) {
        continue;
      }
      const swx = 2 * i - 1;
      const swy = 2 * j - 1;
      const sex = 2 * i + 1;
      const sey = 2 * j - 1;
      const nex = 2 * i + 1;
      const ney = 2 * j + 1;
      const nwx = 2 * i - 1;
      const nwy = 2 * j + 1;
      if (j === 0 || lakeMask[(j - 1) * n + i] !== 1) {
        addEdge(swx, swy, sex, sey);
      }
      if (i === n - 1 || lakeMask[j * n + i + 1] !== 1) {
        addEdge(sex, sey, nex, ney);
      }
      if (j === n - 1 || lakeMask[(j + 1) * n + i] !== 1) {
        addEdge(nex, ney, nwx, nwy);
      }
      if (i === 0 || lakeMask[j * n + i - 1] !== 1) {
        addEdge(nwx, nwy, swx, swy);
      }
    }
  }

  const used = new Uint8Array(edges.length);
  let best: number[] = [];
  let bestArea = -1;
  for (let e0 = 0; e0 < edges.length; e0++) {
    if (used[e0] === 1) {
      continue;
    }
    const loop: number[] = [];
    let cur = e0;
    while (cur >= 0 && used[cur] === 0) {
      used[cur] = 1;
      const edge = edges[cur] as DirEdge;
      loop.push(edge.sx, edge.sy);
      const nexts = outgoing.get(cornerKey(edge.ex, edge.ey));
      let next = -1;
      if (nexts !== undefined) {
        for (let k = 0; k < nexts.length; k++) {
          const cand = nexts[k] as number;
          if (used[cand] === 0) {
            next = cand;
            break;
          }
        }
      }
      cur = next;
    }
    const count = loop.length / 2;
    if (count < 3) {
      continue;
    }
    let area2 = 0;
    for (let k = 0; k < count; k++) {
      const x0 = loop[k * 2] as number;
      const y0 = loop[k * 2 + 1] as number;
      const nextK = (k + 1) % count;
      const x1 = loop[nextK * 2] as number;
      const y1 = loop[nextK * 2 + 1] as number;
      area2 += x0 * y1 - x1 * y0;
    }
    const area = area2 < 0 ? -area2 : area2;
    if (area > bestArea) {
      bestArea = area;
      best = loop;
    }
  }

  const pts = new Float32Array(best.length);
  const halfCellM = cellM / 2;
  for (let k = 0; k < best.length; k++) {
    pts[k] = (best[k] as number) * halfCellM;
  }
  return { pts, closed: true };
}
