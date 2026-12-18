// Grid flow helpers: BFS distance fields, Priority-Flood, D8 flow direction and
// accumulation (TDD P2.1 steps 2-4, P2.1 step 8). Determinism-safe operations only:
// heights are integer 1/16 m units and every tie breaks by cell index.

import { HF_OFFSET_M, HF_UNIT_M, SEA_LEVEL_M } from '../constants';
import { hash32 } from '../math';
import { MinHeap } from './heap';

/** Heightfield data value for height 0 m (data = (hM + offset) / unit). */
export const SEA_LEVEL_DATA = (SEA_LEVEL_M + HF_OFFSET_M) / HF_UNIT_M;

// Neighbour order N, NE, E, SE, S, SW, W, NW (N = +j, row j increases northward).
export const D8_DI: readonly number[] = [0, 1, 1, 1, 0, -1, -1, -1];
export const D8_DJ: readonly number[] = [1, 1, 0, -1, -1, -1, 0, 1];

const DROP_EDGE = 1000;
const DROP_DIAG = 707;
const MAX_FILL_RAISE = 1;

/**
 * Multi-source BFS over 8-neighbour cells (Chebyshev steps), sources are cells
 * with mask value 1. Distance in metres is steps * CELL_M. Unreached cells are -1.
 */
export function bfsDistanceSteps(sourceMask: Uint8Array, n: number): Int32Array {
  const total = n * n;
  const dist = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let cell = 0; cell < total; cell++) {
    if (sourceMask[cell] === 1) {
      dist[cell] = 0;
      queue[tail] = cell;
      tail++;
    }
  }
  while (head < tail) {
    const cell = queue[head] as number;
    head++;
    const i = cell % n;
    const j = (cell - i) / n;
    const nd = (dist[cell] as number) + 1;
    for (let k = 0; k < 8; k++) {
      const ni = i + (D8_DI[k] as number);
      const nj = j + (D8_DJ[k] as number);
      if (ni < 0 || ni >= n || nj < 0 || nj >= n) {
        continue;
      }
      const nb = nj * n + ni;
      if (dist[nb] !== -1) {
        continue;
      }
      dist[nb] = nd;
      queue[tail] = nb;
      tail++;
    }
  }
  return dist;
}

export interface FloodResult {
  filled: Int32Array;
  /** Cell from which the flood reached each cell; -1 for outlets (sea/edge). */
  parent: Int32Array;
  /** Cells in heap pop order; every parent is popped before its children. */
  popOrder: Int32Array;
}

/**
 * Priority-Flood with an epsilon raise of 1 unit above the spill cell (TDD P2.1
 * step 2). Sea cells (height <= 0 m) and map-edge cells are outlets. The result
 * is a routing surface only; the input heights are not modified. Also records
 * each cell's discovery parent and the full heap pop order (ADR 0010).
 */
export function priorityFloodWithParents(
  heights: Int32Array,
  n: number,
  fillJitterUnits = 0,
): FloodResult {
  const total = n * n;
  const jitterSpan = fillJitterUnits + 1;
  const filled = new Int32Array(total);
  const parent = new Int32Array(total).fill(-1);
  const popOrder = new Int32Array(total);
  let popCount = 0;
  const visited = new Uint8Array(total);
  const heap = new MinHeap(total);

  for (let j = 0; j < n; j++) {
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const cell = row + i;
      const h = heights[cell] as number;
      if (h <= SEA_LEVEL_DATA || i === 0 || i === n - 1 || j === 0 || j === n - 1) {
        filled[cell] = h;
        visited[cell] = 1;
        heap.push(h, cell);
      }
    }
  }

  while (heap.size > 0) {
    const cell = heap.popCell();
    if (cell < 0) {
      break;
    }
    popOrder[popCount] = cell;
    popCount++;
    const spill = heap.lastKey;
    const i = cell % n;
    const j = (cell - i) / n;
    for (let k = 0; k < 8; k++) {
      const ni = i + (D8_DI[k] as number);
      const nj = j + (D8_DJ[k] as number);
      if (ni < 0 || ni >= n || nj < 0 || nj >= n) {
        continue;
      }
      const nb = nj * n + ni;
      if (visited[nb] === 1) {
        continue;
      }
      visited[nb] = 1;
      parent[nb] = cell;
      const raw = heights[nb] as number;
      const jitter = fillJitterUnits > 0 ? hash32(nb) % jitterSpan : 0;
      const raised = spill + MAX_FILL_RAISE + jitter;
      const f = raw > raised ? raw : raised;
      filled[nb] = f;
      heap.push(f, nb);
    }
  }
  return { filled, parent, popOrder };
}

