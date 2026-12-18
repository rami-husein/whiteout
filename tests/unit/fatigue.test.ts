import { describe, expect, it } from 'vitest';

import type { SimInput } from '../../src/contracts/sim';
import { SIM_DT_S } from '../../src/core/constants';
import { effortForFatigue, fatigueFromEffort } from '../../src/core/sim/fatigue';
import { createSim } from '../../src/core/sim/run';
import { fatigueStrideFactor } from '../../src/core/sim/stride';
import { synthWorld } from './synthWorld';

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

describe('P3-A2 fatigue', () => {
  it('E = 4000 effort metres gives F = 0.632 and stride factor 0.886', () => {
    const f = fatigueFromEffort(4000);
    const factor = fatigueStrideFactor(f);
    console.log(`P3-A2 E=4000: F=${f.toFixed(6)} strideFactor=${factor.toFixed(6)}`);
    expect(Math.abs(f - 0.632)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(factor - 0.886)).toBeLessThanOrEqual(0.001);
  });

  it('effortForFatigue inverts fatigueFromEffort and clamps f below 1', () => {
    for (const f of [0, 0.1, 0.5, 0.9]) {
      expect(fatigueFromEffort(effortForFatigue(f))).toBeCloseTo(f, 9);
    }
    expect(Number.isFinite(effortForFatigue(1))).toBe(true);
    expect(Number.isFinite(effortForFatigue(2))).toBe(true);
    expect(fatigueFromEffort(effortForFatigue(1))).toBeLessThan(1);
  });

  it('F never decreases over a 1 h simulated walk and standing adds no effort', () => {
    const start = { e: 1600, n: 0 };
    // Gentle uniform uphill (gradient 0.25) so effort includes ascent.
    const world = synthWorld((_e, n) => 50 + 0.25 * n, { start });
    const sim = createSim(world, { startPos: start, startYawDeg: 0 });
    const inp = input({ moveFwd: 1 });
    let prevF = sim.view().fatigue;
    let steps = 0;
    let increases = 0;
    const totalSteps = 60 * 60 * 60;
    for (let i = 0; i < totalSteps; i++) {
      const events = sim.step(inp);
      steps += events.filter((ev) => ev.type === 'step').length;
      const f = sim.view().fatigue;
      expect(f).toBeGreaterThanOrEqual(prevF);
      if (f > prevF) increases++;
      prevF = f;
    }
    const endF = sim.view().fatigue;
    const pathM = sim.view().pathM;
    console.log(
      `P3-A2 1h walk: pathM=${pathM.toFixed(2)} steps=${steps} F=${endF.toFixed(6)} increases=${increases}`,
    );
    expect(steps).toBeGreaterThan(1000);
    expect(endF).toBeGreaterThan(0.5);
    expect(increases).toBeGreaterThan(0);

    // Standing still for 10 minutes adds neither steps nor fatigue.
    const stillSim = createSim(world, { startPos: start, startYawDeg: 0 });
    const stillBefore = stillSim.view();
    let stillEvents = 0;
    for (let i = 0; i < 10 * 60 * 60; i++) {
      stillEvents += stillSim.step(input()).length;
    }
    const stillAfter = stillSim.view();
    console.log(
      `P3-A2 standing: events=${stillEvents} F=${stillAfter.fatigue.toFixed(9)} pathM=${stillAfter.pathM.toFixed(6)}`,
    );
    expect(stillEvents).toBe(0);
    expect(stillAfter.fatigue).toBe(stillBefore.fatigue);
    expect(stillAfter.pathM).toBe(0);
  }, 60_000);

  it('debug setFatigue sets fatigue via effort metres', () => {
    const world = synthWorld(() => 50);
    const sim = createSim(world, { startPos: { e: 1600, n: 1600 }, startYawDeg: 90 });
    sim.setFatigue(0.5);
    expect(sim.view().fatigue).toBeCloseTo(0.5, 9);
    sim.setFatigue(2);
    expect(sim.view().fatigue).toBeLessThan(1);
    expect(sim.view().fatigue).toBeGreaterThan(0.99);
  });
});
