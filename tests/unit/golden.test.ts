import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WORLDGEN_VERSION } from '../../src/core/constants';
import type { WorldHashes } from '../../src/core/worldgen/hash';
import { computeGoldens, GOLDEN_SEEDS } from '../../tools/golden';

const GOLDEN_PATH = fileURLToPath(new URL('../golden/worlds.json', import.meta.url));

interface GoldenFile {
  worldgenVersion: number;
  seeds: Record<string, WorldHashes>;
}

const FIELDS: ReadonlyArray<keyof WorldHashes> = ['heightfield', 'features', 'world'];

describe('golden worlds (TDD 1.5.4, P1-T09 A1)', () => {
  if (process.env.GOLDEN_UPDATE === '1') {
    it('regenerates tests/golden/worlds.json', () => {
      const seeds = computeGoldens(GOLDEN_SEEDS);
      const golden: GoldenFile = { worldgenVersion: WORLDGEN_VERSION, seeds };
      mkdirSync(dirname(GOLDEN_PATH), { recursive: true });
      writeFileSync(GOLDEN_PATH, `${JSON.stringify(golden, null, 2)}\n`, 'utf8');
      expect(Object.keys(seeds)).toEqual([...GOLDEN_SEEDS]);
    }, 120000);
  } else {
    it('golden hashes match tests/golden/worlds.json', () => {
      expect(existsSync(GOLDEN_PATH), `missing ${GOLDEN_PATH}; run npm run golden:update`).toBe(true);
      const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8')) as GoldenFile;
      expect(golden.worldgenVersion, 'golden worldgenVersion').toBe(WORLDGEN_VERSION);

      const actual = computeGoldens(GOLDEN_SEEDS);
      const mismatches: string[] = [];
      for (const seed of GOLDEN_SEEDS) {
        const expectedHashes = golden.seeds[seed];
        const actualHashes = actual[seed];
        if (!expectedHashes) {
          mismatches.push(`golden mismatch for ${seed}: missing from golden file`);
          continue;
        }
        if (!actualHashes) {
          mismatches.push(`golden mismatch for ${seed}: not computed`);
          continue;
        }
        for (const field of FIELDS) {
          if (expectedHashes[field] !== actualHashes[field]) {
            mismatches.push(
              `golden mismatch for ${seed}: ${field} expected ${expectedHashes[field]} got ${actualHashes[field]}`,
            );
          }
        }
      }
      expect(mismatches.join('\n')).toBe('');
    }, 120000);
  }
});
