// Surfaces stage (TDD P1.2 + P2.1 step 8). Determinism-safe operations only (TDD 1.5.1).

import { Surface } from '../../contracts/world';
import {
  CELL_M,
  GRID_N,
  STREAM_MASK_N,
  SURF_BOG_ACC_MIN,
  SURF_BOG_MAX_G,
  SURF_BOG_MAX_M,
  SURF_BOG_REFINE_MAX_G,
  SURF_BOG_REFINE_MAX_M,
  SURF_ROCK_G,
  SURF_ROCK_HIGH_G,
  SURF_ROCK_HIGH_M,
  SURF_SCREE_G,
  SURF_SHORE_DIST_M,
  SURF_SNOW_MAX_G,
  SURF_SNOW_M,
  SURF_SNOW_NOISE,
  SURF_SNOW_SCALE_M,
  SURF_STREAM_NEAR_M,
} from '../constants';
import { gradientAtCell, heightAtCell } from '../hf';
import { createNoise2D } from '../noise';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';
import { bfsDistanceSteps } from './flood';

export function surfacesStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  void opts;
  const hf = d.hf;
  const n = hf.n;
  const total = n * n;
  const surface = new Uint8Array(GRID_N * GRID_N);
  const snowNoise = createNoise2D(rng.fork('surfaces/snow').float);
  const flowAcc = d.flowAcc;
  const lakeMask = d.lakeMask;
  const hasHydrology = flowAcc !== null;

  let lakeDist: Int32Array | null = null;
  if (lakeMask !== null) {
    lakeDist = bfsDistanceSteps(lakeMask, n);
  }

  let streamDist: Int32Array | null = null;
  if (hasHydrology) {
    const streamSource = new Uint8Array(total);
    for (let j = 0; j < n; j++) {
      const b0 = 2 * j < STREAM_MASK_N ? 2 * j : STREAM_MASK_N - 1;
      const b1 = 2 * j + 1 < STREAM_MASK_N ? 2 * j + 1 : STREAM_MASK_N - 1;
      for (let i = 0; i < n; i++) {
        const a0 = 2 * i < STREAM_MASK_N ? 2 * i : STREAM_MASK_N - 1;
        const a1 = 2 * i + 1 < STREAM_MASK_N ? 2 * i + 1 : STREAM_MASK_N - 1;
        const m = d.streamMask;
        if (
          m[b0 * STREAM_MASK_N + a0] === 1 ||
          m[b0 * STREAM_MASK_N + a1] === 1 ||
          m[b1 * STREAM_MASK_N + a0] === 1 ||
          m[b1 * STREAM_MASK_N + a1] === 1
        ) {
          streamSource[j * n + i] = 1;
        }
      }
    }
    streamDist = bfsDistanceSteps(streamSource, n);
  }

  for (let j = 0; j < n; j++) {
    const N = j * CELL_M;
    const row = j * GRID_N;
    const maskB = Math.min(2 * j, STREAM_MASK_N - 1);
    for (let i = 0; i < n; i++) {
      const h = heightAtCell(hf, i, j);
      let code: Surface;
      const cell = row + i;
      if (h <= 0) {
        // Sea cells carry Grass so the sim never reads an out-of-range code.
        code = Surface.Grass;
      } else {
        const g = gradientAtCell(hf, i, j);
        let base: Surface;
        if (g > SURF_ROCK_G || (h > SURF_ROCK_HIGH_M && g > SURF_ROCK_HIGH_G)) {
          base = Surface.Rock;
        } else if (g > SURF_SCREE_G) {
          base = Surface.Scree;
        } else if (
          h > SURF_SNOW_M &&
          g < SURF_SNOW_MAX_G &&
          snowNoise((i * CELL_M) / SURF_SNOW_SCALE_M, N / SURF_SNOW_SCALE_M) > SURF_SNOW_NOISE
        ) {
          base = Surface.Snow;
        } else if (g < SURF_BOG_MAX_G && h < SURF_BOG_MAX_M) {
          base = Surface.Bog;
        } else {
          base = Surface.Grass;
        }

        if (!hasHydrology) {
          // P1.2 classification when surfaces is run without hydrology (synthetic tests).
          code = base;
        } else {
          const maskA = Math.min(2 * i, STREAM_MASK_N - 1);
          if (d.streamMask[maskB * STREAM_MASK_N + maskA] === 1) {
            code = Surface.Ford;
          } else if (lakeMask !== null && lakeMask[cell] === 1) {
            // Lake cells keep their P1.2 class.
            code = base;
          } else {
            const ld = lakeDist === null ? -1 : (lakeDist[cell] as number);
            if (ld >= 0 && ld * CELL_M <= SURF_SHORE_DIST_M) {
              code = Surface.Shore;
            } else if (base === Surface.Rock || base === Surface.Scree || base === Surface.Snow) {
              code = base;
            } else {
              const sd = streamDist === null ? -1 : (streamDist[cell] as number);
              const nearStream = sd >= 0 && sd * CELL_M <= SURF_STREAM_NEAR_M;
              const acc = flowAcc[cell] as number;
              const bog =
                g < SURF_BOG_REFINE_MAX_G &&
                h < SURF_BOG_REFINE_MAX_M &&
                (acc >= SURF_BOG_ACC_MIN || nearStream);
              code = bog ? Surface.Bog : Surface.Grass;
            }
          }
        }
      }
      surface[cell] = code;
    }
  }

  d.surface = surface;
  return d;
}
