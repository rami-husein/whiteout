// Fog controller and radial depth patch (TDD P1.4, A8).

import * as THREE from 'three';

import { FOG_K, V0_DEFAULT_M } from '../core/constants';
import { FOG_COLOR } from './palette';

export const FOG_VERTEX_ORIGINAL = 'vFogDepth = - mvPosition.z;';
export const FOG_VERTEX_PATCHED = 'vFogDepth = length( mvPosition.xyz );';

export interface FogShaderChunk {
  fog_vertex: string;
}

/**
 * Replace the camera-space depth with straight-line (radial) distance so screen-edge
 * points fog like centre points at the same real distance. Throws when the chunk text
 * is neither the expected original nor the already-patched version (three.js upgrade).
 */
export function patchFogShaderChunk(chunk: FogShaderChunk = THREE.ShaderChunk): void {
  const source = chunk.fog_vertex;
  if (source.includes(FOG_VERTEX_PATCHED)) return;
  if (!source.includes(FOG_VERTEX_ORIGINAL)) {
    throw new Error(
      `patchFogShaderChunk: THREE.ShaderChunk.fog_vertex changed in three.js r${THREE.REVISION}; ` +
        `expected "${FOG_VERTEX_ORIGINAL}" (TDD P1.4). Update the fog patch.`,
    );
  }
  chunk.fog_vertex = source.replace(FOG_VERTEX_ORIGINAL, FOG_VERTEX_PATCHED);
}

/** CPU reference for FogExp2 with radial distance (matches fog_fragment.glsl.js). */
export function fogFactor(density: number, distM: number): number {
  const d = density * distM;
  return 1 - Math.exp(-(d * d));
}

export interface FogControllerOptions {
  /** Debug only (?nofogpatch=1): skip the radial depth patch to prove tests can fail. */
  skipPatch?: boolean;
}

export class FogController {
  readonly fog: THREE.FogExp2;
  private currentDensity: number;

  constructor(scene: THREE.Scene, opts: FogControllerOptions = {}) {
    if (!(opts.skipPatch ?? false)) {
      patchFogShaderChunk();
    }
    const color = FOG_COLOR.clone();
    this.currentDensity = FOG_K / V0_DEFAULT_M;
    this.fog = new THREE.FogExp2(color, this.currentDensity);
    scene.fog = this.fog;
    scene.background = color.clone();
  }

  setVisibility(visibilityM: number): void {
    this.currentDensity = FOG_K / visibilityM;
    this.fog.density = this.currentDensity;
  }

  get density(): number {
    return this.currentDensity;
  }
}
