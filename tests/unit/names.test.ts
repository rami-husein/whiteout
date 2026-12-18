import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import {
  DEFAULT_NAME_LISTS,
  generateFeatureName,
  type NameWordLists,
  type NamedFeatureKind,
} from '../../src/core/worldgen/names';

const ASCII = /^[\x20-\x7E]+$/;
const KINDS: NamedFeatureKind[] = ['summit', 'ridge', 'saddle', 'stream', 'tarn'];

function isWord(x: unknown): x is string {
  return typeof x === 'string' && /^[A-Z][a-z]+$/.test(x);
}

describe('name generator (TDD P2.2, P2-T04)', () => {
  it('word lists meet the minimum sizes and are ASCII Title-case words', () => {
    expect(DEFAULT_NAME_LISTS.adjectives.length).toBeGreaterThanOrEqual(24);
    expect(DEFAULT_NAME_LISTS.animals.length).toBeGreaterThanOrEqual(8);
    for (const list of [
      DEFAULT_NAME_LISTS.adjectives,
      DEFAULT_NAME_LISTS.animals,
      DEFAULT_NAME_LISTS.summitNouns,
      DEFAULT_NAME_LISTS.ridgeNouns,
      DEFAULT_NAME_LISTS.saddleNouns,
      DEFAULT_NAME_LISTS.streamNouns,
      DEFAULT_NAME_LISTS.tarnNouns,
    ]) {
      expect(list.length).toBeGreaterThan(0);
      for (const w of list) {
        expect(isWord(w), `word ${w}`).toBe(true);
      }
    }
  });

  it('same seed and feature id give the same name; templates match the kind', () => {
    for (const kind of KINDS) {
      const a = generateFeatureName(kind, `${kind}-0`, new Rng('whiteout|v1|alpha'), new Set());
      const b = generateFeatureName(kind, `${kind}-0`, new Rng('whiteout|v1|alpha'), new Set());
      expect(a).toBe(b);
      expect(ASCII.test(a)).toBe(true);
      const parts = a.split(' ');
      expect(parts).toHaveLength(2);
      const first = parts[0] as string;
      const second = parts[1] as string;
      if (kind === 'summit') {
        const heads = new Set([...DEFAULT_NAME_LISTS.adjectives, ...DEFAULT_NAME_LISTS.animals]);
        expect(heads.has(first)).toBe(true);
        expect(DEFAULT_NAME_LISTS.summitNouns.includes(second)).toBe(true);
      } else if (kind === 'ridge') {
        expect(DEFAULT_NAME_LISTS.adjectives.includes(first)).toBe(true);
        expect(DEFAULT_NAME_LISTS.ridgeNouns.includes(second)).toBe(true);
      } else if (kind === 'saddle') {
        expect(DEFAULT_NAME_LISTS.adjectives.includes(first)).toBe(true);
        expect(DEFAULT_NAME_LISTS.saddleNouns.includes(second)).toBe(true);
      } else if (kind === 'stream') {
        expect(DEFAULT_NAME_LISTS.adjectives.includes(first)).toBe(true);
        expect(DEFAULT_NAME_LISTS.streamNouns.includes(second)).toBe(true);
      } else {
        expect(DEFAULT_NAME_LISTS.adjectives.includes(first)).toBe(true);
        expect(DEFAULT_NAME_LISTS.tarnNouns.includes(second)).toBe(true);
      }
    }
  });

  it('avoids clashes and after 20 clashes prefixes Little or Great with a tiny word list', () => {
    const tiny: NameWordLists = {
      adjectives: ['Black'],
      animals: ['Fox'],
      summitNouns: ['Pike'],
      ridgeNouns: ['Ridge'],
      saddleNouns: ['Col'],
      streamNouns: ['Beck'],
      tarnNouns: ['Tarn'],
    };
    const used = new Set<string>(['Black Pike', 'Fox Pike']);
    const rng = new Rng('whiteout|v1|clash');
    const name = generateFeatureName('summit', 'summit-0', rng, used, tiny);
    expect(name).toMatch(/^(Little|Great) (Black|Fox) Pike$/);
    expect(used.has(name)).toBe(false);

    // Same seed/id gives the same prefixed name, and a different id can take a
    // non-clashing base name instead.
    const again = generateFeatureName('summit', 'summit-0', new Rng('whiteout|v1|clash'), used, tiny);
    expect(again).toBe(name);
    const free = generateFeatureName('ridge', 'ridge-0', new Rng('whiteout|v1|clash'), new Set(), tiny);
    expect(free).toBe('Black Ridge');
  });

  it('takes the next non-clashing candidate when only some names clash', () => {
    const tiny: NameWordLists = {
      adjectives: ['Black', 'White'],
      animals: ['Fox'],
      summitNouns: ['Pike'],
      ridgeNouns: ['Ridge'],
      saddleNouns: ['Col'],
      streamNouns: ['Beck'],
      tarnNouns: ['Tarn'],
    };
    const rng = new Rng('whiteout|v1|candidates');
    const first = generateFeatureName('ridge', 'ridge-0', rng, new Set(), tiny);
    const used = new Set<string>([first]);
    const second = generateFeatureName('ridge', 'ridge-1', rng, used, tiny);
    expect(second).not.toBe(first);
    expect(['Black Ridge', 'White Ridge']).toContain(second);
  });
});
