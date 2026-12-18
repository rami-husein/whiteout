// World hashing (TDD 1.5.4). Determinism-safe operations only.

import type { Heightfield, World } from '../../contracts/world';
import { sha256Hex, utf8Bytes } from '../sha256';

export interface WorldHashes {
  heightfield: string;
  streamMask: string;
  features: string;
  names: string;
  world: string;
}

export function canonicalJson(v: unknown): string {
  if (v === null) {
    return 'null';
  }
  const t = typeof v;
  if (t === 'boolean') {
    return v ? 'true' : 'false';
  }
  if (t === 'number') {
    const n = v as number;
    return Number.isFinite(n) ? String(n) : 'null';
  }
  if (t === 'string') {
    return JSON.stringify(v);
  }
  if (t === 'undefined') {
    return 'null';
  }
  if (Array.isArray(v)) {
    const parts: string[] = [];
    for (let i = 0; i < v.length; i++) {
      const item: unknown = v[i];
      parts.push(item === undefined ? 'null' : canonicalJson(item));
    }
    return `[${parts.join(',')}]`;
  }
  if (ArrayBuffer.isView(v)) {
    const arr = v as unknown as { length: number; [index: number]: number };
    const parts: string[] = [];
    for (let i = 0; i < arr.length; i++) {
      parts.push(canonicalJson(arr[i]));
    }
    return `[${parts.join(',')}]`;
  }
  if (t === 'object') {
    const obj = v as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    const parts: string[] = [];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      parts.push(`${JSON.stringify(key)}:${canonicalJson(obj[key])}`);
    }
    return `{${parts.join(',')}}`;
  }
  return 'null';
}

export function heightfieldBytesLE(hf: Heightfield): Uint8Array {
  const data = hf.data;
  const out = new Uint8Array(data.length * 2);
  for (let i = 0; i < data.length; i++) {
    const value = data[i];
    out[i * 2] = value & 0xff;
    out[i * 2 + 1] = (value >>> 8) & 0xff;
  }
  return out;
}

export function worldHashes(w: World): WorldHashes {
  const heightfield = sha256Hex(heightfieldBytesLE(w.hf));
  const streamMask = sha256Hex(w.streamMask);
  const features = sha256Hex(utf8Bytes(canonicalJson(w.features)));
  // Placeholder names hash until P2-T04 fills the names stage.
  const names = sha256Hex(utf8Bytes(canonicalJson(w.features.map((f) => f.name))));
  const world = sha256Hex(utf8Bytes(`${heightfield}:${features}:${streamMask}`));
  return { heightfield, streamMask, features, names, world };
}
