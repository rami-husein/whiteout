// Module Web Worker for worldgen (TDD 1.1, P1-T06).

import type { World } from '../contracts/world';
import type { WorldOptions } from '../core/worldgen/draft';
import { generateWorld } from '../core/worldgen/index';
import { computeHillshade } from '../ui/map/hillshade';

interface WorldgenRequest {
  id: number;
  seedKey: string;
  opts?: WorldOptions;
  withHillshade?: boolean;
}

interface WorldgenReply {
  id: number;
  ok: boolean;
  world?: World;
  hillshade?: Uint8Array;
  error?: string;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorldgenRequest>) => {
  const { id, seedKey, opts, withHillshade } = event.data;
  try {
    const world = generateWorld(seedKey, opts);
    const hillshade = withHillshade ? computeHillshade(world.hf) : undefined;
    const reply: WorldgenReply = hillshade ? { id, ok: true, world, hillshade } : { id, ok: true, world };
    const transfer: Transferable[] = [world.hf.data.buffer, world.surface.buffer, world.streamMask.buffer];
    if (hillshade) {
      transfer.push(hillshade.buffer);
    }
    ctx.postMessage(reply, transfer);
  } catch (e) {
    const reply: WorldgenReply = { id, ok: false, error: String(e) };
    ctx.postMessage(reply);
  }
};
