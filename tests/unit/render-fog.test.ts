import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';

import { FOG_K, V0_DEFAULT_M } from '../../src/core/constants';
import { FOG_COLOR } from '../../src/render/palette';
import {
  FOG_VERTEX_ORIGINAL,
  FOG_VERTEX_PATCHED,
  FogController,
  fogFactor,
  patchFogShaderChunk,
} from '../../src/render/fog';

const originalChunk = THREE.ShaderChunk.fog_vertex;

afterEach(() => {
  THREE.ShaderChunk.fog_vertex = originalChunk;
});

describe('P1-T08 fog', () => {
  it('three r187 ShaderChunk.fog_vertex contains the expected original line (version guard)', () => {
    expect(FOG_VERTEX_ORIGINAL).toBe('vFogDepth = - mvPosition.z;');
    expect(FOG_VERTEX_PATCHED).toBe('vFogDepth = length( mvPosition.xyz );');
    expect(THREE.ShaderChunk.fog_vertex).toContain(FOG_VERTEX_ORIGINAL);
  });

  it('patches the real chunk and is idempotent', () => {
    patchFogShaderChunk();
    expect(THREE.ShaderChunk.fog_vertex).toContain(FOG_VERTEX_PATCHED);
    expect(THREE.ShaderChunk.fog_vertex).not.toContain(FOG_VERTEX_ORIGINAL);
    const once = THREE.ShaderChunk.fog_vertex;
    expect(() => patchFogShaderChunk()).not.toThrow();
    expect(THREE.ShaderChunk.fog_vertex).toBe(once);
  });

  it('throws when the original line is absent, naming the three.js revision', () => {
    const fake = { fog_vertex: 'something else' };
    expect(() => patchFogShaderChunk(fake)).toThrow(Error);
    expect(() => patchFogShaderChunk(fake)).toThrow(new RegExp(`three\\.js r${THREE.REVISION}`));
  });

  it('FogController patches on construction and sets background and FogExp2 density', () => {
    THREE.ShaderChunk.fog_vertex = originalChunk;
    const scene = new THREE.Scene();
    const controller = new FogController(scene);

    expect(THREE.ShaderChunk.fog_vertex).toContain(FOG_VERTEX_PATCHED);
    expect(scene.background).toBeInstanceOf(THREE.Color);
    expect((scene.background as THREE.Color).equals(FOG_COLOR)).toBe(true);
    expect(scene.fog).toBeInstanceOf(THREE.FogExp2);
    expect(controller.density).toBeCloseTo(FOG_K / V0_DEFAULT_M, 10);

    controller.setVisibility(38);
    expect(controller.density).toBeCloseTo(1.7308 / 38, 10);
    expect((scene.fog as THREE.FogExp2).density).toBeCloseTo(1.7308 / 38, 10);
    expect((scene.fog as THREE.FogExp2).color.equals(FOG_COLOR)).toBe(true);
  });

  it('fogFactor at the visibility distance leaves 5 percent contrast', () => {
    const density = 1.7308 / 38;
    expect(fogFactor(density, 0)).toBe(0);
    expect(fogFactor(density, 38)).toBeCloseTo(0.95, 3);
    expect(Math.abs(fogFactor(density, 38) - 0.95)).toBeLessThan(0.001);
  });
});
