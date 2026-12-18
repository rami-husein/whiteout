import { describe, expect, it } from 'vitest';

import {
  fftMagnitude,
  peak,
  rms,
  spectralCentroid,
  toDbfs,
} from '../../tools/audio-analysis';

function sine(freqHz: number, seconds: number, sampleRate: number, amp = 1): Float32Array {
  const n = Math.round(seconds * sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

describe('audio analysis utilities (P3-T10)', () => {
  it('spectral centroid of a 1 kHz sine is 1000 Hz within 2 percent', () => {
    const sampleRate = 48000;
    const samples = sine(1000, 1, sampleRate);
    const centroid = spectralCentroid(samples, sampleRate);
    expect(Math.abs(centroid - 1000) / 1000).toBeLessThanOrEqual(0.02);
  });

  it('fftMagnitude peaks at the sine frequency bin', () => {
    const sampleRate = 48000;
    const samples = sine(1000, 4096 / 48000, sampleRate);
    const mag = fftMagnitude(samples, sampleRate);
    let maxBin = 0;
    let maxVal = -1;
    for (let k = 1; k < mag.length; k++) {
      const v = mag[k] ?? 0;
      if (v > maxVal) {
        maxVal = v;
        maxBin = k;
      }
    }
    const n = (mag.length - 1) * 2;
    const freq = (maxBin * sampleRate) / n;
    expect(Math.abs(freq - 1000)).toBeLessThanOrEqual(sampleRate / n);
  });

  it('RMS of a full-scale sine is -3.01 dBFS and peak is 1', () => {
    const samples = sine(1000, 1, 48000);
    const r = rms(samples);
    const p = peak(samples);
    expect(p).toBeCloseTo(1, 3);
    expect(toDbfs(r)).toBeCloseTo(-3.01, 1);
    expect(Math.abs(toDbfs(r) - -3.01)).toBeLessThanOrEqual(0.05);
    expect(toDbfs(p)).toBeCloseTo(0, 2);
    expect(toDbfs(0)).toBe(-Infinity);
  });

  it('silent samples give centroid 0 and zero RMS', () => {
    const silence = new Float32Array(4800);
    expect(spectralCentroid(silence, 48000)).toBe(0);
    expect(rms(silence)).toBe(0);
    expect(peak(silence)).toBe(0);
  });
});
