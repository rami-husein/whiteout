import { describe, expect, it } from 'vitest';
import {
  computeTerrainStats,
  formatStatsRow,
  seedKeyForIndex,
  SUMMIT_LIMITS,
} from '../../tools/terrain-stats';

describe('terrain summit counts (TDD P2-A1, ADR 0005)', () => {
  it('at least 6 peaks at SUMMIT_PROMINENCE_M in at least 45 of 50 seeds', () => {
    const failures: string[] = [];
    let passingSeeds = 0;
    for (let k = 0; k < 50; k++) {
      const row = computeTerrainStats(seedKeyForIndex(k));
      if (row.summits25 >= SUMMIT_LIMITS.peaksMin) {
        passingSeeds++;
      } else {
        failures.push(formatStatsRow(row));
      }
    }
    expect(
      passingSeeds,
      `seeds with >= ${SUMMIT_LIMITS.peaksMin} peaks at prominence >= ${SUMMIT_LIMITS.prominenceM} m (failed ${failures.length}):\n${failures.join('\n')}`,
    ).toBeGreaterThanOrEqual(SUMMIT_LIMITS.seedsMin);
  }, 600000);
});
