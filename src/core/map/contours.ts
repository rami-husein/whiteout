// Contour extraction (TDD P2.3, P2-T05). Pure and worker-safe:
// only determinism-safe arithmetic (+ - * /, sqrt, floor, ceil, round, abs, min, max, imul).

import type { Heightfield, Polyline } from '../../contracts/world';
import {
  CONTOUR_INDEX_EVERY_M,
  CONTOUR_INTERVAL_M,
  HF_OFFSET_M,
  HF_UNIT_M,
} from '../constants';
import { chaikin } from './chaikin';

export { chaikin };

// Threshold offset so no quantized grid height equals a contour level (TDD P2.3).
const CONTOUR_OFFSET_M = 1 / 32; // m
const CONTOUR_MIN_LENGTH_M = 12; // m
const CONTOUR_QUANT_PER_M = 64; // endpoints hashed at 1/64 m
// round(e * 64) <= 204800 < 2^18, so key = qe * 2^21 + qn is an exact double.
const KEY_STRIDE = 2097152; // 2^21
const BUCKET_M = 256; // m
const INITIAL_SEGMENT_CAP = 256;
const U32_RANGE = 4294967296; // 2^32

export interface ContourLevel {
  levelM: number;
  index: boolean;
  lines: Polyline[];
}

// cells is a sparse spatial grid: row-major (north-south rows, east-west columns).
// Each cell is a flat Uint32Array of (levelIdx, lineIdx) pairs whose line bounding
// box overlaps that 256 m cell.
export interface ContourBuckets {
  cellM: 256;
  nx: number;
  ny: number;
  cells: Uint32Array[];
}

export interface ContourSet {
  levels: ContourLevel[];
  buckets: ContourBuckets;
}

export interface ContourOptions {
  intervalM?: number;
  indexEveryM?: number;
  minLengthM?: number;
}

interface LevelBuilder {
  n: number;
  coords: Float32Array; // [ax, ay, bx, by] per segment
  keys: Float64Array; // quantized endpoint keys [ka, kb]
}

function makeBuilder(): LevelBuilder {
  return {
    n: 0,
    coords: new Float32Array(INITIAL_SEGMENT_CAP * 4),
    keys: new Float64Array(INITIAL_SEGMENT_CAP * 2),
  };
}

function growBuilder(b: LevelBuilder): void {
  const newCap = (b.coords.length / 4) * 2;
  const coords = new Float32Array(newCap * 4);
  coords.set(b.coords);
  const keys = new Float64Array(newCap * 2);
  keys.set(b.keys);
  b.coords = coords;
  b.keys = keys;
}

function endpointKey(eM: number, nM: number): number {
  const qe = Math.round(eM * CONTOUR_QUANT_PER_M);
  const qn = Math.round(nM * CONTOUR_QUANT_PER_M);
  return qe * KEY_STRIDE + qn;
}

function pushSegment(
  b: LevelBuilder,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  const s = b.n;
  if (s * 4 + 4 > b.coords.length) {
    growBuilder(b);
  }
  const co = s * 4;
  const c = b.coords;
  // Quantized keys are computed from the double coordinates before the Float32 store.
  const k0 = endpointKey(x0, y0);
  const k1 = endpointKey(x1, y1);
  c[co] = x0;
  c[co + 1] = y0;
  c[co + 2] = x1;
  c[co + 3] = y1;
  const ko = s * 2;
  const k = b.keys;
  k[ko] = k0;
  k[ko + 1] = k1;
  b.n = s + 1;
}

