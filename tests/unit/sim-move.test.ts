import { describe, expect, it } from 'vitest';

import type { SimEvent, SimInput } from '../../src/contracts/sim';
import { Surface } from '../../src/contracts/world';
import {
  BASE_DOUBLE_PACE_M,
  EYE_HEIGHT_M,
  PITCH_LIMIT_DEG,
  SIM_DT_S,
} from '../../src/core/constants';
import { heightAt } from '../../src/core/hf';
import { wrapDeg180 } from '../../src/core/math';
import { createSim } from '../../src/core/sim/run';
import { generateWorld } from '../../src/core/worldgen/index';
import { synthWorld } from './synthWorld';

const H = SIM_DT_S;
const RAD_TO_DEG = 180 / Math.PI;

function input(partial: Partial<SimInput> = {}): SimInput {
  return {
    dtS: H,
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
  const steps = Math.round(seconds * 60);
  const inp = input(partial);
  for (let i = 0; i < steps; i++) {
    events.push(...sim.step(inp));
  }
  return events;
}

function measuredSpeed(
  world: ReturnType<typeof synthWorld>,
  yawDeg: number,
  partial: Partial<SimInput>,
  totalS = 10,
  windowS = 5,
): number {
  const sim = createSim(world, { startPos: { e: 1600, n: 1600 }, startYawDeg: yawDeg });
  runFor(sim, totalS - windowS, partial);
  const p0 = sim.view().pos;
  runFor(sim, windowS, partial);
  const p1 = sim.view().pos;
  return Math.hypot(p1.e - p0.e, p1.n - p0.n) / windowS;
}

function expectSpeed(label: string, measured: number, expected: number): void {
  const relPct = (measured / expected - 1) * 100;
  console.log(`${label}: measured=${measured.toFixed(4)} m/s expected=${expected.toFixed(4)} m/s (${relPct.toFixed(3)}%)`);
  expect(Math.abs(measured / expected - 1), `${label} speed`).toBeLessThan(0.01);
}

const flatWorld = (): ReturnType<typeof synthWorld> => synthWorld(() => 50);

describe('A5 sim determinism', () => {
  it('scripted 60 s input sequence yields identical state hash and events', () => {
    const world = generateWorld('alpha');
    const target = { e: world.start.pos.e + 30, n: world.start.pos.n };
    const inputs: SimInput[] = [];
    for (let i = 0; i < 3600; i++) {
      const t = i / 60;
      if (t < 20) {
        inputs.push(input({ moveFwd: 1 }));
      } else if (t < 30) {
        inputs.push(input({ moveFwd: 1, yawDeltaRad: 0.01 }));
      } else if (t < 40) {
        inputs.push(input({ moveStrafe: 1 }));
      } else if (t < 45) {
        inputs.push(input({ sight: true }));
      } else if (t < 50) {
        inputs.push(input());
      } else {
        inputs.push(input({ walkTarget: target }));
      }
    }

    function runOnce(): { hash: string; events: SimEvent[] } {
      const sim = createSim(world);
      const events: SimEvent[] = [];
      for (const inp of inputs) {
        events.push(...sim.step(inp));
      }
      return { hash: sim.stateHash(), events };
    }

    const a = runOnce();
    const b = runOnce();
    console.log(`alpha 60 s stateHash=${a.hash} events=${a.events.length}`);
    expect(a.hash).toBe(b.hash);
    expect(a.events).toEqual(b.events);
  }, 120000);
});

describe('A5 slope speed', () => {
  it('uniform 0.30 uphill slope slows to 1.4 / (1 + 4.0 * 0.30)', () => {
    const slope = synthWorld((_e, n) => 0.3 * n);
    const uphill = measuredSpeed(slope, 0, { moveFwd: 1 });
    expectSpeed('uphill g=0.30', uphill, 1.4 / (1 + 4.0 * 0.3));
  });

  it('downhill slope uses 1 + 0.5 * min(-g, 0.2)', () => {
    const slope = synthWorld((_e, n) => 0.3 * n);
    const downhill = measuredSpeed(slope, 180, { moveFwd: 1 });
    expectSpeed('downhill g=-0.30', downhill, 1.4 * (1 + 0.5 * 0.2));
  });

  it('flat world direction factors: forward, backward, strafe, diagonal', () => {
    const flat = flatWorld();
    expectSpeed('flat forward', measuredSpeed(flat, 0, { moveFwd: 1 }), 1.4);
    expectSpeed('flat backward', measuredSpeed(flat, 0, { moveFwd: -1 }), 1.4 * 0.6);
    expectSpeed('flat strafe', measuredSpeed(flat, 0, { moveStrafe: 1 }), 1.4 * 0.8);
    expectSpeed(
      'flat diagonal',
      measuredSpeed(flat, 0, { moveFwd: 1, moveStrafe: 1 }),
      1.4 * 0.9,
    );
  });
});

describe('A6 blocking', () => {
  it('cliff blocks and emits blocked at most once per second', () => {
    const world = synthWorld((_e, n) => (n < 1700 ? 50 : 50 + (n - 1700) * 1.5));
    const sim = createSim(world, { startPos: { e: 1600, n: 1690 }, startYawDeg: 0 });
    const blockedAtSteps: number[] = [];
    let maxN = 0;
    const inp = input({ moveFwd: 1 });
    for (let i = 0; i < 12 * 60; i++) {
      const events = sim.step(inp);
      for (const ev of events) {
        if (ev.type === 'blocked') {
          expect(ev.reason).toBe('cliff');
          blockedAtSteps.push(i);
        }
      }
      maxN = Math.max(maxN, sim.view().pos.n);
    }
    console.log(
      `cliff: stopped N=${maxN.toFixed(3)} blocked events=${blockedAtSteps.length} at steps ${blockedAtSteps.join(',')}`,
    );
    expect(maxN).toBeLessThan(1701);
    expect(maxN).toBeGreaterThan(1695);
    expect(blockedAtSteps.length).toBeGreaterThan(0);
    for (let k = 1; k < blockedAtSteps.length; k++) {
      expect(blockedAtSteps[k] - blockedAtSteps[k - 1]).toBeGreaterThanOrEqual(60);
    }
    const lastFive = blockedAtSteps.filter((s) => s >= 12 * 60 - 5 * 60);
    expect(lastFive.length).toBeLessThanOrEqual(6);
  });

  it('sea blocks with reason sea', () => {
    const world = synthWorld((e) => 50 - Math.max(0, e - 1700) * 1000);
    const sim = createSim(world, { startPos: { e: 1690, n: 1600 }, startYawDeg: 90 });
    const events = runFor(sim, 10, { moveFwd: 1 });
    const blocked = events.filter((ev) => ev.type === 'blocked');
    const finalPos = sim.view().pos;
    console.log(
      `sea: stopped E=${finalPos.e.toFixed(3)} blocked=${JSON.stringify(blocked)}`,
    );
    expect(finalPos.e).toBeLessThan(1700);
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked[0]).toEqual({ type: 'blocked', reason: 'sea' });
    const stoppedE = finalPos.e;
    runFor(sim, 1, { moveFwd: 1 });
    expect(sim.view().pos.e).toBeCloseTo(stoppedE, 9);
  });

  it('slides along a cliff wall preserving the tangential component', () => {
    const world = synthWorld((_e, n) => (n < 1700 ? 50 : 50 + (n - 1700) * 1.5));
    const sim = createSim(world, { startPos: { e: 1600, n: 1695 }, startYawDeg: 45 });
    runFor(sim, 5, { moveFwd: 1 });
    const pos = sim.view().pos;
    console.log(`slide: final E=${pos.e.toFixed(3)} N=${pos.n.toFixed(3)}`);
    expect(pos.n).toBeLessThan(1701);
    expect(pos.e - 1600).toBeGreaterThan(3);
  });
});

