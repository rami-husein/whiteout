// Placeholder sites stage (TDD P1.1); Phase 5 (P5-T01) replaces this.
// Determinism-safe operations only (TDD 1.5.1).

import type { Feature } from '../../contracts/world';
import {
  CELL_M,
  DECLINATION_DEG,
  GRID_N,
  RUN_DIST_MAX_M,
  RUN_DIST_MIN_M,
  SUN_ELEVATION_DEG,
  V0_MAX_M,
  V0_MIN_M,
  WIND_FIRST_SHIFT_MAX_S,
  WIND_SHIFT_COUNT_MAX,
  WIND_SHIFT_COUNT_MIN,
  WIND_SHIFT_MAX_DEG,
  WIND_SHIFT_MIN_DEG,
  WIND_SHIFT_WINDOW_MAX_S,
  WIND_SHIFT_WINDOW_MIN_S,
} from '../constants';
import { gradientAtCell, heightAtCell } from '../hf';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';

const SITE_MIN_HEIGHT_M = 5;
const SITE_MAX_HEIGHT_M = 300;
const SITE_MAX_GRADIENT = 0.15;
const SITE_COAST_CLEAR_CELLS = 3;

function cellDistanceM(a: number, b: number): number {
  const ai = a % GRID_N;
  const aj = Math.floor(a / GRID_N);
  const bi = b % GRID_N;
  const bj = Math.floor(b / GRID_N);
  const di = ai - bi;
  const dj = aj - bj;
  return Math.sqrt(di * di + dj * dj) * CELL_M;
}

function cellToPos(cell: number): { e: number; n: number } {
  return { e: (cell % GRID_N) * CELL_M, n: Math.floor(cell / GRID_N) * CELL_M };
}

export function sitesStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  const hf = d.hf;
  const n = hf.n;
  const candidates: number[] = [];

  // Iterate in cell index order; every tie below is broken by that order.
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const h = heightAtCell(hf, i, j);
      if (h < SITE_MIN_HEIGHT_M || h > SITE_MAX_HEIGHT_M) {
        continue;
      }
      if (gradientAtCell(hf, i, j) >= SITE_MAX_GRADIENT) {
        continue;
      }
      if (i < SITE_COAST_CLEAR_CELLS || i > n - 1 - SITE_COAST_CLEAR_CELLS) {
        continue;
      }
      if (j < SITE_COAST_CLEAR_CELLS || j > n - 1 - SITE_COAST_CLEAR_CELLS) {
        continue;
      }
      let clearOfCoast = true;
      for (let dj = -SITE_COAST_CLEAR_CELLS; dj <= SITE_COAST_CLEAR_CELLS && clearOfCoast; dj++) {
        for (let di = -SITE_COAST_CLEAR_CELLS; di <= SITE_COAST_CLEAR_CELLS; di++) {
          if (heightAtCell(hf, i + di, j + dj) <= 0) {
            clearOfCoast = false;
            break;
          }
        }
      }
      if (clearOfCoast) {
        candidates.push(j * GRID_N + i);
      }
    }
  }

  if (candidates.length === 0) {
    throw new Error('sites: no walkable candidates');
  }

  const r = rng.fork('sites');
  const startCell = r.pick(candidates);

  const minDistM = opts.runDistMinM ?? RUN_DIST_MIN_M;
  const maxDistM = opts.runDistMaxM ?? RUN_DIST_MAX_M;
  const inRange: number[] = [];
  for (let k = 0; k < candidates.length; k++) {
    const cell = candidates[k];
    const distM = cellDistanceM(cell, startCell);
    if (distM >= minDistM && distM <= maxDistM) {
      inRange.push(cell);
    }
  }

  let hutCell: number;
  if (inRange.length > 0) {
    hutCell = r.pick(inRange);
  } else {
    // No candidate in range: take the farthest, ties by lowest cell index.
    let bestCell = candidates[0];
    let bestDistM = cellDistanceM(bestCell, startCell);
    for (let k = 1; k < candidates.length; k++) {
      const cell = candidates[k];
      const distM = cellDistanceM(cell, startCell);
      if (distM > bestDistM) {
        bestDistM = distM;
        bestCell = cell;
      }
    }
    hutCell = bestCell;
  }

  const startPos = cellToPos(startCell);
  const hutPos = cellToPos(hutCell);
  const start: Feature = {
    id: 'start',
    kind: 'cairn',
    name: 'Start Cairn',
    pos: startPos,
    radiusM: 3,
    history: '',
  };
  const hut: Feature = {
    id: 'hut-0',
    kind: 'hut',
    name: 'Fell Bothy',
    pos: hutPos,
    radiusM: 6,
    history: '',
  };

  d.features = [start, hut];
  d.start = start;
  d.hut = hut;
  d.huts = [hut];
  // 2 m in front of the south wall of a 4 m deep hut (Phase 5 replaces this).
  d.door = { e: hutPos.e, n: hutPos.n - 4 };

  d.startYawDeg = rng.fork('spawn-yaw').float() * 360;

  const weatherRng = rng.fork('weather');
  const visibilityM = weatherRng.range(V0_MIN_M, V0_MAX_M);
  const windFromDeg = weatherRng.range(0, 360);
  const shiftCount = weatherRng.int(WIND_SHIFT_COUNT_MIN, WIND_SHIFT_COUNT_MAX);
  const shiftAtS: number[] = new Array(shiftCount);
  // The first draw is capped below WIND_FIRST_SHIFT_MAX_S so every world has a shift before 1200 s (TDD 538).
  shiftAtS[0] = weatherRng.range(WIND_SHIFT_WINDOW_MIN_S, WIND_FIRST_SHIFT_MAX_S);
  for (let k = 1; k < shiftCount; k++) {
    shiftAtS[k] = weatherRng.range(WIND_SHIFT_WINDOW_MIN_S, WIND_SHIFT_WINDOW_MAX_S);
  }
  shiftAtS.sort((a, b) => a - b);
  const shiftDeg: number[] = new Array(shiftCount);
  for (let k = 0; k < shiftCount; k++) {
    const magnitude = weatherRng.range(WIND_SHIFT_MIN_DEG, WIND_SHIFT_MAX_DEG);
    shiftDeg[k] = weatherRng.chance(0.5) ? magnitude : -magnitude;
  }
  const sunAzimuthDeg = weatherRng.range(0, 360);

  d.weather = {
    visibilityM,
    windFromDeg,
    windShiftAtS: shiftAtS,
    windShiftDeg: shiftDeg,
    sunAzimuthDeg,
    sunElevationDeg: SUN_ELEVATION_DEG,
  };
  d.declinationDeg = DECLINATION_DEG;

  return d;
}
