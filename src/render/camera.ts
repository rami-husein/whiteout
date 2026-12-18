// Camera rig (TDD P1.3, P1.5, P1.6): interpolated pose, head bob, sight FOV.

import * as THREE from 'three';

import type { SimView } from '../contracts/sim';
import { HEAD_BOB_M, SIGHT_FOV_DEG, SIGHT_FOV_TRANSITION_S } from '../core/constants';
import { updateCameraFar } from './scene';

// With the bottom map sheet open, move the centre of projection to the middle
// of the visible top band: offset 0.29 H puts NDC y=0 at 0.21 H (TDD P2.5).
const MAP_SHEET_VIEW_OFFSET_H = 0.29;

export function setMapSheetOffset(
  camera: THREE.PerspectiveCamera,
  open: boolean,
  widthPx: number,
  heightPx: number,
): void {
  if (open && widthPx > 0 && heightPx > 0) {
    camera.setViewOffset(
      widthPx,
      heightPx,
      0,
      MAP_SHEET_VIEW_OFFSET_H * heightPx,
      widthPx,
      heightPx,
    );
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}

export interface CameraRigOptions {
  reducedMotion: boolean;
  fovDeg: number;
  dtS: number;
}

function wrapAngleRad(rad: number): number {
  const twoPi = Math.PI * 2;
  let a = (rad + Math.PI) % twoPi;
  if (a < 0) a += twoPi;
  return a - Math.PI;
}

export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    this.camera.rotation.order = 'YXZ';
  }

  apply(prev: SimView, cur: SimView, alpha: number, opts: CameraRigOptions): void {
    const a = Math.min(1, Math.max(0, alpha));
    const e = prev.pos.e + (cur.pos.e - prev.pos.e) * a;
    const n = prev.pos.n + (cur.pos.n - prev.pos.n) * a;
    const eyeU = prev.eyeU + (cur.eyeU - prev.eyeU) * a;
    const yaw = prev.yawRad + wrapAngleRad(cur.yawRad - prev.yawRad) * a;

    const moving = cur.moving;
    const bob =
      moving && !opts.reducedMotion
        ? HEAD_BOB_M * Math.abs(Math.sin(Math.PI * cur.stepPhase))
        : 0;

    this.camera.rotation.order = 'YXZ';
    // Three.js cameras look down local -Z; positive rotation.x lifts the view
    // toward +Y, so positive pitch/tilt looks up. Reduced motion turns tilt off.
    const tilt = opts.reducedMotion ? 0 : cur.tiltRad;
    this.camera.rotation.x = cur.pitchRad + tilt;
    this.camera.rotation.y = -yaw;
    this.camera.rotation.z = 0;
    this.camera.position.set(e, eyeU + bob, -n);

    const targetFov = cur.compass.sighting ? SIGHT_FOV_DEG : opts.fovDeg;
    const rateDegPerS = Math.abs(opts.fovDeg - SIGHT_FOV_DEG) / SIGHT_FOV_TRANSITION_S;
    const maxStep = rateDegPerS * Math.max(0, opts.dtS);
    const diff = targetFov - this.camera.fov;
    let fovChanged = false;
    if (Math.abs(diff) <= maxStep) {
      if (this.camera.fov !== targetFov) {
        this.camera.fov = targetFov;
        fovChanged = true;
      }
    } else if (maxStep > 0) {
      this.camera.fov += Math.sign(diff) * maxStep;
      fovChanged = true;
    }

    updateCameraFar(this.camera, cur.visibilityM);
    if (fovChanged) {
      this.camera.updateProjectionMatrix();
    }
  }
}
