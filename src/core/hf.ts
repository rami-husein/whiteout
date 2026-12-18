// Heightfield helpers (TDD 1.4, 1.6). Pure and determinism-safe:
// + - * /, sqrt, floor, ceil, round, trunc, abs, min, max only.

import type { Heightfield } from '../contracts/world';
import { CELL_M, GRID_N, HF_OFFSET_M, HF_UNIT_M } from './constants';
import { clamp } from './math';

const U16_MAX = 65535;
const GRADIENT_HALF_STEP_M = 2;

export function createHeightfield(): Heightfield {
  return {
    n: GRID_N,
    cellM: CELL_M,
    offsetM: HF_OFFSET_M,
    data: new Uint16Array(GRID_N * GRID_N),
  };
}

export function idx(i: number, j: number): number {
  return j * GRID_N + i;
}

export function heightAtCell(hf: Heightfield, i: number, j: number): number {
  const ci = clamp(i, 0, hf.n - 1);
  const cj = clamp(j, 0, hf.n - 1);
  return hf.data[idx(ci, cj)] * HF_UNIT_M - hf.offsetM;
}

export function heightAt(hf: Heightfield, eM: number, nM: number): number {
  const maxI = hf.n - 1;
  const ec = clamp(eM / hf.cellM, 0, maxI);
  const nc = clamp(nM / hf.cellM, 0, maxI);
  const i0 = Math.floor(ec);
  const j0 = Math.floor(nc);
  const i1 = Math.min(i0 + 1, maxI);
  const j1 = Math.min(j0 + 1, maxI);
  const tx = ec - i0;
  const ty = nc - j0;
  const h00 = heightAtCell(hf, i0, j0);
  const h10 = heightAtCell(hf, i1, j0);
  const h01 = heightAtCell(hf, i0, j1);
  const h11 = heightAtCell(hf, i1, j1);
  const top = h00 + (h10 - h00) * tx;
  const bottom = h01 + (h11 - h01) * tx;
  return top + (bottom - top) * ty;
}

export function gradientAtCell(hf: Heightfield, i: number, j: number): number {
  const ci = clamp(i, 0, hf.n - 1);
  const cj = clamp(j, 0, hf.n - 1);
  const run = 2 * hf.cellM;
  const gx = (heightAtCell(hf, ci + 1, cj) - heightAtCell(hf, ci - 1, cj)) / run;
  const gy = (heightAtCell(hf, ci, cj + 1) - heightAtCell(hf, ci, cj - 1)) / run;
  return Math.sqrt(gx * gx + gy * gy);
}

export function gradientAt(hf: Heightfield, eM: number, nM: number): number {
  const run = 2 * GRADIENT_HALF_STEP_M;
  const gx = (heightAt(hf, eM + GRADIENT_HALF_STEP_M, nM) - heightAt(hf, eM - GRADIENT_HALF_STEP_M, nM)) / run;
  const gy = (heightAt(hf, eM, nM + GRADIENT_HALF_STEP_M) - heightAt(hf, eM, nM - GRADIENT_HALF_STEP_M)) / run;
  return Math.sqrt(gx * gx + gy * gy);
}

export function quantizeHeightM(hM: number): number {
  return clamp(Math.round((hM + HF_OFFSET_M) * 16), 0, U16_MAX);
}
