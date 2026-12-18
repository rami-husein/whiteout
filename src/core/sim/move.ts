// Player movement helpers (TDD P1.5): direction/slope factors and blocking.

import type { Heightfield, Vec2, World } from '../../contracts/world';
import {
  BACK_FACTOR,
  CELL_M,
  DOWNHILL_SPEED_GAIN,
  DOWNHILL_SPEED_MAX_G,
  LAKE_BLOCK_DEPTH_M,
  MAX_WALKABLE_GRADIENT,
  SEA_BLOCK_DEPTH_M,
  SLOPE_LOOKAHEAD_M,
  SLOPE_SPEED_K,
  STRAFE_FACTOR,
  WORLD_SIZE_M,
} from '../constants';
import { clamp } from '../math';
import { heightAt } from '../hf';

export type BlockReason = 'cliff' | 'sea';

// Lake-id grid at the heightfield cell size (4 m): 0 = no lake, otherwise the
// 1-based index into world.lakes.
export interface LakeGrid {
  readonly n: number;
  readonly cellM: number;
  readonly lakeIds: Uint16Array;
}

const LAKE_GRID_N = WORLD_SIZE_M / CELL_M;

function pointInPolylinePolygon(pts: Float32Array, closed: boolean, e: number, n: number): boolean {
  const count = Math.floor(pts.length / 2);
  if (count < 3) {
    return false;
  }
  const edges = closed ? count : count - 1;
  let inside = false;
  for (let k = 0; k < edges; k++) {
    const k2 = (k + 1) % count;
    const x1 = pts[k * 2];
    const y1 = pts[k * 2 + 1];
    const x2 = pts[k2 * 2];
    const y2 = pts[k2 * 2 + 1];
    if ((y1 > n) !== (y2 > n)) {
      const xCross = x1 + ((n - y1) / (y2 - y1)) * (x2 - x1);
      if (e < xCross) {
        inside = !inside;
      }
    }
  }
  return inside;
}

// Rasterizes each lake outline at 4 m resolution by testing cell centres with
// the even-odd rule (TDD P2.1 step 9).
export function buildLakeGrid(world: World): LakeGrid {
  const n = LAKE_GRID_N;
  const cellM = CELL_M;
  const lakeIds = new Uint16Array(n * n);
  for (let li = 0; li < world.lakes.length; li++) {
    const lake = world.lakes[li];
    const pts = lake.outline.pts;
    const count = Math.floor(pts.length / 2);
    if (count < 3) {
      continue;
    }
    let minE = Infinity;
    let maxE = -Infinity;
    let minN = Infinity;
    let maxN = -Infinity;
    for (let k = 0; k < count; k++) {
      const e = pts[k * 2];
      const nCoord = pts[k * 2 + 1];
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
      if (nCoord < minN) minN = nCoord;
      if (nCoord > maxN) maxN = nCoord;
    }
    const i0 = clamp(Math.floor(minE / cellM), 0, n - 1);
    const i1 = clamp(Math.floor(maxE / cellM), 0, n - 1);
    const j0 = clamp(Math.floor(minN / cellM), 0, n - 1);
    const j1 = clamp(Math.floor(maxN / cellM), 0, n - 1);
    const closed = lake.outline.closed;
    for (let j = j0; j <= j1; j++) {
      const centreN = (j + 0.5) * cellM;
      for (let i = i0; i <= i1; i++) {
        const centreE = (i + 0.5) * cellM;
        if (pointInPolylinePolygon(pts, closed, centreE, centreN)) {
          lakeIds[j * n + i] = li + 1;
        }
      }
    }
  }
  return { n, cellM, lakeIds };
}

function inDeepLake(world: World, lakeGrid: LakeGrid | undefined, q: Vec2): boolean {
  if (lakeGrid === undefined) {
    return false;
  }
  const i = clamp(Math.floor(q.e / lakeGrid.cellM), 0, lakeGrid.n - 1);
  const j = clamp(Math.floor(q.n / lakeGrid.cellM), 0, lakeGrid.n - 1);
  const lakeId = lakeGrid.lakeIds[j * lakeGrid.n + i];
  if (lakeId === 0) {
    return false;
  }
  const lake = world.lakes[lakeId - 1];
  if (lake === undefined) {
    return false;
  }
  return lake.surfaceM - heightAt(world.hf, q.e, q.n) > LAKE_BLOCK_DEPTH_M;
}

export interface LocalIntent {
  f: number;
  s: number;
}

export interface WorldDirection {
  e: number;
  n: number;
}

export interface MoveAttempt {
  pos: Vec2;
  movedM: number;
  blocked: BlockReason | null;
}

// Normalizes the local (forward, strafe) input vector if its length exceeds 1.
export function normalizeLocal(fwd: number, strafe: number): LocalIntent {
  const len = Math.sqrt(fwd * fwd + strafe * strafe);
  if (len > 1) {
    return { f: fwd / len, s: strafe / len };
  }
  return { f: fwd, s: strafe };
}

// Weighted direction factor: forward 1.0, backward BACK_FACTOR, strafe STRAFE_FACTOR.
export function directionFactor(f: number, s: number): number {
  const af = Math.abs(f);
  const as = Math.abs(s);
  const sum = af + as;
  if (sum === 0) {
    return 0;
  }
  const forwardFactor = f > 0 ? 1 : f < 0 ? BACK_FACTOR : 0;
  return (af * forwardFactor + as * STRAFE_FACTOR) / sum;
}

