// Sim controller: movement, look, click-to-move, eye smoothing, step phase,
// compass wiring and track recording (TDD 1.6-1.8, P1.5, P1.7).

import type { Fix, RunOutcome, Sim, SimEvent, SimInput, SimView } from '../../contracts/sim';
import type { Surface, Vec2, World } from '../../contracts/world';
import {
  ARRIVE_RADIUS_M,
  ASCENT_EFFORT_M,
  BASE_DOUBLE_PACE_M,
  BLOCKED_EVENT_MIN_INTERVAL_S,
  CELL_M,
  CHIME_BUNDLE,
  CHIME_EVERY_DOUBLE_PACES,
  CHIME_TRUE_EVERY_M,
  EXPOSURE_UPDATE_S,
  EYE_HEIGHT_M,
  EYE_SMOOTH_TAU_S,
  GRID_N,
  PITCH_LIMIT_DEG,
  SEA_BLOCK_DEPTH_M,
  SIM_DT_S,
  SPAWN_OFFSET_M,
  STREAM_AUDIBLE_M,
  STREAM_NEAR_INTERVAL_S,
  WALK_SPEED_MPS,
  WALK_TARGET_ARRIVE_M,
  WALK_TARGET_TURN_DEG_PER_S,
  WORLD_SIZE_M,
} from '../constants';
import { heightAt, idx } from '../hf';
import { clamp, wrapDeg } from '../math';
import { TrackRecorder } from '../score/record';
import { createCompass, stepCompass, type CompassState } from './compass';
import { crestExposure } from './exposure';
import { effortForFatigue, fatigueFromEffort } from './fatigue';
import { addFix, cloneFix, cloneFixes, removeLastFix } from './fixes';
import {
  attemptMove,
  buildLakeGrid,
  directionFactor,
  directionFromLocal,
  directionalGradient,
  normalizeLocal,
  slopeFactor,
  type BlockReason,
} from './move';
import { strideM, surfaceSpeedFactor } from './stride';
import { buildStreamIndex, nearestStream as nearestStreamAt, type StreamReading } from './streamIndex';
import { stepTilt, tiltTargetRad, viewGradient } from './tilt';
import { windFromDegAt } from './wind';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const PITCH_LIMIT_RAD = PITCH_LIMIT_DEG * DEG_TO_RAD;
const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const STREAM_EMIT_SUBSTEPS = Math.max(1, Math.round(STREAM_NEAR_INTERVAL_S / SIM_DT_S));

export type ChimeMode = 'nominal' | 'true' | 'off';

export interface SimOptions {
  startPos?: Vec2;
  startYawDeg?: number;
  chimeMode?: ChimeMode;
  bundleKm?: boolean;
  /** Run timeout in sim seconds (P3.4 playtest: 25 min). Unset = no timeout. */
  timeoutS?: number;
}

export interface SimDebug {
  teleport(e: number, n: number, yawDeg: number): void;
  setVisibility(m: number): void;
  setFatigue(f: number): void;
  setPitchDeg(deg: number): void;
  nearestStream(): StreamReading;
  stateHash(): string;
  recorder(): TrackRecorder;
}

function wrapAngleRad(rad: number): number {
  const twoPi = 2 * Math.PI;
  let a = (rad + Math.PI) % twoPi;
  if (a < 0) {
    a += twoPi;
  }
  return a - Math.PI;
}

function fnv1a32Hex(s: string): string {
  let h = FNV_OFFSET_BASIS;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return (`00000000${(h >>> 0).toString(16)}`).slice(-8);
}

function canStand(world: World, p: Vec2): boolean {
  if (p.e < 0 || p.e > WORLD_SIZE_M || p.n < 0 || p.n > WORLD_SIZE_M) {
    return false;
  }
  return heightAt(world.hf, p.e, p.n) >= -SEA_BLOCK_DEPTH_M;
}

function spawnPos(world: World): Vec2 {
  const s = world.start.pos;
  const candidates: Vec2[] = [
    { e: s.e, n: s.n - SPAWN_OFFSET_M },
    { e: s.e + SPAWN_OFFSET_M, n: s.n },
    { e: s.e, n: s.n + SPAWN_OFFSET_M },
    { e: s.e - SPAWN_OFFSET_M, n: s.n },
  ];
  for (const c of candidates) {
    if (canStand(world, c)) {
      return c;
    }
  }
  return { e: s.e, n: s.n };
}

