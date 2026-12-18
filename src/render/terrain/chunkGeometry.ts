// Chunk mesh geometry (TDD P1.3): LOD0/LOD1 grids with per-vertex colours and edge skirts.

import * as THREE from 'three';

import type { World } from '../../contracts/world';
import { Surface } from '../../contracts/world';
import {
  CELL_M,
  CHUNK_M,
  GRID_N,
  SKIRT_M,
  TERRAIN_JITTER,
} from '../../core/constants';
import { heightAtCell } from '../../core/hf';
import { hash32Float } from '../../core/math';
import { WATER, hslToRgb, surfaceColor } from '../palette';

export type ChunkLod = 0 | 1;

const CELLS_PER_CHUNK = CHUNK_M / CELL_M; // 32
const CELLS_PER_LOD: Record<ChunkLod, number> = { 0: 1, 1: 2 };
const VERTS_PER_SIDE: Record<ChunkLod, number> = {
  0: CELLS_PER_CHUNK + 1, // 33
  1: CELLS_PER_CHUNK / 2 + 1, // 17
};

interface Topology {
  indexAttr: THREE.BufferAttribute;
  triangleCount: number;
  perimeterTop: number[];
  topCount: number;
}

const topologyCache: Partial<Record<ChunkLod, Topology>> = {};

/** Perimeter of a chunk grid, counter-clockwise in the E-N plane, corners once. */
function perimeterTopIndices(n: number): number[] {
  const out: number[] = [];
  // South edge (j = 0), west to east.
  for (let i = 0; i < n; i++) out.push(i);
  // East edge (i = n - 1), south to north.
  for (let j = 1; j < n; j++) out.push(j * n + (n - 1));
  // North edge (j = n - 1), east to west.
  for (let i = n - 2; i >= 0; i--) out.push((n - 1) * n + i);
  // West edge (i = 0), north to south.
  for (let j = n - 2; j >= 1; j--) out.push(j * n);
  return out;
}

function topology(lod: ChunkLod): Topology {
  const cached = topologyCache[lod];
  if (cached !== undefined) return cached;

  const n = VERTS_PER_SIDE[lod];
  const topCount = n * n;
  const perimeterTop = perimeterTopIndices(n);
  const perimCount = perimeterTop.length;
  const indices: number[] = [];

  // Top surface: two triangles per grid quad, counter-clockwise viewed from above.
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  // Skirt strip around all four edges. Skirt vertices follow the perimeter and sit
  // SKIRT_M lower; each perimeter segment gets two outward-facing triangles.
  for (let k = 0; k < perimCount; k++) {
    const k1 = (k + 1) % perimCount;
    const t0 = perimeterTop[k];
    const t1 = perimeterTop[k1];
    const s0 = topCount + k;
    const s1 = topCount + k1;
    indices.push(t0, s0, t1, t1, s0, s1);
  }

  const indexAttr = new THREE.BufferAttribute(new Uint16Array(indices), 1);
  const built: Topology = {
    indexAttr,
    triangleCount: indices.length / 3,
    perimeterTop,
    topCount,
  };
  topologyCache[lod] = built;
  return built;
}

/** Triangle count of one chunk geometry at the given LOD (shared index buffer). */
export function chunkTriangleCount(lod: ChunkLod): number {
  return topology(lod).triangleCount;
}

function toByte(x: number): number {
  const v = Math.round(x * 255);
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Build one chunk's BufferGeometry. Positions are world-space three coordinates
 * (x = E, y = height m, z = -N). Vertex colours are Uint8 normalized.
 * Vertex normals are provided so the vertex shader never reads an undefined
 * `normal` attribute; flatShading still derives face normals from screen-space
 * derivatives (guarded in flatNormalPatch.ts).
 */
export function buildChunkGeometry(
  world: World,
  cx: number,
  cz: number,
  lod: ChunkLod,
): THREE.BufferGeometry {
  const { indexAttr, perimeterTop, topCount } = topology(lod);
  const n = VERTS_PER_SIDE[lod];
  const step = CELLS_PER_LOD[lod];
  const perimCount = perimeterTop.length;
  const totalVerts = topCount + perimCount;

  const positions = new Float32Array(totalVerts * 3);
  const colors = new Uint8Array(totalVerts * 3);

  const hf = world.hf;
  const surface = world.surface;
  const i0 = cx * CELLS_PER_CHUNK;
  const j0 = cz * CELLS_PER_CHUNK;

  for (let jj = 0; jj < n; jj++) {
    for (let ii = 0; ii < n; ii++) {
      const gi = i0 + ii * step;
      const gj = j0 + jj * step;
      const v = jj * n + ii;

      const h = heightAtCell(hf, gi, gj);
      const p = v * 3;
      positions[p] = gi * CELL_M;
      positions[p + 1] = h;
      positions[p + 2] = -(gj * CELL_M);

      const cellIndex = gj * GRID_N + gi;
      const hsl =
        h <= 0 ? ([WATER[0], WATER[1], WATER[2]] as [number, number, number]) : surfaceColor(surface[cellIndex] as Surface);
      const jitter = 1 + TERRAIN_JITTER * (2 * hash32Float(cellIndex) - 1);
      const lightness = Math.min(1, hsl[2] * jitter);
      const rgb = hslToRgb(hsl[0], hsl[1], lightness);
      colors[p] = toByte(rgb[0]);
      colors[p + 1] = toByte(rgb[1]);
      colors[p + 2] = toByte(rgb[2]);
    }
  }

  // Skirt vertices duplicate the perimeter vertices SKIRT_M lower.
  for (let k = 0; k < perimCount; k++) {
    const src = perimeterTop[k];
    const dst = topCount + k;
    const sp = src * 3;
    const dp = dst * 3;
    positions[dp] = positions[sp];
    positions[dp + 1] = positions[sp + 1] - SKIRT_M;
    positions[dp + 2] = positions[sp + 2];
    colors[dp] = colors[sp];
    colors[dp + 1] = colors[sp + 1];
    colors[dp + 2] = colors[sp + 2];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  // Shared per-level index buffer (never recreated per chunk).
  geometry.setIndex(indexAttr);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
