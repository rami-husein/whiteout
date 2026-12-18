// Shared A2 acceptance test helpers for the five terrain-stats-*.test.ts files.

import { expect } from 'vitest';
import {
  checkTerrainStats,
  computeTerrainStats,
  formatStatsRow,
  seedKeyForIndex,
  type TerrainStats,
} from '../../tools/terrain-stats';

export const SEEDS_PER_FILE = 10;

export function runTerrainStatsFile(fileIndex: number): void {
  const rows: TerrainStats[] = [];
  const failures: string[] = [];
  const start = fileIndex * SEEDS_PER_FILE;
  for (let k = start; k < start + SEEDS_PER_FILE; k++) {
    const row = computeTerrainStats(seedKeyForIndex(k));
    rows.push(row);
    const issues = checkTerrainStats(row);
    if (issues.length > 0) {
      failures.push(`${formatStatsRow(row)} :: ${issues.join('; ')}`);
    }
  }
  expect(failures, `A2 terrain statistics failed:\n${failures.join('\n')}`).toEqual([]);
}
