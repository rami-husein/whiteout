// Wind direction model (TDD P3.2, P3-A11): base direction plus ramped shifts,
// and stereo pan helper shared with the audio layer.

import type { Weather } from '../../contracts/world';
import { WIND_SHIFT_RAMP_S } from '../constants';
import { smoothstep, wrapDeg } from '../math';

const DEG_TO_RAD = Math.PI / 180;

export function smoothstep01(x: number): number {
  return smoothstep(0, 1, x);
}

export function windFromDegAt(weather: Weather, tS: number): number {
  let deg = weather.windFromDeg;
  const count = Math.min(weather.windShiftAtS.length, weather.windShiftDeg.length);
  for (let i = 0; i < count; i++) {
    const atS = weather.windShiftAtS[i];
    const shiftDeg = weather.windShiftDeg[i];
    const ramp = smoothstep01((tS - atS) / WIND_SHIFT_RAMP_S);
    deg += shiftDeg * ramp;
  }
  return wrapDeg(deg);
}

// Stereo pan in [-1, 1]: positive when the wind comes from the right of the
// current yaw bearing (both in degrees clockwise from north).
export function windPan(windFromDeg: number, yawDeg: number): number {
  return Math.sin((windFromDeg - yawDeg) * DEG_TO_RAD);
}
