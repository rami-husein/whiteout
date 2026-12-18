// Deterministic PRNG: cyrb128 string hash + sfc32 (TDD 1.5.2).
// Uses only Math.imul and Math.floor.

const SFC32_WARMUP_DRAWS = 15;
const U32_SCALE = 4294967296;

export function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export function sfc32(a: number, b: number, c: number, d: number): () => number {
  a |= 0;
  b |= 0;
  c |= 0;
  d |= 0;
  return () => {
    const t = ((a + b) | 0) + d | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
}

export class Rng {
  readonly key: string;
  private readonly next: () => number;

  constructor(key: string) {
    this.key = key;
    const [a, b, c, d] = cyrb128(key);
    this.next = sfc32(a, b, c, d);
    for (let i = 0; i < SFC32_WARMUP_DRAWS; i++) {
      this.next();
    }
  }

  // Bound arrow property so it can be passed unbound (e.g. createNoise2D(rng.float)).
  float = (): number => this.u32() / U32_SCALE;

  u32(): number {
    return this.next();
  }

  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.float();
  }

  int(lo: number, hi: number): number {
    return Math.floor(this.float() * (hi - lo + 1)) + lo;
  }

  pick<T>(arr: readonly T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  chance(p: number): boolean {
    return this.float() < p;
  }

  fork(name: string): Rng {
    return new Rng(this.key + '/' + name);
  }
}
