import { describe, expect, it } from 'vitest';

import type { Fix, SimEvent, SimInput } from '../../src/contracts/sim';
import { MAX_FIXES, SIM_DT_S } from '../../src/core/constants';
import { createSim } from '../../src/core/sim/run';
import { synthWorld } from './synthWorld';

const RAD_TO_DEG = 180 / Math.PI;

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

const flatWorld = (): ReturnType<typeof synthWorld> => synthWorld(() => 50);

describe('P2-A7 pencil fixes', () => {
  it('13 placements store 12, emit 12 fix events, and truth matches position within 0.01 m', () => {
    const sim = createSim(flatWorld(), {
      startPos: { e: 1600, n: 1600 },
      startYawDeg: 90,
    });
    const events: SimEvent[] = [];
    const positionsAtPlacement: Array<{ e: number; n: number }> = [];
    const marks: Array<{ e: number; n: number }> = [];

    for (let k = 0; k < 13; k++) {
      for (let i = 0; i < 59; i++) {
        events.push(...sim.step(input({ moveFwd: 1 })));
      }
      const mark = { e: 1600 + k * 10, n: 1450 + k * 5 };
      marks.push(mark);
      events.push(...sim.step(input({ moveFwd: 1, placeFix: mark })));
      positionsAtPlacement.push(sim.view().pos);
    }

    const view = sim.view();
    const fixEvents = events.filter(
      (ev): ev is Extract<SimEvent, { type: 'fix' }> => ev.type === 'fix',
    );
    console.log(
      `P2-A7 fixes: viewFixes=${view.fixes.length} fixEvents=${fixEvents.length} ` +
        `walkedE=${(view.pos.e - 1600).toFixed(2)} m`,
    );
    expect(MAX_FIXES).toBe(12);
    expect(view.fixes.length).toBe(12);
    expect(fixEvents.length).toBe(12);
    // Walking actually happened, so truth tracking is non-trivial.
    expect(view.pos.e - 1600).toBeGreaterThan(10);

    for (let k = 0; k < 12; k++) {
      const fix = view.fixes[k];
      const expectedPos = positionsAtPlacement[k];
      const mark = marks[k];
      expect(fix.mark).toEqual(mark);
      expect(
        Math.hypot(fix.truth.e - expectedPos.e, fix.truth.n - expectedPos.n),
      ).toBeLessThan(0.01);
      expect(fixEvents[k].fix.tS).toBeCloseTo(fix.tS, 9);
      expect(fixEvents[k].fix.mark).toEqual(fix.mark);
      expect(fixEvents[k].fix.truth).toEqual(fix.truth);
    }
  });

  it('undoFix removes the last fix and view.fixes returns a copy', () => {
    const sim = createSim(flatWorld(), {
      startPos: { e: 1600, n: 1600 },
      startYawDeg: 90,
    });
    for (let k = 0; k < 3; k++) {
      sim.step(input({ placeFix: { e: 1600 + k * 5, n: 1600 + k } }));
    }
    expect(sim.view().fixes.length).toBe(3);
    expect(sim.view().fixes[2].mark).toEqual({ e: 1610, n: 1602 });

    sim.step(input({ undoFix: true }));
    const afterUndo = sim.view();
    expect(afterUndo.fixes.length).toBe(2);
    expect(afterUndo.fixes[1].mark).toEqual({ e: 1605, n: 1601 });

    // Mutating the returned view must not affect the sim's stored fixes.
    const copy = afterUndo.fixes as Fix[];
    copy.pop();
    afterUndo.fixes[0].mark.e = 999;
    const fresh = sim.view();
    expect(fresh.fixes.length).toBe(2);
    expect(fresh.fixes[0].mark.e).toBe(1600);

    const snap = sim.snapshot() as { fixes: Fix[] };
    expect(snap.fixes.length).toBe(2);
    expect(snap.fixes[1].mark).toEqual({ e: 1605, n: 1601 });
  });
});

describe('P2-A6 movement while the map is open', () => {
  it('5 s of moveFwd with mapOpen leaves position unchanged but yaw still turns', () => {
    const sim = createSim(flatWorld(), {
      startPos: { e: 1600, n: 1600 },
      startYawDeg: 0,
    });
    const turnRadPerStep = (60 * Math.PI) / 180 * SIM_DT_S; // 60 deg/s at 60 Hz
    const inp = input({
      mapOpen: true,
      moveFwd: 1,
      moveStrafe: 1,
      yawDeltaRad: turnRadPerStep,
    });
    for (let i = 0; i < 5 * 60; i++) {
      sim.step(inp);
    }
    const v = sim.view();
    console.log(
      `P2-A6 map open: pos=(${v.pos.e}, ${v.pos.n}) yaw=${(v.yawRad * RAD_TO_DEG).toFixed(2)} deg ` +
        `mapOpen=${v.mapOpen} moving=${v.moving}`,
    );
    expect(v.mapOpen).toBe(true);
    expect(v.pos).toEqual({ e: 1600, n: 1600 });
    expect(v.moving).toBe(false);
    expect(v.yawRad * RAD_TO_DEG).toBeCloseTo(300, 6);
    // Closing the map lets movement resume.
    sim.step(input({ mapOpen: false, moveFwd: 1 }));
    expect(sim.view().mapOpen).toBe(false);
    expect(sim.view().pos).not.toEqual({ e: 1600, n: 1600 });
  });

  it('mapOpen cancels an active walkTarget', () => {
    const sim = createSim(flatWorld(), {
      startPos: { e: 1600, n: 1600 },
      startYawDeg: 0,
    });
    const target = { e: 1660, n: 1600 };
    for (let i = 0; i < 30; i++) {
      sim.step(input({ walkTarget: target }));
    }
    const before = sim.view().pos;
    for (let i = 0; i < 120; i++) {
      sim.step(input({ mapOpen: true, walkTarget: target }));
    }
    expect(sim.view().pos).toEqual(before);
    // After closing the map with no fresh target, the old target stays cancelled.
    for (let i = 0; i < 60; i++) {
      sim.step(input());
    }
    expect(sim.view().pos).toEqual(before);
  });
});
