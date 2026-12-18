// Worldgen stage benchmark (TDD 1.9, A10, P1-T15).

import { performance } from 'node:perf_hooks';

import { extractContours } from '../src/core/map/contours';
import { Rng } from '../src/core/rng';
import { createWorldDraft } from '../src/core/worldgen/draft';
import { STAGES, generateWorld, worldSeedString } from '../src/core/worldgen/index';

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

export interface ContourBench {
  seed: string;
  ms: number;
  levels: number;
  lines: number;
  vertices: number;
}

export function benchContours(seeds: string[]): ContourBench[] {
  const out: ContourBench[] = [];
  for (const seed of seeds) {
    const world = generateWorld(seed);
    const t0 = performance.now();
    const set = extractContours(world.hf);
    const elapsedMs = performance.now() - t0;
    let lines = 0;
    let vertices = 0;
    for (const level of set.levels) {
      lines += level.lines.length;
      for (const line of level.lines) {
        vertices += line.pts.length / 2;
      }
    }
    out.push({ seed, ms: elapsedMs, levels: set.levels.length, lines, vertices });
  }
  return out;
}
