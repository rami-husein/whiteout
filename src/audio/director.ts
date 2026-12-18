// Audio director: maps SimEvents and per-frame SimView state to voices and
// beds (TDD P3.3, P3-T08).
//
// SimEvent currently has no time field. The sim step that produced a batch of
// events has a known sim time (SimView.tS after that step), so the app calls
// handleEvents(events, eventSimT, simNowT) per step. eventSimT is the sim time
// of the step that emitted the events; simNowT is the current sim time. The
// pure toContextTime helper converts them to AudioContext time with the 40 ms
// lookahead; events already in the past play immediately.

import type { SimEvent, SimView } from '../contracts/sim';
import { wrapDeg180 } from '../core/math';
import { createBeds, playBreath, type Beds } from './beds';
import type { AudioEngine } from './engine';
import { BODY, LOOKAHEAD_S, UI } from './recipes';
import { playChime } from './voices/chime';
import { playFootstep } from './voices/footstep';
import {
  playAlignClick,
  playPaperRustle,
  playPencilScratch,
  playTick,
} from './voices/uiSounds';

export type VoiceKind =
  | 'step'
  | 'chime'
  | 'fix'
  | 'tick'
  | 'align'
  | 'paper'
  | 'breath';

export interface ScheduledVoiceInfo {
  kind: VoiceKind;
  when: number;
  simT?: number;
  index?: number;
}

export interface DirectorOptions {
  onVoice?: (info: ScheduledVoiceInfo) => void;
}

export interface Director {
  readonly beds: Beds;
  handleEvents(events: readonly SimEvent[], eventSimT: number, simNowT: number): void;
  update(view: SimView, simNowT: number): void;
  setStreamDistance(distM: number, bearingDeg: number): void;
  dispose(): void;
}

/**
 * Pure time conversion (TDD P3-A5):
 * scheduled = ctxNowT + (eventSimT - simNowT) + 0.040, clamped to ctxNowT so
 * past events play immediately.
 */
export function toContextTime(eventSimT: number, simNowT: number, ctxNowT: number): number {
  const scheduled = ctxNowT + (eventSimT - simNowT) + LOOKAHEAD_S;
  return scheduled < ctxNowT ? ctxNowT : scheduled;
}

export function createDirector(engine: AudioEngine, opts: DirectorOptions = {}): Director {
  const beds = createBeds(engine);
  let stepIndex = 0;
  let prevBezelDeg: number | null = null;
  let prevAligned: boolean | null = null;
  let prevMapOpen: boolean | null = null;
  let nextBreathCtx: number | null = null;
  let disposed = false;

  function handleEvents(
    events: readonly SimEvent[],
    eventSimT: number,
    simNowT: number,
  ): void {
    if (disposed) return;
    const ctxNowT = engine.ctx.currentTime;
    const when = toContextTime(eventSimT, simNowT, ctxNowT);
    for (const event of events) {
      switch (event.type) {
        case 'step': {
          playFootstep(engine, when, {
            surface: event.surface,
            foot: event.foot,
            gradient: event.gradient,
            strideM: event.strideM,
            stepIndex: stepIndex++,
          });
          opts.onVoice?.({ kind: 'step', when, simT: eventSimT });
          break;
        }
        case 'chime': {
          playChime(engine, when, { triple: event.triple });
          opts.onVoice?.({ kind: 'chime', when, simT: eventSimT, index: event.index });
          break;
        }
        case 'fix': {
          playPencilScratch(engine, when);
          opts.onVoice?.({ kind: 'fix', when, simT: eventSimT });
          break;
        }
        case 'streamNear': {
          beds.setStreamDistance(event.distM, event.bearingDeg);
          break;
        }
        default:
          break;
      }
    }
  }

  function update(view: SimView, simNowT: number): void {
    if (disposed) return;
    const ctxNowT = engine.ctx.currentTime;
    const when = toContextTime(simNowT, simNowT, ctxNowT);

    const bezel = view.compass.bezelDeg;
    const aligned =
      Math.abs(wrapDeg180(view.compass.needleDeg - bezel)) <= UI.alignToleranceDeg;

    if (prevBezelDeg === null) {
      prevBezelDeg = bezel;
      prevAligned = aligned;
      prevMapOpen = view.mapOpen;
    } else {
      const delta = wrapDeg180(bezel - prevBezelDeg);
      const crossed = Math.min(
        UI.maxTicksPerFrame,
        Math.floor(Math.abs(delta) + UI.tickDeltaEps),
      );
      for (let i = 0; i < crossed; i++) {
        playTick(engine, when);
        opts.onVoice?.({ kind: 'tick', when, simT: simNowT });
      }
      prevBezelDeg = bezel;

      if (prevAligned === false && aligned) {
        playAlignClick(engine, when);
        opts.onVoice?.({ kind: 'align', when, simT: simNowT });
      }
      prevAligned = aligned;

      if (prevMapOpen !== null && prevMapOpen !== view.mapOpen) {
        playPaperRustle(engine, when);
        opts.onVoice?.({ kind: 'paper', when, simT: simNowT });
      }
      prevMapOpen = view.mapOpen;
    }

    beds.update(
      {
        exposure: view.exposure,
        windFromDeg: view.windFromDeg,
        yawRad: view.yawRad,
        fatigue: view.fatigue,
        cold: view.cold,
      },
      when,
    );

    const rate = beds.breathRateHz(view.fatigue);
    const gain = beds.breathGain(view.fatigue, view.cold);
    if (nextBreathCtx === null || nextBreathCtx < ctxNowT - 1) {
      nextBreathCtx = ctxNowT + 1 / rate;
    }
    let guard = 0;
    while (nextBreathCtx <= ctxNowT + BODY.breathHorizonS && guard++ < 32) {
      const burstAt = Math.max(nextBreathCtx, ctxNowT + LOOKAHEAD_S);
      playBreath(engine, burstAt, gain);
      opts.onVoice?.({ kind: 'breath', when: burstAt, simT: simNowT });
      nextBreathCtx += 1 / rate;
    }
  }

  function setStreamDistance(distM: number, bearingDeg: number): void {
    beds.setStreamDistance(distM, bearingDeg);
  }

  function dispose(): void {
    disposed = true;
    beds.dispose();
  }

  return {
    beds,
    handleEvents,
    update,
    setStreamDistance,
    dispose,
  };
}
