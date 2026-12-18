// Crest exposure (TDD P3.2): how far the terrain at p stands above the mean
// height on a 120 m ring around it, normalized to [-1, 1].

import type { Heightfield, Vec2 } from '../../contracts/world';
import {
  EXPOSURE_RING_M,
  EXPOSURE_RING_POINTS,
  EXPOSURE_SCALE_M,
  WORLD_SIZE_M,
} from '../constants';
import { heightAt } from '../hf';
import { clamp } from '../math';

const DEG_TO_RAD = Math.PI / 180;

export function crestExposure(hf: Heightfield, pos: Vec2): number {
  const here = heightAt(hf, pos.e, pos.n);
  let sum = 0;
  for (let k = 0; k < EXPOSURE_RING_POINTS; k++) {
    const bearingDeg = (360 * k) / EXPOSURE_RING_POINTS;
    const bearingRad = bearingDeg * DEG_TO_RAD;
    const e = clamp(pos.e + Math.sin(bearingRad) * EXPOSURE_RING_M, 0, WORLD_SIZE_M);
    const n = clamp(pos.n + Math.cos(bearingRad) * EXPOSURE_RING_M, 0, WORLD_SIZE_M);
    sum += heightAt(hf, e, n);
  }
  const mean = sum / EXPOSURE_RING_POINTS;
  return clamp((here - mean) / EXPOSURE_SCALE_M, -1, 1);
}
