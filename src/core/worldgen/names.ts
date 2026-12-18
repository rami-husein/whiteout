// Names stage (TDD P2.2, P2-T04). Determinism-safe operations only (TDD 1.5.1).
// ASCII-only names from per-kind word lists; every name is drawn with
// rng.fork('names/' + feature.id). Uniqueness is enforced per world: on a clash
// take the next candidate, after NAME_CLASH_MAX_TRIES prefix Little or Great.

import type { FeatureKind } from '../../contracts/world';
import { NAME_CLASH_MAX_TRIES } from '../constants';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';

export type NamedFeatureKind = 'summit' | 'ridge' | 'saddle' | 'stream' | 'tarn';

export interface NameWordLists {
  adjectives: readonly string[];
  animals: readonly string[];
  summitNouns: readonly string[];
  ridgeNouns: readonly string[];
  saddleNouns: readonly string[];
  streamNouns: readonly string[];
  tarnNouns: readonly string[];
}

export const DEFAULT_NAME_LISTS: NameWordLists = {
  adjectives: [
    'Black',
    'Grey',
    'White',
    'High',
    'Low',
    'Old',
    'Long',
    'Broad',
    'Steep',
    'Hollow',
    'Cold',
    'Stony',
    'Lone',
    'Wet',
    'Dry',
    'Bleak',
    'Mossy',
    'Narrow',
    'Pale',
    'Dark',
    'Windy',
    'Red',
    'Sharp',
    'Rough',
    'Silent',
    'Wild',
    'Green',
  ],
  animals: [
    'Sheep',
    'Crow',
    'Fox',
    'Hare',
    'Kite',
    'Raven',
    'Hart',
    'Stag',
    'Wolf',
    'Owl',
    'Heron',
  ],
  summitNouns: ['Pike', 'Knott', 'Fell', 'Crag', 'Nab', 'Dod', 'Law', 'Tor', 'Head', 'Man'],
  ridgeNouns: ['Ridge', 'Rigg', 'Edge', 'Spine'],
  saddleNouns: ['Hause', 'Col', 'Gap', 'Notch'],
  streamNouns: ['Beck', 'Gill', 'Burn', 'Water'],
  tarnNouns: ['Tarn', 'Lochan', 'Pool'],
};

const PREFIXED_NAME_TRIES = 1000;

export function isNamedFeatureKind(kind: FeatureKind): kind is NamedFeatureKind {
  return (
    kind === 'summit' ||
    kind === 'ridge' ||
    kind === 'saddle' ||
    kind === 'stream' ||
    kind === 'tarn'
  );
}

function drawBaseName(kind: NamedFeatureKind, r: Rng, lists: NameWordLists): string {
  if (kind === 'summit') {
    const head = r.chance(0.5) ? r.pick(lists.animals) : r.pick(lists.adjectives);
    return `${head} ${r.pick(lists.summitNouns)}`;
  }
  if (kind === 'ridge') {
    return `${r.pick(lists.adjectives)} ${r.pick(lists.ridgeNouns)}`;
  }
  if (kind === 'saddle') {
    return `${r.pick(lists.adjectives)} ${r.pick(lists.saddleNouns)}`;
  }
  if (kind === 'stream') {
    return `${r.pick(lists.adjectives)} ${r.pick(lists.streamNouns)}`;
  }
  return `${r.pick(lists.adjectives)} ${r.pick(lists.tarnNouns)}`;
}

/**
 * Draws a unique name for one feature. Forks the supplied rng under
 * 'names/' + id so adding a feature never shifts another feature's stream.
 */
export function generateFeatureName(
  kind: NamedFeatureKind,
  id: string,
  rng: Rng,
  used: ReadonlySet<string>,
  lists: NameWordLists = DEFAULT_NAME_LISTS,
): string {
  const r = rng.fork('names/' + id);
  for (let attempt = 0; attempt < NAME_CLASH_MAX_TRIES; attempt++) {
    const candidate = drawBaseName(kind, r, lists);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  const prefix = r.chance(0.5) ? 'Little' : 'Great';
  for (let attempt = 0; attempt < PREFIXED_NAME_TRIES; attempt++) {
    const candidate = `${prefix} ${drawBaseName(kind, r, lists)}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  const base = `${prefix} ${drawBaseName(kind, r, lists)}`;
  let n = 2;
  while (used.has(`${base} ${n}`)) {
    n++;
  }
  return `${base} ${n}`;
}

export function namesStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  void opts;
  const used = new Set<string>();
  for (let k = 0; k < d.features.length; k++) {
    const f = d.features[k];
    if (f !== undefined && f.name.length > 0) {
      used.add(f.name);
    }
  }
  for (let k = 0; k < d.features.length; k++) {
    const f = d.features[k];
    if (f === undefined) {
      continue;
    }
    if (!isNamedFeatureKind(f.kind)) {
      // Start cairn and hut placeholders keep their names.
      continue;
    }
    if (f.name.length > 0) {
      continue;
    }
    const name = generateFeatureName(f.kind, f.id, rng, used);
    f.name = name;
    used.add(name);
  }
  return d;
}
