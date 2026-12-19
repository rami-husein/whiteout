import { describe, expect, it } from 'vitest';

import type { SimEvent, SimInput } from '../../src/contracts/sim';
import { BASE_DOUBLE_PACE_M, SIM_DT_S } from '../../src/core/constants';
import { createSim } from '../../src/core/sim/run';
import { synthWorld, syntheticWorldForKey } from './synthWorld';

type ChimeEvent = Extract<SimEvent, { type: 'chime' }>;
type StepEvent = Extract<SimEvent, { type: 'step' }>;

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

interface WalkResult {
  steps: StepEvent[];
  chimes: { event: ChimeEvent; pathM: number }[];
  pathM: number;
  fatigue: number;
}

function walkUntil(
  sim: ReturnType<typeof createSim>,
  isDone: (r: { pathM: number; chimes: number }) => boolean,
  maxS = 1500,
): WalkResult {
  const steps: StepEvent[] = [];
  const chimes: { event: ChimeEvent; pathM: number }[] = [];
  const inp = input({ moveFwd: 1 });
  const maxSubSteps = Math.round(maxS / SIM_DT_S);
  for (let i = 0; i < maxSubSteps; i++) {
    const events = sim.step(inp);
    for (const ev of events) {
      if (ev.type === 'step') steps.push(ev);
      if (ev.type === 'chime') chimes.push({ event: ev, pathM: sim.view().pathM });
    }
    const v = sim.view();
    if (isDone({ pathM: v.pathM, chimes: chimes.length })) break;
  }
  const v = sim.view();
  return { steps, chimes, pathM: v.pathM, fatigue: v.fatigue };
}

const flatWorld = (): ReturnType<typeof synthWorld> => synthWorld(() => 50);

function slope30World(): ReturnType<typeof synthWorld> {
  const w = syntheticWorldForKey('synthetic:slope30');
  if (w === null) throw new Error('synthetic:slope30 missing');
  return w;
}

describe('P3-A3 counting and chime', () => {
  it('100 m on flat grass at F≈0 yields 65 ±1 L events and first chime within 1.5 m of 100 m', () => {
    const sim = createSim(flatWorld(), { startPos: { e: 1600, n: 1600 }, startYawDeg: 90 });
    const r = walkUntil(sim, ({ pathM }) => pathM >= 100);
    const lEvents = r.steps.filter((s) => s.foot === 'L').length;
    console.log(
      `P3-A3 flat 100 m: pathM=${r.pathM.toFixed(3)} L=${lEvents} steps=${r.steps.length} fatigue=${r.fatigue.toFixed(5)}`,
    );
    expect(Math.abs(lEvents - 65)).toBeLessThanOrEqual(1);
    expect(r.chimes.length).toBeGreaterThanOrEqual(1);
    console.log(`P3-A3 flat first chime at pathM=${r.chimes[0].pathM.toFixed(3)}`);
    expect(r.chimes[0].event).toEqual({ type: 'chime', index: 1, triple: false });
    expect(Math.abs(r.chimes[0].pathM - 100)).toBeLessThanOrEqual(1.5);
    const v = sim.view();
    expect(v.doublePaces).toBe(lEvents);
    expect(v.nominalM).toBeCloseTo(v.doublePaces * BASE_DOUBLE_PACE_M, 9);
    expect(v.pathM).toBeCloseTo(r.pathM, 9);
  });

  it('uniform 0.3 uphill first chime fires at 73.5 ±1.5 m of real distance', () => {
    const sim = createSim(slope30World(), { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    const r = walkUntil(sim, ({ chimes }) => chimes >= 1);
    const firstDist = r.chimes[0]?.pathM ?? NaN;
    const noFatigue = 65 * (BASE_DOUBLE_PACE_M / (1 + 1.2 * 0.3));
    console.log(
      `P3-A3 slope 0.3: first chime pathM=${firstDist.toFixed(3)} fatigue=${r.fatigue.toFixed(5)} ` +
        `no-fatigue=${noFatigue.toFixed(3)} delta=${(firstDist - noFatigue).toFixed(3)}`,
    );
    expect(r.chimes[0].event.index).toBe(1);
    expect(Math.abs(firstDist - 73.5)).toBeLessThanOrEqual(1.5);
  });
});

describe('P3-A4 chime modes', () => {
  it("true mode fires at 100.0 ±1 m on the 0.3 uphill slope", () => {
    const sim = createSim(slope30World(), {
      startPos: { e: 1600, n: 1600 },
      startYawDeg: 0,
      chimeMode: 'true',
    });
    const r = walkUntil(sim, ({ chimes }) => chimes >= 2, 600);
    console.log(
      `P3-A4 true slope: chimes=${r.chimes.map((c) => `${c.event.index}@${c.pathM.toFixed(3)}`).join(', ')}`,
    );
    expect(r.chimes.length).toBeGreaterThanOrEqual(2);
    expect(r.chimes[0].event.index).toBe(1);
    expect(r.chimes[1].event.index).toBe(2);
    expect(Math.abs(r.chimes[0].pathM - 100)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.chimes[1].pathM - 200)).toBeLessThanOrEqual(1);
    // Nominal double paces are still counted in true mode.
    expect(sim.view().doublePaces).toBeGreaterThan(0);
    expect(sim.view().nominalM).toBeCloseTo(sim.view().doublePaces * BASE_DOUBLE_PACE_M, 9);
  });

  it('off mode never emits chime', () => {
    const sim = createSim(flatWorld(), {
      startPos: { e: 1600, n: 1600 },
      startYawDeg: 90,
      chimeMode: 'off',
    });
    const r = walkUntil(sim, ({ pathM }) => pathM >= 300, 600);
    console.log(
      `P3-A4 off: pathM=${r.pathM.toFixed(2)} chimes=${r.chimes.length} doublePaces=${sim.view().doublePaces}`,
    );
    expect(r.chimes.length).toBe(0);
    expect(sim.view().doublePaces).toBeGreaterThan(100);
  });

  it('tenth nominal chime has triple true, others false, and bundleKm false disables it', () => {
    function walkTenChimes(bundleKm: boolean): ChimeEvent[] {
      // Start south of the hut/door so the 1.1 km eastward walk does not enter
      // the 15 m arrival radius (P3-T12).
      const sim = createSim(flatWorld(), {
        startPos: { e: 1600, n: 1000 },
        startYawDeg: 90,
        chimeMode: 'nominal',
        bundleKm,
      });
      const r = walkUntil(sim, ({ chimes }) => chimes >= 11, 1200);
      return r.chimes.map((c) => c.event);
    }

    const bundled = walkTenChimes(true);
    console.log(
      `P3-A4 nominal bundled: ${bundled
        .map((c) => `${c.index}${c.triple ? '*' : ''}`)
        .join(', ')}`,
    );
    expect(bundled.length).toBeGreaterThanOrEqual(11);
    for (let k = 0; k < 11; k++) {
      expect(bundled[k].index).toBe(k + 1);
      expect(bundled[k].triple).toBe(k + 1 === 10);
    }

    const plain = walkTenChimes(false);
    console.log(
      `P3-A4 nominal bundleKm=false: ${plain
        .map((c) => `${c.index}${c.triple ? '*' : ''}`)
        .join(', ')}`,
    );
    expect(plain.length).toBeGreaterThanOrEqual(11);
    for (const ev of plain) {
      expect(ev.triple).toBe(false);
    }
  });
});
