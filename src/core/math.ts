// Pure math helpers. Only determinism-safe operations (TDD 1.5): + - * /, sqrt, floor, ceil, round, trunc, abs, min, max, fround, imul, clz32.

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function bitLength(x: number): number {
  return 32 - Math.clz32(x);
}

export function wrapDeg(d: number): number {
  return ((d % 360) + 360) % 360;
}

export function wrapDeg180(d: number): number {
  const wrapped = wrapDeg(d);
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

export function hash32(n: number): number {
  let x = n >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

export function hash32Float(n: number): number {
  return hash32(n) / 4294967296;
}
