import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'vitest';
import { SUMMIT_PROMINENCE_M } from '../../src/core/constants';
import { generateWorld } from '../../src/core/worldgen/index';
import { writeWorldPreviewPng } from '../../tools/hillshade-preview';

describe.skipIf(process.env.PREVIEW !== '1')('hydrology preview (set PREVIEW=1)', () => {
  it('renders alpha, stat-0 and stat-1 hydro previews', () => {
    const outDir = fileURLToPath(new URL('../../docs/playtests/p2/', import.meta.url));
    mkdirSync(outDir, { recursive: true });
    for (const seedKey of ['alpha', 'stat-0', 'stat-1']) {
      const world = generateWorld(seedKey);
      writeWorldPreviewPng(world, `${outDir}hydro-${seedKey}.png`, SUMMIT_PROMINENCE_M);
    }
  }, 180000);
});
