import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { Surface } from '../../src/contracts/world';
import {
  FOG_K,
  FOV_DEG,
  GRID_N,
  LOD0_MAX_M,
  SKIRT_M,
  SUN_ELEVATION_DEG,
} from '../../src/core/constants';
import { quantizeHeightM } from '../../src/core/hf';
import { hash32Float } from '../../src/core/math';
import { FOG_COLOR, WATER, hslToRgb, surfaceColor } from '../../src/render/palette';
import { createTerrainScene, updateCameraFar } from '../../src/render/scene';
import { chunkTriangleCount, type ChunkLod } from '../../src/render/terrain/chunkGeometry';
import { buildChunkGeometry } from '../../src/render/terrain/chunkGeometry';
import { ChunkManager, drawRadiusM } from '../../src/render/terrain/chunkManager';
import {
  FLAT_NORMAL_ORIGINAL,
  FLAT_NORMAL_PATCHED,
  patchFlatNormalShaderChunk,
} from '../../src/render/terrain/flatNormalPatch';
import { synthWorld } from './synthWorld';

const flatWorld = synthWorld(() => 50);
const FLAT_H_M = 50;
const LOD0_VERTS = 33 * 33 + (4 * 33 - 4);
const LOD1_VERTS = 17 * 17 + (4 * 17 - 4);

function makeManager(world = flatWorld): { manager: ChunkManager; scene: THREE.Scene } {
  const scene = new THREE.Scene();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  return { manager: new ChunkManager(world, scene, material), scene };
}

function sceneTriangleTotal(scene: THREE.Scene): { meshes: number; triangles: number } {
  let meshes = 0;
  let triangles = 0;
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes++;
    const index = mesh.geometry.index;
    if (index !== null) triangles += index.count / 3;
    else triangles += mesh.geometry.getAttribute('position').count / 3;
  });
  return { meshes, triangles };
}

function expectedByte(h: number, s: number, l: number): number[] {
  const rgb = hslToRgb(h, s, l);
  return rgb.map((c) => Math.round(c * 255));
}

