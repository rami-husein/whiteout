import { describe, expect, it } from 'vitest';
import { bitLength, clamp, hash32, hash32Float, lerp, smoothstep, wrapDeg, wrapDeg180 } from '../../src/core/math';

describe('math (P1-T02)', () => {
  it('smoothstep hits the endpoints and midpoint', () => {
    expect(smoothstep(0, 1, 0)).toBe(0);
    expect(smoothstep(0, 1, 1)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });

  it('smoothstep clamps outside the range', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
  });

  it('clamp and lerp', () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });

  it('bitLength', () => {
    expect(bitLength(0)).toBe(0);
    expect(bitLength(1)).toBe(1);
    expect(bitLength(3000)).toBe(12);
  });

  it('wrapDeg maps to [0, 360)', () => {
    expect(wrapDeg(-90)).toBe(270);
    expect(wrapDeg(360)).toBe(0);
    expect(wrapDeg(725)).toBe(5);
  });

  it('wrapDeg180 maps to (-180, 180]', () => {
    expect(wrapDeg180(270)).toBe(-90);
    expect(wrapDeg180(180)).toBe(180);
    expect(wrapDeg180(-180)).toBe(180);
  });

  it('hash32 is deterministic and distinguishes inputs', () => {
    expect(hash32(42)).toBe(hash32(42));
    expect(hash32(1)).not.toBe(hash32(2));
    expect(hash32(1)).toBeGreaterThanOrEqual(0);
    expect(hash32(1)).toBeLessThan(4294967296);
    expect(hash32Float(1)).toBe(hash32(1) / 4294967296);
  });
});
