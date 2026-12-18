// Flat-shaded terrain normal guard (TDD P1.3). SwiftShader can produce a zero-length
// screen-space derivative normal for triangles clipped by the near plane when a grid
// row lies in the camera plane (e.g. spawn on a heightfield grid vertex). normalize(0)
// is NaN, which turns the whole fragment black. Fall back to world-up in view space.

import * as THREE from 'three';

export const FLAT_NORMAL_ORIGINAL = 'vec3 normal = normalize( cross( fdx, fdy ) );';

export const FLAT_NORMAL_PATCHED = `vec3 flatCross = cross( fdx, fdy );
	float flatCrossLen = length( flatCross );
	vec3 normal = ( flatCrossLen > 0.0 && flatCrossLen < 1e30 )
		? flatCross / flatCrossLen
		: normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );`;

export interface FlatNormalShaderChunk {
  normal_fragment_begin: string;
}

/**
 * Guard the FLAT_SHADED derivative normal in normal_fragment_begin. Idempotent;
 * throws when the chunk text changes on a three.js upgrade.
 */
export function patchFlatNormalShaderChunk(
  chunk: FlatNormalShaderChunk = THREE.ShaderChunk,
): void {
  const source = chunk.normal_fragment_begin;
  if (source.includes(FLAT_NORMAL_PATCHED)) return;
  if (!source.includes(FLAT_NORMAL_ORIGINAL)) {
    throw new Error(
      `patchFlatNormalShaderChunk: THREE.ShaderChunk.normal_fragment_begin changed in three.js r${THREE.REVISION}; ` +
        `expected "${FLAT_NORMAL_ORIGINAL}" (TDD P1.3). Update the flat-normal patch.`,
    );
  }
  chunk.normal_fragment_begin = source.replace(FLAT_NORMAL_ORIGINAL, FLAT_NORMAL_PATCHED);
}
