import { describe, expect, it } from 'vitest';
import { Surface } from '../../src/contracts/world';
import { GRID_N, HF_UNIT_M, HF_OFFSET_M, WORLD_SIZE_M } from '../../src/core/constants';
import { idx, quantizeHeightM } from '../../src/core/hf';
import { Rng } from '../../src/core/rng';
import { createWorldDraft } from '../../src/core/worldgen/draft';
import { generateWorld, STAGES, worldSeedString } from '../../src/core/worldgen/index';
import { surfacesStage } from '../../src/core/worldgen/surfaces';
import { validateWorld } from '../../src/core/worldgen/validate';

const SEEDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];
const SURFACE_NAMES = ['Grass', 'Scree', 'Rock', 'Bog', 'Snow', 'Ford', 'Shore'];

describe('world assembly (P1-T05)', () => {
  it('worldSeedString formats the seed key (TDD line 949)', () => {
    expect(worldSeedString('alpha')).toBe('whiteout|v1|alpha');
  });

  it('validates and is deterministic for five seeds', () => {
    const firstHfs = new Map<string, Uint16Array>();
    for (const seed of SEEDS) {
      const a = generateWorld(seed);
      const b = generateWorld(seed);
      expect(validateWorld(a), `validateWorld(${seed})`).toEqual([]);
      expect(validateWorld(b), `validateWorld(${seed})`).toEqual([]);
      expect(a.hf.data).toEqual(b.hf.data);
      expect(a.surface).toEqual(b.surface);
      expect(a.features).toEqual(b.features);
      expect(a.weather).toEqual(b.weather);
      firstHfs.set(seed, a.hf.data);
    }
    for (let i = 0; i < SEEDS.length; i++) {
      for (let j = i + 1; j < SEEDS.length; j++) {
        expect(firstHfs.get(SEEDS[i]), `${SEEDS[i]} vs ${SEEDS[j]}`).not.toEqual(firstHfs.get(SEEDS[j]));
      }
    }
  }, 120000);

  it('classifies a synthetic heightfield into surfaces', () => {
    const d = createWorldDraft('surfaces-test', null);
    const hf = d.hf;
    for (let j = 0; j < GRID_N; j++) {
      for (let i = 0; i < GRID_N; i++) {
        let hM: number;
        if (i < 200) {
          hM = 50; // flat low -> Bog
        } else if (i < 250) {
          hM = 100 + (i - 200) * 2.8; // g = 0.7 -> Rock
        } else if (i < 300) {
          hM = 200; // flat mid -> Grass
        } else if (i < 350) {
          hM = 100 + (i - 300) * 2.0; // g = 0.5 -> Scree
        } else if (i < 400) {
          hM = 300; // flat higher -> Grass
        } else if (i < 450) {
          hM = 450; // high flat -> Snow or Grass by snow noise
        } else {
          hM = 200; // flat mid -> Grass
        }
        hf.data[idx(i, j)] = quantizeHeightM(hM);
      }
    }

    d.startYawDeg = 0; // not read by surfaces
    const root = new Rng(worldSeedString('surfaces-test'));
    surfacesStage(d, root, {});
    const at = (i: number, j: number): number => d.surface[j * GRID_N + i];

    const j = 400;
    expect(at(100, j)).toBe(Surface.Bog);
    expect(at(225, j)).toBe(Surface.Rock);
    expect(at(275, j)).toBe(Surface.Grass);
    expect(at(325, j)).toBe(Surface.Scree);
    expect(at(375, j)).toBe(Surface.Grass);
    for (let i = 405; i <= 445; i++) {
      expect([Surface.Snow, Surface.Grass]).toContain(at(i, j));
    }
    expect(at(600, j)).toBe(Surface.Grass);
  });

  it('prints per-stage timings and surface shares for alpha', () => {
    const root = new Rng(worldSeedString('alpha'));
    let draft = createWorldDraft('alpha', null);
    const tAll = performance.now();
    for (const [name, fn] of STAGES) {
      const t0 = performance.now();
      draft = fn(draft, root, {});
      const ms = performance.now() - t0;
      console.log(`stage ${name}: ${ms.toFixed(1)} ms`);
    }
    console.log(`stage total (alpha): ${(performance.now() - tAll).toFixed(1)} ms`);

    const counts = new Array<number>(7).fill(0);
    let landCells = 0;
    for (let k = 0; k < draft.surface.length; k++) {
      const hM = draft.hf.data[k] * HF_UNIT_M - HF_OFFSET_M;
      if (hM <= 0) {
        continue;
      }
      landCells++;
      counts[draft.surface[k]]++;
    }
    const parts = SURFACE_NAMES.map(
      (name, code) => `${name} ${((counts[code] / landCells) * 100).toFixed(2)}%`,
    );
    console.log(`surface shares (alpha, land cells=${landCells}, world ${WORLD_SIZE_M} m): ${parts.join(', ')}`);
    expect(landCells).toBeGreaterThan(0);
  }, 120000);
});
