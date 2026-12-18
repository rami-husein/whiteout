// Shared P2-A1 hydrology acceptance helpers for hydrology-0..4.test.ts.

import { expect } from 'vitest';
import { CELL_M, GRID_N, STREAM_ACC_MIN } from '../../src/core/constants';
import { Rng } from '../../src/core/rng';
import { createWorldDraft, type WorldDraft } from '../../src/core/worldgen/draft';
import { SEA_LEVEL_DATA } from '../../src/core/worldgen/flood';
import { generateWorld, worldSeedString } from '../../src/core/worldgen/index';
import { hydrologyStage } from '../../src/core/worldgen/hydrology';
import { terrainStage } from '../../src/core/worldgen/terrain';
import { validateWorld } from '../../src/core/worldgen/validate';

export const SEEDS_PER_FILE = 10;

const MIN_TOTAL_LENGTH_M = 8000;
const MAX_TOTAL_LENGTH_M = 30000;
const MIN_STREAM_SOURCES = 5;
const MAX_FLOW_STEPS = 3000;

export interface HydrologyRow {
  seed: string;
  lengthKm: number;
  sources: number;
  tarns: number;
  minLakeCells: number;
  terrainMs: number;
  hydrologyMs: number;
  totalMs: number;
}

function polylineLengthM(pts: Float32Array): number {
  let sum = 0;
  for (let k = 0; k + 3 < pts.length; k += 2) {
    const dx = (pts[k + 2] as number) - (pts[k] as number);
    const dy = (pts[k + 3] as number) - (pts[k + 1] as number);
    sum += Math.sqrt(dx * dx + dy * dy);
  }
  return sum;
}

