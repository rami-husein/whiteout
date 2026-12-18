// Map data bundle (TDD P2.4, P2-T07): world + precomputed hillshade + contours.
// Pure data types; no player/sim state ever enters this structure (P2-A4).

import type { World } from '../../contracts/world';
import type { ContourSet } from '../../core/map/contours';

export interface MapData {
  world: World;
  hillshade: Uint8Array;
  contours: ContourSet;
}
