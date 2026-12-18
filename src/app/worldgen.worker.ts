// Module Web Worker for worldgen (TDD 1.1, P1-T06, P2-T07).

import type { World } from '../contracts/world';
import type { WorldOptions } from '../core/worldgen/draft';
import { generateWorld } from '../core/worldgen/index';
import { extractContours, type ContourSet } from '../core/map/contours';
import { computeHillshade } from '../ui/map/hillshade';

interface WorldgenRequest {
  id: number;
  seedKey: string;
  opts?: WorldOptions;
  withHillshade?: boolean;
  withContours?: boolean;
}

interface WorldgenReply {
  id: number;
  ok: boolean;
  world?: World;
  hillshade?: Uint8Array;
  contours?: ContourSet;
  error?: string;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function collectContourBuffers(contours: ContourSet, into: Set<ArrayBuffer>): void {
  for (const level of contours.levels) {
    for (const line of level.lines) {
      const buffer = line.pts.buffer;
      if (buffer instanceof ArrayBuffer) {
        into.add(buffer);
      }
    }
  }
  for (const cell of contours.buckets.cells) {
    const buffer = cell.buffer;
    if (buffer instanceof ArrayBuffer) {
      into.add(buffer);
    }
  }
}

ctx.onmessage = (event: MessageEvent<WorldgenRequest>) => {
  const { id, seedKey, opts, withHillshade, withContours } = event.data;
  try {
    const world = generateWorld(seedKey, opts);
    const hillshade = withHillshade ? computeHillshade(world.hf) : undefined;
    const contours = withContours ? extractContours(world.hf) : undefined;
    const reply: WorldgenReply = { id, ok: true, world };
    if (hillshade) reply.hillshade = hillshade;
    if (contours) reply.contours = contours;
    const transferred = new Set<ArrayBuffer>();
    const transfer: Transferable[] = [];
    for (const buffer of [world.hf.data.buffer, world.surface.buffer, world.streamMask.buffer]) {
      if (buffer instanceof ArrayBuffer && !transferred.has(buffer)) {
        transferred.add(buffer);
        transfer.push(buffer);
      }
    }
    if (hillshade) {
      const buffer = hillshade.buffer;
      if (buffer instanceof ArrayBuffer && !transferred.has(buffer)) {
        transferred.add(buffer);
        transfer.push(buffer);
      }
    }
    if (contours) {
      const buffers = new Set<ArrayBuffer>();
      collectContourBuffers(contours, buffers);
      for (const buffer of buffers) {
        if (!transferred.has(buffer)) {
          transferred.add(buffer);
          transfer.push(buffer);
        }
      }
    }
    ctx.postMessage(reply, transfer);
  } catch (e) {
    const reply: WorldgenReply = { id, ok: false, error: String(e) };
    ctx.postMessage(reply);
  }
};
