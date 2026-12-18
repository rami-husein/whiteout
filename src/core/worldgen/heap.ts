// Binary min-heap keyed by (key, cell) used by Priority-Flood (TDD P2.1).
// Determinism-safe operations only: ties are broken by ascending cell index.

export interface HeapEntry {
  key: number;
  cell: number;
}

export class MinHeap {
  private keys: Int32Array;
  private cells: Int32Array;
  private count = 0;
  lastKey = 0;

  constructor(capacity: number) {
    const cap = capacity > 0 ? capacity : 1;
    this.keys = new Int32Array(cap);
    this.cells = new Int32Array(cap);
  }

  get size(): number {
    return this.count;
  }

  private grow(): void {
    const nextCap = this.keys.length * 2;
    const nextKeys = new Int32Array(nextCap);
    const nextCells = new Int32Array(nextCap);
    nextKeys.set(this.keys.subarray(0, this.count));
    nextCells.set(this.cells.subarray(0, this.count));
    this.keys = nextKeys;
    this.cells = nextCells;
  }

  push(key: number, cell: number): void {
    if (this.count === this.keys.length) {
      this.grow();
    }
    let pos = this.count;
    this.count++;
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      const pk = this.keys[parent] as number;
      const pc = this.cells[parent] as number;
      if (key > pk || (key === pk && cell >= pc)) {
        break;
      }
      this.keys[pos] = pk;
      this.cells[pos] = pc;
      pos = parent;
    }
    this.keys[pos] = key;
    this.cells[pos] = cell;
  }

  /** Removes the minimum entry and returns its cell, with key in lastKey. Returns -1 when empty. */
  popCell(): number {
    if (this.count === 0) {
      return -1;
    }
    const topKey = this.keys[0] as number;
    const topCell = this.cells[0] as number;
    this.lastKey = topKey;
    this.count--;
    if (this.count > 0) {
      const key = this.keys[this.count] as number;
      const cell = this.cells[this.count] as number;
      let pos = 0;
      const n = this.count;
      while (true) {
        const left = pos * 2 + 1;
        if (left >= n) {
          break;
        }
        const right = left + 1;
        let child = left;
        if (right < n) {
          const lk = this.keys[left] as number;
          const lc = this.cells[left] as number;
          const rk = this.keys[right] as number;
          const rc = this.cells[right] as number;
          if (rk < lk || (rk === lk && rc < lc)) {
            child = right;
          }
        }
        const ck = this.keys[child] as number;
        const cc = this.cells[child] as number;
        if (key < ck || (key === ck && cell <= cc)) {
          break;
        }
        this.keys[pos] = ck;
        this.cells[pos] = cc;
        pos = child;
      }
      this.keys[pos] = key;
      this.cells[pos] = cell;
    }
    return topCell;
  }

  pop(): HeapEntry | null {
    const cell = this.popCell();
    if (cell < 0) {
      return null;
    }
    return { key: this.lastKey, cell };
  }
}

export interface MaxHeapEntry {
  key: number;
  steps: number;
  cell: number;
}

function maxComesBefore(
  k: number,
  s: number,
  c: number,
  pk: number,
  ps: number,
  pc: number,
): boolean {
  if (k !== pk) {
    return k > pk;
  }
  if (s !== ps) {
    return s < ps;
  }
  return c < pc;
}

/**
 * Binary max-heap keyed by (key descending, steps ascending, cell ascending)
 * for the maximin ridge path search (ADR 0011). Integer keys only; ties are
 * broken by lower step count, then lower cell index.
 */
export class MaxHeap {
  private keys: Int32Array;
  private stepCounts: Int32Array;
  private cells: Int32Array;
  private count = 0;

  constructor(capacity: number) {
    const cap = capacity > 0 ? capacity : 1;
    this.keys = new Int32Array(cap);
    this.stepCounts = new Int32Array(cap);
    this.cells = new Int32Array(cap);
  }

  get size(): number {
    return this.count;
  }

  private grow(): void {
    const nextCap = this.keys.length * 2;
    const nextKeys = new Int32Array(nextCap);
    const nextSteps = new Int32Array(nextCap);
    const nextCells = new Int32Array(nextCap);
    nextKeys.set(this.keys.subarray(0, this.count));
    nextSteps.set(this.stepCounts.subarray(0, this.count));
    nextCells.set(this.cells.subarray(0, this.count));
    this.keys = nextKeys;
    this.stepCounts = nextSteps;
    this.cells = nextCells;
  }

  push(key: number, steps: number, cell: number): void {
    if (this.count === this.keys.length) {
      this.grow();
    }
    let pos = this.count;
    this.count++;
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      const pk = this.keys[parent] as number;
      const ps = this.stepCounts[parent] as number;
      const pc = this.cells[parent] as number;
      if (maxComesBefore(key, steps, cell, pk, ps, pc)) {
        this.keys[pos] = pk;
        this.stepCounts[pos] = ps;
        this.cells[pos] = pc;
        pos = parent;
      } else {
        break;
      }
    }
    this.keys[pos] = key;
    this.stepCounts[pos] = steps;
    this.cells[pos] = cell;
  }

  pop(): MaxHeapEntry | null {
    if (this.count === 0) {
      return null;
    }
    const entry: MaxHeapEntry = {
      key: this.keys[0] as number,
      steps: this.stepCounts[0] as number,
      cell: this.cells[0] as number,
    };
    this.count--;
    if (this.count > 0) {
      const key = this.keys[this.count] as number;
      const steps = this.stepCounts[this.count] as number;
      const cell = this.cells[this.count] as number;
      let pos = 0;
      const n = this.count;
      while (true) {
        const left = pos * 2 + 1;
        if (left >= n) {
          break;
        }
        const right = left + 1;
        let child = left;
        if (right < n) {
          const lk = this.keys[left] as number;
          const ls = this.stepCounts[left] as number;
          const lc = this.cells[left] as number;
          const rk = this.keys[right] as number;
          const rs = this.stepCounts[right] as number;
          const rc = this.cells[right] as number;
          if (maxComesBefore(rk, rs, rc, lk, ls, lc)) {
            child = right;
          }
        }
        const ck = this.keys[child] as number;
        const cs = this.stepCounts[child] as number;
        const cc = this.cells[child] as number;
        if (maxComesBefore(key, steps, cell, ck, cs, cc)) {
          break;
        }
        this.keys[pos] = ck;
        this.stepCounts[pos] = cs;
        this.cells[pos] = cc;
        pos = child;
      }
      this.keys[pos] = key;
      this.stepCounts[pos] = steps;
      this.cells[pos] = cell;
    }
    return entry;
  }
}
