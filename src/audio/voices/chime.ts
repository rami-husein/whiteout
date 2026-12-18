// Nominal pacing chime: two sine partials, 880 + 1318 Hz (440 + 660 Hz for
// the every-tenth triple chime) (TDD P3.3, P3-T06).

import type { AudioEngine } from '../engine';
import { CHIME, ENVELOPE_FLOOR, MIX, SOURCE_TAIL_S } from '../recipes';

export interface ChimeOptions {
  triple?: boolean;
}

export function playChime(engine: AudioEngine, when: number, opts: ChimeOptions = {}): void {
  const ctx = engine.ctx;
  const triple = opts.triple ?? false;
  const partials = triple ? CHIME.triplePartialsHz : CHIME.partialsHz;
  const repeats = triple ? CHIME.tripleCount : 1;
  const nodes: AudioNode[] = [];
  const started: { osc: OscillatorNode; startAt: number }[] = [];
  const peak = CHIME.level * CHIME.partialShare * MIX.chimeLevel;

  for (let r = 0; r < repeats; r++) {
    const baseAt = when + r * CHIME.tripleSpacingS;
    for (let i = 0; i < partials.length; i++) {
      const startAt = baseAt + (i > 0 ? CHIME.partialDelayS : 0);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = partials[i] ?? 880;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setValueAtTime(0, startAt);
      gain.gain.linearRampToValueAtTime(peak, startAt + CHIME.attackS);
      gain.gain.exponentialRampToValueAtTime(
        ENVELOPE_FLOOR,
        startAt + CHIME.attackS + CHIME.decayS,
      );
      osc.connect(gain);
      gain.connect(engine.sfx);
      nodes.push(osc, gain);
      started.push({ osc, startAt });
    }
  }

  const lastStart = when + (repeats - 1) * CHIME.tripleSpacingS + CHIME.partialDelayS;
  const voiceEnd = lastStart + CHIME.attackS + CHIME.decayS + SOURCE_TAIL_S;
  const primary = started[started.length - 1]?.osc;
  if (primary === undefined) return;

  engine.startVoice(nodes, primary, when, voiceEnd);
  for (const item of started) {
    item.osc.start(item.startAt);
    item.osc.stop(voiceEnd);
  }
}
