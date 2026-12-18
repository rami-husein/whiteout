import { describe, expect, it } from 'vitest';
import {
  boxesOverlap,
  labelsDoNotOverlap,
  placeLabels,
  type LabelBox,
  type LabelKind,
} from '../../src/ui/map/labels';

function box(
  id: number,
  priority: number,
  x: number,
  y: number,
  kind: LabelKind = 'summit',
): LabelBox {
  return {
    x,
    y,
    width: 40,
    height: 16,
    text: `label-${id}`,
    kind,
    priority,
    featureId: `f-${id}`,
  };
}

describe('map label placement (P2-A9, P2-T07)', () => {
  it('never returns overlapping labels for a dense deterministic layout', () => {
    const candidates: LabelBox[] = [];
    let seed = 1234567;
    const next = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 300; i++) {
      const priority = 10 + (i % 7) * 10;
      candidates.push(
        box(i, priority, Math.floor(next() * 500), Math.floor(next() * 300)),
      );
    }
    const placed = placeLabels(candidates);
    expect(placed.length).toBeGreaterThan(10);
    expect(labelsDoNotOverlap(placed)).toBe(true);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        if (a === undefined || b === undefined) continue;
        expect(boxesOverlap(a, b)).toBe(false);
      }
    }
  });

  it('respects priority order: a lower-priority colliding label is dropped', () => {
    const high = box(1, 10, 100, 100);
    const low = box(2, 20, 110, 105);
    const lowElsewhere = box(3, 20, 400, 400);
    const placed = placeLabels([low, lowElsewhere, high]);
    expect(placed.map((b) => b.text)).toContain('label-1');
    expect(placed.map((b) => b.text)).toContain('label-3');
    expect(placed.map((b) => b.text)).not.toContain('label-2');
  });

  it('same priority falls back to input order', () => {
    const first = box(1, 30, 0, 0);
    const second = box(2, 30, 5, 5);
    const placed = placeLabels([first, second]);
    expect(placed.map((b) => b.text)).toEqual(['label-1']);
  });

  it('drops labels colliding with pinned obstacles and honours the gap', () => {
    const pinned = [{ x: 100, y: 100, width: 60, height: 30 }];
    const overlapping = box(1, 1, 120, 110);
    const outside = box(2, 2, 200, 200);
    const placed = placeLabels([overlapping, outside], pinned, 2);
    expect(placed.map((b) => b.text)).toEqual(['label-2']);
  });

  it('allows labels whose edges only touch', () => {
    const a = box(1, 10, 0, 0);
    const b = box(2, 20, 40, 0);
    expect(boxesOverlap(a, b)).toBe(false);
    expect(placeLabels([a, b]).length).toBe(2);
  });
});
