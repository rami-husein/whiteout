// Terrain acceptance statistics (TDD P1.9 A2) and report helpers.
// Not under src/core, so timing with performance.now is allowed here.
// Run through vitest: see the terrain-stats tests or a temporary runner.

import {
  A2_CLIFF_MAX,
  A2_LAND_MAX,
  A2_LAND_MIN,
  A2_MAXH_MAX_M,
  A2_MAXH_MIN_M,
  A2_MEDGRAD_MAX,
  A2_MEDGRAD_MIN,
  A2_P90GRAD_MAX,
  A2_RANGE_MIN_M,
  MAX_WALKABLE_GRADIENT,
  SEA_LEVEL_M,
  SUMMIT_PROMINENCE_M,
  TOR_PROMINENCE_M,
} from '../src/core/constants';
import { gradientAtCell, heightAtCell } from '../src/core/hf';
import { Rng } from '../src/core/rng';
import { computeProminence } from '../src/core/worldgen/prominence';
import { generateTerrain } from '../src/core/worldgen/terrain';

export interface TerrainStats {
  seed: string;
  landFraction: number;
  maxH: number;
  minH: number;
  range: number;
  medianGradient: number;
  p90Gradient: number;
  cliffShare: number;
  summits20: number;
  summits25: number;
  summits30: number;
  summits35: number;
  genMs: number;
}

export const TERRAIN_LIMITS = {
  landFractionMin: A2_LAND_MIN,
  landFractionMax: A2_LAND_MAX,
  maxHMin: A2_MAXH_MIN_M,
  maxHMax: A2_MAXH_MAX_M,
  rangeMin: A2_RANGE_MIN_M,
  medianGradientMin: A2_MEDGRAD_MIN,
  medianGradientMax: A2_MEDGRAD_MAX,
  p90GradientMax: A2_P90GRAD_MAX,
  cliffShareMax: A2_CLIFF_MAX,
} as const;

export const SUMMIT_LIMITS = {
  peaksMin: 6,
  seedsMin: 45,
  prominenceM: SUMMIT_PROMINENCE_M,
  torProminenceM: TOR_PROMINENCE_M,
} as const;

export function seedKeyForIndex(k: number): string {
  return 'whiteout|v1|stat-' + k;
}

function percentile(sorted: Float32Array, p: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) {
    return sorted[lo];
  }
  const t = pos - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * t;
}

export function computeTerrainStats(seedKey: string): TerrainStats {
  const rng = new Rng(seedKey);
  const t0 = performance.now();
  const hf = generateTerrain(rng);
  const genMs = performance.now() - t0;

  const total = hf.n * hf.n;
  const grads = new Float32Array(total);
  let landCount = 0;
  let maxH = -Infinity;
  let minH = Infinity;
  let cliffCount = 0;

  for (let j = 0; j < hf.n; j++) {
    for (let i = 0; i < hf.n; i++) {
      const h = heightAtCell(hf, i, j);
      if (h <= SEA_LEVEL_M) {
        continue;
      }
      landCount++;
      if (h > maxH) {
        maxH = h;
      }
      if (h < minH) {
        minH = h;
      }
      const g = gradientAtCell(hf, i, j);
      grads[landCount - 1] = g;
      if (g > MAX_WALKABLE_GRADIENT) {
        cliffCount++;
      }
    }
  }

  const sorted = grads.slice(0, landCount);
  sorted.sort();
  const landFraction = landCount / total;
  const medianGradient = percentile(sorted, 0.5);
  const p90Gradient = percentile(sorted, 0.9);
  const cliffShare = landCount === 0 ? 0 : cliffCount / landCount;

  const { peaks } = computeProminence(hf);
  let summits20 = 0;
  let summits25 = 0;
  let summits30 = 0;
  let summits35 = 0;
  for (let k = 0; k < peaks.length; k++) {
    const prominenceM = (peaks[k] as (typeof peaks)[number]).prominenceM;
    if (prominenceM >= 20) {
      summits20++;
    }
    if (prominenceM >= 25) {
      summits25++;
    }
    if (prominenceM >= 30) {
      summits30++;
    }
    if (prominenceM >= 35) {
      summits35++;
    }
  }

  return {
    seed: seedKey,
    landFraction,
    maxH,
    minH,
    range: maxH - minH,
    medianGradient,
    p90Gradient,
    cliffShare,
    summits20,
    summits25,
    summits30,
    summits35,
    genMs,
  };
}

export function checkTerrainStats(s: TerrainStats): string[] {
  const failures: string[] = [];
  const L = TERRAIN_LIMITS;
  if (s.landFraction < L.landFractionMin || s.landFraction > L.landFractionMax) {
    failures.push(`landFraction ${s.landFraction.toFixed(4)} not in [${L.landFractionMin}, ${L.landFractionMax}]`);
  }
  if (s.maxH < L.maxHMin || s.maxH > L.maxHMax) {
    failures.push(`maxH ${s.maxH.toFixed(1)} not in [${L.maxHMin}, ${L.maxHMax}]`);
  }
  if (s.range < L.rangeMin) {
    failures.push(`range ${s.range.toFixed(1)} < ${L.rangeMin}`);
  }
  if (s.medianGradient < L.medianGradientMin || s.medianGradient > L.medianGradientMax) {
    failures.push(`medianGradient ${s.medianGradient.toFixed(4)} not in [${L.medianGradientMin}, ${L.medianGradientMax}]`);
  }
  if (s.p90Gradient > L.p90GradientMax) {
    failures.push(`p90Gradient ${s.p90Gradient.toFixed(4)} > ${L.p90GradientMax}`);
  }
  if (s.cliffShare > L.cliffShareMax) {
    failures.push(`cliffShare ${s.cliffShare.toFixed(4)} > ${L.cliffShareMax}`);
  }
  return failures;
}

export function formatStatsRow(s: TerrainStats): string {
  return [
    s.seed.padEnd(24),
    s.landFraction.toFixed(4).padStart(8),
    s.maxH.toFixed(1).padStart(8),
    s.range.toFixed(1).padStart(8),
    s.medianGradient.toFixed(4).padStart(8),
    s.p90Gradient.toFixed(4).padStart(8),
    s.cliffShare.toFixed(4).padStart(8),
    String(s.summits20).padStart(5),
    String(s.summits25).padStart(5),
    String(s.summits30).padStart(5),
    String(s.summits35).padStart(5),
    s.genMs.toFixed(0).padStart(6) + 'ms',
  ].join(' ');
}

export interface AggregateRow {
  field: string;
  min: number;
  median: number;
  max: number;
}

type NumericField = Exclude<keyof TerrainStats, 'seed'>;

const NUMERIC_FIELDS: NumericField[] = [
  'landFraction',
  'maxH',
  'minH',
  'range',
  'medianGradient',
  'p90Gradient',
  'cliffShare',
  'summits20',
  'summits25',
  'summits30',
  'summits35',
  'genMs',
];

export function aggregateTerrainStats(rows: TerrainStats[]): AggregateRow[] {
  const out: AggregateRow[] = [];
  for (const field of NUMERIC_FIELDS) {
    const values = rows.map((r) => r[field]);
    values.sort((a, b) => a - b);
    const mid = values.length >> 1;
    const median = values.length % 2 === 1 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
    out.push({
      field,
      min: values[0],
      median,
      max: values[values.length - 1],
    });
  }
  return out;
}