function joinLevel(b: LevelBuilder, minLengthM: number): Polyline[] {
  const nSeg = b.n;
  if (nSeg === 0) {
    return [];
  }

  const link = new Int32Array(nSeg * 2);
  link.fill(-1);

  let cap = 16;
  const need = nSeg * 4;
  while (cap < need) {
    cap *= 2;
  }
  const hkeys = new Float64Array(cap);
  hkeys.fill(-1);
  const hvals = new Int32Array(cap);
  const mask = cap - 1;
  const keys = b.keys;

  for (let s = 0; s < nSeg; s++) {
    const base = s * 2;
    for (let side = 0; side < 2; side++) {
      const occ = base + side;
      const key = keys[base + side];
      const lo = key >>> 0;
      const hi = Math.floor(key / U32_RANGE);
      let h = Math.imul(lo ^ Math.imul(hi, 0x9e3779b1), 0x85ebca6b);
      h ^= h >>> 13;
      let slot = h & mask;
      for (;;) {
        const found = hkeys[slot];
        if (found === -1) {
          hkeys[slot] = key;
          hvals[slot] = occ;
          break;
        }
        if (found === key) {
          const prev = hvals[slot];
          link[prev] = occ;
          link[occ] = prev;
          break;
        }
        slot = (slot + 1) & mask;
      }
    }
  }

  const coords = b.coords;
  const visited = new Uint8Array(nSeg);
  const lines: Polyline[] = [];

  let scratch = new Float32Array(1024 * 2);
  let scratchCap = 1024; // points

  const emitLine = (startOcc: number): void => {
    const startSeg = startOcc >> 1;
    const pStart = startSeg * 4 + (startOcc & 1) * 2;
    const startX = coords[pStart];
    const startY = coords[pStart + 1];

    if (scratchCap < 1) {
      scratch = new Float32Array(2);
      scratchCap = 1;
    }
    scratch[0] = startX;
    scratch[1] = startY;
    let count = 1;
    let prevX = startX;
    let prevY = startY;
    let length = 0;
    let closed = false;
    let cur = startOcc;

    for (;;) {
      const seg = cur >> 1;
      visited[seg] = 1;
      const other = cur ^ 1;
      const next = link[other];

      if (next === startOcc) {
        // Returning to the start: close the loop without duplicating the point,
        // but count the final closing segment in the total length.
        const dx = startX - prevX;
        const dy = startY - prevY;
        length += Math.sqrt(dx * dx + dy * dy);
        closed = true;
        break;
      }

      const p = seg * 4 + (other & 1) * 2;
      const x = coords[p];
      const y = coords[p + 1];
      if (count >= scratchCap) {
        const grown = new Float32Array(scratchCap * 2 * 2);
        grown.set(scratch);
        scratch = grown;
        scratchCap *= 2;
      }
      scratch[count * 2] = x;
      scratch[count * 2 + 1] = y;
      count++;

      const dx = x - prevX;
      const dy = y - prevY;
      length += Math.sqrt(dx * dx + dy * dy);
      prevX = x;
      prevY = y;

      if (next === -1) {
        break;
      }
      cur = next;
    }

    if (length < minLengthM) {
      return;
    }
    lines.push({ pts: scratch.slice(0, count * 2), closed });
  };

  // Open chains first: start from a free endpoint so the whole chain is walked.
  for (let s = 0; s < nSeg; s++) {
    if (visited[s]) {
      continue;
    }
    const o0 = s * 2;
    const o1 = o0 + 1;
    if (link[o0] === -1) {
      emitLine(o0);
    } else if (link[o1] === -1) {
      emitLine(o1);
    }
  }
  // Remaining segments are closed loops.
  for (let s = 0; s < nSeg; s++) {
    if (!visited[s]) {
      emitLine(s * 2);
    }
  }

  return lines;
}

