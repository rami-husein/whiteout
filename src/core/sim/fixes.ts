// Pencil fixes (TDD P2.5, P2-A7): up to MAX_FIXES marks, each remembering the
// true position at the moment it was placed.

import type { Fix } from '../../contracts/sim';
import type { Vec2 } from '../../contracts/world';
import { MAX_FIXES } from '../constants';

export function cloneFix(fix: Fix): Fix {
  return {
    tS: fix.tS,
    mark: { e: fix.mark.e, n: fix.mark.n },
    truth: { e: fix.truth.e, n: fix.truth.n },
  };
}

export function cloneFixes(fixes: readonly Fix[]): Fix[] {
  return fixes.map(cloneFix);
}

// Adds a fix unless MAX_FIXES is reached; returns the stored fix or null.
export function addFix(
  fixes: Fix[],
  tS: number,
  mark: Vec2,
  truth: Vec2,
): Fix | null {
  if (fixes.length >= MAX_FIXES) {
    return null;
  }
  const fix: Fix = {
    tS,
    mark: { e: mark.e, n: mark.n },
    truth: { e: truth.e, n: truth.n },
  };
  fixes.push(fix);
  return fix;
}

// Removes the last fix; returns true if one was removed.
export function removeLastFix(fixes: Fix[]): boolean {
  if (fixes.length === 0) {
    return false;
  }
  fixes.pop();
  return true;
}
