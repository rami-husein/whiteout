// Phase 3 placeholder hut marker (P3-T12, TDD P3.4). A warm emissive box at
// world.hut as a stand-in until Phase 5 builds the real hut and beacon.
//
// It has its own fog density: PLACEHOLDER_HUT_FOG_FACTOR * scene fog density,
// so the warm marker stays readable to about 110 m (at V0 = 38 m) where the
// terrain is already fully fogged. A ShaderMaterial is used because the shared
// FogExp2 uniform comes from the scene; the box needs a fraction of it.

import * as THREE from 'three';

import type { World } from '../contracts/world';
import {
  PLACEHOLDER_HUT_DEPTH_M,
  PLACEHOLDER_HUT_FOG_FACTOR,
  PLACEHOLDER_HUT_HEIGHT_M,
  PLACEHOLDER_HUT_WIDTH_M,
} from '../core/constants';
import { heightAt } from '../core/hf';
import { FOG_COLOR, WARM } from './palette';

export interface PlaceholderHut {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  /** Call whenever the scene fog density changes (setVisibility). */
  setSceneFogDensity(sceneDensity: number): void;
}

const VERTEX_SHADER = `
varying float vFogDepth;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vFogDepth = length(worldPos.xyz - cameraPosition);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const FRAGMENT_SHADER = `
uniform vec3 uColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying float vFogDepth;
void main() {
  float d = uFogDensity * vFogDepth;
  float fogFactor = 1.0 - exp(-(d * d));
  gl_FragColor = vec4(mix(uColor, uFogColor, clamp(fogFactor, 0.0, 1.0)), 1.0);
  #include <colorspace_fragment>
}
`;

/** Reference fog factor for the placeholder box (matches the shader). */
export function placeholderHutFogFactor(sceneDensity: number, distM: number): number {
  const d = PLACEHOLDER_HUT_FOG_FACTOR * sceneDensity * distM;
  return 1 - Math.exp(-(d * d));
}

export function createPlaceholderHut(world: World): PlaceholderHut {
  const geometry = new THREE.BoxGeometry(
    PLACEHOLDER_HUT_WIDTH_M,
    PLACEHOLDER_HUT_HEIGHT_M,
    PLACEHOLDER_HUT_DEPTH_M,
  );
  const color = new THREE.Color().setHSL(
    WARM[0] / 360,
    WARM[1],
    WARM[2],
    THREE.SRGBColorSpace,
  );
  const material = new THREE.ShaderMaterial({
    name: 'PlaceholderHutShader',
    uniforms: {
      uColor: { value: color },
      uFogColor: { value: FOG_COLOR.clone() },
      uFogDensity: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'placeholder-hut';
  const groundM = heightAt(world.hf, world.hut.pos.e, world.hut.pos.n);
  mesh.position.set(
    world.hut.pos.e,
    groundM + PLACEHOLDER_HUT_HEIGHT_M / 2,
    -world.hut.pos.n,
  );
  mesh.updateMatrixWorld(true);

  return {
    mesh,
    material,
    setSceneFogDensity(sceneDensity: number): void {
      material.uniforms.uFogDensity!.value = PLACEHOLDER_HUT_FOG_FACTOR * sceneDensity;
    },
  };
}
