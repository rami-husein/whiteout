// Hydrology stage (TDD P2.1). Determinism-safe operations only (TDD 1.5.1).

import { STREAM_MASK_N } from '../constants';
import type { Rng } from '../rng';
import type { WorldDraft, WorldOptions } from './draft';

export function hydrologyStage(d: WorldDraft, rng: Rng, opts: WorldOptions): WorldDraft {
  // Phase 2 (P2-T01/T02) fills this body.
  void rng;
  void opts;
  d.streamMask = new Uint8Array(STREAM_MASK_N * STREAM_MASK_N);
  d.streams = [];
  d.lakes = [];
  return d;
}
