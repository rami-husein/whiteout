import { describe, expect, it } from 'vitest';

import { benchContours, benchWorldgen } from '../../tools/bench';

const SEEDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];
const STRICT = process.env.BENCH === '1';
const WORLDGEN_STRICT_MS = 2500;
const WORLDGEN_LOOSE_MS = 10_000;
const CONTOUR_STRICT_MS = 400;
const CONTOUR_LOOSE_MS = 10_000;

function pad(value: string, width: number): string {
  return value.padEnd(width);
}

describe('A10 worldgen benchmark', () => {
  it('each seed generates in <= 2.5 s (strict with BENCH=1, loose 10 s otherwise)', () => {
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

    const budgetMs = STRICT ? WORLDGEN_STRICT_MS : WORLDGEN_LOOSE_MS;
    for (const result of results) {
      if (result.totalMs > 1500) {
        console.warn(
          `A10 worldgen warning: ${result.seed} took ${result.totalMs.toFixed(1)} ms (> 1500 ms)`,
        );
      }
      if (!STRICT && result.totalMs > WORLDGEN_STRICT_MS) {
        console.warn(
          `A10 strict comparison (BENCH=1): ${result.seed} took ${result.totalMs.toFixed(1)} ms (> ${WORLDGEN_STRICT_MS} ms); non-strict suite allows ${WORLDGEN_LOOSE_MS} ms under parallel CPU contention`,
        );
      }
      expect(result.totalMs, `${result.seed} totalMs`).toBeLessThanOrEqual(budgetMs);
    }
  }, 60_000);
});

describe('P2-A3 contour extraction benchmark', () => {
  it('each seed extracts in <= 400 ms (strict with BENCH=1, loose 10 s otherwise)', () => {
    const results = benchContours(['alpha', 'bravo', 'charlie']);
    const header = ['seed', 'ms', 'levels', 'lines', 'vertices'];
    const rows = results.map((r) => [
      r.seed,
      r.ms.toFixed(1),
      String(r.levels),
      String(r.lines),
      String(r.vertices),
    ]);
    const widths = header.map((h, i) =>
      Math.max(h.length, ...rows.map((row) => (row[i] ?? '').length)),
    );
    console.log(
      [header, ...rows]
        .map((row) => row.map((cell, i) => pad(cell, widths[i] ?? 0)).join('  '))
        .join('\n'),
    );

    const budgetMs = STRICT ? CONTOUR_STRICT_MS : CONTOUR_LOOSE_MS;
    for (const result of results) {
      if (!STRICT && result.ms > CONTOUR_STRICT_MS) {
        console.warn(
          `P2-A3 strict comparison (BENCH=1): ${result.seed} took ${result.ms.toFixed(1)} ms (> ${CONTOUR_STRICT_MS} ms); non-strict suite allows ${CONTOUR_LOOSE_MS} ms under parallel CPU contention`,
        );
      }
      expect(result.ms, `${result.seed} contour extraction ms`).toBeLessThanOrEqual(budgetMs);
    }
  }, 60_000);
});
