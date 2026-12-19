import { describe, expect, it } from 'vitest';

import type { SimEvent, SimInput } from '../../src/contracts/sim';
import { ARRIVE_RADIUS_M, PLAYTEST_TIMEOUT_S, SIM_DT_S } from '../../src/core/constants';
import { createSim } from '../../src/core/sim/run';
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

const flat = (): ReturnType<typeof synthWorld> => synthWorld(() => 50);
// synthWorld default door is (2000, 1596). Place the player north of it.
const doorN = 1596;

describe('arrival (P3-T12)', () => {
  it('emits arrive once at 14.9 m, sets ended arrived, and ignores input after', () => {
    const world = flat();
    expect(ARRIVE_RADIUS_M).toBe(15);
    const sim = createSim(world, {
      startPos: { e: 2000, n: doorN + 14.9 },
      startYawDeg: 180,
    });
    const first = sim.step(input());
    expect(first.filter((ev) => ev.type === 'arrive')).toHaveLength(1);
    const view = sim.view();
    expect(view.ended).toBe('arrived');

    const posAtArrival = { ...view.pos };
    const tSAtArrival = view.tS;
    let extraArrive = 0;
    let allEvents = 0;
    for (let i = 0; i < 120; i++) {
      const events = sim.step(input({ moveFwd: 1, yawDeltaRad: 0.1 }));
      allEvents += events.length;
      extraArrive += events.filter((ev) => ev.type === 'arrive').length;
    }
    expect(extraArrive).toBe(0);
    expect(allEvents).toBe(0);
    expect(sim.view().pos).toEqual(posAtArrival);
    expect(sim.view().tS).toBe(tSAtArrival);
    expect(sim.view().ended).toBe('arrived');
  });

  it('does not emit arrive at 15.1 m', () => {
    const world = flat();
    const sim = createSim(world, {
      startPos: { e: 2000, n: doorN + 15.1 },
      startYawDeg: 180,
    });
    const events = sim.step(input());
    expect(events.some((ev) => ev.type === 'arrive')).toBe(false);
    expect(sim.view().ended).toBeNull();
  });
});

describe('timeout (P3-T12)', () => {
  it('emits abandon once at 1500 s when timeoutS is set', () => {
    const world = flat();
    expect(PLAYTEST_TIMEOUT_S).toBe(1500);
    const sim = createSim(world, {
      startPos: { e: 1600, n: 1600 },
      startYawDeg: 0,
      timeoutS: PLAYTEST_TIMEOUT_S,
    });
    const inp = input();
    let abandonEvents: SimEvent[] = [];
    let steps = 0;
    const totalSteps = PLAYTEST_TIMEOUT_S * 60;
    for (let i = 0; i < totalSteps; i++) {
      const events = sim.step(inp);
      steps++;
      abandonEvents = abandonEvents.concat(events.filter((ev) => ev.type === 'abandon'));
      if (sim.view().ended !== null) break;
    }
    expect(abandonEvents).toEqual([{ type: 'abandon' }]);
    expect(steps).toBe(totalSteps);
    expect(sim.view().ended).toBe('abandoned');
    expect(sim.view().tS).toBeGreaterThanOrEqual(PLAYTEST_TIMEOUT_S - 1e-3);
    expect(sim.view().tS).toBeLessThanOrEqual(PLAYTEST_TIMEOUT_S + 1e-3);

    const posAtEnd = { ...sim.view().pos };
    const after = sim.step(input({ moveFwd: 1 }));
    expect(after).toEqual([]);
    expect(sim.view().pos).toEqual(posAtEnd);
    expect(sim.view().ended).toBe('abandoned');
    console.log(`timeout: steps=${steps} tS=${sim.view().tS.toFixed(4)} ended=${sim.view().ended}`);
  });

  it('no timeout when SimOptions.timeoutS is unset', () => {
    const world = flat();
    const sim = createSim(world, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    const inp = input();
    let abandon = 0;
    for (let i = 0; i < 1501 * 60; i++) {
      const events = sim.step(inp);
      for (const ev of events) {
        if (ev.type === 'abandon') abandon++;
      }
    }
    expect(abandon).toBe(0);
    expect(sim.view().ended).toBeNull();
  });
});
