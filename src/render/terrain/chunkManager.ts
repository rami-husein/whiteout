// Chunk streaming (TDD P1.3): LOD by chunk-centre distance, prefetch ring, build budget, LRU cache.

import * as THREE from 'three';

import type { World } from '../../contracts/world';
import {
  CHUNK_BUILD_BUDGET,
  CHUNK_CACHE_MAX,
  CHUNK_M,
  CHUNKS_PER_SIDE,
  LOD0_MAX_M,
  LOD1_MAX_M,
  R_DRAW_FACTOR,
  R_DRAW_MARGIN_M,
} from '../../core/constants';
import { buildChunkGeometry, type ChunkLod } from './chunkGeometry';

export function drawRadiusM(visibilityM: number): number {
  return R_DRAW_FACTOR * visibilityM + R_DRAW_MARGIN_M;
}

export interface ChunkStats {
  /** Geometries built since this manager was created. */
  built: number;
  /** Geometries currently held in the LRU cache. */
  cached: number;
  /** Chunks currently shown (visible and geometry available). */
  visible: number;
}

interface Candidate {
  cx: number;
  cz: number;
  index: number;
  lod: ChunkLod;
  key: string;
  distM: number;
}

const EMPTY_GEOMETRY = new THREE.BufferGeometry();

function chunkKey(cx: number, cz: number, lod: ChunkLod): string {
  return `${cx},${cz},${lod}`;
}

function chunkIndex(cx: number, cz: number): number {
  return cz * CHUNKS_PER_SIDE + cx;
}

export class ChunkManager {
  private readonly world: World;
  private readonly scene: THREE.Scene;
  private readonly material: THREE.Material;
  private readonly cache = new Map<string, THREE.BufferGeometry>();
  private readonly meshes = new Map<number, THREE.Mesh>();
  private readonly meshPool: THREE.Mesh[] = [];
  private buildBudget = CHUNK_BUILD_BUDGET;
  private builtTotal = 0;
  private cameraE = 0;
  private cameraN = 0;
  private visibilityM = 0;
  private hasView = false;

  constructor(world: World, scene: THREE.Scene, material: THREE.Material) {
    this.world = world;
    this.scene = scene;
    this.material = material;
  }

  setBuildBudget(n: number): void {
    this.buildBudget = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : CHUNK_BUILD_BUDGET;
  }

  update(cameraE: number, cameraN: number, visibilityM: number): void {
    this.cameraE = cameraE;
    this.cameraN = cameraN;
    this.visibilityM = visibilityM;
    this.hasView = true;
    this.run(this.buildBudget, true);
  }

  /** Build every currently visible chunk immediately, ignoring the per-frame budget. */
  buildAllVisibleNow(): void {
    if (!this.hasView) return;
    this.run(Infinity, false);
  }

  visibleCount(): number {
    return this.meshes.size;
  }

  stats(): ChunkStats {
    return {
      built: this.builtTotal,
      cached: this.cache.size,
      visible: this.meshes.size,
    };
  }

  private run(budget: number, includePrefetch: boolean): void {
    const rDraw = drawRadiusM(this.visibilityM);
    const { visible, prefetch } = this.scan(rDraw);

    const candidates = includePrefetch ? visible.concat(prefetch) : visible;
    const toBuild = candidates.filter((c) => !this.cache.has(c.key));
    toBuild.sort((a, b) =>
      a.distM !== b.distM ? a.distM - b.distM : a.index - b.index,
    );

    let builtThisPass = 0;
    for (const c of toBuild) {
      if (builtThisPass >= budget) break;
      if (this.cache.has(c.key)) continue;
      const geometry = buildChunkGeometry(this.world, c.cx, c.cz, c.lod);
      geometry.computeBoundingSphere();
      this.putGeometry(c.key, geometry);
      this.builtTotal++;
      builtThisPass++;
    }

    this.syncVisible(visible);
  }

  private scan(rDrawM: number): { visible: Candidate[]; prefetch: Candidate[] } {
    const visible: Candidate[] = [];
    const prefetch: Candidate[] = [];
    const prefetchRM = rDrawM + CHUNK_M;

    for (let cz = 0; cz < CHUNKS_PER_SIDE; cz++) {
      const centreN = cz * CHUNK_M + CHUNK_M / 2;
      const dN = this.cameraN - centreN;
      for (let cx = 0; cx < CHUNKS_PER_SIDE; cx++) {
        const centreE = cx * CHUNK_M + CHUNK_M / 2;
        const dE = this.cameraE - centreE;
        const distM = Math.hypot(dE, dN);
        if (distM > prefetchRM) continue;
        // Beyond LOD1 is not drawn in Phase 1 (Phase 4 adds far tiles), so neither
        // draw nor prefetch in that range.
        if (distM >= LOD1_MAX_M) continue;
        const lod: ChunkLod = distM < LOD0_MAX_M ? 0 : 1;
        const c: Candidate = {
          cx,
          cz,
          index: chunkIndex(cx, cz),
          lod,
          key: chunkKey(cx, cz, lod),
          distM,
        };
        if (distM <= rDrawM) visible.push(c);
        else prefetch.push(c);
      }
    }
    return { visible, prefetch };
  }

  private putGeometry(key: string, geometry: THREE.BufferGeometry): void {
    this.cache.set(key, geometry);
    while (this.cache.size > CHUNK_CACHE_MAX) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey === undefined) break;
      const old = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (old === undefined) continue;

      for (const [idx, mesh] of this.meshes) {
        if (mesh.geometry === old) {
          this.scene.remove(mesh);
          this.meshes.delete(idx);
          mesh.geometry = EMPTY_GEOMETRY;
          this.meshPool.push(mesh);
        }
      }
      // The index attribute is shared per LOD; drop our reference first so three's
      // geometry-dispose handler does not delete the shared GL index buffer.
      old.setIndex(null);
      old.dispose();
    }
  }

  private syncVisible(visible: Candidate[]): void {
    const wanted = new Map<number, THREE.BufferGeometry>();
    for (const c of visible) {
      const geometry = this.cache.get(c.key);
      if (geometry === undefined) continue;
      // Touch in LRU order.
      this.cache.delete(c.key);
      this.cache.set(c.key, geometry);
      wanted.set(c.index, geometry);
    }

    for (const [idx, mesh] of this.meshes) {
      if (wanted.get(idx) !== mesh.geometry) {
        this.scene.remove(mesh);
        this.meshes.delete(idx);
        mesh.geometry = EMPTY_GEOMETRY;
        this.meshPool.push(mesh);
      }
    }

    for (const [idx, geometry] of wanted) {
      let mesh = this.meshes.get(idx);
      if (mesh === undefined) {
        mesh = this.meshPool.pop() ?? new THREE.Mesh(EMPTY_GEOMETRY, this.material);
        mesh.frustumCulled = true;
        mesh.material = this.material;
        mesh.geometry = geometry;
        if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
        this.scene.add(mesh);
        this.meshes.set(idx, mesh);
      } else if (mesh.geometry !== geometry) {
        mesh.geometry = geometry;
        if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      }
    }
  }
}
