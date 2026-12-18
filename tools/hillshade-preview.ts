// Top-down hillshade preview PNG writer (test/dev tool only).
// Light: azimuth 315 degrees (northwest), elevation 45 degrees.
// Sea: flat blue-grey. Streams: blue. Lakes: darker blue. Peaks: 5x5 red square.

import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import type { Heightfield, Polyline, World } from '../src/contracts/world';
import { HF_OFFSET_M, HF_UNIT_M } from '../src/core/constants';
import { computeProminence, type ProminencePeak } from '../src/core/worldgen/prominence';

const LIGHT_AZ_DEG = 315;
const LIGHT_ELEV_DEG = 45;
const DEG_TO_RAD = Math.PI / 180;
const SEA_RGB: [number, number, number] = [111, 127, 140];
const PEAK_RGB: [number, number, number] = [220, 30, 30];
const LAKE_RGB: [number, number, number] = [24, 72, 138];
const STREAM_RGB: [number, number, number] = [48, 140, 224];

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i] as number;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBuf, Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePngRgb(width: number, height: number, rgb: Uint8Array): Buffer {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

export function computePreviewPeaks(hf: Heightfield): ProminencePeak[] {
  return computeProminence(hf).peaks;
}

function buildHillshadeRgb(hf: Heightfield): Uint8Array {
  const n = hf.n;
  const width = n;
  const height = n;
  const rgb = new Uint8Array(width * height * 3);
  const az = LIGHT_AZ_DEG * DEG_TO_RAD;
  const elev = LIGHT_ELEV_DEG * DEG_TO_RAD;
  const lx = Math.sin(az) * Math.cos(elev);
  const ly = Math.cos(az) * Math.cos(elev);
  const lz = Math.sin(elev);

  const heightAt = (i: number, j: number): number => {
    const ci = i < 0 ? 0 : i >= n ? n - 1 : i;
    const cj = j < 0 ? 0 : j >= n ? n - 1 : j;
    return (hf.data[cj * n + ci] as number) * HF_UNIT_M - HF_OFFSET_M;
  };

  for (let y = 0; y < height; y++) {
    const j = n - 1 - y; // north up
    for (let i = 0; i < width; i++) {
      const h = heightAt(i, j);
      const off = (y * width + i) * 3;
      if (h <= 0) {
        rgb[off] = SEA_RGB[0];
        rgb[off + 1] = SEA_RGB[1];
        rgb[off + 2] = SEA_RGB[2];
        continue;
      }
      const dzdx = (heightAt(i + 1, j) - heightAt(i - 1, j)) / (2 * hf.cellM);
      const dzdy = (heightAt(i, j + 1) - heightAt(i, j - 1)) / (2 * hf.cellM);
      const nx = -dzdx;
      const ny = -dzdy;
      const nz = 1;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const dot = (nx * lx + ny * ly + nz * lz) * invLen;
      const shade = Math.max(0, dot);
      const base = 40 + 205 * shade;
      rgb[off] = Math.min(255, Math.round(base * 0.96));
      rgb[off + 1] = Math.min(255, Math.round(base * 0.98));
      rgb[off + 2] = Math.min(255, Math.round(Math.min(255, base * 1.03)));
    }
  }
  return rgb;
}

function drawPeaks(hf: Heightfield, rgb: Uint8Array, peakThresholdM: number): void {
  const n = hf.n;
  const width = n;
  const height = n;
  const peaks = computePreviewPeaks(hf);
  for (const pk of peaks) {
    if (pk.prominenceM < peakThresholdM) continue;
    const pi = pk.cell % n;
    const pj = Math.floor(pk.cell / n);
    const py = n - 1 - pj;
    for (let dy = -2; dy <= 2; dy++) {
      const yy = py + dy;
      if (yy < 0 || yy >= height) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const xx = pi + dx;
        if (xx < 0 || xx >= width) continue;
        const off = (yy * width + xx) * 3;
        rgb[off] = PEAK_RGB[0];
        rgb[off + 1] = PEAK_RGB[1];
        rgb[off + 2] = PEAK_RGB[2];
      }
    }
  }
}

export function writeHillshadePng(
  hf: Heightfield,
  outputPath: string,
  peakThresholdM: number,
): void {
  const rgb = buildHillshadeRgb(hf);
  drawPeaks(hf, rgb, peakThresholdM);
  writeFileSync(outputPath, encodePngRgb(hf.n, hf.n, rgb));
}

