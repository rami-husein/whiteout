// Footstep voice and per-surface recipes (TDD P3.3, P3-T05).
// Per-step variation uses hash32Float(stepIndex), never Math.random.

import type { Surface } from '../../contracts/world';
import { BASE_DOUBLE_PACE_M } from '../../core/constants';
import { clamp, hash32Float } from '../../core/math';
import type { AudioEngine } from '../engine';
import {
  ENVELOPE_FLOOR,
  FOOTSTEP,
  MIX,
  SOURCE_TAIL_S,
  SURFACE_RECIPE,
  type FilterSpec,
  type FootstepRecipe,
} from '../recipes';

export interface FootstepParams {
  surface: Surface;
  foot: 'L' | 'R';
  gradient: number;
  strideM: number;
  stepIndex: number;
}

function chainFilters(
  engine: AudioEngine,
  nodes: AudioNode[],
  input: AudioNode,
  filters: readonly FilterSpec[],
  freqMul: number,
): AudioNode {
  let current = input;
  for (const spec of filters) {
    const filter = engine.ctx.createBiquadFilter();
    filter.type = spec.type;
    filter.frequency.value = spec.freqHz * freqMul;
    filter.Q.value = spec.q;
    current.connect(filter);
    nodes.push(filter);
    current = filter;
  }
  return current;
}

function scheduleEnvelope(
  param: AudioParam,
  when: number,
  attackS: number,
  decayS: number,
  peak: number,
): void {
  // Keep the node silent before its scheduled start (default gain is 1).
  param.value = 0;
  param.setValueAtTime(0, when);
  if (attackS > 0) {
    param.linearRampToValueAtTime(peak, when + attackS);
  } else {
    param.setValueAtTime(peak, when);
  }
  param.exponentialRampToValueAtTime(
    ENVELOPE_FLOOR,
    when + attackS + Math.max(decayS, 0.0005),
  );
}

function recipeMaxTail(recipe: FootstepRecipe, decayScale: number): number {
  let tail = recipe.attackS + recipe.decayS * decayScale;
  if (recipe.grains !== undefined) {
    const grainTail =
      recipe.grains.spanMs / 1000 +
      FOOTSTEP.grainAttackS +
      recipe.grains.decayS * decayScale;
    if (grainTail > tail) tail = grainTail;
  }
  if (recipe.thump !== undefined) {
    const thumpTail = FOOTSTEP.thumpAttackS + recipe.thump.decayS * decayScale;
    if (thumpTail > tail) tail = thumpTail;
  }
  if (recipe.squelch !== undefined && recipe.squelch.durationS > tail) {
    tail = recipe.squelch.durationS;
  }
  if (recipe.layers !== undefined) {
    for (const layer of recipe.layers) {
      const layerTail = layer.attackS + layer.decayS * decayScale;
      if (layerTail > tail) tail = layerTail;
    }
  }
  return tail;
}

export function playFootstep(engine: AudioEngine, when: number, p: FootstepParams): void {
  const ctx = engine.ctx;
  const recipe = SURFACE_RECIPE(p.surface);
  const strideScale = clamp(
    p.strideM / BASE_DOUBLE_PACE_M,
    FOOTSTEP.decayScaleMin,
    FOOTSTEP.decayScaleMax,
  );
  const slopeMul = Math.pow(2, FOOTSTEP.slopeFreqExponent * p.gradient);
  const freqNoise = hash32Float(p.stepIndex * 2 + 1);
  const gainNoise = hash32Float(p.stepIndex * 2 + 2);
  const freqVar = 1 + (freqNoise * 2 - 1) * FOOTSTEP.freqVariationFraction;
  const gainDb = (gainNoise * 2 - 1) * FOOTSTEP.gainVariationDb;
  const gainVar = Math.pow(10, gainDb / 20);
  const footGain = (p.foot === 'L' ? FOOTSTEP.leftGain : FOOTSTEP.rightGain) * gainVar;
  const freqMul = slopeMul * freqVar;
  const amp = footGain * MIX.footstepLevel;

  const nodes: AudioNode[] = [];
  const toneSources: OscillatorNode[] = [];
  const source = engine.createNoiseSource();
  nodes.push(source);
  const offset = hash32Float(p.stepIndex * 3 + 7) * Math.max(0.001, engine.noise.duration - 0.01);

  const maxTail = recipeMaxTail(recipe, strideScale);
  const voiceEnd = when + maxTail + SOURCE_TAIL_S;

  // Main noise layer.
  const mainOut = chainFilters(engine, nodes, source, recipe.filters, freqMul);
  if (recipe.grains !== undefined) {
    const grains = recipe.grains;
    const decay = grains.decayS * strideScale;
    const spanS = grains.spanMs / 1000;
    for (let i = 0; i < grains.count; i++) {
      const frac = grains.count > 1 ? i / (grains.count - 1) : 0;
      const grainAt = when + frac * spanS;
      const gain = ctx.createGain();
      scheduleEnvelope(
        gain.gain,
        grainAt,
        FOOTSTEP.grainAttackS,
        decay,
        recipe.baseGain * amp,
      );
      mainOut.connect(gain);
      gain.connect(engine.sfx);
      nodes.push(gain);
    }
  } else {
    const gain = ctx.createGain();
    scheduleEnvelope(
      gain.gain,
      when,
      recipe.attackS,
      recipe.decayS * strideScale,
      recipe.baseGain * amp,
    );
    mainOut.connect(gain);
    gain.connect(engine.sfx);
    nodes.push(gain);
  }

  // Extra noise layers (Grass swish, Ford second layer).
  if (recipe.layers !== undefined) {
    for (const layer of recipe.layers) {
      const layerOut = chainFilters(engine, nodes, source, layer.filters, freqMul);
      const gain = ctx.createGain();
      scheduleEnvelope(
        gain.gain,
        when,
        layer.attackS,
        layer.decayS * strideScale,
        layer.gain * amp,
      );
      layerOut.connect(gain);
      gain.connect(engine.sfx);
      nodes.push(gain);
    }
  }

  // Low thump.
  if (recipe.thump !== undefined) {
    const thump = recipe.thump;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = thump.freqHz * freqMul;
    const gain = ctx.createGain();
    scheduleEnvelope(
      gain.gain,
      when,
      FOOTSTEP.thumpAttackS,
      thump.decayS * strideScale,
      thump.gain * amp,
    );
    osc.connect(gain);
    gain.connect(engine.sfx);
    nodes.push(osc, gain);
    toneSources.push(osc);
  }

  // Bog squelch glide.
  if (recipe.squelch !== undefined) {
    const squelch = recipe.squelch;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(squelch.fromHz * freqMul, when);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(1, squelch.toHz * freqMul),
      when + squelch.durationS,
    );
    const gain = ctx.createGain();
    scheduleEnvelope(
      gain.gain,
      when,
      FOOTSTEP.squelchAttackS,
      squelch.durationS,
      squelch.gain * amp,
    );
    osc.connect(gain);
    gain.connect(engine.sfx);
    nodes.push(osc, gain);
    toneSources.push(osc);
  }

  // Register the voice before starting sources so onended is always attached.
  engine.startVoice(nodes, source, when, voiceEnd);
  source.start(when, offset);
  source.stop(voiceEnd);
  for (const osc of toneSources) {
    osc.start(when);
    osc.stop(voiceEnd);
  }
}
