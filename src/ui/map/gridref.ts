// Grid reference (TDD P2.4, P2-A5): 500 m squares, columns A..G from the west
// edge and rows 1..7 from the north edge. Column G and row 7 are partial
// (3000-3200 m).

import type { Vec2 } from '../../contracts/world';
import { GRID_SQUARE_M, WORLD_SIZE_M } from '../../core/constants';

const COLUMN_LABELS = 'ABCDEFG';
const MAX_INDEX = 6;
const SIDE_M = WORLD_SIZE_M;

function clampIndex(v: number): number {
  if (v < 0) return 0;
  if (v > MAX_INDEX) return MAX_INDEX;
  return v;
}

export function gridRef(p: Vec2): string {
  // Clamp the point into [0, 3200) so edge and off-map points land in the
  // last valid square instead of producing out-of-range labels.
  const eM = p.e < 0 ? 0 : p.e >= SIDE_M ? SIDE_M - 1e-6 : p.e;
  const nM = p.n < 0 ? 0 : p.n >= SIDE_M ? SIDE_M - 1e-6 : p.n;
  const col = clampIndex(Math.floor(eM / GRID_SQUARE_M));
  const rowFromNorth = clampIndex(Math.floor((SIDE_M - nM) / GRID_SQUARE_M));
  return `${COLUMN_LABELS[col]}${rowFromNorth + 1}`;
}