export function extractContours(hf: Heightfield, opts: ContourOptions = {}): ContourSet {
  const intervalM = opts.intervalM ?? CONTOUR_INTERVAL_M;
  const indexEveryM = opts.indexEveryM ?? CONTOUR_INDEX_EVERY_M;
  const minLengthM = opts.minLengthM ?? CONTOUR_MIN_LENGTH_M;
  if (!(intervalM > 0)) {
    throw new Error('extractContours: intervalM must be positive');
  }

  const n = hf.n;
  const cellM = hf.cellM;
  const data = hf.data;

  // Data units: height = data * HF_UNIT_M - HF_OFFSET_M.
  // Contour threshold t = levelM + 1/32, so tData = zeroData + k * stepData.
  const zeroData = (HF_OFFSET_M + CONTOUR_OFFSET_M) / HF_UNIT_M;
  const stepData = intervalM / HF_UNIT_M;

  let maxData = 0;
  for (let p = 0; p < data.length; p++) {
    if (data[p] > maxData) {
      maxData = data[p];
    }
  }
  const maxH = maxData * HF_UNIT_M - HF_OFFSET_M;
  let maxK = Math.floor(maxH / intervalM);
  if (maxK < 0) {
    maxK = 0;
  }

  const builders: LevelBuilder[] = [];
  for (let k = 0; k <= maxK; k++) {
    builders.push(makeBuilder());
  }

  const nxCells = n - 1;
  const nyCells = n - 1;

  for (let j = 0; j < nyCells; j++) {
    const row = j * n;
    const y0 = j * cellM;
    const y1 = (j + 1) * cellM;
    for (let i = 0; i < nxCells; i++) {
      const base = row + i;
      const d00 = data[base];
      const d10 = data[base + 1];
      const d01 = data[base + n];
      const d11 = data[base + n + 1];

      let minD = d00;
      if (d10 < minD) minD = d10;
      if (d01 < minD) minD = d01;
      if (d11 < minD) minD = d11;
      let maxD = d00;
      if (d10 > maxD) maxD = d10;
      if (d01 > maxD) maxD = d01;
      if (d11 > maxD) maxD = d11;

      // Strict inequalities: zeroData + k * stepData in (minD, maxD).
      let k0 = Math.floor((minD - zeroData) / stepData) + 1;
      if (k0 < 0) k0 = 0;
      let k1 = Math.ceil((maxD - zeroData) / stepData) - 1;
      if (k1 > maxK) k1 = maxK;
      if (k0 > k1) {
        continue;
      }

      const x0 = i * cellM;
      const x1 = (i + 1) * cellM;

      for (let k = k0; k <= k1; k++) {
        const t = zeroData + k * stepData;
        const b0 = d00 > t;
        const b1 = d10 > t;
        const b2 = d11 > t;
        const b3 = d01 > t;
        const caseId = (b0 ? 1 : 0) | (b1 ? 2 : 0) | (b2 ? 4 : 0) | (b3 ? 8 : 0);

        let bx = 0;
        let tx = 0;
        let ly = 0;
        let ry = 0;
        if (b0 !== b1) {
          bx = (i + (t - d00) / (d10 - d00)) * cellM;
        }
        if (b1 !== b2) {
          ry = (j + (t - d10) / (d11 - d10)) * cellM;
        }
        if (b3 !== b2) {
          tx = (i + (t - d01) / (d11 - d01)) * cellM;
        }
        if (b0 !== b3) {
          ly = (j + (t - d00) / (d01 - d00)) * cellM;
        }

        const b = builders[k];
        switch (caseId) {
          case 1:
            pushSegment(b, x0, ly, bx, y0);
            break;
          case 2:
            pushSegment(b, bx, y0, x1, ry);
            break;
          case 3:
            pushSegment(b, x0, ly, x1, ry);
            break;
          case 4:
            pushSegment(b, x1, ry, tx, y1);
            break;
          case 5: {
            const centerAbove = d00 + d10 + d11 + d01 > 4 * t;
            if (centerAbove) {
              pushSegment(b, bx, y0, x1, ry);
              pushSegment(b, tx, y1, x0, ly);
            } else {
              pushSegment(b, x0, ly, bx, y0);
              pushSegment(b, x1, ry, tx, y1);
            }
            break;
          }
          case 6:
            pushSegment(b, bx, y0, tx, y1);
            break;
          case 7:
            pushSegment(b, x0, ly, tx, y1);
            break;
          case 8:
            pushSegment(b, tx, y1, x0, ly);
            break;
          case 9:
            pushSegment(b, bx, y0, tx, y1);
            break;
          case 10: {
            const centerAbove = d00 + d10 + d11 + d01 > 4 * t;
            if (centerAbove) {
              pushSegment(b, x0, ly, bx, y0);
              pushSegment(b, x1, ry, tx, y1);
            } else {
              pushSegment(b, bx, y0, x1, ry);
              pushSegment(b, tx, y1, x0, ly);
            }
            break;
          }
          case 11:
            pushSegment(b, x1, ry, tx, y1);
            break;
          case 12:
            pushSegment(b, x0, ly, x1, ry);
            break;
          case 13:
            pushSegment(b, bx, y0, x1, ry);
            break;
          case 14:
            pushSegment(b, x0, ly, bx, y0);
            break;
          default:
            break;
        }
      }
    }
  }

  const levels: ContourLevel[] = [];
  for (let k = 0; k <= maxK; k++) {
    const levelM = k * intervalM;
    const lines = joinLevel(builders[k], minLengthM);
    levels.push({
      levelM,
      index: levelM > 0 && levelM % indexEveryM === 0,
      lines,
    });
  }

  const worldM = (n - 1) * cellM;
  const nx = Math.ceil(worldM / BUCKET_M);
  const ny = Math.ceil(worldM / BUCKET_M);
  const lists: number[][] = [];
  for (let c = 0; c < nx * ny; c++) {
    lists.push([]);
  }

  for (let li = 0; li < levels.length; li++) {
    const lines = levels[li].lines;
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const pts = lines[lineIdx].pts;
      let minE = pts[0];
      let maxE = pts[0];
      let minN = pts[1];
      let maxN = pts[1];
      for (let p = 2; p < pts.length; p += 2) {
        const e = pts[p];
        const nVal = pts[p + 1];
        if (e < minE) minE = e;
        if (e > maxE) maxE = e;
        if (nVal < minN) minN = nVal;
        if (nVal > maxN) maxN = nVal;
      }
      let bx0 = Math.floor(minE / BUCKET_M);
      let bx1 = Math.floor(maxE / BUCKET_M);
      let by0 = Math.floor(minN / BUCKET_M);
      let by1 = Math.floor(maxN / BUCKET_M);
      if (bx0 < 0) bx0 = 0;
      if (by0 < 0) by0 = 0;
      if (bx1 >= nx) bx1 = nx - 1;
      if (by1 >= ny) by1 = ny - 1;
      for (let by = by0; by <= by1; by++) {
        for (let bx = bx0; bx <= bx1; bx++) {
          const list = lists[by * nx + bx];
          list.push(li, lineIdx);
        }
      }
    }
  }

  const cells: Uint32Array[] = [];
  for (let c = 0; c < lists.length; c++) {
    cells.push(new Uint32Array(lists[c]));
  }

  return {
    levels,
    buckets: { cellM: BUCKET_M, nx, ny, cells },
  };
}

