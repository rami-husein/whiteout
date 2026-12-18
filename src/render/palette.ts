// Art direction tokens (TDD 1.10, P1.3). Hue in degrees, saturation and lightness in 0..1.

import * as THREE from 'three';

import { Surface } from '../contracts/world';
import { clamp } from '../core/math';

export type Hsl = readonly [h: number, s: number, l: number];

export const FOG: Hsl = [205, 0.07, 0.74];
export const GRASS: Hsl = [95, 0.12, 0.3];
export const ROCK: Hsl = [210, 0.06, 0.32];
export const SCREE: Hsl = [40, 0.05, 0.36];
export const BOG: Hsl = [80, 0.1, 0.22];
export const SNOW: Hsl = [210, 0.04, 0.62];
export const WATER: Hsl = [205, 0.1, 0.2];
export const WARM: Hsl = [32, 0.9, 0.58];

// The palette values are display (sRGB) values. three's Color works in linear space,
// so convert from SRGBColorSpace; the renderer converts back to sRGB on output.
export const FOG_COLOR: THREE.Color = new THREE.Color().setHSL(
  FOG[0] / 360,
  FOG[1],
  FOG[2],
  THREE.SRGBColorSpace,
);

function hue2rgb(q: number, p: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return q + (p - q) * 6 * tt;
  if (tt < 1 / 2) return p;
  if (tt < 2 / 3) return q + (p - q) * (2 / 3 - tt) * 6;
  return q;
}

/** HSL (hue degrees, s/l 0..1) to RGB in 0..1. No colour-space conversion. */
export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((((h % 360) + 360) % 360) / 360);
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);
  if (sn === 0) return [ln, ln, ln];
  const p = ln <= 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const q = 2 * ln - p;
  return [hue2rgb(q, p, hn + 1 / 3), hue2rgb(q, p, hn), hue2rgb(q, p, hn - 1 / 3)];
}

/** Terrain surface colour token (TDD 1.10). */
export function surfaceColor(surface: Surface): [number, number, number] {
  let token: Hsl;
  switch (surface) {
    case Surface.Grass:
      token = GRASS;
      break;
    case Surface.Scree:
      token = SCREE;
      break;
    case Surface.Rock:
      token = ROCK;
      break;
    case Surface.Bog:
      token = BOG;
      break;
    case Surface.Snow:
      token = SNOW;
      break;
    case Surface.Ford:
      token = WATER;
      break;
    case Surface.Shore:
      token = SCREE;
      break;
    default:
      token = GRASS;
      break;
  }
  return [token[0], token[1], token[2]];
}
