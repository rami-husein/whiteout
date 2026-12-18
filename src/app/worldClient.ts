// Worldgen worker client with main-thread fallback (TDD 1.1, P1-T06, P2-T07, P7.6).

import type { World } from '../contracts/world';
import type { WorldOptions } from '../core/worldgen/draft';
import { extractContours, type ContourSet } from '../core/map/contours';
import { generateWorld } from '../core/worldgen/index';
import { syntheticWorldForKey } from '../core/worldgen/synthetic';
import type { MapData } from '../ui/map/mapData';
import { computeHillshade } from '../ui/map/hillshade';

export type WorldSource = 'worker' | 'main';

export interface WorldWithHillshade {
  world: World;
  hillshade: Uint8Array;
}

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

interface LoadedWorld {
  world: World;
  hillshade: Uint8Array | null;
  contours: ContourSet | null;
}

interface PendingRequest {
  seedKey: string;
  opts: WorldOptions | undefined;
  withHillshade: boolean;
  withContours: boolean;
  resolve: (result: LoadedWorld) => void;
  reject: (error: Error) => void;
}

let worker: Worker | null = null;
let workerBroken = false;
let nextId = 1;
const pending = new Map<number, PendingRequest>();

function reportSource(source: WorldSource): void {
  const g = globalThis as { __whiteout?: Record<string, unknown> };
  if (g.__whiteout) {
    g.__whiteout.lastWorldSource = source;
  }
}

function handleBrokenWorker(w: Worker): void {
  workerBroken = true;
  if (worker === w) {
    worker = null;
  }
  w.terminate();
  const queued = Array.from(pending.values());
  pending.clear();
  for (const request of queued) {
    loadWorldMainThreadFull(
      request.seedKey,
      request.opts,
      request.withHillshade,
      request.withContours,
    ).then(request.resolve, request.reject);
  }
}

function getWorker(): Worker | null {
  if (workerBroken) {
    return null;
  }
  if (worker !== null) {
    return worker;
  }
  try {
    const w = new Worker(new URL('./worldgen.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (event: MessageEvent<WorldgenReply>) => {
      const reply = event.data;
      const request = pending.get(reply.id);
      if (!request) {
        return;
      }
      pending.delete(reply.id);
      if (reply.ok && reply.world) {
        reportSource('worker');
        const world = reply.world;
        const hillshade =
          reply.hillshade ??
          (request.withHillshade ? computeHillshade(world.hf) : null);
        const contours =
          reply.contours ?? (request.withContours ? extractContours(world.hf) : null);
        request.resolve({ world, hillshade, contours });
      } else {
        request.reject(new Error(reply.error ?? 'worldgen worker failed'));
      }
    };
    w.onerror = () => {
      handleBrokenWorker(w);
    };
    w.onmessageerror = () => {
      handleBrokenWorker(w);
    };
    worker = w;
    return w;
  } catch {
    workerBroken = true;
    worker = null;
    return null;
  }
}

export async function loadWorldMainThread(seedKey: string, opts?: WorldOptions): Promise<World> {
  const world = generateWorld(seedKey, opts);
  reportSource('main');
  return world;
}

async function loadWorldMainThreadFull(
  seedKey: string,
  opts: WorldOptions | undefined,
  withHillshade: boolean,
  withContours: boolean,
): Promise<LoadedWorld> {
  const world = generateWorld(seedKey, opts);
  reportSource('main');
  const hillshade = withHillshade ? computeHillshade(world.hf) : null;
  const contours = withContours ? extractContours(world.hf) : null;
  return { world, hillshade, contours };
}

function loadWorldInternal(
  seedKey: string,
  opts: WorldOptions | undefined,
  withHillshade: boolean,
  withContours: boolean,
): Promise<LoadedWorld> {
  if (seedKey.startsWith('synthetic:')) {
    const synthetic = syntheticWorldForKey(seedKey);
    if (synthetic === null) {
      return Promise.reject(new Error(`Unknown synthetic seed: ${seedKey}`));
    }
    reportSource('main');
    const hillshade = withHillshade ? computeHillshade(synthetic.hf) : null;
    const contours = withContours ? extractContours(synthetic.hf) : null;
    return Promise.resolve({ world: synthetic, hillshade, contours });
  }
  const w = getWorker();
  if (w === null) {
    return loadWorldMainThreadFull(seedKey, opts, withHillshade, withContours);
  }
  return new Promise<LoadedWorld>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { seedKey, opts, withHillshade, withContours, resolve, reject });
    const request: WorldgenRequest = { id, seedKey, opts };
    if (withHillshade) request.withHillshade = true;
    if (withContours) request.withContours = true;
    try {
      w.postMessage(request);
    } catch {
      pending.delete(id);
      loadWorldMainThreadFull(seedKey, opts, withHillshade, withContours).then(resolve, reject);
    }
  });
}

export function loadWorld(seedKey: string, opts?: WorldOptions): Promise<World> {
  return loadWorldInternal(seedKey, opts, false, false).then((result) => result.world);
}

export async function loadWorldWithHillshade(
  seedKey: string,
  opts?: WorldOptions,
): Promise<WorldWithHillshade> {
  const result = await loadWorldInternal(seedKey, opts, true, false);
  const hillshade = result.hillshade ?? computeHillshade(result.world.hf);
  return { world: result.world, hillshade };
}

export async function loadMapWorld(seedKey: string, opts?: WorldOptions): Promise<MapData> {
  const result = await loadWorldInternal(seedKey, opts, true, true);
  const hillshade = result.hillshade ?? computeHillshade(result.world.hf);
  const contours = result.contours ?? extractContours(result.world.hf);
  return { world: result.world, hillshade, contours };
}

export function resetWorldClientForTests(): void {
  if (worker !== null) {
    worker.terminate();
  }
  worker = null;
  workerBroken = false;
  pending.clear();
}
