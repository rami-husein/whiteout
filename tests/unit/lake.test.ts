import { describe, expect, it } from 'vitest';

import type { SimEvent, SimInput } from '../../src/contracts/sim';
import type { Polyline, World } from '../../src/contracts/world';
import { CELL_M, SIM_DT_S, WORLD_SIZE_M } from '../../src/core/constants';
import { heightAt } from '../../src/core/hf';
import { buildLakeGrid } from '../../src/core/sim/move';
import { createSim } from '../../src/core/sim/run';
import { synthWorld } from './synthWorld';

const CENTRE_E = 1600;
const CENTRE_N = 1600;
const LAKE_R_M = 60;
const BOWL_DEPTH_M = 4;
const BASE_M = 50;
const SURFACE_M = 49.5;

function input(partial: Partial<SimInput> = {}): SimInput {
  return {
    dtS: SIM_DT_S,
    moveFwd: 0,
    moveStrafe: 0,
    yawDeltaRad: 0,
    pitchDeltaRad: 0,
    sight: false,
    bezelDeltaDeg: 0,
    mapOpen: false,
    walkTarget: null,
    placeFix: null,
    undoFix: false,
    ...partial,
  };
}

function runFor(
  sim: ReturnType<typeof createSim>,
  seconds: number,
  partial: Partial<SimInput> = {},
): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.round(seconds / SIM_DT_S);
  const inp = input(partial);
  for (let i = 0; i < steps; i++) {
    events.push(...sim.step(inp));
  }
  return events;
}

function circleOutline(radiusM: number, segments = 64): Polyline {
  const pts = new Float32Array(segments * 2);
  for (let k = 0; k < segments; k++) {
    const angle = (2 * Math.PI * k) / segments;
    pts[k * 2] = CENTRE_E + Math.sin(angle) * radiusM;
    pts[k * 2 + 1] = CENTRE_N + Math.cos(angle) * radiusM;
  }
  return { pts, closed: true };
}

function lakeWorld(): World {
  const world = synthWorld(
    (e, n) => {
      const d = Math.hypot(e - CENTRE_E, n - CENTRE_N);
      if (d >= LAKE_R_M) {
        return BASE_M;
      }
      const t = d / LAKE_R_M;
      return BASE_M - BOWL_DEPTH_M * (1 - t * t);
    },
    { start: { e: CENTRE_E, n: CENTRE_N - 100 } },
  );
  world.lakes = [{ surfaceM: SURFACE_M, outline: circleOutline(LAKE_R_M) }];
  return world;
}

function lakeCell(world: World, e: number, n: number): number {
  const grid = buildLakeGrid(world);
  const i = Math.floor(e / grid.cellM);
  const j = Math.floor(n / grid.cellM);
  return grid.lakeIds[j * grid.n + i];
}

describe('P2-T03 lake water-depth blocking (P2.1 step 9)', () => {
  it('rasterizes lake outlines at 4 m cell centres with lake ids', () => {
    const world = lakeWorld();
    const grid = buildLakeGrid(world);
    expect(grid.cellM).toBe(CELL_M);
    expect(grid.n).toBe(WORLD_SIZE_M / CELL_M);
    expect(lakeCell(world, CENTRE_E, CENTRE_N)).toBe(1);
    // 54 m from centre: inside the outline and its cell centre is too.
    expect(lakeCell(world, CENTRE_E, CENTRE_N - 54)).toBe(1);
    expect(lakeCell(world, CENTRE_E, CENTRE_N - 100)).toBe(0);
  });

  it('blocks walking into the deep middle with reason sea', () => {
    const world = lakeWorld();
    const sim = createSim(world, {
      startPos: { e: CENTRE_E, n: CENTRE_N - 100 },
      startYawDeg: 0,
    });
    const events = runFor(sim, 60, { moveFwd: 1 });
    const blocked = events.filter(
      (ev): ev is Extract<SimEvent, { type: 'blocked' }> => ev.type === 'blocked',
    );
    const pos = sim.view().pos;
    const distToCentre = Math.hypot(pos.e - CENTRE_E, pos.n - CENTRE_N);
    const depthAtPos = SURFACE_M - heightAt(world.hf, pos.e, pos.n);
    console.log(
      `lake deep middle: stopped at dist=${distToCentre.toFixed(3)} m depth=${depthAtPos.toFixed(3)} m ` +
        `blocked=${JSON.stringify(blocked.slice(0, 2))}`,
    );
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked.every((ev) => ev.reason === 'sea')).toBe(true);
    expect(pos.n).toBeGreaterThan(CENTRE_N - 98);
    expect(distToCentre).toBeGreaterThan(51);
    expect(distToCentre).toBeLessThan(56);
    expect(depthAtPos).toBeLessThanOrEqual(0.5 + 1e-6);
  });

  it('lets the player walk along the shallow rim (< 0.5 m deep)', () => {
    const world = lakeWorld();
    const start = { e: CENTRE_E, n: CENTRE_N - 55 };
    const depthAtStart = SURFACE_M - heightAt(world.hf, start.e, start.n);
    expect(lakeCell(world, start.e, start.n)).toBe(1);
    expect(depthAtStart).toBeGreaterThan(0);
    expect(depthAtStart).toBeLessThan(0.5);
    const sim = createSim(world, { startPos: start, startYawDeg: 90 });
    const events = runFor(sim, 0.5, { moveFwd: 1 });
    const pos = sim.view().pos;
    console.log(
      `lake shallow rim: depthStart=${depthAtStart.toFixed(3)} m movedE=${(pos.e - start.e).toFixed(3)} m`,
    );
    expect(pos.e - start.e).toBeGreaterThan(0.3);
    expect(events.some((ev) => ev.type === 'blocked')).toBe(false);
  });
});
