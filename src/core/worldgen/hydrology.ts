// Hydrology stage (TDD P2.1). Determinism-safe operations only (TDD 1.5.1).
// All heights are integer 1/16 m heightfield data values and every tie breaks
// by cell index.

import type { Polyline } from '../../contracts/world';
import {
  CELL_M,
  FILL_JITTER_UNITS,
  HF_OFFSET_M,
  HF_UNIT_M,
  HYDRO_ROUTE_JITTER_UNITS,
  STREAM_ACC_MIN,
  STREAM_MASK_N,
  TARN_COAST_MIN_M,
  TARN_COUNT_MAX,
  TARN_COUNT_MIN,
  TARN_DEPTH_MAX_M,
  TARN_DEPTH_MIN_M,
  TARN_GRAD_MAX,
  TARN_MAX_HEIGHT_M,
  TARN_MIN_CELLS,
  TARN_MIN_HEIGHT_M,
  TARN_MIN_SPACING_M,
  TARN_RADIUS_MAX_M,
  TARN_RADIUS_MIN_M,
  TARN_RING_HALF_M,
  TARN_SURFACE_DROP_M,
} from '../constants';
import { quantizeHeightM } from '../hf';
import { hash32 } from '../math';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';
import {
  accumulate,
  bfsDistanceSteps,
  flowDirections,
  priorityFloodWithParents,
  SEA_LEVEL_DATA,
} from './flood';
import {
  buildStreamPolylines,
  carveStreams,
  rasterizeStreams,
  traceLakeOutline,
} from './streams';

function gradientDataM(data: Int32Array, n: number, i: number, j: number): number {
  const iLo = i > 0 ? i - 1 : 0;
  const iHi = i < n - 1 ? i + 1 : n - 1;
  const jLo = j > 0 ? j - 1 : 0;
  const jHi = j < n - 1 ? j + 1 : n - 1;
  const run = 2 * CELL_M;
  const hx0 = (data[j * n + iLo] as number) * HF_UNIT_M - HF_OFFSET_M;
  const hx1 = (data[j * n + iHi] as number) * HF_UNIT_M - HF_OFFSET_M;
  const hy0 = (data[jLo * n + i] as number) * HF_UNIT_M - HF_OFFSET_M;
  const hy1 = (data[jHi * n + i] as number) * HF_UNIT_M - HF_OFFSET_M;
  const gx = (hx1 - hx0) / run;
  const gy = (hy1 - hy0) / run;
  return Math.sqrt(gx * gx + gy * gy);
}

interface TarnCandidate {
  cell: number;
  i: number;
  j: number;
}

function excavateTarns(
  carved: Int32Array,
  n: number,
  rng: Rng,
  seaDist: Int32Array,
): {
  lakes: { surfaceM: number; outline: Polyline }[];
  lakeMask: Uint8Array;
  lakeCellCounts: number[];
  lakeCells: number[][];
} {
  const total = n * n;
  const candidates: TarnCandidate[] = [];
  for (let j = 0; j < n; j++) {
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const cell = row + i;
      const hM = (carved[cell] as number) * HF_UNIT_M - HF_OFFSET_M;
      if (hM < TARN_MIN_HEIGHT_M || hM > TARN_MAX_HEIGHT_M) {
        continue;
      }
      const distSteps = seaDist[cell] as number;
      if (distSteps < 0 || distSteps * CELL_M < TARN_COAST_MIN_M) {
        continue;
      }
      if (!(gradientDataM(carved, n, i, j) < TARN_GRAD_MAX)) {
        continue;
      }
      candidates.push({ cell, i, j });
    }
  }

  const tarnRng = rng.fork('hydrology/tarns');
  const targetCount = tarnRng.int(TARN_COUNT_MIN, TARN_COUNT_MAX);
  tarnRng.shuffle(candidates);

  const lakeMask = new Uint8Array(total);
  const lakes: { surfaceM: number; outline: Polyline }[] = [];
  const lakeCellCounts: number[] = [];
  const lakeCells: number[][] = [];
  const chosen: TarnCandidate[] = [];
  const minSpacing2 = TARN_MIN_SPACING_M * TARN_MIN_SPACING_M;

  for (let c = 0; c < candidates.length && lakes.length < targetCount; c++) {
    const cand = candidates[c] as TarnCandidate;
    let tooClose = false;
    for (let k = 0; k < chosen.length; k++) {
      const other = chosen[k] as TarnCandidate;
      const de = (cand.i - other.i) * CELL_M;
      const dn = (cand.j - other.j) * CELL_M;
      if (de * de + dn * dn < minSpacing2) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) {
      continue;
    }

    const radius = tarnRng.range(TARN_RADIUS_MIN_M, TARN_RADIUS_MAX_M);
    const depth = tarnRng.range(TARN_DEPTH_MIN_M, TARN_DEPTH_MAX_M);
    const radius2 = radius * radius;
    const ringLo = radius - TARN_RING_HALF_M > 0 ? radius - TARN_RING_HALF_M : 0;
    const ringHi = radius + TARN_RING_HALF_M;
    const ringLo2 = ringLo * ringLo;
    const ringHi2 = ringHi * ringHi;
    const reach = Math.ceil(ringHi / CELL_M) + 1;
    const iLo = cand.i - reach < 0 ? 0 : cand.i - reach;
    const iHi = cand.i + reach >= n ? n - 1 : cand.i + reach;
    const jLo = cand.j - reach < 0 ? 0 : cand.j - reach;
    const jHi = cand.j + reach >= n ? n - 1 : cand.j + reach;

    const cells: number[] = [];
    const floors: number[] = [];
    let ringMin = 0x7fffffff;
    for (let j = jLo; j <= jHi; j++) {
      const row = j * n;
      const dj = (j - cand.j) * CELL_M;
      for (let i = iLo; i <= iHi; i++) {
        const di = (i - cand.i) * CELL_M;
        const r2 = di * di + dj * dj;
        const cell = row + i;
        if (r2 >= ringLo2 && r2 <= ringHi2) {
          const hv = carved[cell] as number;
          if (hv < ringMin) {
            ringMin = hv;
          }
        }
        if (r2 <= radius2) {
          const ratio = r2 / radius2;
          const hM = (carved[cell] as number) * HF_UNIT_M - HF_OFFSET_M;
          const floor = quantizeHeightM(hM - depth * (1 - ratio));
          const old = carved[cell] as number;
          cells.push(cell);
          floors.push(floor < old ? floor : old);
        }
      }
    }
    if (ringMin === 0x7fffffff) {
      continue;
    }
    const surfaceM = ringMin * HF_UNIT_M - HF_OFFSET_M - TARN_SURFACE_DROP_M;

    let lakeCount = 0;
    for (let k = 0; k < cells.length; k++) {
      const floorM = (floors[k] as number) * HF_UNIT_M - HF_OFFSET_M;
      if (floorM < surfaceM) {
        lakeCount++;
      }
    }
    if (lakeCount < TARN_MIN_CELLS) {
      continue;
    }

    const tarnMask = new Uint8Array(total);
    const members: number[] = [];
    for (let k = 0; k < cells.length; k++) {
      const cell = cells[k] as number;
      const floorData = floors[k] as number;
      carved[cell] = floorData;
      const floorM = floorData * HF_UNIT_M - HF_OFFSET_M;
      if (floorM < surfaceM) {
        tarnMask[cell] = 1;
        lakeMask[cell] = 1;
        members.push(cell);
      }
    }
    const outline = traceLakeOutline(tarnMask, n);
    lakes.push({ surfaceM, outline });
    lakeCellCounts.push(lakeCount);
    lakeCells.push(members);
    chosen.push(cand);
  }

  return { lakes, lakeMask, lakeCellCounts, lakeCells };
}

