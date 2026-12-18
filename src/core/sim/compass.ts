// Compass needle model (TDD P1.6). Second-order spring on the card angle,
// integrated semi-implicitly in fixed 1/60 s sub-steps.

import {
  NEEDLE_WN,
  NEEDLE_ZETA,
  SIGHT_ZETA,
  WOBBLE_DEG,
} from '../constants';
import { wrapDeg, wrapDeg180 } from '../math';

const SUB_STEP_S = 1 / 60;

export interface CompassState {
  needleDeg: number;
  velDegPerS: number;
  bezelDeg: number;
  sighting: boolean;
}

export interface CompassStepParams {
  dtS: number;
  trueHeadingDeg: number;
  declinationDeg: number;
  moving: boolean;
  stepPhase: number;
  sighting: boolean;
  bezelDeltaDeg: number;
}

export function createCompass(initialHeadingDeg: number): CompassState {
  return {
    needleDeg: wrapDeg(initialHeadingDeg),
    velDegPerS: 0,
    bezelDeg: 0,
    sighting: false,
  };
}

export function stepCompass(s: CompassState, p: CompassStepParams): void {
  let target = p.trueHeadingDeg - p.declinationDeg;
  if (p.moving && !p.sighting) {
    target += WOBBLE_DEG * Math.sin(Math.PI * p.stepPhase);
  }

  const zeta = p.sighting ? SIGHT_ZETA : NEEDLE_ZETA;
  const wn = NEEDLE_WN;

  let remaining = p.dtS;
  while (remaining > 0) {
    const dt = Math.min(SUB_STEP_S, remaining);
    const err = wrapDeg180(target - s.needleDeg);
    const acc = wn * wn * err - 2 * zeta * wn * s.velDegPerS;
    s.velDegPerS += acc * dt;
    s.needleDeg = wrapDeg(s.needleDeg + s.velDegPerS * dt);
    remaining -= dt;
  }

  s.bezelDeg = wrapDeg(s.bezelDeg + p.bezelDeltaDeg);
  s.sighting = p.sighting;
}

export function bezelAligned(s: CompassState, toleranceDeg = 0.5): boolean {
  return Math.abs(wrapDeg180(s.needleDeg - s.bezelDeg)) <= toleranceDeg;
}
