// Synthetic dev/test worlds (P1-T10, P1-T13, A11). Determinism-safe operations only.

import { Surface, type Feature, type World } from '../../contracts/world';
import {
  CELL_M,
  GRID_N,
  HF_OFFSET_M,
  STREAM_MASK_N,
  WORLD_SIZE_M,
  WORLDGEN_VERSION,
} from '../constants';
import { quantizeHeightM } from '../hf';
import { worldHashes } from './hash';

export interface SynthWorldOptions {
  surface?: Surface;
  seedKey?: string;
  start?: { e: number; n: number };
  hut?: { e: number; n: number };
}

export const SYNTHETIC_FLAT_KEY = 'synthetic:flat';
export const SYNTHETIC_SLOPE30_KEY = 'synthetic:slope30';
export const SYNTHETIC_MARGIN_M = 200; // m, coast margin from each world edge
export const SYNTHETIC_FLAT_H_M = 50; // m
export const SYNTHETIC_SEA_H_M = -14; // m
const SYNTHETIC_SLOPE_GRADIENT = 0.3;
const SYNTHETIC_SLOPE_UNIT_M = 1600;
const SYNTHETIC_SLOPE_MIN_H_M = 5;

function seaMinusMargin(value: number): number {
  return value < SYNTHETIC_MARGIN_M || value > WORLD_SIZE_M - SYNTHETIC_MARGIN_M ? 1 : 0;
}

// Builds a valid World whose heightfield is heightFn(E, N) sampled at every grid
// point and quantized to 1/16 m. All cells are Grass unless opts.surface is set.
export function synthWorld(
  heightFn: (e: number, n: number) => number,
  opts: SynthWorldOptions = {},
): World {
  const cellCount = GRID_N * GRID_N;
  const data = new Uint16Array(cellCount);
  for (let j = 0; j < GRID_N; j++) {
    const n = j * CELL_M;
    for (let i = 0; i < GRID_N; i++) {
      const e = i * CELL_M;
      data[j * GRID_N + i] = quantizeHeightM(heightFn(e, n));
    }
  }

  const surface = new Uint8Array(cellCount);
  surface.fill(opts.surface ?? Surface.Grass);

  const startPos = opts.start ?? { e: 1600, n: 1600 };
  const hutPos = opts.hut ?? { e: 2000, n: 1600 };
  const start: Feature = {
    id: 'start',
    kind: 'cairn',
    name: 'Synthetic Cairn',
    pos: { e: startPos.e, n: startPos.n },
    radiusM: 4,
    history: '',
  };
  const hut: Feature = {
    id: 'hut',
    kind: 'hut',
    name: 'Synthetic Hut',
    pos: { e: hutPos.e, n: hutPos.n },
    radiusM: 8,
    history: '',
  };

  const world: World = {
    spec: { seedKey: opts.seedKey ?? 'synth', worldgenVersion: WORLDGEN_VERSION, dayNo: null },
    hf: { n: GRID_N, cellM: CELL_M, offsetM: HF_OFFSET_M, data },
    surface,
    streamMask: new Uint8Array(STREAM_MASK_N * STREAM_MASK_N),
    streams: [],
    streamWidthM: [],
    lakes: [],
    features: [start, hut],
    start,
    hut,
    huts: [hut],
    door: { e: hutPos.e, n: hutPos.n - 4 },
    startYawDeg: 0,
    weather: {
      visibilityM: 38,
      windFromDeg: 0,
      windShiftAtS: [300, 900],
      windShiftDeg: [30, -30],
      sunAzimuthDeg: 135,
      sunElevationDeg: 18,
    },
    declinationDeg: 0,
    hash: '',
  };
  world.hash = worldHashes(world).world;
  return world;
}

/** Synthetic worlds used by e2e/dev runs; returns null for unknown keys. */
export function syntheticWorldForKey(key: string): World | null {
  if (key === SYNTHETIC_FLAT_KEY) {
    return synthWorld(
      (e, n) => {
        const outside = seaMinusMargin(e) + seaMinusMargin(n);
        return outside > 0 ? SYNTHETIC_SEA_H_M : SYNTHETIC_FLAT_H_M;
      },
      { seedKey: key },
    );
  }
  if (key === SYNTHETIC_SLOPE30_KEY) {
    return synthWorld(
      (_e, n) => {
        const h = SYNTHETIC_FLAT_H_M + SYNTHETIC_SLOPE_GRADIENT * (n - SYNTHETIC_SLOPE_UNIT_M);
        return h < SYNTHETIC_SLOPE_MIN_H_M ? SYNTHETIC_SLOPE_MIN_H_M : h;
      },
      { seedKey: key, start: { e: 1600, n: 1600 } },
    );
  }
  return null;
}
