// Golden world hash computation (TDD 1.5.4, P1-T06; P2-A2).
// Shared by tests/unit/golden.test.ts; run `npm run golden:update` to refresh.

import { generateWorld } from '../src/core/worldgen/index';
import { worldHashes, type WorldHashes } from '../src/core/worldgen/hash';

export const GOLDEN_SEEDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'] as const;

export const GOLDEN_FIELDS: ReadonlyArray<keyof WorldHashes> = [
  'heightfield',
  'streamMask',
  'features',
  'names',
  'world',
];

export function computeGoldens(seeds: readonly string[]): Record<string, WorldHashes> {
  const out: Record<string, WorldHashes> = {};
  for (const seed of seeds) {
    const world = generateWorld(seed);
    out[seed] = worldHashes(world);
  }
  return out;
}
