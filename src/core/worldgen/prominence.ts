// Prominence tree (TDD P2.2, P5.1). Determinism-safe operations only (TDD 1.5.1).
// Integer heights (1/16 m units) throughout; every tie is broken by cell index.

import type { Heightfield } from '../../contracts/world';
import { HF_OFFSET_M, HF_UNIT_M, PEAK_MIN_HEIGHT_M, SEA_LEVEL_M } from '../constants';
import { quantizeHeightM } from '../hf';

export interface ProminencePeak {
  cell: number;
  heightM: number;
  prominenceM: number;
  colCell: number;
}

const HEIGHT_BUCKETS = 65536;

function findRoot(parent: Int32Array, x: number): number {
  let r = x;
  while (parent[r] !== r) {
    r = parent[r] as number;
  }
  let cur = x;
  while (parent[cur] !== cur) {
    const next = parent[cur] as number;
    parent[cur] = r;
    cur = next;
  }
  return r;
}

export function computeProminence(
  hf: Heightfield,
  minPeakHeightM = PEAK_MIN_HEIGHT_M,
): { peaks: ProminencePeak[] } {
  const n = hf.n;
  const totalCells = n * n;
  const data = hf.data;
  const minLandData = quantizeHeightM(SEA_LEVEL_M) + 1;

  // Counting sort over Uint16 heights: buckets hold cells in ascending index order.
  const counts = new Uint32Array(HEIGHT_BUCKETS);
  for (let cell = 0; cell < totalCells; cell++) {
    const d = data[cell] as number;
    if (d >= minLandData) {
      counts[d] = (counts[d] as number) + 1;
    }
  }
  const starts = new Uint32Array(HEIGHT_BUCKETS);
  let running = 0;
  for (let d = 0; d < HEIGHT_BUCKETS; d++) {
    starts[d] = running;
    running += counts[d] as number;
  }
  const cursor = starts.slice();
  const order = new Uint32Array(running);
  for (let cell = 0; cell < totalCells; cell++) {
    const d = data[cell] as number;
    if (d >= minLandData) {
      const pos = cursor[d] as number;
      order[pos] = cell;
      cursor[d] = pos + 1;
    }
  }

  const parent = new Int32Array(totalCells).fill(-1);
  const peakOf = new Int32Array(totalCells).fill(-1);
  const peakCol = new Int32Array(totalCells).fill(-1);
  const peakPromData = new Int32Array(totalCells);
  const candidateCells: number[] = [];

  // Sweep from highest to lowest, and by ascending index within equal heights.
  for (let d = HEIGHT_BUCKETS - 1; d >= minLandData; d--) {
    const start = starts[d] as number;
    const end = start + (counts[d] as number);
    for (let q = start; q < end; q++) {
      const cell = order[q] as number;
      const j = Math.floor(cell / n);
      const i = cell - j * n;

      let isMax = true;
      for (let dj = -1; dj <= 1 && isMax; dj++) {
        const nj = j + dj;
        if (nj < 0 || nj >= n) {
          continue;
        }
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) {
            continue;
          }
          const ni = i + di;
          if (ni < 0 || ni >= n) {
            continue;
          }
          const nb = nj * n + ni;
          const nd = data[nb] as number;
          if (nd > d || (nd === d && nb < cell)) {
            isMax = false;
            break;
          }
        }
      }

      parent[cell] = cell;
      if (isMax) {
        peakOf[cell] = cell;
        const heightM = d * HF_UNIT_M - HF_OFFSET_M;
        if (heightM >= minPeakHeightM) {
          candidateCells.push(cell);
        }
      } else {
        peakOf[cell] = -1;
      }

      for (let dj = -1; dj <= 1; dj++) {
        const nj = j + dj;
        if (nj < 0 || nj >= n) {
          continue;
        }
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) {
            continue;
          }
          const ni = i + di;
          if (ni < 0 || ni >= n) {
            continue;
          }
          const nb = nj * n + ni;
          if (parent[nb] === -1) {
            continue;
          }
          const rn = findRoot(parent, nb);
          const rc = findRoot(parent, cell);
          if (rn === rc) {
            continue;
          }
          const pn = peakOf[rn] as number;
          const pc = peakOf[rc] as number;

          let highRoot: number;
          let highPeak: number;
          let lowRoot: number;
          let lowPeak: number;
          if (pn < 0) {
            highRoot = rc;
            highPeak = pc;
            lowRoot = rn;
            lowPeak = pn;
          } else if (pc < 0) {
            highRoot = rn;
            highPeak = pn;
            lowRoot = rc;
            lowPeak = pc;
          } else {
            const dn = data[pn] as number;
            const dc = data[pc] as number;
            const cWins = dc > dn || (dc === dn && pc < pn);
            if (cWins) {
              highRoot = rc;
              highPeak = pc;
              lowRoot = rn;
              lowPeak = pn;
            } else {
              highRoot = rn;
              highPeak = pn;
              lowRoot = rc;
              lowPeak = pc;
            }
          }

          if (lowPeak >= 0) {
            peakCol[lowPeak] = cell;
            peakPromData[lowPeak] = (data[lowPeak] as number) - d;
          }
          parent[lowRoot] = highRoot;
          peakOf[highRoot] = highPeak;
        }
      }
    }
  }

  const peaks: ProminencePeak[] = [];
  for (let k = 0; k < candidateCells.length; k++) {
    const cell = candidateCells[k] as number;
    const heightM = (data[cell] as number) * HF_UNIT_M - HF_OFFSET_M;
    const col = peakCol[cell] as number;
    if (col < 0) {
      // A component that never merged into a higher peak: prominence is its height above sea level.
      peaks.push({ cell, heightM, prominenceM: heightM, colCell: cell });
    } else {
      const prominenceM = (peakPromData[cell] as number) * HF_UNIT_M;
      peaks.push({ cell, heightM, prominenceM, colCell: col });
    }
  }
  return { peaks };
}
