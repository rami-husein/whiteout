// Worldgen stage benchmark (TDD 1.9, A10, P1-T15).

import { performance } from 'node:perf_hooks';

import { Rng } from '../src/core/rng';
import { createWorldDraft } from '../src/core/worldgen/draft';
import { STAGES, worldSeedString } from '../src/core/worldgen/index';

export interface SeedBench {
  seed: string;
  stages: Record<string, number>;
  totalMs: number;
}

export function benchWorldgen(seeds: string[]): SeedBench[] {
  const out: SeedBench[] = [];
  for (const seed of seeds) {
    const root = new Rng(worldSeedString(seed));
    let draft = createWorldDraft(seed, null);
    const stages: Record<string, number> = {};
    let totalMs = 0;
    for (const [name, stage] of STAGES) {
      const t0 = performance.now();
      draft = stage(draft, root, {});
      const elapsedMs = performance.now() - t0;
      stages[name] = elapsedMs;
      totalMs += elapsedMs;
    }
    out.push({ seed, stages, totalMs });
  }
  return out;
}