export function hydrologyStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  void opts;
  const hf = d.hf;
  const n = hf.n;
  const total = n * n;

  const carved = new Int32Array(total);
  const seaMask = new Uint8Array(total);
  for (let cell = 0; cell < total; cell++) {
    const v = hf.data[cell] as number;
    carved[cell] = v;
    if (v <= SEA_LEVEL_DATA) {
      seaMask[cell] = 1;
    }
  }

  // 8-neighbour BFS distance from sea cells in Chebyshev steps; metres = steps * CELL_M.
  const seaDist = bfsDistanceSteps(seaMask, n);
  const tarns = excavateTarns(carved, n, rng, seaDist);

  // Priority-Flood routing surface (epsilon variant) on the carved heights
  // plus a deterministic per-cell jitter (routing only; ADR 0010). Land routing
  // heights stay above sea level so outlets remain sea cells and map edges.
  const jitter = HYDRO_ROUTE_JITTER_UNITS;
  const jitterSpan = 2 * jitter + 1;
  const routed = new Int32Array(total);
  for (let cell = 0; cell < total; cell++) {
    const h = carved[cell] as number;
    if (h <= SEA_LEVEL_DATA) {
      routed[cell] = h;
    } else {
      const j = (hash32(cell) % jitterSpan) - jitter;
      const jh = h + j;
      routed[cell] = jh <= SEA_LEVEL_DATA ? SEA_LEVEL_DATA + 1 : jh;
    }
  }
  const flood = priorityFloodWithParents(routed, n, FILL_JITTER_UNITS);
  const filled = flood.filled;
  // Cells raised by the flood route to the neighbour from which the flood
  // reached them, producing tree-like channels through filled flats instead of
  // planar D8 ramps (ADR 0010). Other cells keep D8 on the jittered filled
  // surface. Every receiver has a strictly lower filled height (or is -1 at an
  // outlet), so the reversed flood pop order is a valid accumulation order.
  const d8 = flowDirections(filled, n);
  const receiver = new Int32Array(total);
  for (let cell = 0; cell < total; cell++) {
    const parent = flood.parent[cell] as number;
    if ((filled[cell] as number) > (routed[cell] as number) && parent >= 0) {
      receiver[cell] = parent;
    } else {
      receiver[cell] = d8[cell] as number;
    }
  }
  const flowAcc = accumulate(filled, receiver, n, flood.popOrder);

  const isStream = new Uint8Array(total);
  for (let cell = 0; cell < total; cell++) {
    if (
      (carved[cell] as number) > SEA_LEVEL_DATA &&
      tarns.lakeMask[cell] !== 1 &&
      (flowAcc[cell] as number) >= STREAM_ACC_MIN
    ) {
      isStream[cell] = 1;
    }
  }

  carveStreams(carved, flowAcc, isStream, n);
  for (let cell = 0; cell < total; cell++) {
    hf.data[cell] = carved[cell] as number;
  }

  const geometry = buildStreamPolylines(isStream, receiver, flowAcc, n);
  const streamMask = rasterizeStreams(geometry.polylines, geometry.widths, STREAM_MASK_N);

  d.streamMask = streamMask;
  d.streams = geometry.polylines;
  d.streamWidthM = geometry.widths;
  d.streamAcc = geometry.maxAcc;
  d.lakes = tarns.lakes;
  d.flowAcc = flowAcc;
  d.flowReceiver = receiver;
  d.lakeMask = tarns.lakeMask;
  d.lakeCellCounts = tarns.lakeCellCounts;
  d.lakeCells = tarns.lakeCells;
  return d;
}
