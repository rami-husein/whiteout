// Terrain stage (TDD P1.1). Determinism-safe operations only (TDD 1.5.1).

import type { Heightfield } from '../../contracts/world';
import type { WorldDraft, WorldOptions } from './draft';
import {
  AH,
  AM,
  AR,
  CELL_M,
  GRID_N,
  TERRAIN_BASE_M,
  TERRAIN_COAST_NOISE,
  TERRAIN_COAST_SCALE_M,
  TERRAIN_HILLS_SCALE_M,
  TERRAIN_MASK_EDGE0,
  TERRAIN_MASK_EDGE1,
  TERRAIN_MASK_INNER_EDGE0,
  TERRAIN_MASK_INNER_EDGE1,
  TERRAIN_MASS_SCALE_M,
  TERRAIN_RIDGE_GAIN,
  TERRAIN_RIDGE_SCALE_M,
  TERRAIN_SEABED_M,
  TERRAIN_WARP_M,
  TERRAIN_WARP_SCALE_M,
  WORLD_SIZE_M,
} from '../constants';
import { createHeightfield, quantizeHeightM } from '../hf';
import { clamp, smoothstep } from '../math';
import { createNoise2D, fbm } from '../noise';
import type { Rng } from '../rng';

const RIDGE_OCTAVES = 5;
const OCTAVE_FREQ = 2;
const WARP_OCTAVES = 2;
const MASS_OCTAVES = 3;
const HILLS_OCTAVES = 4;
const COAST_OCTAVES = 3;
const RIDGE_WEIGHT_SCALE = 2;

export function generateTerrain(rng: Rng): Heightfield {
  const hf = createHeightfield();
  const n = hf.n;
  const halfWorld = WORLD_SIZE_M / 2;

  const warpA = createNoise2D(rng.fork('terrain/warpA').float);
  const warpB = createNoise2D(rng.fork('terrain/warpB').float);
  const mass = createNoise2D(rng.fork('terrain/mass').float);
  const ridge = createNoise2D(rng.fork('terrain/ridge').float);
  const hills = createNoise2D(rng.fork('terrain/hills').float);
  const coast = createNoise2D(rng.fork('terrain/coast').float);

  // Precompute per-axis terms outside the inner loop.
  const eVal = new Float64Array(n);
  const eWarp = new Float64Array(n);
  const eCoast = new Float64Array(n);
  const eRad = new Float64Array(n);
  const nVal = new Float64Array(n);
  const nWarp = new Float64Array(n);
  const nCoast = new Float64Array(n);
  const nRad = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const coord = k * CELL_M;
    eVal[k] = coord;
    eWarp[k] = coord / TERRAIN_WARP_SCALE_M;
    eCoast[k] = coord / TERRAIN_COAST_SCALE_M;
    eRad[k] = (coord - halfWorld) / halfWorld;
    nVal[k] = coord;
    nWarp[k] = coord / TERRAIN_WARP_SCALE_M;
    nCoast[k] = coord / TERRAIN_COAST_SCALE_M;
    nRad[k] = (coord - halfWorld) / halfWorld;
  }

  let ak = 1;
  let norm = 0;
  for (let k = 0; k < RIDGE_OCTAVES; k++) {
    norm += ak;
    ak *= TERRAIN_RIDGE_GAIN;
  }

  for (let j = 0; j < n; j++) {
    const N = nVal[j];
    const nW = nWarp[j];
    const nC = nCoast[j];
    const dy = nRad[j];
    const row = j * GRID_N;
    for (let i = 0; i < n; i++) {
      const E = eVal[i];
      const eW = eWarp[i];
      const eC = eCoast[i];
      const dx = eRad[i];

      const wx = E + TERRAIN_WARP_M * fbm(warpA, eW, nW, WARP_OCTAVES);
      const wy = N + TERRAIN_WARP_M * fbm(warpB, eW, nW, WARP_OCTAVES);

      const m = 0.5 + 0.5 * fbm(mass, wx / TERRAIN_MASS_SCALE_M, wy / TERRAIN_MASS_SCALE_M, MASS_OCTAVES);

      let ridgeSum = 0;
      let ridgeAmp = 1;
      let ridgeFreq = 1 / TERRAIN_RIDGE_SCALE_M;
      let prevS = 0;
      for (let k = 0; k < RIDGE_OCTAVES; k++) {
        const t = 1 - Math.abs(ridge(wx * ridgeFreq, wy * ridgeFreq));
        const s = t * t;
        const w = k === 0 ? 1 : clamp(RIDGE_WEIGHT_SCALE * prevS, 0, 1);
        ridgeSum += ridgeAmp * s * w;
        prevS = s;
        ridgeAmp *= TERRAIN_RIDGE_GAIN;
        ridgeFreq *= OCTAVE_FREQ;
      }
      const r = ridgeSum / norm;

      const h = fbm(hills, wx / TERRAIN_HILLS_SCALE_M, wy / TERRAIN_HILLS_SCALE_M, HILLS_OCTAVES);

      const d = Math.sqrt(dx * dx + dy * dy) + TERRAIN_COAST_NOISE * fbm(coast, eC, nC, COAST_OCTAVES);
      const maskOuter = 1 - smoothstep(TERRAIN_MASK_EDGE0, TERRAIN_MASK_EDGE1, d);
      const maskInner = 1 - smoothstep(TERRAIN_MASK_INNER_EDGE0, TERRAIN_MASK_INNER_EDGE1, d);
      const heightM =
        (TERRAIN_BASE_M + AM * m) * maskOuter +
        (AR * r + AH * h) * maskInner -
        (1 - maskOuter) * TERRAIN_SEABED_M;

      hf.data[row + i] = quantizeHeightM(heightM);
    }
  }

  return hf;
}

export function terrainStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  void opts;
  d.hf = generateTerrain(rng);
  return d;
}
