// Continuous lopped beds: wind, stream and breath bursts (TDD P3.3, P3-T07).
// Values are parameterised so P3-T02 can feed exposure, wind direction and
// stream distance/bearing. Wind has a separate duck GainNode for Phase 4.

import { STREAM_AUDIBLE_M } from '../core/constants';
import { clamp } from '../core/math';
import type { AudioEngine } from './engine';
import {
  BED_SMOOTH_TAU_S,
  BODY,
  DEG_TO_RAD,
  ENVELOPE_FLOOR,
  MIX,
  SOURCE_TAIL_S,
  STREAM,
  WIND,
} from './recipes';

export interface BedParams {
  exposure: number;
  windFromDeg: number;
  yawRad: number;
  fatigue: number;
  cold: number;
}

export interface StreamInput {
  distM: number;
  bearingDeg: number;
}

export interface Beds {
  update(p: BedParams, when: number): void;
  setStreamDistance(distM: number, bearingDeg: number): void;
  streamDistance(): StreamInput;
  breathRateHz(fatigue: number): number;
  breathGain(fatigue: number, cold: number): number;
  duckWind(targetGain: number, when: number, tauS?: number): void;
  readonly windDuck: GainNode;
  dispose(): void;
}

export function windGainToValue(exposure: number): number {
  return (
    WIND.baseGain +
    WIND.crestGain * Math.max(exposure, 0) -
    WIND.hollowGain * Math.max(-exposure, 0)
  );
}

export function windLowpassHz(exposure: number): number {
  return WIND.lowpassBaseHz + WIND.lowpassPerExposureHz * Math.max(exposure, 0);
}

export function windWhistleGain(exposure: number): number {
  return WIND.whistleGain * exposure * exposure;
}

export function windPan(windFromDeg: number, yawRad: number): number {
  return Math.sin(windFromDeg * DEG_TO_RAD - yawRad);
}

export function streamGainToValue(distM: number): number {
  if (!Number.isFinite(distM) || distM > STREAM_AUDIBLE_M) return 0;
  const frac = clamp(1 - distM / STREAM_AUDIBLE_M, 0, 1);
  return Math.pow(frac, 1.5);
}

export function streamLowpassHz(distM: number): number {
  if (!Number.isFinite(distM) || distM > STREAM_AUDIBLE_M) return STREAM.lowpassBaseHz;
  const frac = clamp(1 - distM / STREAM_AUDIBLE_M, 0, 1);
  return STREAM.lowpassBaseHz + STREAM.lowpassRangeHz * frac;
}

export function streamPan(bearingDeg: number, yawRad: number): number {
  return Math.sin(bearingDeg * DEG_TO_RAD - yawRad);
}

export function breathRateHz(fatigue: number): number {
  return BODY.rateBaseHz + BODY.ratePerFatigueHz * Math.max(0, fatigue);
}

export function breathGain(fatigue: number, cold: number): number {
  return BODY.gainBase + BODY.gainPerFatigue * Math.max(fatigue, BODY.coldFactor * cold);
}

