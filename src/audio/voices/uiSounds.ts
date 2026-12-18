// UI sounds: bezel tick, alignment click, paper rustle, pencil scratch
// (TDD P3.3, P3-T06).

import type { AudioEngine } from '../engine';
import { ENVELOPE_FLOOR, MIX, SOURCE_TAIL_S, UI } from '../recipes';

function envelope(
  gain: GainNode,
  when: number,
  attackS: number,
  decayS: number,
  peak: number,
): void {
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(peak, when + attackS);
  gain.gain.exponentialRampToValueAtTime(
    ENVELOPE_FLOOR,
    when + attackS + decayS,
  );
}

function noiseBurst(
  engine: AudioEngine,
  when: number,
  peak: number,
  attackS: number,
  decayS: number,
  configureFilter: (filter: BiquadFilterNode) => void,
): void {
  const ctx = engine.ctx;
  const source = engine.createNoiseSource();
  const filter = ctx.createBiquadFilter();
  configureFilter(filter);
  const gain = ctx.createGain();
  envelope(gain, when, attackS, decayS, peak * MIX.uiLevel);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(engine.sfx);

  const end = when + attackS + decayS + SOURCE_TAIL_S;
  engine.startVoice([source, filter, gain], source, when, end);
  source.start(when, 0.13);
  source.stop(end);
}

export function playTick(engine: AudioEngine, when: number): void {
  noiseBurst(engine, when, UI.tick.gain, UI.tick.attackS, UI.tick.decayS, (filter) => {
    filter.type = 'bandpass';
    filter.frequency.value = UI.tick.bandpassHz;
    filter.Q.value = UI.tick.q;
  });
}

export function playAlignClick(engine: AudioEngine, when: number): void {
  const ctx = engine.ctx;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = UI.align.sineHz;
  const gain = ctx.createGain();
  envelope(gain, when, UI.align.attackS, UI.align.decayS, UI.align.gain * MIX.uiLevel);
  osc.connect(gain);
  gain.connect(engine.sfx);

  const end = when + UI.align.attackS + UI.align.decayS + SOURCE_TAIL_S;
  engine.startVoice([osc, gain], osc, when, end);
  osc.start(when);
  osc.stop(end);
}

export function playPaperRustle(engine: AudioEngine, when: number): void {
  noiseBurst(
    engine,
    when,
    UI.rustle.gain,
    UI.rustle.attackS,
    UI.rustle.decayS,
    (filter) => {
      filter.type = 'bandpass';
      filter.frequency.value = UI.rustle.bandpassHz;
      filter.Q.value = UI.rustle.q;
    },
  );
}

export function playPencilScratch(engine: AudioEngine, when: number): void {
  noiseBurst(
    engine,
    when,
    UI.pencil.gain,
    UI.pencil.attackS,
    UI.pencil.decayS,
    (filter) => {
      filter.type = 'highpass';
      filter.frequency.value = UI.pencil.highpassHz;
      filter.Q.value = UI.pencil.q;
    },
  );
}
