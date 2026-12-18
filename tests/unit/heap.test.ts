import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { MinHeap } from '../../src/core/worldgen/heap';

interface Pair {
  key: number;
  cell: number;
}

function comparePairs(a: Pair, b: Pair): number {
  return a.key !== b.key ? a.key - b.key : a.cell - b.cell;
}

describe('binary min-heap (TDD P2.1 step 2)', () => {
  it('pops entries in (key, cell) order on random input', () => {
    for (let seed = 0; seed < 5; seed++) {
      const rng = new Rng('heap-test-' + seed);
      const count = 400;
      const input: Pair[] = [];
      for (let cell = 0; cell < count; cell++) {
        input.push({ key: rng.int(0, 25), cell });
      }
      rng.shuffle(input);
      const heap = new MinHeap(4); // also exercises growth
      for (const p of input) {
        heap.push(p.key, p.cell);
      }
      expect(heap.size).toBe(count);
      const popped: Pair[] = [];
      while (heap.size > 0) {
        const entry = heap.pop();
        expect(entry).not.toBeNull();
        if (entry !== null) {
          popped.push(entry);
        }
      }
      const expected = input.slice().sort(comparePairs);
      expect(popped).toEqual(expected);
      expect(heap.pop()).toBeNull();
    }
  });

  it('breaks equal keys by ascending cell index regardless of push order', () => {
    const heap = new MinHeap(8);
    const cells = [42, 7, 99, 0, 13, 7 + 1];
    for (const cell of cells) {
      heap.push(100, cell);
    }
    const popped: number[] = [];
    while (heap.size > 0) {
      const cell = heap.popCell();
      expect(heap.lastKey).toBe(100);
      popped.push(cell);
    }
    expect(popped).toEqual(cells.slice().sort((a, b) => a - b));
  });

  it('lastKey matches the popped entry key', () => {
    const heap = new MinHeap(4);
    heap.push(9, 3);
    heap.push(4, 5);
    heap.push(4, 2);
    heap.push(11, 0);
    const entries = [heap.pop()?.key, heap.pop()?.key, heap.pop()?.key, heap.pop()?.key];
    expect(entries).toEqual([4, 4, 9, 11]);
  });
});
