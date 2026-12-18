// World validation oracle for Phase 1 invariants. Determinism-safe operations only.

import type { FeatureKind, World } from '../../contracts/world';
import {
  CELL_M,
  DECLINATION_DEG,
  GRID_N,
  HF_OFFSET_M,
  STREAM_MASK_N,
  STREAM_WIDTH_BASE_M,
  STREAM_WIDTH_MAX_M,
  TARN_COUNT_MAX,
  TARN_COUNT_MIN,
  V0_MAX_M,
  V0_MIN_M,
  WIND_FIRST_SHIFT_MAX_S,
  WIND_SHIFT_COUNT_MAX,
  WIND_SHIFT_COUNT_MIN,
  WIND_SHIFT_MAX_DEG,
  WIND_SHIFT_MIN_DEG,
  WORLD_SIZE_M,
} from '../constants';
import { heightAt } from '../hf';

const VALID_FEATURE_KINDS: readonly FeatureKind[] = [
  'cairn',
  'hut',
  'tarn',
  'mine',
  'tor',
  'summit',
  'saddle',
  'ridge',
  'stream',
  'wall',
  'fold',
];

function insideWorld(x: number, y: number): boolean {
  return x >= 0 && x <= WORLD_SIZE_M && y >= 0 && y <= WORLD_SIZE_M;
}