describe('click-to-move', () => {
  it('turns toward the target, arrives within 1.5 m, then stops; WASD cancels', () => {
    const flat = flatWorld();
    const sim = createSim(flat, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    const target = { e: 1620, n: 1600 };
    const inp = input({ walkTarget: target });
    for (let i = 0; i < 60; i++) {
      sim.step(inp);
    }
    const afterTurn = sim.view();
    const yawDeg = afterTurn.yawRad * RAD_TO_DEG;
    const bearingToTargetDeg =
      Math.atan2(target.e - afterTurn.pos.e, target.n - afterTurn.pos.n) * RAD_TO_DEG;
    console.log(
      `click-to-move: yaw after 1 s = ${yawDeg.toFixed(3)} deg (bearing to target ${bearingToTargetDeg.toFixed(3)} deg)`,
    );
    // Turning while walking curves the path slightly, so the yaw settles on the
    // current bearing to the target just past 90 deg.
    expect(Math.abs(wrapDeg180(yawDeg - 90))).toBeLessThan(2);
    expect(Math.abs(wrapDeg180(yawDeg - bearingToTargetDeg))).toBeLessThan(0.5);

    let arrived = false;
    for (let i = 0; i < 30 * 60; i++) {
      sim.step(inp);
      const v = sim.view();
      const dist = Math.hypot(target.e - v.pos.e, target.n - v.pos.n);
      if (!v.moving && dist <= 1.5) {
        arrived = true;
        break;
      }
    }
    expect(arrived).toBe(true);
    const arrivedView = sim.view();
    const distAtArrival = Math.hypot(
      target.e - arrivedView.pos.e,
      target.n - arrivedView.pos.n,
    );
    console.log(`click-to-move: arrived dist=${distAtArrival.toFixed(3)} m`);
    expect(distAtArrival).toBeLessThanOrEqual(1.5);
    expect(distAtArrival).toBeGreaterThan(1.3);

    runFor(sim, 2);
    expect(sim.view().pos).toEqual({ e: arrivedView.pos.e, n: arrivedView.pos.n });

    // WASD input cancels an active target.
    const sim2 = createSim(flat, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    const target2 = { e: 1640, n: 1600 };
    const targetInp = input({ walkTarget: target2 });
    for (let i = 0; i < 30; i++) {
      sim2.step(targetInp);
    }
    runFor(sim2, 0.5, { walkTarget: target2, moveFwd: 1 });
    const afterCancel = sim2.view().pos;
    runFor(sim2, 1);
    expect(sim2.view().pos).toEqual({ e: afterCancel.e, n: afterCancel.n });
  });
});

describe('look, pitch, steps and eye', () => {
  it('clamps pitch to plus or minus 70 degrees', () => {
    const flat = flatWorld();
    const sim = createSim(flat, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    runFor(sim, 2, { pitchDeltaRad: 0.1 });
    expect(sim.view().pitchRad).toBeCloseTo(PITCH_LIMIT_DEG / RAD_TO_DEG, 6);
    runFor(sim, 4, { pitchDeltaRad: -0.1 });
    expect(sim.view().pitchRad).toBeCloseTo(-PITCH_LIMIT_DEG / RAD_TO_DEG, 6);
  });

  it('walking 100 m on flat grass emits about 130 alternating steps starting with L', () => {
    const flat = flatWorld();
    const sim = createSim(flat, { startPos: { e: 1600, n: 1600 }, startYawDeg: 90 });
    const steps = Math.ceil((100 / 1.4) * 60);
    const events: SimEvent[] = [];
    const inp = input({ moveFwd: 1 });
    for (let i = 0; i < steps; i++) {
      events.push(...sim.step(inp));
    }
    const stepEvents = events.filter(
      (ev): ev is Extract<SimEvent, { type: 'step' }> => ev.type === 'step',
    );
    console.log(
      `steps: moved=${(sim.view().pos.e - 1600).toFixed(3)} m count=${stepEvents.length} ` +
        `fatigue=${sim.view().fatigue.toFixed(5)} lastStride=${stepEvents[stepEvents.length - 1].strideM.toFixed(6)}`,
    );
    // Fatigue shortens the stride slightly over 100 m, so a few more than 130 steps may fire.
    expect(Math.abs(stepEvents.length - 130)).toBeLessThanOrEqual(2);
    expect(stepEvents[0].foot).toBe('L');
    // Phase 3 stride at the start is the base double pace and decreases monotonically with fatigue.
    expect(stepEvents[0].strideM).toBeCloseTo(BASE_DOUBLE_PACE_M, 3);
    expect(stepEvents[stepEvents.length - 1].strideM).toBeLessThan(stepEvents[0].strideM);
    for (let k = 0; k < stepEvents.length; k++) {
      expect(stepEvents[k].foot).toBe(k % 2 === 0 ? 'L' : 'R');
      expect(stepEvents[k].surface).toBe(Surface.Grass);
      expect(stepEvents[k].strideM).toBeLessThanOrEqual(BASE_DOUBLE_PACE_M);
      expect(stepEvents[k].speedMps).toBeCloseTo(1.4, 6);
      if (k > 0) {
        expect(stepEvents[k].strideM).toBeLessThanOrEqual(stepEvents[k - 1].strideM + 1e-12);
      }
    }
  });

  it('eyeU converges to height + 1.7 after stopping', () => {
    const slope = synthWorld((_e, n) => 0.3 * n);
    const sim = createSim(slope, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    expect(sim.view().eyeU).toBeCloseTo(heightAt(slope.hf, 1600, 1600) + EYE_HEIGHT_M, 9);
    runFor(sim, 2, { moveFwd: 1 });
    const moved = sim.view();
    const targetMoved = heightAt(slope.hf, moved.pos.e, moved.pos.n) + EYE_HEIGHT_M;
    const lagM = Math.abs(targetMoved - moved.eyeU);
    runFor(sim, 1);
    const stopped = sim.view();
    const targetStopped = heightAt(slope.hf, stopped.pos.e, stopped.pos.n) + EYE_HEIGHT_M;
    const residualM = Math.abs(targetStopped - stopped.eyeU);
    console.log(
      `eye: lag while walking=${lagM.toFixed(4)} m, residual after 1 s stop=${residualM.toFixed(6)} m`,
    );
    expect(lagM).toBeGreaterThan(0.001);
    expect(residualM).toBeLessThan(0.001);
  });
});
