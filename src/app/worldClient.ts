// Worldgen worker client with main-thread fallback (TDD 1.1, P1-T06, P7.6).

import type { World } from '../contracts/world';
import type { WorldOptions } from '../core/worldgen/draft';
import { generateWorld } from '../core/worldgen/index';
import { syntheticWorldForKey } from '../core/worldgen/synthetic';

export type WorldSource = 'worker' | 'main';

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

interface PendingRequest {
  seedKey: string;
  opts: WorldOptions | undefined;
  resolve: (world: World) => void;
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
    loadWorldMainThread(request.seedKey, request.opts).then(request.resolve, request.reject);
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
        request.resolve(reply.world);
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

export function loadWorld(seedKey: string, opts?: WorldOptions): Promise<World> {
  if (seedKey.startsWith('synthetic:')) {
    const synthetic = syntheticWorldForKey(seedKey);
    if (synthetic === null) {
      return Promise.reject(new Error(`Unknown synthetic seed: ${seedKey}`));
    }
    reportSource('main');
    return Promise.resolve(synthetic);
  }
  const w = getWorker();
  if (w === null) {
    return loadWorldMainThread(seedKey, opts);
  }
  return new Promise<World>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { seedKey, opts, resolve, reject });
    const request: WorldgenRequest = { id, seedKey, opts };
    try {
      w.postMessage(request);
    } catch {
      pending.delete(id);
      loadWorldMainThread(seedKey, opts).then(resolve, reject);
    }
  });
}

export function resetWorldClientForTests(): void {
  if (worker !== null) {
    worker.terminate();
  }
  worker = null;
  workerBroken = false;
  pending.clear();
}
