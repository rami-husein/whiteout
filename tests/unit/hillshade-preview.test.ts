import { fileURLToPath } from 'node:url';
import { describe, it } from 'vitest';
import { SUMMIT_PROMINENCE_M } from '../../src/core/constants';
import { Rng } from '../../src/core/rng';
import { generateTerrain } from '../../src/core/worldgen/terrain';
import { writeHillshadePng } from '../../tools/hillshade-preview';

describe.skipIf(process.env.PREVIEW !== '1')('hillshade preview (set PREVIEW=1)', () => {
  it('renders stat-0, stat-1, stat-2 and alpha previews', () => {
    const outDir = fileURLToPath(new URL('../../docs/playtests/p1/', import.meta.url));
    for (const seedKey of ['stat-0', 'stat-1', 'stat-2', 'alpha']) {
      const hf = generateTerrain(new Rng('whiteout|v1|' + seedKey));
      writeHillshadePng(hf, `${outDir}terrain-${seedKey}.png`, SUMMIT_PROMINENCE_M);
    }
  }, 120000);
});
