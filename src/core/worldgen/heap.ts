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
