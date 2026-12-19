// Scene graph construction for the 3D view (TDD P1.3, P1.4). No WebGLRenderer here.

import * as THREE from 'three';

import type { World } from '../contracts/world';
import { FOV_DEG, SUN_ELEVATION_DEG } from '../core/constants';
import { FOG_COLOR, GRASS } from './palette';
import { FogController } from './fog';
import { createPlaceholderHut, type PlaceholderHut } from './placeholderHut';
import { ChunkManager, drawRadiusM } from './terrain/chunkManager';
import { patchFlatNormalShaderChunk } from './terrain/flatNormalPatch';

export interface TerrainScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  chunks: ChunkManager;
  fog: FogController;
  /** Phase 3 stand-in marker; Phase 5 replaces it with the real hut and beacon. */
  hut: PlaceholderHut;
  hemiLight: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
}

/** Camera far plane: R_draw + 200 m (TDD P1.3). */
export function updateCameraFar(camera: THREE.PerspectiveCamera, visibilityM: number): void {
  camera.far = drawRadiusM(visibilityM) + 200;
  camera.updateProjectionMatrix();
}

export interface TerrainSceneOptions {
  skipFogPatch?: boolean;
}

export function createTerrainScene(
  world: World,
  canvas?: HTMLCanvasElement,
  opts: TerrainSceneOptions = {},
): TerrainScene {
  const scene = new THREE.Scene();
  const visibilityM = world.weather.visibilityM;

  // Patch the shaders before any material compiles.
  patchFlatNormalShaderChunk();
  const fog = new FogController(scene, { skipPatch: opts.skipFogPatch ?? false });
  fog.setVisibility(visibilityM);

  const aspect =
    canvas !== undefined && canvas.width > 0 && canvas.height > 0
      ? canvas.width / canvas.height
      : 16 / 9;
  const camera = new THREE.PerspectiveCamera(
    FOV_DEG,
    aspect,
    0.1,
    drawRadiusM(visibilityM) + 200,
  );

  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
  });
  const chunks = new ChunkManager(world, scene, material);

  // P3-T12 placeholder stand-in (Phase 5 replaces it with the real hut and beacon).
  const hut = createPlaceholderHut(world);
  hut.setSceneFogDensity(fog.density);
  scene.add(hut.mesh);

  // Lighting estimate (to be measured by the screenshot luma check):
  // Vertex colours are raw palette HSL->RGB in linear working space (grass ~0.30).
  // three r187 Lambert applies BRDF_Lambert = albedo / PI to both lights. With the
  // FOG token sRGB->linearized (~0.48) as hemisphere sky at intensity 1.0, and a
  // white sun at 2.0 with 18 deg elevation (NdotL = sin 18 deg ~ 0.309 on flat
  // ground), the flat-ground irradiance/BRDF factor is (0.48 + 2.0*0.309)/PI ~ 0.35.
  // Grass 0.30 * 0.35 = 0.105 linear -> ~0.36 sRGB displayed luma; slopes average
  // slightly lower. Expected mean unfogged terrain luma ~0.30-0.36, inside 0.22-0.42.
  const hemiLight = new THREE.HemisphereLight(FOG_COLOR.clone(), grassGroundColor(), 1.0);
  hemiLight.position.set(0, 1, 0);
  scene.add(hemiLight);

  const azRad = THREE.MathUtils.degToRad(world.weather.sunAzimuthDeg);
  const elRad = THREE.MathUtils.degToRad(SUN_ELEVATION_DEG);
  const cosEl = Math.cos(elRad);
  const sunDist = 1000;
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(
    Math.sin(azRad) * cosEl * sunDist,
    Math.sin(elRad) * sunDist,
    -Math.cos(azRad) * cosEl * sunDist,
  );
  sun.castShadow = false;
  scene.add(sun);
  scene.add(sun.target);

  return { scene, camera, chunks, fog, hut, hemiLight, sun };
}

function grassGroundColor(): THREE.Color {
  // GRASS-ish dark bounce colour: same hue/saturation as GRASS at 60% lightness.
  return new THREE.Color().setHSL(
    GRASS[0] / 360,
    GRASS[1],
    GRASS[2] * 0.6,
    THREE.SRGBColorSpace,
  );
}
