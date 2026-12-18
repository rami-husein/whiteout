// Camera terrain sense: display pitch offset from the gradient ahead (TDD P3.2, P3-A13).
// Display only: the aim direction used by the sim and compass is unchanged.

import type { Heightfield } from '../../contracts/world';
import {
  CAMERA_TILT_GAIN,
  CAMERA_TILT_MAX_DEG,
  CAMERA_TILT_SIGN,
  CAMERA_TILT_TAU_S,
} from '../constants';
import { clamp } from '../math';
import { directionalGradient } from './move';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// Gradient straight ahead of the camera along yawRad (yaw 0 faces +N), using the
// same 1.5 m lookahead as movement.
export function viewGradient(hf: Heightfield, eM: number, nM: number, yawRad: number): number {
  return directionalGradient(hf, eM, nM, Math.sin(yawRad), Math.cos(yawRad));
}

// Target tilt offset in radians. Positive = pitch up (three.js camera looks down
// -Z; positive rotation.x lifts the view toward +Y), so uphill (g > 0) looks up.
export function tiltTargetRad(gView: number): number {
  const deg = CAMERA_TILT_SIGN * CAMERA_TILT_GAIN * Math.atan(gView) * RAD_TO_DEG;
  return clamp(deg, -CAMERA_TILT_MAX_DEG, CAMERA_TILT_MAX_DEG) * DEG_TO_RAD;
}

// Exponential smoothing toward the target with time constant CAMERA_TILT_TAU_S.
export function stepTilt(currentRad: number, targetRad: number, dtS: number): number {
  const alpha = 1 - Math.exp(-dtS / CAMERA_TILT_TAU_S);
  return currentRad + (targetRad - currentRad) * alpha;
}
