// Offline render helpers for audio acceptance tests (P3-A6..A10, P3-T10).
// Wired into window.__whiteout.audioTest in debug mode only.

import type { SimEvent } from '../contracts/sim';
import { Surface } from '../contracts/world';
import { BASE_DOUBLE_PACE_M } from '../core/constants';
import { createBeds, playBreath } from './beds';
import { createDirector } from './director';
import { createAudioEngine } from './engine';
import { playChime } from './voices/chime';
import { playFootstep } from './voices/footstep';

export interface RenderFootstepsOptions {
  surface: Surface | number;
  gradient: number;
  strideM?: number;
  seconds?: number;
  stepsPerSecond?: number;
  sampleRate?: number;
}

export interface RenderMixOptions {
  seconds?: number;
  sampleRate?: number;
}

export interface LiveNodesOptions {
  seconds?: number;
  sampleRate?: number;
}

function toMonoDownmix(buffer: AudioBuffer): number[] {
  if (buffer.numberOfChannels <= 1) {
    return Array.from(buffer.getChannelData(0));
  }
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    data.push(buffer.getChannelData(c));
  }
  const out = new Array<number>(length);
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      sum += data[c]?.[i] ?? 0;
    }
    out[i] = sum / channels;
  }
  return out;
}

/** Render 1 s (default) of footsteps on one surface to mono samples. */
export async function renderFootsteps(opts: RenderFootstepsOptions): Promise<number[]> {
  const sampleRate = opts.sampleRate ?? 48000;
  const seconds = opts.seconds ?? 1;
  const stepsPerSecond = opts.stepsPerSecond ?? 2;
  const strideM = opts.strideM ?? BASE_DOUBLE_PACE_M;
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const ctx = new OfflineAudioContext(1, length, sampleRate);
  const engine = createAudioEngine(ctx);
  // Start just after t=0 so the compressor's startup transient does not colour
  // the first analysed footstep.
  const startS = 0.25;
  const count = Math.max(1, Math.floor((seconds - startS) * stepsPerSecond) + 1);
  for (let i = 0; i < count; i++) {
    const when = startS + i / stepsPerSecond;
    if (when >= seconds) break;
    playFootstep(engine, when, {
      surface: opts.surface as Surface,
      foot: i % 2 === 0 ? 'L' : 'R',
      gradient: opts.gradient,
      strideM,
      stepIndex: i,
    });
  }
  const buffer = await ctx.startRendering();
  const out = toMonoDownmix(buffer);
  engine.dispose();
  return out;
}

/**
 * Render a 30 s mixed walk: alternating grass/scree/rock footsteps at 2 steps/s,
 * one chime at 10 s, wind at exposure 0.3, breath at F 0.3 and a stream at 30 m.
 */
export async function renderMix(opts: RenderMixOptions = {}): Promise<number[]> {
  const seconds = opts.seconds ?? 30;
  const sampleRate = opts.sampleRate ?? 48000;
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const ctx = new OfflineAudioContext(2, length, sampleRate);
  const engine = createAudioEngine(ctx);
  const beds = createBeds(engine);

  const fatigue = 0.3;
  const cold = 0;
  beds.setStreamDistance(30, 90);
  beds.update(
    { exposure: 0.3, windFromDeg: 45, yawRad: 0, fatigue, cold },
    0,
  );

  const surfaces = [Surface.Grass, Surface.Scree, Surface.Rock];
  const stepsPerSecond = 2;
  const startS = 0.25;
  for (let i = 0; startS + i / stepsPerSecond < seconds; i++) {
    const when = startS + i / stepsPerSecond;
    playFootstep(engine, when, {
      surface: surfaces[i % surfaces.length] ?? Surface.Grass,
      foot: i % 2 === 0 ? 'L' : 'R',
      gradient: 0,
      strideM: BASE_DOUBLE_PACE_M,
      stepIndex: i,
    });
  }

  if (seconds > 10) {
    playChime(engine, 10, { triple: false });
  }

  const rate = beds.breathRateHz(fatigue);
  const gain = beds.breathGain(fatigue, cold);
  for (let t = 1; t < seconds; t += 1 / rate) {
    playBreath(engine, t, gain);
  }

  const buffer = await ctx.startRendering();
  const out = toMonoDownmix(buffer);
  engine.dispose();
  return out;
}

/**
 * Simulate a 10 min walk at 2 steps/s through the real director and count the
 * live audio nodes at the end. Uses a virtual timeline so ended voices are
 * released as a live context's onended would release them, without rendering.
 */
export function liveNodesAfterWalk(opts: LiveNodesOptions = {}): number {
  const seconds = opts.seconds ?? 600;
  const sampleRate = opts.sampleRate ?? 8000;
  const ctx = new OfflineAudioContext(1, 1, sampleRate);
  const engine = createAudioEngine(ctx, { virtualTimeline: true });
  const director = createDirector(engine);

  const surfaces = [Surface.Grass, Surface.Scree, Surface.Rock];
  const stepsPerSecond = 2;
  const count = Math.floor(seconds * stepsPerSecond);
  for (let i = 0; i < count; i++) {
    const simT = (i + 1) / stepsPerSecond;
    const event: SimEvent = {
      type: 'step',
      foot: i % 2 === 0 ? 'L' : 'R',
      surface: surfaces[i % surfaces.length] ?? Surface.Grass,
      strideM: BASE_DOUBLE_PACE_M,
      gradient: 0,
      speedMps: 1.4,
    };
    // simNowT = 0 schedules at ctxNow + simT + lookahead, giving increasing
    // schedule times so virtual cleanup removes voices that ended by then.
    director.handleEvents([event], simT, 0);
  }

  const live = engine.liveNodes();
  director.dispose();
  engine.dispose();
  return live;
}
