// Ruler measurement helpers (TDD P2.5, P2-A5). Bearings are degrees clockwise
// from grid north in [0, 360). Magnetic bearing follows the compass convention
// (true/grid heading minus east-positive declination, TDD P1.6).

import type { Vec2 } from '../../contracts/world';
import { wrapDeg } from '../../core/math';

const RAD_TO_DEG = 180 / Math.PI;
const DIST_ROUND_M = 5;

export interface RulerMeasure {
  distM: number;
  distRoundedM: number;
  gridBearingDeg: number;
  magneticBearingDeg: number | null;
  gridBearingText: string;
}

function bearingText(bearingDeg: number): string {
  // Round for display, wrapping 359.6 -> 360 -> 0 before zero-padding.
  const rounded = Math.round(wrapDeg(bearingDeg)) % 360;
  return String(rounded).padStart(3, '0');
}

export function measure(a: Vec2, b: Vec2, declinationDeg = 0): RulerMeasure {
  const dE = b.e - a.e;
  const dN = b.n - a.n;
  const distM = Math.sqrt(dE * dE + dN * dN);
  const distRoundedM = Math.round(distM / DIST_ROUND_M) * DIST_ROUND_M;
  const gridBearingDeg = wrapDeg(Math.atan2(dE, dN) * RAD_TO_DEG);
  const magneticBearingDeg =
    declinationDeg === 0 ? null : wrapDeg(gridBearingDeg - declinationDeg);
  return {
    distM,
    distRoundedM,
    gridBearingDeg,
    magneticBearingDeg,
    gridBearingText: bearingText(gridBearingDeg),
  };
}
