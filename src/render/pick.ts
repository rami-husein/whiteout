// Terrain picking by pure ray march against the heightfield (TDD P1.5, P1-T09/T10).
// No three Raycaster and no meshes: march the camera ray and test heightAt directly.

import * as THREE from 'three';

import type { Vec2, World } from '../contracts/world';
import { PICK_BISECT_ITERS, PICK_STEP_M } from '../core/constants';
import { heightAt } from '../core/hf';

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();

function rayBelowTerrain(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  t: number,
  world: World,
): boolean {
  const e = origin.x + dir.x * t;
  const u = origin.y + dir.y * t;
  const n = -(origin.z + dir.z * t);
  return u <= heightAt(world.hf, e, n);
}

/**
 * Pick a terrain point along the camera ray through normalised device coords
 * (ndcX, ndcY). Marches in PICK_STEP_M steps up to maxDistM, then bisects the
 * first crossing to refine. Returns null when the ray does not hit terrain
 * within maxDistM.
 */
export function pickTerrain(
  camera: THREE.PerspectiveCamera,
  ndcX: number,
  ndcY: number,
  world: World,
  maxDistM: number,
): Vec2 | null {
  if (!(maxDistM > 0)) return null;
  camera.updateMatrixWorld();
  _origin.setFromMatrixPosition(camera.matrixWorld);
  _dir.set(ndcX, ndcY, 0.5).unproject(camera).sub(_origin).normalize();

  let prevT = 0;
  let t = PICK_STEP_M;
  while (t <= maxDistM + 1e-9) {
    if (rayBelowTerrain(_origin, _dir, t, world)) {
      let lo = prevT;
      let hi = t;
      for (let i = 0; i < PICK_BISECT_ITERS; i++) {
        const mid = (lo + hi) * 0.5;
        if (rayBelowTerrain(_origin, _dir, mid, world)) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      const hitT = (lo + hi) * 0.5;
      return {
        e: _origin.x + _dir.x * hitT,
        n: -(_origin.z + _dir.z * hitT),
      };
    }
    prevT = t;
    t += PICK_STEP_M;
  }
  return null;
}
