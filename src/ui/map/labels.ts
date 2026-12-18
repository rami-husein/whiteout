// Greedy label placement (TDD P2.4, P2-A9, P2-T07). Pure functions over
// axis-aligned screen-pixel boxes: no DOM and no world/player state.

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type LabelKind =
  | 'summit'
  | 'tarn'
  | 'hut'
  | 'ridge'
  | 'saddle'
  | 'stream'
  | 'contour'
  | 'grid'
  | 'ruler'
  | 'fix';

export interface LabelBox extends Box {
  text: string;
  kind: LabelKind;
  /** Lower number = higher priority. */
  priority: number;
  featureId?: string;
}

export function boxesOverlap(a: Box, b: Box, padPx = 0): boolean {
  return (
    a.x < b.x + b.width + padPx &&
    a.x + a.width + padPx > b.x &&
    a.y < b.y + b.height + padPx &&
    a.y + a.height + padPx > b.y
  );
}

/**
 * Places labels greedily in priority order. Candidates are sorted by
 * priority (stable on input order), and a candidate that overlaps any already
 * placed label (or pinned obstacle) is dropped, never overlapped.
 */
export function placeLabels(
  candidates: readonly LabelBox[],
  pinned: readonly Box[] = [],
  gapPx = 0,
): LabelBox[] {
  const ordered = candidates
    .map((box, index) => ({ box, index }))
    .sort((a, b) => a.box.priority - b.box.priority || a.index - b.index);
  const placed: LabelBox[] = [];
  const obstacles: Box[] = pinned.slice();
  for (const entry of ordered) {
    const box = entry.box;
    let collides = false;
    for (const other of obstacles) {
      if (boxesOverlap(box, other, gapPx)) {
        collides = true;
        break;
      }
    }
    if (!collides) {
      for (const other of placed) {
        if (boxesOverlap(box, other, gapPx)) {
          collides = true;
          break;
        }
      }
    }
    if (!collides) {
      placed.push(box);
      obstacles.push(box);
    }
  }
  return placed;
}

/** Returns true when every pair of boxes is disjoint (edges may touch). */
export function labelsDoNotOverlap(boxes: readonly Box[]): boolean {
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    if (a === undefined) continue;
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      if (b === undefined) continue;
      if (boxesOverlap(a, b)) return false;
    }
  }
  return true;
}