// World unit direction from local (forward, strafe) and bearing yawRad.
export function directionFromLocal(yawRad: number, f: number, s: number): WorldDirection {
  const forwardE = Math.sin(yawRad);
  const forwardN = Math.cos(yawRad);
  const rightE = Math.cos(yawRad);
  const rightN = -Math.sin(yawRad);
  let e = f * forwardE + s * rightE;
  let n = f * forwardN + s * rightN;
  const len = Math.sqrt(e * e + n * n);
  if (len > 0) {
    e /= len;
    n /= len;
  }
  return { e, n };
}

// Signed gradient along a unit world direction, measured over SLOPE_LOOKAHEAD_M.
export function directionalGradient(
  hf: Heightfield,
  eM: number,
  nM: number,
  dirE: number,
  dirN: number,
): number {
  const aheadE = eM + dirE * SLOPE_LOOKAHEAD_M;
  const aheadN = nM + dirN * SLOPE_LOOKAHEAD_M;
  return (heightAt(hf, aheadE, aheadN) - heightAt(hf, eM, nM)) / SLOPE_LOOKAHEAD_M;
}

export function slopeFactor(g: number): number {
  if (g > 0) {
    return 1 / (1 + SLOPE_SPEED_K * g);
  }
  return 1 + DOWNHILL_SPEED_GAIN * Math.min(-g, DOWNHILL_SPEED_MAX_G);
}

function clampToWorld(pos: Vec2): Vec2 {
  return {
    e: clamp(pos.e, 0, WORLD_SIZE_M),
    n: clamp(pos.n, 0, WORLD_SIZE_M),
  };
}

function distM(a: Vec2, b: Vec2): number {
  const de = b.e - a.e;
  const dn = b.n - a.n;
  return Math.sqrt(de * de + dn * dn);
}

// True if the terrain along dir reaches sea within the next heightfield cell.
function seaAhead(hf: Heightfield, eM: number, nM: number, dirE: number, dirN: number): boolean {
  for (let d = 1; d <= CELL_M; d++) {
    if (heightAt(hf, eM + dirE * d, nM + dirN * d) < -SEA_BLOCK_DEPTH_M) {
      return true;
    }
  }
  return false;
}

// Returns the reason a candidate move from pos by (dE, dN) is blocked, or null.
function blockReason(
  world: World,
  pos: Vec2,
  dE: number,
  dN: number,
  dirE: number,
  dirN: number,
  lakeGrid: LakeGrid | undefined,
): BlockReason | null {
  const q = clampToWorld({ e: pos.e + dE, n: pos.n + dN });
  if (q.e === pos.e && q.n === pos.n) {
    return null; // clamped at the world bounds, nothing to move
  }
  if (heightAt(world.hf, q.e, q.n) < -SEA_BLOCK_DEPTH_M) {
    return 'sea';
  }
  if (inDeepLake(world, lakeGrid, q)) {
    return 'sea';
  }
  const g = directionalGradient(world.hf, pos.e, pos.n, dirE, dirN);
  if (Math.abs(g) > MAX_WALKABLE_GRADIENT) {
    // A steep drop that runs into sea within the next cell reads as the sea edge.
    if (g < 0 && seaAhead(world.hf, pos.e, pos.n, dirE, dirN)) {
      return 'sea';
    }
    return 'cliff';
  }
  return null;
}

const COMPONENT_EPS_M = 1e-12;

// Attempts a move; on a block tries the E-only then N-only component to slide.
export function attemptMove(
  world: World,
  pos: Vec2,
  dE: number,
  dN: number,
  lakeGrid?: LakeGrid,
): MoveAttempt {
  const fullLen = Math.sqrt(dE * dE + dN * dN);
  if (fullLen <= COMPONENT_EPS_M) {
    return { pos: { e: pos.e, n: pos.n }, movedM: 0, blocked: null };
  }

  const ux = dE / fullLen;
  const uy = dN / fullLen;
  const fullBlock = blockReason(world, pos, dE, dN, ux, uy, lakeGrid);
  if (fullBlock === null) {
    const q = clampToWorld({ e: pos.e + dE, n: pos.n + dN });
    return { pos: q, movedM: distM(pos, q), blocked: null };
  }

  if (Math.abs(dE) > COMPONENT_EPS_M) {
    const eDir: number = dE > 0 ? 1 : -1;
    if (blockReason(world, pos, dE, 0, eDir, 0, lakeGrid) === null) {
      const q = clampToWorld({ e: pos.e + dE, n: pos.n });
      return { pos: q, movedM: distM(pos, q), blocked: null };
    }
  }
  if (Math.abs(dN) > COMPONENT_EPS_M) {
    const nDir: number = dN > 0 ? 1 : -1;
    if (blockReason(world, pos, 0, dN, 0, nDir, lakeGrid) === null) {
      const q = clampToWorld({ e: pos.e, n: pos.n + dN });
      return { pos: q, movedM: distM(pos, q), blocked: null };
    }
  }

  return { pos: { e: pos.e, n: pos.n }, movedM: 0, blocked: fullBlock };
}
