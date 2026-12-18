import type { Vec2, Surface } from './world';

// src/contracts/sim.ts
export type RunOutcome = 'arrived' | 'cold' | 'abandoned';
export interface SimInput {
  dtS: number; moveFwd: number; moveStrafe: number;       // -1..1
  yawDeltaRad: number; pitchDeltaRad: number;
  sight: boolean; bezelDeltaDeg: number; mapOpen: boolean;
  walkTarget: Vec2 | null; placeFix: Vec2 | null; undoFix: boolean;
}
export interface Fix { tS: number; mark: Vec2; truth: Vec2 }
export interface GlimpseView { g: number; peakVisibilityM: number; windowAzDeg: number; active: boolean }
export interface SimView {
  tS: number; pos: Vec2; eyeU: number; yawRad: number; pitchRad: number; tiltRad: number;
  stepPhase: number; moving: boolean; mapOpen: boolean;
  fatigue: number; cold: number; visibilityM: number; glimpse: GlimpseView;
  exposure: number; windFromDeg: number;
  doublePaces: number; nominalM: number; pathM: number;
  compass: { needleDeg: number; bezelDeg: number; sighting: boolean };
  surfaceUnderfoot: Surface; fixes: readonly Fix[]; ended: RunOutcome | null;
}
export type SimEvent =
  | { type: 'step'; foot: 'L' | 'R'; surface: Surface; strideM: number; gradient: number; speedMps: number }
  | { type: 'chime'; index: number; triple: boolean }
  | { type: 'glimpsePrewarm' } | { type: 'glimpseStart'; peakM: number } | { type: 'glimpseEnd' }
  | { type: 'fix'; fix: Fix } | { type: 'windShift'; fromDeg: number; toDeg: number }
  | { type: 'streamNear'; distM: number; bearingDeg: number }
  | { type: 'blocked'; reason: 'cliff' | 'sea' }
  | { type: 'arrive' } | { type: 'coldOut' } | { type: 'abandon' };
export interface Sim { view(): SimView; step(input: SimInput): SimEvent[]; snapshot(): unknown }
