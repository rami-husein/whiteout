// Plain run result formatting (TDD P3.4, P3-T12, P3-T11).

import type { RunOutcome, SimView } from '../contracts/sim';
import type { Vec2 } from '../contracts/world';

export interface RunResult {
  outcome: RunOutcome;
  /** Rounded final distance to the door in metres. */
  distanceM: number;
  distanceText: string;
  timeS: number;
  timeText: string;
  /** Integer percent with sign, or null when pathM is 0 ("n/a"). */
  paceErrorPct: number | null;
  paceErrorText: string;
}

/** mm:ss (floors to whole seconds). */
export function formatTime(seconds: number): string {
  const wholeS = Math.max(0, Math.floor(seconds + 1e-6));
  const mm = Math.floor(wholeS / 60);
  const ss = wholeS % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/** (nominalM - pathM) / pathM * 100 rounded to an integer, or null if pathM is 0. */
export function paceErrorPercent(nominalM: number, pathM: number): number | null {
  if (!(pathM > 0) || !Number.isFinite(pathM) || !Number.isFinite(nominalM)) return null;
  const pct = Math.round(((nominalM - pathM) / pathM) * 100);
  return pct === 0 ? 0 : pct;
}

/** Integer percent with an explicit sign ("+4%", "-7%", "+0%") or "n/a". */
export function formatPaceErrorPercent(nominalM: number, pathM: number): string {
  const pct = paceErrorPercent(nominalM, pathM);
  if (pct === null) return 'n/a';
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

export function computeRunResult(view: SimView, door: Vec2): RunResult {
  if (view.ended === null) {
    throw new Error('computeRunResult: run has not ended');
  }
  const dE = view.pos.e - door.e;
  const dN = view.pos.n - door.n;
  const distanceM = Math.round(Math.sqrt(dE * dE + dN * dN));
  return {
    outcome: view.ended,
    distanceM,
    distanceText: `${distanceM} m`,
    timeS: view.tS,
    timeText: formatTime(view.tS),
    paceErrorPct: paceErrorPercent(view.nominalM, view.pathM),
    paceErrorText: formatPaceErrorPercent(view.nominalM, view.pathM),
  };
}
