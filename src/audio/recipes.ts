// Single home for audio recipe data (TDD P3.3). Audio numbers are [Tunable]
// design data; gameplay constants stay in src/core/constants.ts.

import { Surface } from '../contracts/world';

export const DEG_TO_RAD = Math.PI / 180;
export const LOOKAHEAD_S = 0.040; // scheduling lookahead (TDD P3.3)
export const MAX_VOICES = 12; // simultaneous one-shot voices (TDD P3.3)
export const NOISE_DURATION_S = 2; // shared mono noise buffer length
export const NOISE_SEED_KEY = 'audio/noise'; // fixed-seed PRNG key (TDD P3.3)
export const ENVELOPE_FLOOR = 0.0001; // exponential ramps cannot target zero
export const SOURCE_TAIL_S = 0.02; // extra source lifetime past decay
export const ACTIVATION_CHECK_MS = 1000; // P3 life cycle check (TDD P3.3)

// Compressor (TDD P3.3 graph: threshold -18 dB, ratio 3, attack 5 ms, release 120 ms).
export const COMPRESSOR = {
  thresholdDb: -18,
  ratio: 3,
  attackS: 0.005,
  releaseS: 0.120,
  kneeDb: 30,
} as const;

// Mixing levels and default bus trim (sliders map v -> v * v).
export const MIX = {
  sfxDefault: 1.0,
  ambienceDefault: 1.0,
  bodyDefault: 1.0,
  masterDefault: 1.0,
  footstepLevel: 1.0,
  windLevel: 1.0,
  streamLevel: 1.0,
  breathLevel: 1.0,
  chimeLevel: 1.0,
  uiLevel: 1.0,
} as const;

// --- Footsteps (TDD P3.3 table, lines 551-559) ---

export interface FilterSpec {
  type: BiquadFilterType;
  freqHz: number;
  q: number;
}

export interface LayerSpec {
  filters: FilterSpec[];
  gain: number;
  attackS: number;
  decayS: number;
}

export interface GrainSpec {
  count: number;
  spanMs: number;
  decayS: number;
}

export interface ThumpSpec {
  freqHz: number;
  gain: number;
  decayS: number;
}

export interface SquelchSpec {
  fromHz: number;
  toHz: number;
  durationS: number;
  gain: number;
}

export interface FootstepRecipe {
  baseGain: number;
  filters: FilterSpec[];
  attackS: number;
  decayS: number;
  grains?: GrainSpec;
  thump?: ThumpSpec;
  squelch?: SquelchSpec;
  layers?: LayerSpec[];
}

export const FOOTSTEP_BASE_RECIPE: FootstepRecipe = {
  baseGain: 0.5,
  filters: [{ type: 'lowpass', freqHz: 900, q: 0.7 }],
  attackS: 0.004,
  decayS: 0.09,
};

export const FOOTSTEP_RECIPES: readonly FootstepRecipe[] = [
  // Grass: lowpass 900 Hz Q 0.7; attack 4 ms, decay 90 ms; thump 70 Hz at 0.5;
  // swish highpass 2500 Hz, gain 0.08, decay 140 ms.
  {
    baseGain: 0.5,
    filters: [{ type: 'lowpass', freqHz: 900, q: 0.7 }],
    attackS: 0.004,
    decayS: 0.09,
    thump: { freqHz: 70, gain: 0.5, decayS: 0.09 },
    layers: [
      {
        // Highpass 2500 Hz swish, band-limited at 6 kHz so the layer scales
        // with slope instead of picking up fixed Nyquist-edge energy.
        filters: [
          { type: 'highpass', freqHz: 2500, q: 0.7 },
          { type: 'lowpass', freqHz: 6000, q: 0.7 },
        ],
        gain: 0.08,
        attackS: 0.004,
        decayS: 0.14,
      },
    ],
  },
  // Scree: bandpass 3200 Hz Q 0.9; 5 grains in 60 ms, 8 ms decay each; gain 0.6.
  {
    baseGain: 0.6,
    filters: [{ type: 'bandpass', freqHz: 3200, q: 0.9 }],
    attackS: 0.0005,
    decayS: 0.008,
    grains: { count: 5, spanMs: 60, decayS: 0.008 },
  },
  // Rock: bandpass 1800 Hz Q 2.5; attack 1 ms, decay 35 ms; thump 110 Hz at 0.25.
  {
    baseGain: 0.5,
    filters: [{ type: 'bandpass', freqHz: 1800, q: 2.5 }],
    attackS: 0.001,
    decayS: 0.035,
    thump: { freqHz: 110, gain: 0.25, decayS: 0.045 },
  },
  // Bog: lowpass 450 Hz Q 1.2; decay 160 ms; thump 55 Hz at 0.6;
  // squelch sine gliding 220 -> 90 Hz over 120 ms at 0.25.
  {
    baseGain: 0.45,
    filters: [{ type: 'lowpass', freqHz: 450, q: 1.2 }],
    attackS: 0.002,
    decayS: 0.16,
    thump: { freqHz: 55, gain: 0.6, decayS: 0.09 },
    squelch: { fromHz: 220, toHz: 90, durationS: 0.12, gain: 0.25 },
  },
  // Snow: highpass 1200 Hz then bandpass 2400 Hz Q 1.5; 2 grains, decay 110 ms;
  // thump 60 Hz at 0.2.
  {
    baseGain: 0.4,
    filters: [
      { type: 'highpass', freqHz: 1200, q: 0.7 },
      { type: 'bandpass', freqHz: 2400, q: 1.5 },
    ],
    attackS: 0.001,
    decayS: 0.11,
    grains: { count: 2, spanMs: 35, decayS: 0.11 },
    thump: { freqHz: 60, gain: 0.2, decayS: 0.08 },
  },
  // Ford: bandpass 1400 Hz Q 0.6; attack 6 ms, decay 220 ms; second layer
  // lowpass 600 Hz, gain 0.5, decay 300 ms.
  {
    baseGain: 0.4,
    filters: [{ type: 'bandpass', freqHz: 1400, q: 0.6 }],
    attackS: 0.006,
    decayS: 0.22,
    layers: [
      {
        filters: [{ type: 'lowpass', freqHz: 600, q: 0.7 }],
        gain: 0.5,
        attackS: 0.006,
        decayS: 0.3,
      },
    ],
  },
  // Shore: bandpass 2200 Hz Q 0.8; 3 grains; thump 90 Hz at 0.2.
  {
    baseGain: 0.45,
    filters: [{ type: 'bandpass', freqHz: 2200, q: 0.8 }],
    attackS: 0.001,
    decayS: 0.05,
    grains: { count: 3, spanMs: 36, decayS: 0.05 },
    thump: { freqHz: 90, gain: 0.2, decayS: 0.06 },
  },
] as const;

