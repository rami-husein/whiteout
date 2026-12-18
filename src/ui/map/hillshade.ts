// Hillshade bitmap (TDD P2.4, P2-T06). Pure, no DOM: safe in a Web Worker.
// Output is outN x outN (default 1600, 2 m per pixel). Row 0 is the NORTH edge
// so the map renderer can blit it directly. Light azimuth is clockwise from
// north (315 = north-west).

import type { Heightfield } from '../../contracts/world';
import { HF_UNIT_M, SEA_LEVEL_M, WORLD_SIZE_M } from '../../core/constants';
import { heightAt } from '../../core/hf';

const DEFAULT_OUT_N = 1600;
const DEFAULT_AZIMUTH_DEG = 315;
const DEFAULT_ELEVATION_DEG = 45;
const DEG_TO_RAD = Math.PI / 180;
const CENTRAL_HALF_STEP_M = 2;

export interface HillshadeOptions {
  azimuthDeg?: number;
  elevationDeg?: number;
  outN?: number;
}

interface Light {
  lx: number;
  ly: number;
  lz: number;
  flatValue: number;
}

function makeLight(azimuthDeg: number, elevationDeg: number): Light {
  const az = azimuthDeg * DEG_TO_RAD;
  const el = elevationDeg * DEG_TO_RAD;
  const lx = Math.sin(az) * Math.cos(el); // east component
  const ly = Math.cos(az) * Math.cos(el); // north component
  const lz = Math.sin(el); // up component
  const flatShade = Math.max(0, lz);
  return { lx, ly, lz, flatValue: Math.round(255 * flatShade) };
}

function shadeValue(dhDe: number, dhDn: number, light: Light): number {
  // Normal n = normalize(-dh/de, -dh/dn, 1); dot with L.
  const invLen = 1 / Math.sqrt(dhDe * dhDe + dhDn * dhDn + 1);
  const dot = (-dhDe * light.lx - dhDn * light.ly + light.lz) * invLen;
  const shade = dot < 0 ? 0 : dot;
  return Math.round(255 * shade);
}

export function computeHillshade(hf: Heightfield, opts: HillshadeOptions = {}): Uint8Array {
  const azimuthDeg = opts.azimuthDeg ?? DEFAULT_AZIMUTH_DEG;
  const elevationDeg = opts.elevationDeg ?? DEFAULT_ELEVATION_DEG;
  const outN = opts.outN ?? DEFAULT_OUT_N;
  const light = makeLight(azimuthDeg, elevationDeg);
  const out = new Uint8Array(outN * outN);
  const pixelM = WORLD_SIZE_M / outN;

  // Fast path: at the default 1600 px, pixel centres land on the 2 m grid and
  // the 2 m central-difference samples are exactly neighbouring pixel centres.
  // Sample three rows at a time (outN + 2 wide) and share them across pixels.
  if (pixelM === CENTRAL_HALF_STEP_M) {
    const rowLen = outN + 2;
    const data = hf.data;
    const hfN = hf.n;
    const maxCell = hfN - 1;
    const invCellM = 1 / hf.cellM;

    // Precompute the bilinear column mapping for the outN + 2 samples per row;
    // the x positions are identical for every row.
    const colA = new Int32Array(rowLen);
    const colB = new Int32Array(rowLen);
    const colT = new Float64Array(rowLen);
    for (let k = 0; k < rowLen; k++) {
      const e = (k - 1 + 0.5) * 2;
      let ec = e * invCellM;
      if (ec < 0) ec = 0;
      else if (ec > maxCell) ec = maxCell;
      const i0 = Math.floor(ec);
      const i1 = i0 + 1 > maxCell ? maxCell : i0 + 1;
      colA[k] = i0;
      colB[k] = i1;
      colT[k] = ec - i0;
    }

    const sampleRow = (row: number): Float32Array => {
      const n = WORLD_SIZE_M - (row + 0.5) * 2;
      let nc = n * invCellM;
      if (nc < 0) nc = 0;
      else if (nc > maxCell) nc = maxCell;
      const j0 = Math.floor(nc);
      const j1 = j0 + 1 > maxCell ? maxCell : j0 + 1;
      const ty = nc - j0;
      const base0 = j0 * hfN;
      const base1 = j1 * hfN;
      const vals = new Float32Array(rowLen);
      for (let k = 0; k < rowLen; k++) {
        const a = data[base0 + colA[k]];
        const b = data[base0 + colB[k]];
        const top = a + (b - a) * colT[k];
        const c = data[base1 + colA[k]];
        const d = data[base1 + colB[k]];
        const bottom = c + (d - c) * colT[k];
        const raw = top + (bottom - top) * ty;
        vals[k] = raw * HF_UNIT_M - hf.offsetM;
      }
      return vals;
    };

    let prev = sampleRow(-1); // north neighbour of row 0
    let cur = sampleRow(0);
    let next = sampleRow(1);
    const stepM = 2 * CENTRAL_HALF_STEP_M;
    const flat = light.flatValue;

    for (let y = 0; y < outN; y++) {
      const rowOff = y * outN;
      for (let x = 0; x < outN; x++) {
        const h = cur[x + 1];
        if (h <= SEA_LEVEL_M) {
          out[rowOff + x] = flat;
          continue;
        }
        const dhDe = (cur[x + 2] - cur[x]) / stepM;
        const dhDn = (prev[x + 1] - next[x + 1]) / stepM;
        out[rowOff + x] = shadeValue(dhDe, dhDn, light);
      }
      if (y + 1 < outN) {
        prev = cur;
        cur = next;
        next = sampleRow(y + 2);
      }
    }
    return out;
  }

  // General path for non-default resolutions: sample at the exact pixel centre
  // with a fixed 2 m central-difference half-step.
  const flat = light.flatValue;
  for (let y = 0; y < outN; y++) {
    const n = WORLD_SIZE_M - (y + 0.5) * pixelM;
    const rowOff = y * outN;
    for (let x = 0; x < outN; x++) {
      const e = (x + 0.5) * pixelM;
      const h = heightAt(hf, e, n);
      if (h <= SEA_LEVEL_M) {
        out[rowOff + x] = flat;
        continue;
      }
      const dhDe =
        (heightAt(hf, e + CENTRAL_HALF_STEP_M, n) - heightAt(hf, e - CENTRAL_HALF_STEP_M, n)) /
        (2 * CENTRAL_HALF_STEP_M);
      const dhDn =
        (heightAt(hf, e, n + CENTRAL_HALF_STEP_M) - heightAt(hf, e, n - CENTRAL_HALF_STEP_M)) /
        (2 * CENTRAL_HALF_STEP_M);
      out[rowOff + x] = shadeValue(dhDe, dhDn, light);
    }
  }
  return out;
}