export function validateWorld(w: World): string[] {
  const problems: string[] = [];

  if (w.hf.n !== GRID_N) {
    problems.push(`hf.n ${w.hf.n} !== ${GRID_N}`);
  }
  if (w.hf.cellM !== CELL_M) {
    problems.push(`hf.cellM ${w.hf.cellM} !== ${CELL_M}`);
  }
  if (w.hf.offsetM !== HF_OFFSET_M) {
    problems.push(`hf.offsetM ${w.hf.offsetM} !== ${HF_OFFSET_M}`);
  }
  if (w.hf.data.length !== GRID_N * GRID_N) {
    problems.push(`hf.data length ${w.hf.data.length} !== ${GRID_N * GRID_N}`);
  }

  if (w.surface.length !== GRID_N * GRID_N) {
    problems.push(`surface length ${w.surface.length} !== ${GRID_N * GRID_N}`);
  }
  for (let k = 0; k < w.surface.length; k++) {
    const code = w.surface[k];
    if (code > 6) {
      problems.push(`surface[${k}] code ${code} out of range 0..6`);
      break;
    }
  }

  if (w.streamMask.length !== STREAM_MASK_N * STREAM_MASK_N) {
    problems.push(`streamMask length ${w.streamMask.length} !== ${STREAM_MASK_N * STREAM_MASK_N}`);
  }

  if (w.streamWidthM.length !== w.streams.length) {
    problems.push(`streamWidthM length ${w.streamWidthM.length} !== streams length ${w.streams.length}`);
  }
  for (let k = 0; k < w.streamWidthM.length; k++) {
    const width = w.streamWidthM[k] as number;
    if (!(width >= STREAM_WIDTH_BASE_M && width <= STREAM_WIDTH_MAX_M)) {
      problems.push(
        `streamWidthM[${k}] ${width} outside [${STREAM_WIDTH_BASE_M}, ${STREAM_WIDTH_MAX_M}]`,
      );
      break;
    }
  }

  // Synthetic dev worlds skip hydrology; generated worlds must carry its outputs.
  if (!w.spec.seedKey.startsWith('synthetic:')) {
    if (w.streams.length === 0) {
      problems.push('streams empty');
    }
    if (w.lakes.length < TARN_COUNT_MIN || w.lakes.length > TARN_COUNT_MAX) {
      problems.push(`lakes count ${w.lakes.length} outside [${TARN_COUNT_MIN}, ${TARN_COUNT_MAX}]`);
    }
  }

  if (!insideWorld(w.start.pos.e, w.start.pos.n)) {
    problems.push('start position outside world');
  } else if (!(heightAt(w.hf, w.start.pos.e, w.start.pos.n) > 0)) {
    problems.push('start position not on land');
  }
  if (!insideWorld(w.hut.pos.e, w.hut.pos.n)) {
    problems.push('hut position outside world');
  } else if (!(heightAt(w.hf, w.hut.pos.e, w.hut.pos.n) > 0)) {
    problems.push('hut position not on land');
  }

  if (!w.huts.some((h) => h === w.hut || h.id === w.hut.id)) {
    problems.push('hut is not in huts');
  }
  if (!w.features.some((f) => f === w.hut || f.id === w.hut.id)) {
    problems.push('hut is not in features');
  }

  if (!insideWorld(w.door.e, w.door.n)) {
    problems.push('door outside world');
  }

  if (!(w.startYawDeg >= 0 && w.startYawDeg < 360)) {
    problems.push(`startYawDeg ${w.startYawDeg} outside [0, 360)`);
  }

  const weather = w.weather;
  if (!weather) {
    problems.push('weather missing');
  } else {
    if (!(weather.visibilityM >= V0_MIN_M && weather.visibilityM <= V0_MAX_M)) {
      problems.push(`weather.visibilityM ${weather.visibilityM} outside [${V0_MIN_M}, ${V0_MAX_M}]`);
    }
    const atS = weather.windShiftAtS;
    const deg = weather.windShiftDeg;
    if (atS.length !== deg.length) {
      problems.push(`windShiftAtS length ${atS.length} !== windShiftDeg length ${deg.length}`);
    }
    if (atS.length < WIND_SHIFT_COUNT_MIN || atS.length > WIND_SHIFT_COUNT_MAX) {
      problems.push(`wind shift count ${atS.length} outside [${WIND_SHIFT_COUNT_MIN}, ${WIND_SHIFT_COUNT_MAX}]`);
    }
    for (let k = 1; k < atS.length; k++) {
      if (atS[k] < atS[k - 1]) {
        problems.push('windShiftAtS not sorted ascending');
        break;
      }
    }
    if (!(atS[0] < WIND_FIRST_SHIFT_MAX_S)) {
      problems.push(`first wind shift ${atS[0]} not before ${WIND_FIRST_SHIFT_MAX_S}`);
    }
    for (let k = 0; k < deg.length; k++) {
      const mag = Math.abs(deg[k]);
      if (!(mag >= WIND_SHIFT_MIN_DEG && mag <= WIND_SHIFT_MAX_DEG)) {
        problems.push(`wind shift magnitude ${deg[k]} outside [${WIND_SHIFT_MIN_DEG}, ${WIND_SHIFT_MAX_DEG}]`);
        break;
      }
    }
  }

  if (w.declinationDeg !== DECLINATION_DEG) {
    problems.push(`declinationDeg ${w.declinationDeg} !== ${DECLINATION_DEG}`);
  }

  const seenFeatureIds = new Set<string>();
  const seenFeatureNames = new Set<string>();
  for (let k = 0; k < w.features.length; k++) {
    const f = w.features[k];
    if (f.id.length === 0) {
      problems.push(`feature[${k}] has empty id`);
    } else if (seenFeatureIds.has(f.id)) {
      problems.push(`feature[${k}] duplicates id ${f.id}`);
    } else {
      seenFeatureIds.add(f.id);
    }
    if (f.name.length === 0) {
      problems.push(`feature[${k}] has empty name`);
    } else if (!/^[\x20-\x7E]+$/.test(f.name)) {
      problems.push(`feature[${k}] has non-ASCII name ${JSON.stringify(f.name)}`);
    } else if (seenFeatureNames.has(f.name)) {
      problems.push(`feature[${k}] duplicates name ${f.name}`);
    } else {
      seenFeatureNames.add(f.name);
    }
    if (!VALID_FEATURE_KINDS.includes(f.kind)) {
      problems.push(`feature[${k}] has invalid kind ${String(f.kind)}`);
    }
  }

  return problems;
}