export function linesInRect(
  set: ContourSet,
  e0: number,
  n0: number,
  e1: number,
  n1: number,
): { level: ContourLevel; line: Polyline }[] {
  const minE = Math.min(e0, e1);
  const maxE = Math.max(e0, e1);
  const minN = Math.min(n0, n1);
  const maxN = Math.max(n0, n1);
  const buckets = set.buckets;
  const nx = buckets.nx;
  const ny = buckets.ny;
  const cellM = buckets.cellM;

  if (maxE < 0 || maxN < 0) {
    return [];
  }
  let bx0 = Math.floor(minE / cellM);
  let bx1 = Math.floor(maxE / cellM);
  let by0 = Math.floor(minN / cellM);
  let by1 = Math.floor(maxN / cellM);
  if (bx0 < 0) bx0 = 0;
  if (by0 < 0) by0 = 0;
  if (bx1 >= nx) bx1 = nx - 1;
  if (by1 >= ny) by1 = ny - 1;
  if (bx0 > bx1 || by0 > by1) {
    return [];
  }

  const seen = new Set<number>();
  const out: { level: ContourLevel; line: Polyline }[] = [];
  for (let by = by0; by <= by1; by++) {
    for (let bx = bx0; bx <= bx1; bx++) {
      const cell = buckets.cells[by * nx + bx];
      for (let c = 0; c < cell.length; c += 2) {
        const li = cell[c];
        const lineIdx = cell[c + 1];
        const id = li * U32_RANGE + lineIdx;
        if (seen.has(id)) {
          continue;
        }
        seen.add(id);
        const level = set.levels[li];
        const line = level.lines[lineIdx];
        const pts = line.pts;
        let lminE = pts[0];
        let lmaxE = pts[0];
        let lminN = pts[1];
        let lmaxN = pts[1];
        for (let p = 2; p < pts.length; p += 2) {
          const e = pts[p];
          const nVal = pts[p + 1];
          if (e < lminE) lminE = e;
          if (e > lmaxE) lmaxE = e;
          if (nVal < lminN) lminN = nVal;
          if (nVal > lmaxN) lmaxN = nVal;
        }
        if (lmaxE >= minE && lminE <= maxE && lmaxN >= minN && lminN <= maxN) {
          out.push({ level, line });
        }
      }
    }
  }
  return out;
}