function checkSeed(seedKey: string): { row: HydrologyRow; issues: string[] } {
  const issues: string[] = [];
  const tGen0 = performance.now();
  const world = generateWorld(seedKey);
  const totalMs = performance.now() - tGen0;

  const root = new Rng(worldSeedString(seedKey));
  let draft: WorldDraft = createWorldDraft(seedKey, null);
  const tTerrain0 = performance.now();
  draft = terrainStage(draft, root, {});
  const terrainMs = performance.now() - tTerrain0;
  const tHydro0 = performance.now();
  draft = hydrologyStage(draft, root, {});
  const hydrologyMs = performance.now() - tHydro0;

  const problems = validateWorld(world);
  if (problems.length > 0) {
    issues.push(`validateWorld: ${problems.join('; ')}`);
  }

  if (world.streams.length === 0) {
    issues.push('no stream polylines');
  }
  if (world.streamWidthM.length !== world.streams.length) {
    issues.push(`streamWidthM ${world.streamWidthM.length} !== streams ${world.streams.length}`);
  }
  if (world.lakes.length < 2 || world.lakes.length > 3) {
    issues.push(`lakes ${world.lakes.length} outside [2,3]`);
  }
  if (draft.lakeCellCounts.length !== world.lakes.length) {
    issues.push(`lakeCellCounts ${draft.lakeCellCounts.length} !== lakes ${world.lakes.length}`);
  }
  let minLakeCells = Number.MAX_SAFE_INTEGER;
  for (let k = 0; k < draft.lakeCellCounts.length; k++) {
    const count = draft.lakeCellCounts[k] as number;
    if (count < minLakeCells) {
      minLakeCells = count;
    }
    if (count < 40) {
      issues.push(`tarn ${k} covers ${count} cells (< 40)`);
    }
  }
  if (minLakeCells === Number.MAX_SAFE_INTEGER) {
    minLakeCells = 0;
  }
  for (let k = 0; k < world.lakes.length; k++) {
    const lake = world.lakes[k];
    if (lake === undefined || !lake.outline.closed) {
      issues.push(`tarn ${k} outline not closed`);
    } else if (lake.outline.pts.length < 8 || lake.outline.pts.length % 2 !== 0) {
      issues.push(`tarn ${k} outline has ${lake.outline.pts.length} floats`);
    }
  }

  // Timing: terrain + hydrology must stay well under the 2.5 s budget (TDD A10).
  if (terrainMs + hydrologyMs > 2500) {
    issues.push(`terrain+hydrology ${(terrainMs + hydrologyMs).toFixed(1)} ms > 2500 ms`);
  }

  // Determinism check between generateWorld and the direct stage run.
  const directData = draft.hf.data;
  let hfMismatch = false;
  for (let k = 0; k < world.hf.data.length; k++) {
    if (world.hf.data[k] !== directData[k]) {
      hfMismatch = true;
      break;
    }
  }
  if (hfMismatch) {
    issues.push('direct hydrology heightfield differs from generateWorld heightfield');
  }

  // Total stream length in kilometres.
  let totalLengthM = 0;
  for (const poly of world.streams) {
    totalLengthM += polylineLengthM(poly.pts);
  }
  const lengthKm = totalLengthM / 1000;
  if (!(totalLengthM >= MIN_TOTAL_LENGTH_M && totalLengthM <= MAX_TOTAL_LENGTH_M)) {
    issues.push(`total stream length ${lengthKm.toFixed(2)} km outside [8, 30] km`);
  }

  const acc = draft.flowAcc;
  const receiver = draft.flowReceiver;
  const lakeMask = draft.lakeMask;
  if (acc === null || receiver === null || lakeMask === null) {
    issues.push('hydrology draft left flow intermediates null');
    return {
      row: { seed: seedKey, lengthKm, sources: 0, tarns: world.lakes.length, minLakeCells, terrainMs, hydrologyMs, totalMs },
      issues,
    };
  }

  const n = GRID_N;
  const total = n * n;
  const isStream = new Uint8Array(total);
  let streamCells = 0;
  let maskCells = 0;
  for (let k = 0; k < world.streamMask.length; k++) {
    if (world.streamMask[k] === 1) {
      maskCells++;
    }
  }
  for (let cell = 0; cell < total; cell++) {
    if (
      (world.hf.data[cell] as number) > SEA_LEVEL_DATA &&
      lakeMask[cell] !== 1 &&
      (acc[cell] as number) >= STREAM_ACC_MIN
    ) {
      isStream[cell] = 1;
      streamCells++;
    }
  }
  if (streamCells === 0) {
    issues.push('no stream cells from accumulation');
  }
  if (maskCells === 0) {
    issues.push('streamMask is empty');
  }

  const inflow = new Uint32Array(total);
  for (let cell = 0; cell < total; cell++) {
    if (isStream[cell] !== 1) {
      continue;
    }
    const r = receiver[cell] as number;
    if (r >= 0 && isStream[r] === 1) {
      inflow[r] = (inflow[r] as number) + 1;
    }
  }
  let sources = 0;
  for (let cell = 0; cell < total; cell++) {
    if (isStream[cell] === 1 && inflow[cell] === 0) {
      sources++;
    }
  }
  if (sources < MIN_STREAM_SOURCES) {
    issues.push(`stream sources ${sources} < ${MIN_STREAM_SOURCES}`);
  }

  // Every stream cell's D8 chain reaches a sink within 3000 steps, no cycle.
  let chainFailures = 0;
  for (let cell = 0; cell < total; cell++) {
    if (isStream[cell] !== 1) {
      continue;
    }
    let cur = cell;
    let steps = 0;
    while ((receiver[cur] as number) >= 0 && steps <= MAX_FLOW_STEPS) {
      cur = receiver[cur] as number;
      steps++;
    }
    if (steps > MAX_FLOW_STEPS) {
      if (chainFailures < 3) {
        issues.push(`receiver cycle or >${MAX_FLOW_STEPS} steps from cell ${cell}`);
      }
      chainFailures++;
      continue;
    }
    const si = cur % n;
    const sj = (cur - si) / n;
    const sinkIsSea = (world.hf.data[cur] as number) <= SEA_LEVEL_DATA;
    const sinkIsEdge = si === 0 || si === n - 1 || sj === 0 || sj === n - 1;
    if (!sinkIsSea && !sinkIsEdge) {
      if (chainFailures < 3) {
        issues.push(`stream cell ${cell} drains to non-sink cell ${cur}`);
      }
      chainFailures++;
    }
  }

  // Each polyline's downstream end follows D8 receivers to a sink.
  for (let p = 0; p < world.streams.length; p++) {
    const pts = world.streams[p]?.pts;
    if (pts === undefined || pts.length < 2) {
      issues.push(`stream polyline ${p} has fewer than 2 points`);
      continue;
    }
    const eM = pts[pts.length - 2] as number;
    const nM = pts[pts.length - 1] as number;
    const i = Math.round(eM / CELL_M);
    const j = Math.round(nM / CELL_M);
    if (i < 0 || i >= n || j < 0 || j >= n) {
      issues.push(`stream polyline ${p} ends outside world`);
      continue;
    }
    const endCell = j * n + i;
    if (isStream[endCell] !== 1) {
      issues.push(`stream polyline ${p} endpoint cell ${endCell} is not a stream cell`);
    }
    let cur = endCell;
    let steps = 0;
    while ((receiver[cur] as number) >= 0 && steps <= MAX_FLOW_STEPS) {
      cur = receiver[cur] as number;
      steps++;
    }
    if (steps > MAX_FLOW_STEPS) {
      issues.push(`stream polyline ${p} end does not reach a sink within ${MAX_FLOW_STEPS} steps`);
      continue;
    }
    const si = cur % n;
    const sj = (cur - si) / n;
    const sinkIsSea = (world.hf.data[cur] as number) <= SEA_LEVEL_DATA;
    const sinkIsEdge = si === 0 || si === n - 1 || sj === 0 || sj === n - 1;
    if (!sinkIsSea && !sinkIsEdge) {
      issues.push(`stream polyline ${p} end drains to non-sink cell ${cur}`);
    }
  }

  const row: HydrologyRow = {
    seed: seedKey,
    lengthKm,
    sources,
    tarns: world.lakes.length,
    minLakeCells,
    terrainMs,
    hydrologyMs,
    totalMs,
  };
  return { row, issues };
}

export function runHydrologyFile(fileIndex: number): void {
  const rows: HydrologyRow[] = [];
  const failures: string[] = [];
  const start = fileIndex * SEEDS_PER_FILE;
  for (let k = start; k < start + SEEDS_PER_FILE; k++) {
    const seedKey = 'stat-' + k;
    const { row, issues } = checkSeed(seedKey);
    rows.push(row);
    console.log(
      `${row.seed.padEnd(7)} len=${row.lengthKm.toFixed(2)}km sources=${String(row.sources).padStart(2)} tarns=${row.tarns} minLake=${String(row.minLakeCells).padStart(3)} terrain=${row.terrainMs.toFixed(0)}ms hydro=${row.hydrologyMs.toFixed(0)}ms total=${row.totalMs.toFixed(0)}ms`,
    );
    if (issues.length > 0) {
      failures.push(`${seedKey}: ${issues.join('; ')}`);
    }
  }
  expect(failures, `P2-A1 hydrology failed:\n${failures.join('\n')}`).toEqual([]);
}
