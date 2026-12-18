// Debug/test API (TDD 1.8, P1-T13). Installed as window.__whiteout only when gated.

import type { SimEvent, SimInput, SimView } from '../contracts/sim';
import type { Vec2, World } from '../contracts/world';
import { heightAt } from '../core/hf';
import type { SimDebug } from '../core/sim/run';
import type { WorldHashes } from '../core/worldgen/hash';
import { worldHashes } from '../core/worldgen/hash';
import type { ChunkManager } from '../render/terrain/chunkManager';
import type { WebGLRenderer } from 'three';
import {
  liveNodesAfterWalk,
  renderFootsteps,
  renderMix,
  type LiveNodesOptions,
  type RenderFootstepsOptions,
  type RenderMixOptions,
} from '../audio/offline';
import { loadWorld } from './worldClient';

export interface WorldSummary {
  seedKey: string;
  hash: string;
  start: Vec2;
  hut: Vec2;
  door: Vec2;
  startYawDeg: number;
  visibilityM: number;
  declinationDeg: number;
}

export interface LumaStats {
  mean: number;
  std: number;
}

export interface RendererInfo {
  calls: number;
  triangles: number;
  visibleChunks: number;
}

export interface AudioTestApi {
  renderFootsteps(opts: RenderFootstepsOptions): Promise<number[]>;
  renderMix(opts?: RenderMixOptions): Promise<number[]>;
  liveNodesAfterWalk(opts?: LiveNodesOptions): number;
}

export interface WhiteoutDebugApi {
  worldHashes(seed: string): Promise<WorldHashes>;
  lastWorldSource?: 'worker' | 'main';
  audioTest: AudioTestApi;
  getView(): SimView | null;
  getWorldSummary(): WorldSummary | null;
  teleport(e: number, n: number, yawDeg: number): void;
  advance(seconds: number): void;
  hold(partial: Partial<SimInput> | null): void;
  setFatigue(f: number): void;
  setVisibility(m: number): void;
  setPitch(pitchDeg: number): void;
  clickToMove(e: number, n: number): void;
  forceGlimpse(peakM?: number): boolean;
  setSeed(key: string): void;
  startRun(): Promise<void>;
  screenshot(): string;
  rendererInfo(): RendererInfo;
  lumaStats(x0: number, y0: number, x1: number, y1: number): LumaStats;
  countDarkPixels(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    threshold: number,
  ): number;
  terrainLumaUnfogged(): LumaStats;
  addTestBox(e: number, n: number, u: number, sizeM: number, hsl: [number, number, number]): string;
  clearTestBoxes(): void;
  projectToScreen(e: number, n: number, u: number): { x: number; y: number };
  heightAt(e: number, n: number): number;
  exportRunRecord(): { track: number[] };
  renderNow(): void;
  getLastEvents(): SimEvent[];
}

export interface DebugHost {
  getSim(): (SimDebug & { view(): SimView; step(input: SimInput): SimEvent[] }) | null;
  getWorld(): World | null;
  getRenderer(): WebGLRenderer | null;
  getChunks(): ChunkManager | null;
  getCanvas(): HTMLCanvasElement;
  teleport(e: number, n: number, yawDeg: number): void;
  advance(seconds: number): void;
  setFatigue(f: number): void;
  setVisibility(m: number): void;
  setPitch(pitchDeg: number): void;
  setSeed(key: string): void;
  startRun(): Promise<void>;
  renderNow(): void;
  getHold(): Partial<SimInput> | null;
  setHold(partial: Partial<SimInput> | null): void;
  clickToMove(e: number, n: number): void;
  addTestBox(e: number, n: number, u: number, sizeM: number, hsl: [number, number, number]): string;
  clearTestBoxes(): void;
  projectToScreen(e: number, n: number, u: number): { x: number; y: number };
  terrainLumaUnfogged(): LumaStats;
  getLastEvents(): SimEvent[];
}

declare global {
  interface Window {
    __whiteout?: WhiteoutDebugApi;
  }
}

export function copySimView(v: SimView): SimView {
  return {
    ...v,
    pos: { e: v.pos.e, n: v.pos.n },
    glimpse: { ...v.glimpse },
    compass: { ...v.compass },
    fixes: v.fixes.map((f) => ({
      tS: f.tS,
      mark: { e: f.mark.e, n: f.mark.n },
      truth: { e: f.truth.e, n: f.truth.n },
    })),
  };
}

export function lumaStatsOfBox(
  canvas: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): LumaStats {
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return { mean: 0, std: 0 };
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width > 0 ? rect.width : w;
  const cssH = rect.height > 0 ? rect.height : h;
  const scaleX = w / cssW;
  const scaleY = h / cssH;

  const loX = Math.max(0, Math.min(x0, x1));
  const hiX = Math.min(cssW, Math.max(x0, x1));
  const loY = Math.max(0, Math.min(y0, y1));
  const hiY = Math.min(cssH, Math.max(y0, y1));
  const px0 = Math.max(0, Math.min(w, Math.floor(loX * scaleX)));
  const px1 = Math.max(0, Math.min(w, Math.ceil(hiX * scaleX)));
  const py0 = Math.max(0, Math.min(h, Math.floor(loY * scaleY)));
  const py1 = Math.max(0, Math.min(h, Math.ceil(hiY * scaleY)));
  if (px1 <= px0 || py1 <= py0) return { mean: 0, std: 0 };

  const copy = document.createElement('canvas');
  copy.width = w;
  copy.height = h;
  const ctx = copy.getContext('2d', { willReadFrequently: true });
  if (ctx === null) return { mean: 0, std: 0 };
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(px0, py0, px1 - px0, py1 - py0).data;

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += luma;
    sumSq += luma * luma;
    count++;
  }
  if (count === 0) return { mean: 0, std: 0 };
  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  return { mean, std: Math.sqrt(variance) };
}

