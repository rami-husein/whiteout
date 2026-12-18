import { describe, expect, it } from 'vitest';
import { Surface, type World } from '../../src/contracts/world';
import { CELL_M, GRID_N, STREAM_MASK_N } from '../../src/core/constants';
import { heightAtCell } from '../../src/core/hf';
import { generateWorld } from '../../src/core/worldgen/index';

let cachedAlpha: World | null = null;

function alpha(): World {
  if (cachedAlpha === null) {
    cachedAlpha = generateWorld('alpha');
  }
  return cachedAlpha;
}

describe('surface refinement (TDD P2.1 step 8)', () => {
  it('Ford cells match the stream mask and exist on land', () => {
    // Worldgen timing is noisy under full-suite CPU contention; allow headroom.
    const world = alpha();
    const n = GRID_N;
    let fordCount = 0;
    let maskLandCount = 0;
    for (let j = 0; j < n; j++) {
      const b = Math.min(2 * j, STREAM_MASK_N - 1);
      for (let i = 0; i < n; i++) {
        const cell = j * n + i;
        const a = Math.min(2 * i, STREAM_MASK_N - 1);
        const maskSet = world.streamMask[b * STREAM_MASK_N + a] === 1;
        const land = heightAtCell(world.hf, i, j) > 0;
        if (maskSet && land) {
          maskLandCount++;
        }
        if (world.surface[cell] === Surface.Ford) {
          fordCount++;
          expect(maskSet, `Ford cell ${cell} has mask at (${a},${b})`).toBe(true);
          expect(land, `Ford cell ${cell} is land`).toBe(true);
        }
      }
    }
    expect(fordCount).toBeGreaterThan(0);
    expect(maskLandCount).toBeGreaterThan(0);
  }, 120000);

  it('Shore cells exist near each tarn', () => {
    const world = alpha();
    const n = GRID_N;
    expect(world.lakes.length).toBeGreaterThanOrEqual(2);
    for (let k = 0; k < world.lakes.length; k++) {
      const outline = world.lakes[k]?.outline;
      expect(outline).toBeDefined();
      if (outline === undefined || outline.pts.length < 2) {
        continue;
      }
      let minE = Infinity;
      let maxE = -Infinity;
      let minN = Infinity;
      let maxN = -Infinity;
      for (let p = 0; p < outline.pts.length; p += 2) {
        const e = outline.pts[p] as number;
        const nn = outline.pts[p + 1] as number;
        if (e < minE) minE = e;
        if (e > maxE) maxE = e;
        if (nn < minN) minN = nn;
        if (nn > maxN) maxN = nn;
      }
      const iLo = Math.max(0, Math.floor(minE / CELL_M) - 2);
      const iHi = Math.min(n - 1, Math.ceil(maxE / CELL_M) + 2);
      const jLo = Math.max(0, Math.floor(minN / CELL_M) - 2);
      const jHi = Math.min(n - 1, Math.ceil(maxN / CELL_M) + 2);
      let shoreCount = 0;
      for (let j = jLo; j <= jHi; j++) {
        for (let i = iLo; i <= iHi; i++) {
          if (world.surface[j * n + i] === Surface.Shore) {
            shoreCount++;
          }
        }
      }
      expect(shoreCount, `Shore cells around tarn ${k}`).toBeGreaterThan(0);
    }
  }, 120000);

  it('no Ford or Shore cell lies in the sea', () => {
    const world = alpha();
    const n = GRID_N;
    let bad = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const code = world.surface[j * n + i];
        if (code === Surface.Ford || code === Surface.Shore) {
          if (!(heightAtCell(world.hf, i, j) > 0)) {
            bad++;
          }
        }
      }
    }
    expect(bad).toBe(0);
  }, 120000);
});
