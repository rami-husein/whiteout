import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import type { SimView } from '../../src/contracts/sim';
import { Surface } from '../../src/contracts/world';
import { HEAD_BOB_M, SIGHT_FOV_DEG } from '../../src/core/constants';
import { CameraRig, setMapSheetOffset } from '../../src/render/camera';
import { drawRadiusM } from '../../src/render/terrain/chunkManager';

function makeView(partial: Partial<SimView> = {}): SimView {
  return {
    tS: 0,
    pos: { e: 0, n: 0 },
    eyeU: 1.7,
    yawRad: 0,
    pitchRad: 0,
    tiltRad: 0,
    stepPhase: 0,
    moving: false,
    mapOpen: false,
    fatigue: 0,
    cold: 0,
    visibilityM: 38,
    exposure: 0,
    windFromDeg: 0,
    doublePaces: 0,
    nominalM: 0,
    pathM: 0,
    glimpse: { g: 0, peakVisibilityM: 38, windowAzDeg: 0, active: false },
    compass: { needleDeg: 0, bezelDeg: 0, sighting: false },
    surfaceUnderfoot: Surface.Grass,
    fixes: [],
    ended: null,
    ...partial,
  };
}

function makeCamera(): THREE.PerspectiveCamera {
  return new THREE.PerspectiveCamera(70, 1, 0.1, 100);
}

describe('P1-T10 camera rig', () => {
  it('interpolates position, eye height, yaw and maps E/U/N to three coordinates', () => {
    const camera = makeCamera();
    const rig = new CameraRig(camera);
    const prev = makeView({ pos: { e: 0, n: 0 }, eyeU: 1.7, yawRad: 0 });
    const cur = makeView({
      pos: { e: 10, n: 20 },
      eyeU: 3.7,
      yawRad: 0.2,
      pitchRad: 0.1,
      tiltRad: 0.05,
    });
    rig.apply(prev, cur, 0.5, { reducedMotion: false, fovDeg: 70, dtS: 0 });

    expect(camera.rotation.order).toBe('YXZ');
    expect(camera.position.x).toBeCloseTo(5, 6);
    expect(camera.position.y).toBeCloseTo(2.7, 6);
    expect(camera.position.z).toBeCloseTo(-10, 6);
    expect(camera.rotation.y).toBeCloseTo(-0.1, 6);
    expect(camera.rotation.x).toBeCloseTo(0.15, 6);
    expect(camera.rotation.z).toBe(0);
    expect(camera.far).toBeCloseTo(drawRadiusM(38) + 200, 6);
  });

  it('adds tilt to pitch, and reduced motion ignores tilt', () => {
    const camera = makeCamera();
    const rig = new CameraRig(camera);
    const view = makeView({ pitchRad: 0.1, tiltRad: 0.05 });

    rig.apply(view, view, 1, { reducedMotion: false, fovDeg: 70, dtS: 0 });
    expect(camera.rotation.x).toBeCloseTo(0.15, 6);

    rig.apply(view, view, 1, { reducedMotion: true, fovDeg: 70, dtS: 0 });
    expect(camera.rotation.x).toBeCloseTo(0.1, 6);
  });

  it('interpolates yaw across the -pi/pi seam by the shortest angle', () => {
    const camera = makeCamera();
    const rig = new CameraRig(camera);
    const deg = Math.PI / 180;
    const prev = makeView({ yawRad: 170 * deg });
    const cur = makeView({ yawRad: -170 * deg });
    rig.apply(prev, cur, 0.5, { reducedMotion: false, fovDeg: 70, dtS: 0 });
    expect(Math.abs(Math.abs(camera.rotation.y) - Math.PI)).toBeLessThan(1e-6);
  });

  it('applies head bob only while moving and respects reduced motion', () => {
    const deg = 0;
    const camera = makeCamera();
    const rig = new CameraRig(camera);
    const prev = makeView({ stepPhase: 0.5, moving: true });
    const cur = makeView({ stepPhase: 0.5, moving: true, eyeU: 2 });
    rig.apply(prev, cur, 1, { reducedMotion: false, fovDeg: 70, dtS: deg });
    expect(camera.position.y).toBeCloseTo(2 + HEAD_BOB_M, 6);

    rig.apply(prev, cur, 1, { reducedMotion: true, fovDeg: 70, dtS: 0 });
    expect(camera.position.y).toBeCloseTo(2, 6);

    const still = makeView({ stepPhase: 0.5, moving: false, eyeU: 2 });
    rig.apply(still, still, 1, { reducedMotion: false, fovDeg: 70, dtS: 0 });
    expect(camera.position.y).toBeCloseTo(2, 6);
  });

  it('moves FOV toward 45 while sighting and back to 70 at the transition rate', () => {
    const camera = makeCamera();
    const rig = new CameraRig(camera);
    const normal = makeView();
    const sighting = makeView({ compass: { needleDeg: 0, bezelDeg: 0, sighting: true } });

    rig.apply(normal, sighting, 1, { reducedMotion: false, fovDeg: 70, dtS: 0.125 });
    expect(camera.fov).toBeCloseTo(57.5, 6);

    rig.apply(normal, sighting, 1, { reducedMotion: false, fovDeg: 70, dtS: 10 });
    expect(camera.fov).toBeCloseTo(SIGHT_FOV_DEG, 6);

    rig.apply(normal, normal, 1, { reducedMotion: false, fovDeg: 70, dtS: 0.25 });
    expect(camera.fov).toBeCloseTo(70, 6);

    rig.apply(normal, sighting, 1, { reducedMotion: false, fovDeg: 70, dtS: 0 });
    expect(camera.fov).toBeCloseTo(70, 6);
  });

  it('setMapSheetOffset moves the horizon to 0.21 H and clears back to 0.5 H', () => {
    const W = 1600;
    const H = 900;
    const camera = new THREE.PerspectiveCamera(70, W / H, 0.1, 100);
    const projectY = (): number => {
      camera.updateMatrixWorld();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      return new THREE.Vector3(0, 0, -30).project(camera).y;
    };

    expect(projectY()).toBeCloseTo(0, 6);
    expect((0.5 - projectY() / 2) * H).toBeCloseTo(0.5 * H, 3);

    setMapSheetOffset(camera, true, W, H);
    const openNdc = projectY();
    expect(openNdc).toBeCloseTo(0.58, 6);
    expect((0.5 - openNdc / 2) * H).toBeCloseTo(0.21 * H, 3);

    setMapSheetOffset(camera, false, W, H);
    expect(projectY()).toBeCloseTo(0, 6);
    expect(camera.view?.enabled ?? false).toBe(false);
  });
});
