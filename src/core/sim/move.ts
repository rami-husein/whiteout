// Player movement helpers (TDD P1.5): direction/slope factors and blocking.

import type { Heightfield, Vec2, World } from '../../contracts/world';
import {
  BACK_FACTOR,
  CELL_M,
  DOWNHILL_SPEED_GAIN,
  DOWNHILL_SPEED_MAX_G,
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
): BlockReason | null {
  const q = clampToWorld({ e: pos.e + dE, n: pos.n + dN });
  if (q.e === pos.e && q.n === pos.n) {
    return null; // clamped at the world bounds, nothing to move
  }
  if (heightAt(world.hf, q.e, q.n) < -SEA_BLOCK_DEPTH_M) {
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
export function attemptMove(world: World, pos: Vec2, dE: number, dN: number): MoveAttempt {
  const fullLen = Math.sqrt(dE * dE + dN * dN);
  if (fullLen <= COMPONENT_EPS_M) {
    return { pos: { e: pos.e, n: pos.n }, movedM: 0, blocked: null };
  }

  const ux = dE / fullLen;
  const uy = dN / fullLen;
  const fullBlock = blockReason(world, pos, dE, dN, ux, uy);
  if (fullBlock === null) {
    const q = clampToWorld({ e: pos.e + dE, n: pos.n + dN });
    return { pos: q, movedM: distM(pos, q), blocked: null };
  }

  if (Math.abs(dE) > COMPONENT_EPS_M) {
    const eDir: number = dE > 0 ? 1 : -1;
    if (blockReason(world, pos, dE, 0, eDir, 0) === null) {
      const q = clampToWorld({ e: pos.e + dE, n: pos.n });
      return { pos: q, movedM: distM(pos, q), blocked: null };
    }
  }
  if (Math.abs(dN) > COMPONENT_EPS_M) {
    const nDir: number = dN > 0 ? 1 : -1;
    if (blockReason(world, pos, 0, dN, 0, nDir) === null) {
      const q = clampToWorld({ e: pos.e, n: pos.n + dN });
      return { pos: q, movedM: distM(pos, q), blocked: null };
    }
  }

  return { pos: { e: pos.e, n: pos.n }, movedM: 0, blocked: fullBlock };
}