describe('P1-T07 terrain chunks', () => {
  it('LOD0 geometry has 33x33 + skirt vertices, flat height, and expected colours', () => {
    const g = buildChunkGeometry(flatWorld, 2, 3, 0 as ChunkLod);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const col = g.getAttribute('color') as THREE.BufferAttribute;

    expect(pos.array).toBeInstanceOf(Float32Array);
    expect(pos.count).toBe(LOD0_VERTS);
    expect(LOD0_VERTS).toBe(33 * 33 + 128);
    expect(g.index?.count).toBe(chunkTriangleCount(0) * 3);
    expect(chunkTriangleCount(0)).toBe(2304);
    const normal = g.getAttribute('normal') as THREE.BufferAttribute;
    expect(normal).toBeDefined();
    expect(normal.count).toBe(LOD0_VERTS);
    expect(normal.itemSize).toBe(3);
    for (let k = 0; k < normal.count * 3; k++) {
      expect(Number.isFinite((normal.array as Float32Array)[k])).toBe(true);
    }

    // Chunk (2,3) starts at grid (64, 96): E = 256, N = 384.
    expect(pos.getX(0)).toBe(256);
    expect(pos.getZ(0)).toBe(-384);

    for (let v = 0; v < 33 * 33; v++) expect(pos.getY(v)).toBeCloseTo(FLAT_H_M, 5);
    for (let v = 33 * 33; v < LOD0_VERTS; v++) expect(pos.getY(v)).toBeCloseTo(FLAT_H_M - SKIRT_M, 5);

    expect(col.array).toBeInstanceOf(Uint8Array);
    expect(col.normalized).toBe(true);
    expect(col.itemSize).toBe(3);
    expect(col.count).toBe(LOD0_VERTS);

    const cellIndex = 96 * GRID_N + 64;
    const grass = surfaceColor(Surface.Grass);
    const lightness =
      grass[2] * (1 + 0.04 * (2 * hash32Float(cellIndex) - 1));
    const want = expectedByte(grass[0], grass[1], lightness);
    const bytes = col.array as Uint8Array;
    expect(Array.from(bytes.slice(0, 3))).toEqual(want);

    // Skirt copies the edge colour.
    expect(Array.from(bytes.slice((33 * 33) * 3, (33 * 33) * 3 + 3))).toEqual(want);

    expect(g.boundingSphere).not.toBeNull();
    g.dispose();
  });

  it('LOD1 geometry has 17x17 + skirt vertices with 2-cell (8 m) spacing', () => {
    const g = buildChunkGeometry(flatWorld, 2, 3, 1);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;

    expect(pos.count).toBe(LOD1_VERTS);
    expect(LOD1_VERTS).toBe(17 * 17 + 64);
    expect(g.index?.count).toBe(chunkTriangleCount(1) * 3);
    expect(chunkTriangleCount(1)).toBe(640);

    // First row vertex, then the next vertex 2 cells (8 m) east.
    expect(pos.getX(0)).toBe(256);
    expect(pos.getZ(0)).toBe(-384);
    expect(pos.getX(1)).toBe(256 + 8);
    expect(pos.getZ(1)).toBe(-384);
    // First column, next row vertex 2 cells north (z - 8).
    expect(pos.getZ(17)).toBe(-384 - 8);

    for (let v = 0; v < 17 * 17; v++) expect(pos.getY(v)).toBeCloseTo(FLAT_H_M, 5);
    for (let v = 17 * 17; v < LOD1_VERTS; v++) expect(pos.getY(v)).toBeCloseTo(FLAT_H_M - SKIRT_M, 5);
    g.dispose();
  });

  it('shares one index buffer per LOD across chunks, and not across LODs', () => {
    const a = buildChunkGeometry(flatWorld, 0, 0, 0);
    const b = buildChunkGeometry(flatWorld, 5, 7, 0);
    const c = buildChunkGeometry(flatWorld, 0, 0, 1);
    const d = buildChunkGeometry(flatWorld, 4, 9, 1);

    expect(a.index).toBe(b.index);
    expect(c.index).toBe(d.index);
    expect(a.index).not.toBe(c.index);
    for (const g of [a, b, c, d]) g.dispose();
  });

  it('uses WATER colour for sea cells (height <= 0)', () => {
    const world = synthWorld(() => 50);
    world.hf.data[0] = quantizeHeightM(-10);
    const g = buildChunkGeometry(world, 0, 0, 0);
    const col = g.getAttribute('color') as THREE.BufferAttribute;
    const bytes = col.array as Uint8Array;

    const jitter = 1 + 0.04 * (2 * hash32Float(0) - 1);
    const want = expectedByte(WATER[0], WATER[1], WATER[2] * jitter);
    expect(Array.from(bytes.slice(0, 3))).toEqual(want);
    g.dispose();
  });

  it('ChunkManager at V=38 from a chunk centre shows <= 25 LOD0 chunks and <= 250k triangles', () => {
    expect(drawRadiusM(38)).toBeCloseTo(177.4, 6);
    expect(drawRadiusM(38)).toBeLessThan(LOD0_MAX_M);

    const { manager, scene } = makeManager();
    manager.setBuildBudget(2);
    manager.update(1600, 1600, 38);
    manager.buildAllVisibleNow();

    const visible = manager.visibleCount();
    const { meshes, triangles } = sceneTriangleTotal(scene);
    console.log(
      `V=38 camera at chunk centre: visibleChunks=${visible}, triangles=${triangles}, stats=${JSON.stringify(manager.stats())}`,
    );

    expect(visible).toBe(5);
    expect(visible).toBeLessThanOrEqual(25);
    expect(meshes).toBe(visible);
    expect(triangles).toBe(visible * chunkTriangleCount(0));
    expect(triangles).toBeLessThanOrEqual(250_000);

    let meshCount = 0;
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      meshCount++;
      expect(mesh.frustumCulled).toBe(true);
      expect(mesh.geometry.index?.count).toBe(chunkTriangleCount(0) * 3);
      expect(mesh.geometry.getAttribute('position').count).toBe(LOD0_VERTS);
      expect(mesh.geometry.boundingSphere).not.toBeNull();
    });
    expect(meshCount).toBe(5);
    expect(manager.stats().visible).toBe(5);
    expect(manager.stats().cached).toBe(5);
    expect(manager.stats().built).toBe(5);
  });

  it('build budget: a single update with budget 2 builds exactly 2 geometries', () => {
    const { manager, scene } = makeManager();
    manager.setBuildBudget(2);
    manager.update(1600, 1600, 38);
    expect(manager.stats().built).toBe(2);
    expect(manager.stats().cached).toBe(2);
    expect(manager.visibleCount()).toBe(2);

    // Unbuilt visible chunks are simply not shown this frame.
    const { meshes } = sceneTriangleTotal(scene);
    expect(meshes).toBe(2);

    manager.update(1600, 1600, 38);
    expect(manager.stats().built).toBe(4);

    const zero = makeManager();
    zero.manager.setBuildBudget(0);
    zero.manager.update(1600, 1600, 38);
    expect(zero.manager.stats().built).toBe(0);
    expect(zero.manager.visibleCount()).toBe(0);
  });

  it('prefetches one chunk ring beyond R_draw without showing it', () => {
    const { manager, scene } = makeManager();
    manager.setBuildBudget(1000);
    manager.update(1600, 1600, 38);

    const s = manager.stats();
    expect(s.visible).toBe(5);
    expect(s.cached).toBeGreaterThan(s.visible);
    expect(sceneTriangleTotal(scene).meshes).toBe(5);
  });

  it('LRU cache never exceeds 400 geometries and disposes evicted ones', () => {
    const { manager } = makeManager();
    manager.setBuildBudget(1000);
    for (let e = 0; e <= 3200; e += 400) {
      for (let n = 0; n <= 3200; n += 400) {
        manager.update(e, n, 300);
      }
    }
    const s = manager.stats();
    console.log(`LRU sweep: built=${s.built}, cached=${s.cached}, visible=${s.visible}`);
    expect(s.built).toBeGreaterThan(400);
    expect(s.cached).toBeLessThanOrEqual(400);
    expect(manager.visibleCount()).toBe(s.visible);
  });

  it('prints visible chunk and triangle counts at V=38 and V=300 from world centre', () => {
    const results: Record<number, { visible: number; triangles: number }> = {};
    for (const V of [38, 300]) {
      const { manager, scene } = makeManager();
      manager.setBuildBudget(1000);
      manager.update(1600, 1600, V);
      manager.buildAllVisibleNow();
      const { meshes, triangles } = sceneTriangleTotal(scene);
      expect(meshes).toBe(manager.visibleCount());
      results[V] = { visible: manager.visibleCount(), triangles };
      console.log(
        `V=${V} world centre: visibleChunks=${manager.visibleCount()}, triangles=${triangles}`,
      );
    }
    expect(results[38].visible).toBe(5);
    expect(results[38].triangles).toBe(5 * 2304);
    expect(results[300].visible).toBe(37);
    expect(results[300].triangles).toBe(9 * 2304 + 28 * 640);
    expect(results[300].triangles).toBeLessThanOrEqual(250_000);
  });

  it('patchFlatNormalShaderChunk guards zero-length derivative normals idempotently', () => {
    const chunk = { normal_fragment_begin: `before\n${FLAT_NORMAL_ORIGINAL}\nafter` };
    patchFlatNormalShaderChunk(chunk);
    expect(chunk.normal_fragment_begin).toContain(FLAT_NORMAL_PATCHED);
    expect(chunk.normal_fragment_begin).not.toContain(FLAT_NORMAL_ORIGINAL);
    const once = chunk.normal_fragment_begin;
    patchFlatNormalShaderChunk(chunk);
    expect(chunk.normal_fragment_begin).toBe(once);
    expect(() => patchFlatNormalShaderChunk({ normal_fragment_begin: 'changed' })).toThrow(
      /normal_fragment_begin changed/,
    );
  });

  it('createTerrainScene wires camera, fog, terrain material and lights', () => {
    const ts = createTerrainScene(flatWorld);
    expect(ts.camera.fov).toBe(FOV_DEG);
    expect(ts.camera.near).toBe(0.1);
    expect(ts.camera.far).toBeCloseTo(drawRadiusM(38) + 200, 6);
    expect(ts.fog.density).toBeCloseTo(FOG_K / 38, 10);
    expect(ts.scene.fog).toBeInstanceOf(THREE.FogExp2);
    expect((ts.scene.background as THREE.Color).equals(FOG_COLOR)).toBe(true);

    expect(ts.hemiLight).toBeInstanceOf(THREE.HemisphereLight);
    expect(ts.hemiLight.color.equals(FOG_COLOR)).toBe(true);
    expect(ts.sun).toBeInstanceOf(THREE.DirectionalLight);
    expect(ts.sun.castShadow).toBe(false);

    const dir = ts.sun.position.clone().normalize();
    const el = THREE.MathUtils.degToRad(SUN_ELEVATION_DEG);
    const az = THREE.MathUtils.degToRad(flatWorld.weather.sunAzimuthDeg);
    expect(dir.y).toBeCloseTo(Math.sin(el), 6);
    expect(dir.x).toBeCloseTo(Math.sin(az) * Math.cos(el), 6);
    expect(dir.z).toBeCloseTo(-Math.cos(az) * Math.cos(el), 6);

    updateCameraFar(ts.camera, 300);
    expect(ts.camera.far).toBeCloseTo(drawRadiusM(300) + 200, 6);

    ts.chunks.update(1600, 1600, 38);
    ts.chunks.buildAllVisibleNow();
    let material: THREE.MeshLambertMaterial | null = null;
    ts.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material instanceof THREE.MeshLambertMaterial) {
        material = mesh.material;
      }
    });
    expect(material).not.toBeNull();
    const mat = material as unknown as THREE.MeshLambertMaterial;
    expect(mat.vertexColors).toBe(true);
    expect(mat.flatShading).toBe(true);
  });
});