function surfaceAt(world: World, eM: number, nM: number): Surface {
  const i = clamp(Math.round(eM / CELL_M), 0, GRID_N - 1);
  const j = clamp(Math.round(nM / CELL_M), 0, GRID_N - 1);
  return world.surface[idx(i, j)] as Surface;
}

export function createSim(world: World, opts: SimOptions = {}): Sim & SimDebug {
  const spawn = opts.startPos ? { e: opts.startPos.e, n: opts.startPos.n } : spawnPos(world);
  let posE = spawn.e;
  let posN = spawn.n;
  let yawRad = (opts.startYawDeg ?? world.startYawDeg) * DEG_TO_RAD;
  let pitchRad = 0;
  let tiltRad = 0;
  let eyeU = heightAt(world.hf, posE, posN) + EYE_HEIGHT_M;
  let stepPhase = 0;
  let foot: 'L' | 'R' = 'L';
  let walkTarget: Vec2 | null = null;
  const compass: CompassState = createCompass(wrapDeg(yawRad * RAD_TO_DEG));
  let tS = 0;
  let lastBlockedTS = -1;
  const chimeMode: ChimeMode = opts.chimeMode ?? 'nominal';
  const bundleKm = opts.bundleKm ?? true;
  const timeoutS = opts.timeoutS ?? null;
  let ended: RunOutcome | null = null;
  let effortM = 0;
  let doublePaces = 0;
  let pathM = 0;
  let nextTrueChimeIndex = 1;
  let visibilityDebugM: number | null = null;
  let mapOpen = false;
  let moving = false;
  const lakeGrid = buildLakeGrid(world);
  const streamIndex = buildStreamIndex(world);
  let exposure = crestExposure(world.hf, { e: posE, n: posN });
  let nextExposureTS = EXPOSURE_UPDATE_S;
  let subStepCount = 0;
  let latestStream: StreamReading = nearestStreamAt(streamIndex, { e: posE, n: posN });
  const fixes: Fix[] = [];
  const recorder = new TrackRecorder();
  recorder.sample(0, { e: posE, n: posN }, yawRad);

  function step(input: SimInput): SimEvent[] {
    const events: SimEvent[] = [];
    // Once the run has ended (arrived or abandoned), movement and input are frozen.
    if (ended !== null) return events;
    const subSteps = Math.floor(input.dtS / SIM_DT_S + 1e-9);
    const dt = SIM_DT_S;

    for (let sub = 0; sub < subSteps; sub++) {
      const isFirst = sub === 0;

      if (isFirst) {
        yawRad += input.yawDeltaRad;
        pitchRad = clamp(pitchRad + input.pitchDeltaRad, -PITCH_LIMIT_RAD, PITCH_LIMIT_RAD);
      }
      mapOpen = input.mapOpen;
      const bezelDeltaDeg = isFirst ? input.bezelDeltaDeg : 0;

      let f = clamp(input.moveFwd, -1, 1);
      let s = clamp(input.moveStrafe, -1, 1);
      let wasd = f !== 0 || s !== 0;
      if (mapOpen) {
        // While reading the map, movement input is ignored and any click-to-move
        // target is cancelled; yaw and compass input still apply.
        f = 0;
        s = 0;
        wasd = false;
        walkTarget = null;
      } else if (wasd) {
        walkTarget = null;
      } else if (input.walkTarget !== null) {
        walkTarget = { e: input.walkTarget.e, n: input.walkTarget.n };
      }

      let targetStop = false;
      if (!mapOpen && !wasd && walkTarget !== null) {
        const dE = walkTarget.e - posE;
        const dN = walkTarget.n - posN;
        const distM = Math.sqrt(dE * dE + dN * dN);
        if (distM <= WALK_TARGET_ARRIVE_M) {
          walkTarget = null;
          targetStop = true;
        } else {
          const desiredRad = Math.atan2(dE, dN);
          const errRad = wrapAngleRad(desiredRad - yawRad);
          const maxTurnRad = WALK_TARGET_TURN_DEG_PER_S * DEG_TO_RAD * dt;
          yawRad += clamp(errRad, -maxTurnRad, maxTurnRad);
          f = 1;
          s = 0;
        }
      }

      let movedM = 0;
      let gradient = 0;
      let speedMps = 0;
      let blockedReason: BlockReason | null = null;

      const surfaceUnderfoot = surfaceAt(world, posE, posN);
      let hBefore = 0;

      if (!targetStop) {
        const local = normalizeLocal(f, s);
        if (local.f !== 0 || local.s !== 0) {
          const factor = directionFactor(local.f, local.s);
          const dir = directionFromLocal(yawRad, local.f, local.s);
          gradient = directionalGradient(world.hf, posE, posN, dir.e, dir.n);
          speedMps =
            WALK_SPEED_MPS *
            factor *
            slopeFactor(gradient) *
            surfaceSpeedFactor(surfaceUnderfoot);
          const distM = speedMps * dt;
          hBefore = heightAt(world.hf, posE, posN);
          const attempt = attemptMove(
            world,
            { e: posE, n: posN },
            dir.e * distM,
            dir.n * distM,
            lakeGrid,
          );
          if (attempt.movedM > 0) {
            posE = attempt.pos.e;
            posN = attempt.pos.n;
            movedM = attempt.movedM;
          }
          blockedReason = attempt.blocked;
        }
      }

      if (
        blockedReason !== null &&
        tS - lastBlockedTS >= BLOCKED_EVENT_MIN_INTERVAL_S - 1e-9
      ) {
        events.push({ type: 'blocked', reason: blockedReason });
        lastBlockedTS = tS;
      }

      if (movedM > 0) {
        const dh = heightAt(world.hf, posE, posN) - hBefore;
        effortM += movedM + ASCENT_EFFORT_M * Math.max(0, dh);
        pathM += movedM;
        const fatigueNow = fatigueFromEffort(effortM);
        const currentStrideM = strideM({
          g: gradient,
          surface: surfaceUnderfoot,
          fatigue: fatigueNow,
        });
        const stepLenM = currentStrideM / 2;
        let prevFloor = Math.floor(stepPhase);
        stepPhase += movedM / stepLenM;
        const curFloor = Math.floor(stepPhase);
        while (curFloor > prevFloor) {
          events.push({
            type: 'step',
            foot,
            surface: surfaceUnderfoot,
            strideM: currentStrideM,
            gradient,
            speedMps,
          });
          if (foot === 'L') {
            doublePaces += 1;
            if (
              chimeMode === 'nominal' &&
              doublePaces % CHIME_EVERY_DOUBLE_PACES === 0
            ) {
              const index = doublePaces / CHIME_EVERY_DOUBLE_PACES;
              events.push({
                type: 'chime',
                index,
                triple: bundleKm && index % CHIME_BUNDLE === 0,
              });
            }
          }
          foot = foot === 'L' ? 'R' : 'L';
          prevFloor++;
        }
        if (chimeMode === 'true') {
          while (pathM >= nextTrueChimeIndex * CHIME_TRUE_EVERY_M) {
            const index = nextTrueChimeIndex;
            events.push({
              type: 'chime',
              index,
              triple: bundleKm && index % CHIME_BUNDLE === 0,
            });
            nextTrueChimeIndex += 1;
          }
        }
      }

      moving = movedM > 0;
      const targetEyeU = heightAt(world.hf, posE, posN) + EYE_HEIGHT_M;
      eyeU += (targetEyeU - eyeU) * (1 - Math.exp(-dt / EYE_SMOOTH_TAU_S));

      // Terrain sense: gradient straight ahead of the camera at the current position.
      const gView = viewGradient(world.hf, posE, posN, yawRad);
      tiltRad = stepTilt(tiltRad, tiltTargetRad(gView), dt);

      stepCompass(compass, {
        dtS: dt,
        trueHeadingDeg: wrapDeg(yawRad * RAD_TO_DEG),
        declinationDeg: world.declinationDeg,
        moving,
        stepPhase,
        sighting: input.sight,
        bezelDeltaDeg,
      });

      tS += dt;
      subStepCount += 1;
      recorder.sample(tS, { e: posE, n: posN }, yawRad);

      while (tS + 1e-9 >= nextExposureTS) {
        exposure = crestExposure(world.hf, { e: posE, n: posN });
        nextExposureTS += EXPOSURE_UPDATE_S;
      }

      latestStream = nearestStreamAt(streamIndex, { e: posE, n: posN });
      if (
        subStepCount % STREAM_EMIT_SUBSTEPS === 0 &&
        latestStream.distM <= STREAM_AUDIBLE_M
      ) {
        events.push({
          type: 'streamNear',
          distM: latestStream.distM,
          bearingDeg: latestStream.bearingDeg,
        });
      }

      if (isFirst) {
        if (input.undoFix) {
          removeLastFix(fixes);
        }
        if (input.placeFix !== null) {
          const fix = addFix(fixes, tS, input.placeFix, { e: posE, n: posN });
          if (fix !== null) {
            events.push({ type: 'fix', fix: cloneFix(fix) });
          }
        }
      }

      if (ended === null) {
        const dE = posE - world.door.e;
        const dN = posN - world.door.n;
        const doorDistM = Math.sqrt(dE * dE + dN * dN);
        if (doorDistM <= ARRIVE_RADIUS_M) {
          ended = 'arrived';
          events.push({ type: 'arrive' });
        } else if (timeoutS !== null && tS + 1e-6 >= timeoutS) {
          ended = 'abandoned';
          events.push({ type: 'abandon' });
        }
      }
      if (ended !== null) break;
    }

    return events;
  }

  function view(): SimView {
    const visibilityM = visibilityDebugM ?? world.weather.visibilityM;
    return {
      tS,
      pos: { e: posE, n: posN },
      eyeU,
      yawRad,
      pitchRad,
      tiltRad,
      stepPhase,
      moving,
      mapOpen,
      fatigue: fatigueFromEffort(effortM),
      cold: 0,
      visibilityM,
      exposure,
      windFromDeg: windFromDegAt(world.weather, tS),
      doublePaces,
      nominalM: doublePaces * BASE_DOUBLE_PACE_M,
      pathM,
      glimpse: { g: 0, peakVisibilityM: visibilityM, windowAzDeg: 0, active: false },
      compass: {
        needleDeg: compass.needleDeg,
        bezelDeg: compass.bezelDeg,
        sighting: compass.sighting,
      },
      surfaceUnderfoot: surfaceAt(world, posE, posN),
      fixes: cloneFixes(fixes),
      ended,
    };
  }

  function snapshot(): unknown {
    return {
      tS,
      pos: { e: posE, n: posN },
      yawRad,
      pitchRad,
      tiltRad,
      eyeU,
      stepPhase,
      foot,
      walkTarget: walkTarget ? { e: walkTarget.e, n: walkTarget.n } : null,
      compass: {
        needleDeg: compass.needleDeg,
        velDegPerS: compass.velDegPerS,
        bezelDeg: compass.bezelDeg,
        sighting: compass.sighting,
      },
      lastBlockedTS,
      effortM,
      doublePaces,
      pathM,
      nextTrueChimeIndex,
      chimeMode,
      bundleKm,
      visibilityDebugM,
      mapOpen,
      moving,
      exposure,
      subStepCount,
      fixes: cloneFixes(fixes),
      recorder: Array.from(recorder.toInt32()),
      recorderNextS: recorder.nextSampleS,
    };
  }

  function stateHash(): string {
    return fnv1a32Hex(JSON.stringify(snapshot()));
  }

  function teleport(e: number, n: number, yawDeg: number): void {
    posE = e;
    posN = n;
    yawRad = yawDeg * DEG_TO_RAD;
    eyeU = heightAt(world.hf, posE, posN) + EYE_HEIGHT_M;
    walkTarget = null;
    stepPhase = Math.floor(stepPhase);
    moving = false;
    // Teleport resets tilt to 0 and lets it converge to the new view gradient.
    tiltRad = 0;
    latestStream = nearestStreamAt(streamIndex, { e: posE, n: posN });
  }

  return {
    view,
    step,
    snapshot,
    teleport,
    setVisibility(m: number): void {
      visibilityDebugM = m;
    },
    setFatigue(f: number): void {
      effortM = effortForFatigue(f);
    },
    setPitchDeg(deg: number): void {
      pitchRad = clamp(deg * DEG_TO_RAD, -PITCH_LIMIT_RAD, PITCH_LIMIT_RAD);
    },
    nearestStream(): StreamReading {
      return { distM: latestStream.distM, bearingDeg: latestStream.bearingDeg };
    },
    stateHash,
    recorder(): TrackRecorder {
      return recorder;
    },
  };
}
