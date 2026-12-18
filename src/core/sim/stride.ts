// Stride model (TDD P3.1, P3-A1): slope, surface and fatigue factors applied
// to the briefed double-pace length.

import type { Surface } from '../../contracts/world';
import {
  BASE_DOUBLE_PACE_M,
  DOWNHILL_STRIDE_GAIN,
  DOWNHILL_STRIDE_MAX,
  FATIGUE_MAX_STRIDE_LOSS,
  SLOPE_STRIDE_K,
  SURFACE_SPEED_FACTOR,
  SURFACE_STRIDE_FACTOR,
} from '../constants';

export interface StrideInput {
  g: number;
  surface: Surface;
  fatigue: number;
}

export function slopeStrideFactor(g: number): number {
  if (g > 0) {
    return 1 / (1 + SLOPE_STRIDE_K * g);
  }
  return Math.min(DOWNHILL_STRIDE_MAX, 1 + DOWNHILL_STRIDE_GAIN * -g);
}

export function surfaceStrideFactor(surface: Surface): number {
  return SURFACE_STRIDE_FACTOR[surface];
}

export function surfaceSpeedFactor(surface: Surface): number {
  return SURFACE_SPEED_FACTOR[surface];
}

export function fatigueStrideFactor(fatigue: number): number {
  return 1 - FATIGUE_MAX_STRIDE_LOSS * fatigue;
}

// Double-pace length in metres.
export function strideM({ g, surface, fatigue }: StrideInput): number {
  return (
    BASE_DOUBLE_PACE_M *
    slopeStrideFactor(g) *
    surfaceStrideFactor(surface) *
    fatigueStrideFactor(fatigue)
  );
}
