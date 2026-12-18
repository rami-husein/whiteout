// Core noise facade over the vendored simplex-noise 4.0.3.
// Uses only determinism-safe operations (TDD 1.5).

import type { NoiseFunction2D } from '../vendor/simplex-noise/simplex-noise';

export { createNoise2D } from '../vendor/simplex-noise/simplex-noise';
export type { NoiseFunction2D } from '../vendor/simplex-noise/simplex-noise';

const FBM_GAIN = 0.5;

export function fbm(noise: NoiseFunction2D, x: number, y: number, octaves: number): number {
  let sum = 0;
  let norm = 0;
  let gain = 1;
  let freq = 1;
  for (let k = 0; k < octaves; k++) {
    sum += gain * noise(x * freq, y * freq);
    norm += gain;
    gain *= FBM_GAIN;
    freq *= 2;
  }
  return norm === 0 ? 0 : sum / norm;
}
