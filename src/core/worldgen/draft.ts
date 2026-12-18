// Mutable draft passed through the worldgen stages (TDD P1.1, 1.6).
// Only determinism-safe operations are used under src/core/worldgen (TDD 1.5).

import type { Feature, Heightfield, Polyline, Vec2, Weather } from '../../contracts/world';
import { GRID_N, STREAM_MASK_N } from '../constants';
import { createHeightfield } from '../hf';

export interface WorldDraft {
  seedKey: string;
  dayNo: number | null;
  hf: Heightfield;
  surface: Uint8Array;
  streamMask: Uint8Array;
  streams: Polyline[];
  streamWidthM: number[];
  lakes: { surfaceM: number; outline: Polyline }[];
  // Draft-only hydrology intermediates for later worldgen stages and tests.
  streamAcc: number[];
  flowAcc: Uint32Array | null;
  flowReceiver: Int32Array | null;
  lakeMask: Uint8Array | null;
  lakeCellCounts: number[];
  lakeCells: number[][];
  features: Feature[];
  start: Feature | null;
  hut: Feature | null;
  huts: Feature[];
  door: Vec2 | null;
  startYawDeg: number;
  weather: Weather | null;
  declinationDeg: number;
}

export interface WorldOptions {
  dayNo?: number | null;
  runDistMinM?: number;
  runDistMaxM?: number;
}

export function createWorldDraft(seedKey: string, dayNo: number | null): WorldDraft {
  return {
    seedKey,
    dayNo,
    hf: createHeightfield(),
    surface: new Uint8Array(GRID_N * GRID_N),
    streamMask: new Uint8Array(STREAM_MASK_N * STREAM_MASK_N),
    streams: [],
    streamWidthM: [],
    lakes: [],
    streamAcc: [],
    flowAcc: null,
    flowReceiver: null,
    lakeMask: null,
    lakeCellCounts: [],
    lakeCells: [],
    features: [],
    start: null,
    hut: null,
    huts: [],
    door: null,
    startYawDeg: 0,
    weather: null,
    declinationDeg: 0,
  };
}
