// Top-down hillshade preview PNG writer (test/dev tool only).
// Light: azimuth 315 degrees (northwest), elevation 45 degrees.
// Sea: flat blue-grey. Peaks are marked with a 5x5 red square.

import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import type { Heightfield } from '../src/contracts/world';
import { HF_OFFSET_M, HF_UNIT_M } from '../src/core/constants';
import { computeProminence, type ProminencePeak } from '../src/core/worldgen/prominence';

const LIGHT_AZ_DEG = 315;
const LIGHT_ELEV_DEG = 45;
const DEG_TO_RAD = Math.PI / 180;
const SEA_RGB: [number, number, number] = [111, 127, 140];
const PEAK_RGB: [number, number, number] = [220, 30, 30];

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

export function writeHillshadePng(
  hf: Heightfield,
  outputPath: string,
  peakThresholdM: number,
): void {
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

  writeFileSync(outputPath, encodePngRgb(width, height, rgb));
}