function pointInPolyline(px: number, py: number, pts: Float32Array): boolean {
  const count = pts.length / 2;
  let inside = false;
  for (let a = 0, b = count - 1; a < count; b = a++) {
    const ax = pts[a * 2] as number;
    const ay = pts[a * 2 + 1] as number;
    const bx = pts[b * 2] as number;
    const by = pts[b * 2 + 1] as number;
    if (ay > py !== by > py) {
      const xCross = ((bx - ax) * (py - ay)) / (by - ay) + ax;
      if (px < xCross) {
        inside = !inside;
      }
    }
  }
  return inside;
}

function distanceSqPointSegPx(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = 0;
  if (len2 > 0) {
    t = ((px - x1) * dx + (py - y1) * dy) / len2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const qx = px - (x1 + t * dx);
  const qy = py - (y1 + t * dy);
  return qx * qx + qy * qy;
}

function fillLake(rgb: Uint8Array, n: number, cellM: number, outline: Polyline): void {
  if (outline.pts.length < 6) return;
  let minE = Infinity;
  let maxE = -Infinity;
  let minN = Infinity;
  let maxN = -Infinity;
  for (let k = 0; k < outline.pts.length; k += 2) {
    const e = outline.pts[k] as number;
    const nn = outline.pts[k + 1] as number;
    if (e < minE) minE = e;
    if (e > maxE) maxE = e;
    if (nn < minN) minN = nn;
    if (nn > maxN) maxN = nn;
  }
  const iLo = Math.max(0, Math.floor(minE / cellM));
  const iHi = Math.min(n - 1, Math.ceil(maxE / cellM));
  const jLo = Math.max(0, Math.floor(minN / cellM));
  const jHi = Math.min(n - 1, Math.ceil(maxN / cellM));
  for (let j = jLo; j <= jHi; j++) {
    const N = j * cellM;
    const y = n - 1 - j;
    for (let i = iLo; i <= iHi; i++) {
      const E = i * cellM;
      if (pointInPolyline(E, N, outline.pts)) {
        const off = (y * n + i) * 3;
        rgb[off] = LAKE_RGB[0];
        rgb[off + 1] = LAKE_RGB[1];
        rgb[off + 2] = LAKE_RGB[2];
      }
    }
  }
}

function drawStreams(
  rgb: Uint8Array,
  n: number,
  cellM: number,
  streams: readonly Polyline[],
  widths: readonly number[],
): void {
  for (let p = 0; p < streams.length; p++) {
    const poly = streams[p];
    if (poly === undefined || poly.pts.length < 4) continue;
    const widthPx = Math.max(0.7, (widths[p] ?? 2) / (2 * cellM));
    const radius2 = widthPx * widthPx;
    const pts = poly.pts;
    for (let k = 0; k + 3 < pts.length; k += 2) {
      const x1 = (pts[k] as number) / cellM;
      const y1 = n - 1 - (pts[k + 1] as number) / cellM;
      const x2 = (pts[k + 2] as number) / cellM;
      const y2 = n - 1 - (pts[k + 3] as number) / cellM;
      const xLo = Math.max(0, Math.floor(Math.min(x1, x2) - widthPx - 1));
      const xHi = Math.min(n - 1, Math.ceil(Math.max(x1, x2) + widthPx + 1));
      const yLo = Math.max(0, Math.floor(Math.min(y1, y2) - widthPx - 1));
      const yHi = Math.min(n - 1, Math.ceil(Math.max(y1, y2) + widthPx + 1));
      for (let y = yLo; y <= yHi; y++) {
        for (let x = xLo; x <= xHi; x++) {
          if (distanceSqPointSegPx(x, y, x1, y1, x2, y2) <= radius2) {
            const off = (y * n + x) * 3;
            rgb[off] = STREAM_RGB[0];
            rgb[off + 1] = STREAM_RGB[1];
            rgb[off + 2] = STREAM_RGB[2];
          }
        }
      }
    }
  }
}

export function writeWorldPreviewPng(
  world: World,
  outputPath: string,
  peakThresholdM: number,
): void {
  const rgb = buildHillshadeRgb(world.hf);
  for (const lake of world.lakes) {
    fillLake(rgb, world.hf.n, world.hf.cellM, lake.outline);
  }
  drawStreams(rgb, world.hf.n, world.hf.cellM, world.streams, world.streamWidthM);
  drawPeaks(world.hf, rgb, peakThresholdM);
  writeFileSync(outputPath, encodePngRgb(world.hf.n, world.hf.n, rgb));
}