/**
 * Priority-Flood wrapper returning only the filled routing surface (TDD P2.1
 * step 2). Sea cells (height <= 0 m) and map-edge cells are outlets.
 */
export function priorityFlood(heights: Int32Array, n: number): Int32Array {
  return priorityFloodWithParents(heights, n).filled;
}

/**
 * D8 flow directions on the filled surface (TDD P2.1 step 3). Returns the
 * receiver cell per cell, or -1 for sea cells, map-edge cells and cells with no
 * positive drop. Ties go to the earlier neighbour in N, NE, E, SE, S, SW, W, NW.
 */
export function flowDirections(filled: Int32Array, n: number): Int32Array {
  const total = n * n;
  const receiver = new Int32Array(total).fill(-1);
  for (let j = 0; j < n; j++) {
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const cell = row + i;
      if (filled[cell] <= SEA_LEVEL_DATA) {
        continue;
      }
      if (i === 0 || i === n - 1 || j === 0 || j === n - 1) {
        continue;
      }
      const h = filled[cell] as number;
      let bestScore = 0;
      let bestNb = -1;
      for (let k = 0; k < 8; k++) {
        const ni = i + (D8_DI[k] as number);
        const nj = j + (D8_DJ[k] as number);
        if (ni < 0 || ni >= n || nj < 0 || nj >= n) {
          continue;
        }
        const nb = nj * n + ni;
        const drop = h - (filled[nb] as number);
        if (drop <= 0) {
          continue;
        }
        const score = drop * ((k & 1) === 0 ? DROP_EDGE : DROP_DIAG);
        if (score > bestScore) {
          bestScore = score;
          bestNb = nb;
        }
      }
      receiver[cell] = bestNb;
    }
  }
  return receiver;
}

/**
 * Flow accumulation (TDD P2.1 step 4): each land cell starts at 1 and adds its
 * count to its receiver. When popOrder is supplied (ADR 0010) cells are
 * processed in reversed priority-flood pop order, which is consistent with
 * both D8 receivers on the filled surface and flood-parent receivers through
 * raised cells (children are always popped after their parent). Otherwise the
 * original filled-height descending counting sort is used.
 */
export function accumulate(
  filled: Int32Array,
  receiver: Int32Array,
  n: number,
  popOrder?: Int32Array,
): Uint32Array {
  const total = n * n;
  const acc = new Uint32Array(total);
  let minH = filled[0] as number;
  let maxH = minH;
  for (let cell = 0; cell < total; cell++) {
    const h = filled[cell] as number;
    if (h > SEA_LEVEL_DATA) {
      acc[cell] = 1;
    }
    if (h < minH) {
      minH = h;
    }
    if (h > maxH) {
      maxH = h;
    }
  }
  if (popOrder !== undefined) {
    if (popOrder.length !== total) {
      throw new Error(`accumulate: popOrder length ${popOrder.length} !== ${total}`);
    }
    for (let q = total - 1; q >= 0; q--) {
      const cell = popOrder[q] as number;
      const r = receiver[cell] as number;
      if (r >= 0) {
        acc[r] = (acc[r] as number) + (acc[cell] as number);
      }
    }
    return acc;
  }
  const range = maxH - minH + 1;
  const counts = new Uint32Array(range);
  for (let cell = 0; cell < total; cell++) {
    const b = (filled[cell] as number) - minH;
    counts[b] = (counts[b] as number) + 1;
  }
  const starts = new Uint32Array(range);
  let running = 0;
  for (let b = 0; b < range; b++) {
    starts[b] = running;
    running += counts[b] as number;
  }
  const cursor = starts.slice();
  const order = new Uint32Array(total);
  for (let cell = 0; cell < total; cell++) {
    const b = (filled[cell] as number) - minH;
    const pos = cursor[b] as number;
    order[pos] = cell;
    cursor[b] = pos + 1;
  }
  for (let h = maxH; h >= minH; h--) {
    const b = h - minH;
    const start = starts[b] as number;
    const end = start + (counts[b] as number);
    for (let q = start; q < end; q++) {
      const cell = order[q] as number;
      const r = receiver[cell] as number;
      if (r >= 0) {
        acc[r] = (acc[r] as number) + (acc[cell] as number);
      }
    }
  }
  return acc;
}
