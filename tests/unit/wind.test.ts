import { describe, expect, it } from 'vitest';

import type { SimInput } from '../../src/contracts/sim';
import type { Weather } from '../../src/contracts/world';
import {
  SIM_DT_S,
  WIND_FIRST_SHIFT_MAX_S,
  WIND_SHIFT_MIN_DEG,
  WIND_SHIFT_RAMP_S,
} from '../../src/core/constants';
import { wrapDeg180 } from '../../src/core/math';
import { createSim } from '../../src/core/sim/run';
import { smoothstep01, windFromDegAt, windPan } from '../../src/core/sim/wind';
import { generateWorld } from '../../src/core/worldgen/index';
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

function testWeather(
  base: number,
  shiftAtS: number[],
  shiftDeg: number[],
): Weather {
  return {
    visibilityM: 40,
    windFromDeg: base,
    windShiftAtS: shiftAtS,
    windShiftDeg: shiftDeg,
    sunAzimuthDeg: 0,
    sunElevationDeg: 18,
  };
}

function angleErrorDeg(a: number, b: number): number {
  return Math.abs(wrapDeg180(a - b));
}

describe('P3-A11 wind direction and pan', () => {
  it('smoothstep01 runs 0 to 1 with midpoint 0.5', () => {
    expect(smoothstep01(0)).toBe(0);
    expect(smoothstep01(0.5)).toBe(0.5);
    expect(smoothstep01(1)).toBe(1);
    expect(smoothstep01(-2)).toBe(0);
    expect(smoothstep01(3)).toBe(1);
  });

  it('after each shift ramp direction equals base plus cumulative shifts', () => {
    const weather = testWeather(350, [100, 200, 300], [30, -20, 60]);
    expect(angleErrorDeg(windFromDegAt(weather, 0), 350)).toBeLessThan(1);
    expect(angleErrorDeg(windFromDegAt(weather, 99), 350)).toBeLessThan(1);
    // Halfway through the first ramp smoothstep is 0.5.
    expect(
      angleErrorDeg(windFromDegAt(weather, 100 + WIND_SHIFT_RAMP_S / 2), 350 + 15),
    ).toBeLessThan(1);
    const cumulative = [30, 10, 70];
    for (let i = 0; i < cumulative.length; i++) {
      const tS = weather.windShiftAtS[i] + WIND_SHIFT_RAMP_S;
      const expected = weather.windFromDeg + (cumulative[i] as number);
      const got = windFromDegAt(weather, tS);
      console.log(
        `P3-A11 shift ${i + 1} at t=${tS} s: got=${got.toFixed(3)} expected=${expected % 360} deg`,
      );
      expect(angleErrorDeg(got, expected)).toBeLessThan(1);
    }
    // Direction is wrapped to [0, 360).
    for (const tS of [0, 110, 210, 310, 1000]) {
      const deg = windFromDegAt(weather, tS);
      expect(deg).toBeGreaterThanOrEqual(0);
      expect(deg).toBeLessThan(360);
    }
  });

  it('windPan equals sin(relative angle) within 0.01 and is +1 for wind from 90 at yaw 0', () => {
    expect(windPan(90, 0)).toBeCloseTo(1, 10);
    expect(windPan(270, 0)).toBeCloseTo(-1, 10);
    expect(windPan(0, 0)).toBeCloseTo(0, 10);
    const cases: Array<[number, number]> = [
      [0, 0],
      [45, 30],
      [120, 10],
      [200, 100],
      [315, 45],
      [90, 180],
      [30, 300],
    ];
    for (const [windDeg, yawDeg] of cases) {
      const expected = Math.sin(((windDeg - yawDeg) * Math.PI) / 180);
      const got = windPan(windDeg, yawDeg);
      expect(Math.abs(got - expected)).toBeLessThan(0.01);
    }
  });

  it('SimView.windFromDeg follows the ramp with sim time', () => {
    const world = synthWorld(() => 50);
    // Synthetic world weather: base 0, +30 at 300 s, -30 at 900 s.
    const sim = createSim(world, { startPos: { e: 1600, n: 1600 } });
    expect(sim.view().tS).toBe(0);
    expect(windFromDegAt(world.weather, 0)).toBe(0);
    sim.step(input({ dtS: 320 }));
    expect(sim.view().tS).toBeCloseTo(320, 6);
    console.log(`P3-A11 synthetic view wind at t=320 s: ${sim.view().windFromDeg.toFixed(3)} deg`);
    expect(angleErrorDeg(sim.view().windFromDeg, 30)).toBeLessThan(1);
    sim.step(input({ dtS: 600 }));
    expect(angleErrorDeg(sim.view().windFromDeg, 0)).toBeLessThan(1);
  });

  it('every test world has a >= 25 degree shift before 1200 s', () => {
    const seeds = ['alpha', 'beta', 'gamma', 'delta', 'echo'];
    for (let k = 0; k < 20; k++) {
      seeds.push(`stat-${k}`);
    }
    let minFirst = Infinity;
    let maxFirst = 0;
    let minSeed = '';
    let maxSeed = '';
    for (const seed of seeds) {
      const world = generateWorld(seed);
      const weather = world.weather;
      let first = Infinity;
      for (let i = 0; i < weather.windShiftDeg.length; i++) {
        if (
          Math.abs(weather.windShiftDeg[i] as number) >= WIND_SHIFT_MIN_DEG &&
          (weather.windShiftAtS[i] as number) < WIND_FIRST_SHIFT_MAX_S &&
          (weather.windShiftAtS[i] as number) < first
        ) {
          first = weather.windShiftAtS[i] as number;
        }
      }
      expect(first, `seed ${seed} first big shift`).toBeLessThan(
        WIND_FIRST_SHIFT_MAX_S,
      );
      if (first < minFirst) {
        minFirst = first;
        minSeed = seed;
      }
      if (first > maxFirst) {
        maxFirst = first;
        maxSeed = seed;
      }
    }
    console.log(
      `P3-A11 first >=${WIND_SHIFT_MIN_DEG} deg shift over ${seeds.length} worlds: ` +
        `min=${minFirst.toFixed(2)} s (${minSeed}) max=${maxFirst.toFixed(2)} s (${maxSeed})`,
    );
    expect(minFirst).toBeLessThan(WIND_FIRST_SHIFT_MAX_S);
  }, 120000);
});
