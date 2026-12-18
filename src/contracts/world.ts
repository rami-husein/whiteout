// src/contracts/world.ts
export const enum Surface { Grass = 0, Scree = 1, Rock = 2, Bog = 3, Snow = 4, Ford = 5, Shore = 6 }
export type FeatureKind = 'cairn' | 'hut' | 'tarn' | 'mine' | 'tor' | 'summit' | 'saddle' | 'ridge' | 'stream' | 'wall' | 'fold';
export interface Vec2 { e: number; n: number }
export interface Heightfield { n: number; cellM: number; offsetM: number; data: Uint16Array }
export interface Polyline { pts: Float32Array; closed: boolean } // e,n pairs
export interface Feature { id: string; kind: FeatureKind; name: string; pos: Vec2; radiusM: number; history: string; geom?: Polyline }
export interface Weather { visibilityM: number; windFromDeg: number; windShiftAtS: number[]; windShiftDeg: number[]; sunAzimuthDeg: number; sunElevationDeg: number }
export interface World {
  spec: { seedKey: string; worldgenVersion: number; dayNo: number | null };
  hf: Heightfield;
  surface: Uint8Array;      // one Surface code per heightfield cell
  streamMask: Uint8Array;   // 1600 x 1600, 2 m cells, 1 = stream water
  streams: Polyline[];
  streamWidthM: number[];   // one entry per stream polyline: the reach's max width in metres
  lakes: { surfaceM: number; outline: Polyline }[];
  features: Feature[]; start: Feature; hut: Feature; huts: Feature[];
  door: Vec2; startYawDeg: number;
  weather: Weather; declinationDeg: number; hash: string;
}
