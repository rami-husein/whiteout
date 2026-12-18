// Worldgen assembly (TDD P1.1, 1.5). Determinism-safe operations only.

import type { World } from '../../contracts/world';
import { WORLDGEN_VERSION } from '../constants';
import { Rng } from '../rng';
import { createWorldDraft, type WorldDraft, type WorldOptions } from './draft';
import { featuresStage } from './features';
import { flattenStage } from './flatten';
import { worldHashes } from './hash';
import { hydrologyStage } from './hydrology';
import { namesStage } from './names';
import { sitesStage } from './sites';
import { surfacesStage } from './surfaces';
import { terrainStage } from './terrain';

export type WorldgenStage = (d: WorldDraft, rng: Rng, opts: WorldOptions) => WorldDraft;

export const STAGES: ReadonlyArray<readonly [string, WorldgenStage]> = [
  ['terrain', terrainStage],
  ['hydrology', hydrologyStage],
  ['surfaces', surfacesStage],
  ['sites', sitesStage],
  ['flatten', flattenStage],
  ['features', featuresStage],
  ['names', namesStage],
];

export function worldSeedString(seedKey: string): string {
  return `whiteout|v${WORLDGEN_VERSION}|${seedKey}`;
}

export function generateWorld(seedKey: string, opts: WorldOptions = {}): World {
  const root = new Rng(worldSeedString(seedKey));
  let d = createWorldDraft(seedKey, opts.dayNo ?? null);
  for (let k = 0; k < STAGES.length; k++) {
    const stage = STAGES[k];
    d = stage[1](d, root, opts);
  }

  const start = d.start;
  const hut = d.hut;
  const door = d.door;
  const weather = d.weather;
  if (start === null || hut === null || door === null || weather === null) {
    throw new Error('generateWorld: draft is missing start, hut, door or weather');
  }

  const world: World = {
    spec: { seedKey, worldgenVersion: WORLDGEN_VERSION, dayNo: opts.dayNo ?? null },
    hf: d.hf,
    surface: d.surface,
    streamMask: d.streamMask,
    streams: d.streams,
    streamWidthM: d.streamWidthM,
    lakes: d.lakes,
    features: d.features,
    start,
    hut,
    huts: d.huts,
    door,
    startYawDeg: d.startYawDeg,
    weather,
    declinationDeg: d.declinationDeg,
    hash: '',
  };
  world.hash = worldHashes(world).world;
  return world;
}