export function createBeds(engine: AudioEngine): Beds {
  const ctx = engine.ctx;

  // --- Wind bed ---
  const windSource = engine.createNoiseSource();
  const windBand = ctx.createBiquadFilter();
  windBand.type = 'bandpass';
  windBand.frequency.value = WIND.bandpassHz;
  windBand.Q.value = WIND.q;

  const windLow = ctx.createBiquadFilter();
  windLow.type = 'lowpass';
  windLow.frequency.value = WIND.lowpassBaseHz;
  windLow.Q.value = 0.7;

  const windGain = ctx.createGain();
  const initialWindBase = windGainToValue(0) * MIX.windLevel;
  windGain.gain.value = initialWindBase;

  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = WIND.lfoHz;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = initialWindBase * WIND.lfoDepth;

  const whistle = ctx.createBiquadFilter();
  whistle.type = 'bandpass';
  whistle.frequency.value = WIND.whistleHz;
  whistle.Q.value = WIND.whistleQ;
  const whistleGain = ctx.createGain();
  whistleGain.gain.value = 0;

  const windPanner = ctx.createStereoPanner();
  windPanner.pan.value = 0;

  const windDuck = ctx.createGain();
  windDuck.gain.value = 1;

  windSource.connect(windBand);
  windBand.connect(windLow);
  windLow.connect(windGain);
  windGain.connect(windPanner);

  windSource.connect(whistle);
  whistle.connect(whistleGain);
  whistleGain.connect(windPanner);

  lfo.connect(lfoDepth);
  lfoDepth.connect(windGain.gain);

  windPanner.connect(windDuck);
  windDuck.connect(engine.ambience);

  // --- Stream bed ---
  const streamSource = engine.createNoiseSource();
  const streamHp = ctx.createBiquadFilter();
  streamHp.type = 'highpass';
  streamHp.frequency.value = STREAM.highpassHz;
  streamHp.Q.value = 0.7;

  const streamBp = ctx.createBiquadFilter();
  streamBp.type = 'bandpass';
  streamBp.frequency.value = STREAM.bandpassHz;
  streamBp.Q.value = STREAM.q;

  const streamLow = ctx.createBiquadFilter();
  streamLow.type = 'lowpass';
  streamLow.frequency.value = STREAM.lowpassBaseHz;
  streamLow.Q.value = 0.7;

  const streamGain = ctx.createGain();
  streamGain.gain.value = 0;

  const flutter = ctx.createOscillator();
  flutter.type = 'sine';
  flutter.frequency.value = STREAM.flutterHz;
  const flutterDepth = ctx.createGain();
  flutterDepth.gain.value = 0;

  const streamPanner = ctx.createStereoPanner();
  streamPanner.pan.value = 0;

  streamSource.connect(streamHp);
  streamHp.connect(streamBp);
  streamBp.connect(streamLow);
  streamLow.connect(streamGain);
  streamGain.connect(streamPanner);
  streamPanner.connect(engine.ambience);
  flutter.connect(flutterDepth);
  flutterDepth.connect(streamGain.gain);

  const persistentNodes: AudioNode[] = [
    windSource,
    windBand,
    windLow,
    windGain,
    lfo,
    lfoDepth,
    whistle,
    whistleGain,
    windPanner,
    windDuck,
    streamSource,
    streamHp,
    streamBp,
    streamLow,
    streamGain,
    flutter,
    flutterDepth,
    streamPanner,
  ];
  engine.trackPersistent(persistentNodes);

  windSource.start(0, 0);
  lfo.start(0);
  streamSource.start(0, 0.73);
  flutter.start(0);

  let streamInput: StreamInput = { distM: Infinity, bearingDeg: 0 };

  function update(p: BedParams, when: number): void {
    const exposure = p.exposure;
    const windBase = windGainToValue(exposure) * MIX.windLevel;
    const lowHz = windLowpassHz(exposure);
    const whistleValue = windWhistleGain(exposure) * MIX.windLevel;
    const panValue = clamp(windPan(p.windFromDeg, p.yawRad), -1, 1);

    windGain.gain.setTargetAtTime(windBase, when, BED_SMOOTH_TAU_S);
    lfoDepth.gain.setTargetAtTime(windBase * WIND.lfoDepth, when, BED_SMOOTH_TAU_S);
    windLow.frequency.setTargetAtTime(lowHz, when, BED_SMOOTH_TAU_S);
    whistleGain.gain.setTargetAtTime(whistleValue, when, BED_SMOOTH_TAU_S);
    windPanner.pan.setTargetAtTime(panValue, when, BED_SMOOTH_TAU_S);

    const distM = streamInput.distM;
    const streamValue = streamGainToValue(distM) * MIX.streamLevel;
    const streamLowHz = streamLowpassHz(distM);
    const audible = Number.isFinite(distM) && distM <= STREAM_AUDIBLE_M;
    const streamPanValue = audible ? clamp(streamPan(streamInput.bearingDeg, p.yawRad), -1, 1) : 0;

    streamGain.gain.setTargetAtTime(streamValue, when, BED_SMOOTH_TAU_S);
    flutterDepth.gain.setTargetAtTime(streamValue * STREAM.flutterDepth, when, BED_SMOOTH_TAU_S);
    streamLow.frequency.setTargetAtTime(streamLowHz, when, BED_SMOOTH_TAU_S);
    streamPanner.pan.setTargetAtTime(streamPanValue, when, BED_SMOOTH_TAU_S);
  }

  function setStreamDistance(distM: number, bearingDeg: number): void {
    streamInput = { distM, bearingDeg };
  }

  function duckWind(targetGain: number, when: number, tauS: number = BED_SMOOTH_TAU_S): void {
    windDuck.gain.setTargetAtTime(clamp(targetGain, 0, 1), when, tauS);
  }

  function dispose(): void {
    for (const source of [windSource, lfo, streamSource, flutter]) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
  }

  return {
    update,
    setStreamDistance,
    streamDistance: () => ({ ...streamInput }),
    breathRateHz,
    breathGain,
    duckWind,
    windDuck,
    dispose,
  };
}

/** Soft breath noise burst scheduled by the director (TDD P3.3 body bed). */
export function playBreath(engine: AudioEngine, when: number, gain: number): void {
  const ctx = engine.ctx;
  const source = engine.createNoiseSource();
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = BODY.breathBandpassHz;
  filter.Q.value = BODY.breathQ;
  const env = ctx.createGain();
  const peak = Math.max(ENVELOPE_FLOOR, gain * MIX.breathLevel);

  env.gain.value = 0;
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(peak, when + BODY.breathAttackS);
  env.gain.exponentialRampToValueAtTime(
    ENVELOPE_FLOOR,
    when + BODY.breathAttackS + BODY.breathDecayS,
  );

  source.connect(filter);
  filter.connect(env);
  env.connect(engine.body);

  const end = when + BODY.breathAttackS + BODY.breathDecayS + SOURCE_TAIL_S;
  engine.startVoice([source, filter, env], source, when, end);
  source.start(when, 0.31);
  source.stop(end);
}