export function countDarkPixelsOfBox(
  canvas: HTMLCanvasElement,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  threshold: number,
): number {
  const w = canvas.width;
  const h = canvas.height;
  if (w <= 0 || h <= 0) return 0;
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width > 0 ? rect.width : w;
  const cssH = rect.height > 0 ? rect.height : h;
  const scaleX = w / cssW;
  const scaleY = h / cssH;

  const loX = Math.max(0, Math.min(x0, x1));
  const hiX = Math.min(cssW, Math.max(x0, x1));
  const loY = Math.max(0, Math.min(y0, y1));
  const hiY = Math.min(cssH, Math.max(y0, y1));
  const px0 = Math.max(0, Math.min(w, Math.floor(loX * scaleX)));
  const px1 = Math.max(0, Math.min(w, Math.ceil(hiX * scaleX)));
  const py0 = Math.max(0, Math.min(h, Math.floor(loY * scaleY)));
  const py1 = Math.max(0, Math.min(h, Math.ceil(hiY * scaleY)));
  if (px1 <= px0 || py1 <= py0) return 0;

  const copy = document.createElement('canvas');
  copy.width = w;
  copy.height = h;
  const ctx = copy.getContext('2d', { willReadFrequently: true });
  if (ctx === null) return 0;
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(px0, py0, px1 - px0, py1 - py0).data;

  let dark = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma < threshold) dark++;
  }
  return dark;
}

export function createDebugApi(host: DebugHost): WhiteoutDebugApi {
  const api: WhiteoutDebugApi = {
    worldHashes: async (seed: string) => worldHashes(await loadWorld(seed)),
    audioTest: {
      renderFootsteps: (opts) => renderFootsteps(opts),
      renderMix: (opts) => renderMix(opts),
      liveNodesAfterWalk: (opts) => liveNodesAfterWalk(opts),
    },
    getView: () => {
      const sim = host.getSim();
      return sim === null ? null : copySimView(sim.view());
    },
    getWorldSummary: () => {
      const world = host.getWorld();
      const sim = host.getSim();
      if (world === null) return null;
      const view = sim === null ? null : sim.view();
      return {
        seedKey: world.spec.seedKey,
        hash: world.hash,
        start: { e: world.start.pos.e, n: world.start.pos.n },
        hut: { e: world.hut.pos.e, n: world.hut.pos.n },
        door: { e: world.door.e, n: world.door.n },
        startYawDeg: world.startYawDeg,
        visibilityM: view === null ? world.weather.visibilityM : view.visibilityM,
        declinationDeg: world.declinationDeg,
      };
    },
    teleport: (e: number, n: number, yawDeg: number) => {
      host.teleport(e, n, yawDeg);
    },
    advance: (seconds: number) => {
      host.advance(seconds);
    },
    hold: (partial: Partial<SimInput> | null) => {
      host.setHold(partial === null ? null : { ...partial });
    },
    setFatigue: (f: number) => {
      host.setFatigue(f);
    },
    setVisibility: (m: number) => {
      host.setVisibility(m);
    },
    setPitch: (pitchDeg: number) => {
      host.setPitch(pitchDeg);
    },
    clickToMove: (e: number, n: number) => {
      host.clickToMove(e, n);
    },
    forceGlimpse: () => {
      console.info('forceGlimpse: available from P4');
      return false;
    },
    setSeed: (key: string) => {
      host.setSeed(key);
    },
    startRun: () => host.startRun(),
    screenshot: () => host.getCanvas().toDataURL('image/png'),
    rendererInfo: () => {
      const renderer = host.getRenderer();
      const chunks = host.getChunks();
      return {
        calls: renderer === null ? 0 : renderer.info.render.calls,
        triangles: renderer === null ? 0 : renderer.info.render.triangles,
        visibleChunks: chunks === null ? 0 : chunks.stats().visible,
      };
    },
    lumaStats: (x0: number, y0: number, x1: number, y1: number) =>
      lumaStatsOfBox(host.getCanvas(), x0, y0, x1, y1),
    countDarkPixels: (x0, y0, x1, y1, threshold) =>
      countDarkPixelsOfBox(host.getCanvas(), x0, y0, x1, y1, threshold),
    terrainLumaUnfogged: () => host.terrainLumaUnfogged(),
    addTestBox: (e, n, u, sizeM, hsl) => host.addTestBox(e, n, u, sizeM, hsl),
    clearTestBoxes: () => {
      host.clearTestBoxes();
    },
    projectToScreen: (e, n, u) => host.projectToScreen(e, n, u),
    heightAt: (e, n) => {
      const world = host.getWorld();
      return world === null ? NaN : heightAt(world.hf, e, n);
    },
    exportRunRecord: () => {
      const sim = host.getSim();
      return { track: sim === null ? [] : Array.from(sim.recorder().toInt32()) };
    },
    renderNow: () => {
      host.renderNow();
    },
    getLastEvents: () => host.getLastEvents().slice(),
  };
  return api;
}
