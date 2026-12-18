// Offline audio analysis utilities for P3-T10 (FFT, spectral centroid, RMS,
// peak, dBFS). Pure TypeScript so tests, tools and app code can all use it.

const FRAME_SIZE = 2048;
const HOP_SIZE = 1024;
const SILENCE_POWER = 1e-12;

export function toDbfs(x: number): number {
  return x <= 0 ? -Infinity : 20 * Math.log10(x);
}

export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

export function peak(samples: Float32Array): number {
  let max = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i] ?? 0);
    if (a > max) max = a;
  }
  return max;
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; (j & bit) !== 0; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i] ?? 0;
      re[i] = re[j] ?? 0;
      re[j] = tr;
      const ti = im[i] ?? 0;
      im[i] = im[j] ?? 0;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wRe = Math.cos(angle);
    const wIm = Math.sin(angle);
    const half = len >> 1;
    for (let start = 0; start < n; start += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < half; k++) {
        const idxA = start + k;
        const idxB = idxA + half;
        const uRe = re[idxA] ?? 0;
        const uIm = im[idxA] ?? 0;
        const bRe = re[idxB] ?? 0;
        const bIm = im[idxB] ?? 0;
        const vRe = bRe * curRe - bIm * curIm;
        const vIm = bRe * curIm + bIm * curRe;
        re[idxA] = uRe + vRe;
        im[idxA] = uIm + vIm;
        re[idxB] = uRe - vRe;
        im[idxB] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

/**
 * Magnitude spectrum of one zero-padded FFT frame. Returns N/2 + 1 bins where
 * N is the next power of two >= samples.length; bin k is k * sampleRate / N Hz.
 */
export function fftMagnitude(samples: Float32Array, sampleRate: number): Float32Array {
  void sampleRate;
  const n = nextPow2(Math.max(1, samples.length));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < samples.length && i < n; i++) {
    re[i] = samples[i] ?? 0;
  }
  fftInPlace(re, im);
  const half = n >> 1;
  const mag = new Float32Array(half + 1);
  for (let k = 0; k <= half; k++) {
    const r = re[k] ?? 0;
    const i = im[k] ?? 0;
    mag[k] = Math.sqrt(r * r + i * i);
  }
  return mag;
}

/**
 * Power-weighted average frequency (Hz) over Hann-windowed frames, ignoring
 * silent frames. Returns 0 when every frame is silent.
 */
export function spectralCentroid(samples: Float32Array, sampleRate: number): number {
  if (samples.length === 0) return 0;
  const frameSize = Math.min(FRAME_SIZE, nextPow2(samples.length));
  const n = frameSize;
  const hop = Math.min(HOP_SIZE, n);
  const window = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / n));
  }

  let weightedSum = 0;
  let totalWeight = 0;

  const processFrame = (start: number): void => {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = start + i;
      const sample = s < samples.length ? (samples[s] ?? 0) : 0;
      re[i] = sample * (window[i] ?? 0);
    }
    fftInPlace(re, im);
    const half = n >> 1;
    let framePower = 0;
    let frameWeighted = 0;
    for (let k = 1; k <= half; k++) {
      const r = re[k] ?? 0;
      const i = im[k] ?? 0;
      const power = r * r + i * i;
      const freq = (k * sampleRate) / n;
      framePower += power;
      frameWeighted += freq * power;
    }
    if (framePower <= SILENCE_POWER) return;
    weightedSum += frameWeighted;
    totalWeight += framePower;
  };

  if (samples.length <= n) {
    processFrame(0);
  } else {
    for (let start = 0; start + n <= samples.length; start += hop) {
      processFrame(start);
    }
  }

  if (totalWeight <= SILENCE_POWER) return 0;
  return weightedSum / totalWeight;
}
