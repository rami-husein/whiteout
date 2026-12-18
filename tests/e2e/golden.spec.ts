import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

interface WorldHashes {
  heightfield: string;
  streamMask: string;
  features: string;
  names: string;
  world: string;
}

interface GoldenFile {
  worldgenVersion: number;
  seeds: Record<string, WorldHashes>;
}

interface WhiteoutDebug {
  worldHashes: (seed: string) => Promise<WorldHashes>;
  lastWorldSource?: 'worker' | 'main';
}

const SEEDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'] as const;
const golden = JSON.parse(
  readFileSync(new URL('../golden/worlds.json', import.meta.url), 'utf8'),
) as GoldenFile;

test.describe.configure({ timeout: 60_000 });

for (const seed of SEEDS) {
  test(`golden hashes for ${seed} match in browser`, async ({ page }) => {
    await page.goto('/?debug=1');
    const hashes = await page.evaluate(
      async (s) => (window as unknown as { __whiteout?: WhiteoutDebug }).__whiteout?.worldHashes(s),
      seed,
    );
    expect(hashes).toEqual(golden.seeds[seed]);
    const source = await page.evaluate(
      () => (window as unknown as { __whiteout?: WhiteoutDebug }).__whiteout?.lastWorldSource,
    );
    expect(source, 'worldgen must run in the worker').toBe('worker');
  });
}
