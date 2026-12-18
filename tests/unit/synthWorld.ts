import { Surface, type Feature, type World } from '../../src/contracts/world';
import {
  CELL_M,
  GRID_N,
  HF_OFFSET_M,
  STREAM_MASK_N,
  WORLDGEN_VERSION,
} from '../../src/core/constants';
import { quantizeHeightM } from '../../src/core/hf';

export interface SynthWorldOptions {
  surface?: Surface;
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

  const start: Feature = {
    id: 'start',
    kind: 'cairn',
    name: 'Synthetic Cairn',
    pos: { e: 1600, n: 1600 },
    radiusM: 4,
    history: '',
  };
  const hut: Feature = {
    id: 'hut',
    kind: 'hut',
    name: 'Synthetic Hut',
    pos: { e: 2000, n: 1600 },
    radiusM: 8,
    history: '',
  };

  return {
    spec: { seedKey: 'synth', worldgenVersion: WORLDGEN_VERSION, dayNo: null },
    hf: { n: GRID_N, cellM: CELL_M, offsetM: HF_OFFSET_M, data },
    surface,
    streamMask: new Uint8Array(STREAM_MASK_N * STREAM_MASK_N),
    streams: [],
    lakes: [],
    features: [start, hut],
    start,
    hut,
    huts: [hut],
    door: { e: 2000, n: 1596 },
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
    hash: 'synthetic',
  };
}