export const FOOTSTEP = {
  leftGain: 1.0,
  rightGain: 0.72,
  slopeFreqExponent: -0.8, // 2^(-0.8 * g)
  decayScaleMin: 0.7,
  decayScaleMax: 1.2,
  freqVariationFraction: 0.06, // +/- 6 percent
  gainVariationDb: 1.5, // +/- 1.5 dB
  thumpAttackS: 0.001,
  grainAttackS: 0.0008,
  squelchAttackS: 0.002,
} as const;

// --- Chime (TDD P3.3) ---
export const CHIME = {
  partialsHz: [880, 1318] as const,
  triplePartialsHz: [440, 660] as const,
  attackS: 0.005,
  decayS: 1.4,
  partialDelayS: 0.02,
  level: Math.pow(10, -14 / 20), // -14 dBFS
  partialShare: 0.5, // two partials sum to the voice level
  tripleCount: 3,
  tripleSpacingS: 0.22,
} as const;

// --- UI sounds (TDD P3.3) ---
export const UI = {
  tick: { bandpassHz: 3200, q: 3.0, attackS: 0.001, decayS: 0.012, gain: 0.07 },
  align: { sineHz: 2400, attackS: 0.001, decayS: 0.03, gain: 0.1 },
  rustle: { bandpassHz: 2000, q: 0.7, attackS: 0.015, decayS: 0.18, gain: 0.09 },
  pencil: { highpassHz: 3000, q: 0.7, attackS: 0.005, decayS: 0.09, gain: 0.08 },
  alignToleranceDeg: 0.5,
  maxTicksPerFrame: 10,
  tickDeltaEps: 1e-6,
} as const;

// --- Beds (TDD P3.3) ---
export const BED_SMOOTH_TAU_S = 0.08;

export const WIND = {
  bandpassHz: 500,
  q: 0.4,
  lowpassBaseHz: 400,
  lowpassPerExposureHz: 1600,
  lfoHz: 0.11, // inside 0.07..0.2 Hz
  lfoDepth: 0.3, // 30 percent
  baseGain: 0.25,
  crestGain: 0.55,
  hollowGain: 0.1,
  whistleHz: 1100,
  whistleQ: 8,
  whistleGain: 0.12,
} as const;

export const STREAM = {
  highpassHz: 300,
  bandpassHz: 800,
  q: 0.5,
  flutterHz: 6,
  flutterDepth: 0.15,
  lowpassBaseHz: 600,
  lowpassRangeHz: 2400,
} as const;

export const BODY = {
  rateBaseHz: 0.3,
  ratePerFatigueHz: 0.35,
  gainBase: 0.02,
  gainPerFatigue: 0.1,
  coldFactor: 0.8,
  breathBandpassHz: 700,
  breathQ: 0.8,
  breathAttackS: 0.12,
  breathDecayS: 0.35,
  breathHorizonS: 0.12,
} as const;

export const SURFACE_RECIPE = (surface: Surface): FootstepRecipe =>
  FOOTSTEP_RECIPES[surface] ?? FOOTSTEP_BASE_RECIPE;
