import { describe, expect, it } from 'vitest';

import { benchWorldgen } from '../../tools/bench';

const SEEDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];

function pad(value: string, width: number): string {
  return value.padEnd(width);
}

describe('A10 worldgen benchmark', () => {
  it('each seed generates in <= 2.5 s (warn above 1.5 s)', () => {
    const results = benchWorldgen(SEEDS);
    const stageNames = results.length > 0 ? Object.keys(results[0].stages) : [];
    const header = ['seed', ...stageNames, 'totalMs'];
    const rows = results.map((r) => [
      r.seed,
      ...stageNames.map((name) => (r.stages[name] ?? 0).toFixed(1)),
      r.totalMs.toFixed(1),
    ]);
    const widths = header.map((h, i) =>
      Math.max(h.length, ...rows.map((row) => (row[i] ?? '').length)),
    );
    console.log(
      [header, ...rows]
        .map((row) => row.map((cell, i) => pad(cell, widths[i] ?? 0)).join('  '))
        .join('\n'),
    );

    for (const result of results) {
      if (result.totalMs > 1500) {
        console.warn(
          `A10 worldgen warning: ${result.seed} took ${result.totalMs.toFixed(1)} ms (> 1500 ms)`,
        );
      }
      expect(result.totalMs, `${result.seed} totalMs`).toBeLessThanOrEqual(2500);
    }
  }, 30_000);
});
