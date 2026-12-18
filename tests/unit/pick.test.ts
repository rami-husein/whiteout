import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { pickTerrain } from '../../src/render/pick';
import { synthWorld } from './synthWorld';

const DEG = Math.PI / 180;

function makeCamera(pitchDeg: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 1000);
  camera.rotation.order = 'YXZ';
  camera.position.set(1600, 51.7, -1600);
  camera.rotation.set(pitchDeg * DEG, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe('terrain picker (TDD P1.5, P1-T09/T10)', () => {
  const world = synthWorld(() => 50);

  it('hits ~9.64 m ahead on flat ground looking 10 degrees down', () => {
    const camera = makeCamera(-10);
    const hit = pickTerrain(camera, 0, 0, world, 100);
    expect(hit).not.toBeNull();
    if (hit === null) return;
    const aheadM = Math.hypot(hit.e - 1600, hit.n - 1600);
    const expectedM = 1.7 / Math.tan(10 * DEG);
    expect(Math.abs(aheadM - expectedM)).toBeLessThan(0.3);
    // Looking down while facing north lands north of the camera.
    expect(hit.n).toBeGreaterThan(1600 + expectedM - 0.3);
    expect(Math.abs(hit.e - 1600)).toBeLessThan(0.01);
  });

  it('returns null when the ray looks up', () => {
    const camera = makeCamera(10);
    expect(pickTerrain(camera, 0, 0, world, 100)).toBeNull();
  });

  it('returns null when the hit lies beyond maxDistM', () => {
    const camera = makeCamera(-10);
    expect(pickTerrain(camera, 0, 0, world, 5)).toBeNull();
    expect(pickTerrain(camera, 0, 0, world, 100)).not.toBeNull();
  });
});
