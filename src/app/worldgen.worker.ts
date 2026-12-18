// Module Web Worker for worldgen (TDD 1.1, P1-T06).

import type { World } from '../contracts/world';
import type { WorldOptions } from '../core/worldgen/draft';
import { generateWorld } from '../core/worldgen/index';

interface WorldgenRequest {
  id: number;
  seedKey: string;
  opts?: WorldOptions;
}

interface WorldgenReply {
  id: number;
  ok: boolean;
  world?: World;
  error?: string;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorldgenRequest>) => {
  const { id, seedKey, opts } = event.data;
  try {
    const world = generateWorld(seedKey, opts);
    const reply: WorldgenReply = { id, ok: true, world };
    const transfer = [world.hf.data.buffer, world.surface.buffer, world.streamMask.buffer];
    ctx.postMessage(reply, transfer);
  } catch (e) {
    const reply: WorldgenReply = { id, ok: false, error: String(e) };
    ctx.postMessage(reply);
  }
};
