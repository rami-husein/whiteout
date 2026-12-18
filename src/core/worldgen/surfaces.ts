// Basic surfaces stage (TDD P1.2). Determinism-safe operations only (TDD 1.5.1).

import { Surface } from '../../contracts/world';
import {
  CELL_M,
  GRID_N,
  SURF_BOG_MAX_G,
  SURF_BOG_MAX_M,
  SURF_ROCK_G,
  SURF_ROCK_HIGH_G,
  SURF_ROCK_HIGH_M,
  SURF_SCREE_G,
  SURF_SNOW_MAX_G,
  SURF_SNOW_M,
  SURF_SNOW_NOISE,
  SURF_SNOW_SCALE_M,
} from '../constants';
import { gradientAtCell, heightAtCell } from '../hf';
import { createNoise2D } from '../noise';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';

export function surfacesStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  void opts;
  const hf = d.hf;
  const n = hf.n;
  const surface = new Uint8Array(GRID_N * GRID_N);
  const snowNoise = createNoise2D(rng.fork('surfaces/snow').float);

  for (let j = 0; j < n; j++) {
    const N = j * CELL_M;
    const row = j * GRID_N;
    for (let i = 0; i < n; i++) {
      const h = heightAtCell(hf, i, j);
      let code: Surface;
      if (h <= 0) {
        // Sea cells carry Grass so the sim never reads an out-of-range code.
        code = Surface.Grass;
      } else {
        const g = gradientAtCell(hf, i, j);
        if (g > SURF_ROCK_G || (h > SURF_ROCK_HIGH_M && g > SURF_ROCK_HIGH_G)) {
          code = Surface.Rock;
        } else if (g > SURF_SCREE_G) {
          code = Surface.Scree;
        } else if (
          h > SURF_SNOW_M &&
          g < SURF_SNOW_MAX_G &&
          snowNoise((i * CELL_M) / SURF_SNOW_SCALE_M, N / SURF_SNOW_SCALE_M) > SURF_SNOW_NOISE
        ) {
          code = Surface.Snow;
        } else if (g < SURF_BOG_MAX_G && h < SURF_BOG_MAX_M) {
          code = Surface.Bog;
        } else {
          code = Surface.Grass;
        }
      }
      surface[row + i] = code;
    }
  }

  d.surface = surface;
  return d;
}
