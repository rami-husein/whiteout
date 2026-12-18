// Fatigue model (TDD P3.1, P3-A2): effort metres accumulate over the run and
// never recover. F = 1 - exp(-E / FATIGUE_TAU_M).

import { FATIGUE_TAU_M } from '../constants';

export function fatigueFromEffort(effortM: number): number {
  return 1 - Math.exp(-effortM / FATIGUE_TAU_M);
}

// Effort metres that produce fatigue F; f is clamped below 1 so the log is finite.
export function effortForFatigue(fatigue: number): number {
  const f = Math.min(Math.max(fatigue, 0), 1 - 1e-6);
  return -FATIGUE_TAU_M * Math.log(1 - f);
}
