import { describe, expect, it } from 'vitest';

import {
  bezelAligned,
  createCompass,
  stepCompass,
  type CompassState,
} from '../../src/core/sim/compass';

const H = 1 / 60;

interface StepResponse {
  values: number[];
  overshoot: number;
  settlingS: number;
}

function runStep(targetDeg: number, seconds: number, sighting: boolean): StepResponse {
  const s = createCompass(0);
  const values: number[] = [];
  const steps = Math.round(seconds / H);
  for (let i = 0; i < steps; i++) {
    stepCompass(s, {
      dtS: H,
      trueHeadingDeg: targetDeg,
      declinationDeg: 0,
      moving: false,
      stepPhase: 0,
      sighting,
      bezelDeltaDeg: 0,
    });
    values.push(s.needleDeg);
  }
  const max = Math.max(...values);
  const overshoot = (max - targetDeg) / targetDeg;
  let settlingS = 0;
  for (let i = 0; i < values.length; i++) {
    if (Math.abs(values[i] - targetDeg) > 0.02 * targetDeg) {
      settlingS = (i + 1) * H;
    }
  }
  return { values, overshoot, settlingS };
}

function runSamples(s: CompassState, trueHeadingDeg: number, seconds: number, sighting = false): void {
  const steps = Math.round(seconds / H);
  for (let i = 0; i < steps; i++) {
    stepCompass(s, {
      dtS: H,
      trueHeadingDeg,
      declinationDeg: 0,
      moving: false,
      stepPhase: 0,
      sighting,
      bezelDeltaDeg: 0,
    });
  }
}

describe('A7 compass', () => {
  it('normal step response: 10-25% overshoot, settled within 2% in <= 1.2 s', () => {
    const r = runStep(90, 3, false);
    console.log(
      `normal: overshoot=${(r.overshoot * 100).toFixed(2)}%, settling=${r.settlingS.toFixed(3)} s`,
    );
    expect(r.overshoot).toBeGreaterThanOrEqual(0.1);
    expect(r.overshoot).toBeLessThanOrEqual(0.25);
    expect(r.settlingS).toBeLessThanOrEqual(1.2);
  });

  it('sighting step response: <3% overshoot, settled in <= 0.8 s', () => {
    const r = runStep(90, 3, true);
    console.log(
      `sighting: overshoot=${(r.overshoot * 100).toFixed(2)}%, settling=${r.settlingS.toFixed(3)} s`,
    );
    expect(r.overshoot).toBeLessThan(0.03);
    expect(r.settlingS).toBeLessThanOrEqual(0.8);
  });

  it('takes the short way across 0 (350 -> 10)', () => {
    const s = createCompass(350);
    for (let i = 0; i < 180; i++) {
      stepCompass(s, {
        dtS: H,
        trueHeadingDeg: 10,
        declinationDeg: 0,
        moving: false,
        stepPhase: 0,
        sighting: false,
        bezelDeltaDeg: 0,
      });
      const inLower = s.needleDeg >= 340 && s.needleDeg < 360;
      const inUpper = s.needleDeg >= 0 && s.needleDeg <= 30;
      expect(inLower || inUpper).toBe(true);
    }
  });

  it('adds walking wobble only while moving and not sighting', () => {
    const moving = createCompass(0);
    const steps = Math.round(3 / H);
    for (let i = 0; i < steps; i++) {
      stepCompass(moving, {
        dtS: H,
        trueHeadingDeg: 0,
        declinationDeg: 0,
        moving: true,
        stepPhase: 0.5,
        sighting: false,
        bezelDeltaDeg: 0,
      });
    }
    expect(Math.abs(moving.needleDeg - 2.5)).toBeLessThan(0.3);

    const sighting = createCompass(0);
    for (let i = 0; i < steps; i++) {
      stepCompass(sighting, {
        dtS: H,
        trueHeadingDeg: 0,
        declinationDeg: 0,
        moving: true,
        stepPhase: 0.5,
        sighting: true,
        bezelDeltaDeg: 0,
      });
    }
    expect(Math.abs(sighting.needleDeg)).toBeLessThan(0.05);
  });

  it('wraps the bezel and reports alignment', () => {
    const s = createCompass(0);
    s.bezelDeg = 358;
    stepCompass(s, {
      dtS: H,
      trueHeadingDeg: 0,
      declinationDeg: 0,
      moving: false,
      stepPhase: 0,
      sighting: false,
      bezelDeltaDeg: 5,
    });
    expect(s.bezelDeg).toBeCloseTo(3, 10);

    runSamples(s, 3, 3);
    expect(bezelAligned(s)).toBe(true);

    runSamples(s, 20, 3);
    expect(bezelAligned(s)).toBe(false);
    expect(bezelAligned(s, 20)).toBe(true);
  });

  it('is deterministic across identical runs', () => {
    const a = createCompass(12.5);
    const b = createCompass(12.5);
    for (let i = 0; i < 300; i++) {
      const params = {
        dtS: H,
        trueHeadingDeg: 137.25,
        declinationDeg: 3.5,
        moving: i % 3 === 0,
        stepPhase: (i * 0.017) % 1,
        sighting: i % 50 < 10,
        bezelDeltaDeg: i % 7 === 0 ? 5 : 0,
      };
      stepCompass(a, params);
      stepCompass(b, params);
      expect(a.needleDeg).toBe(b.needleDeg);
      expect(a.velDegPerS).toBe(b.velDegPerS);
      expect(a.bezelDeg).toBe(b.bezelDeg);
      expect(a.sighting).toBe(b.sighting);
    }
  });
});
