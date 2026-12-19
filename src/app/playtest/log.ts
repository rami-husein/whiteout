// Playtest log (TDD P3.4, P3-T11, P3-A14). In memory only, no network calls.
// The log is validated here and downloaded as JSON after the form is submitted.
//
// docs/playtests/playtest-log.schema.json describes the same shape (JSON Schema
// draft 2020-12). Keep validatePlaytestLog and the schema file in sync.

import type { RunOutcome, SimEvent, SimView } from '../../contracts/sim';
import type { Vec2 } from '../../contracts/world';
import { PLAYTEST_SAMPLE_HZ } from '../../core/constants';
import { paceErrorPercent } from '../result';

declare const __GIT_HASH__: string | undefined;

export const PLAYTEST_LOG_SCHEMA_VERSION = 1;

export type PlaytestOutcome = RunOutcome;

export interface PlaytestLogSample {
  tS: number;
  pos: { e: number; n: number };
  yawDeg: number;
  fatigue: number;
  doublePaces: number;
  pathM: number;
}

export interface PlaytestLogMapOpen {
  openTS: number;
  closeTS: number;
  durationS: number;
}

export interface PlaytestLogSight {
  startTS: number;
  endTS: number;
  durationS: number;
}

export interface PlaytestLogFix {
  tS: number;
  mark: { e: number; n: number };
  truth: { e: number; n: number };
}

export interface PlaytestLogChime {
  tS: number;
  index: number;
  triple: boolean;
}

export interface PlaytestLogResult {
  outcome: PlaytestOutcome;
  distanceToDoorM: number;
  durationS: number;
  paceErrorPct: number | null;
  nominalM: number;
  pathM: number;
}

export interface PlaytestLogAnswers {
  q1: number;
  q2: number;
  q3: number;
  q4: string;
}

export interface PlaytestLog {
  schemaVersion: number;
  seedKey: string;
  build: { gitHash: string };
  samples: PlaytestLogSample[];
  mapOpens: PlaytestLogMapOpen[];
  sights: PlaytestLogSight[];
  fixes: PlaytestLogFix[];
  chimes: PlaytestLogChime[];
  result: PlaytestLogResult;
  answers: PlaytestLogAnswers;
}

/** In-memory draft: result and answers are filled as the run/form progress. */
export interface PlaytestLogDraft
  extends Omit<PlaytestLog, 'result' | 'answers'> {
  result: PlaytestLogResult | null;
  answers: PlaytestLogAnswers | null;
}

export interface PlaytestRecorder {
  readonly draft: PlaytestLogDraft;
  observe(events: readonly SimEvent[], view: SimView): void;
  finish(view: SimView, door: Vec2): void;
}

/** Build hash injected by Vite's define (see vite.config.ts); 'dev' fallback. */
export function buildGitHash(): string {
  return typeof __GIT_HASH__ === 'string' && __GIT_HASH__.length > 0 ? __GIT_HASH__ : 'dev';
}

const RAD_TO_DEG = 180 / Math.PI;

function makeSample(view: SimView): PlaytestLogSample {
  return {
    tS: view.tS,
    pos: { e: view.pos.e, n: view.pos.n },
    yawDeg: view.yawRad * RAD_TO_DEG,
    fatigue: view.fatigue,
    doublePaces: view.doublePaces,
    pathM: view.pathM,
  };
}

export function createPlaytestRecorder(
  seedKey: string,
  gitHash: string,
  initialView: SimView,
): PlaytestRecorder {
  const samplePeriodS = 1 / PLAYTEST_SAMPLE_HZ;
  const draft: PlaytestLogDraft = {
    schemaVersion: PLAYTEST_LOG_SCHEMA_VERSION,
    seedKey,
    build: { gitHash },
    samples: [makeSample(initialView)],
    mapOpens: [],
    sights: [],
    fixes: [],
    chimes: [],
    result: null,
    answers: null,
  };
  let nextSampleTS = (Math.floor(initialView.tS * PLAYTEST_SAMPLE_HZ + 1e-9) + 1) * samplePeriodS;
  let mapOpenSince: number | null = initialView.mapOpen ? initialView.tS : null;
  let sightSince: number | null = initialView.compass.sighting ? initialView.tS : null;
  let finished = false;

  function observe(events: readonly SimEvent[], view: SimView): void {
    if (finished) return;
    for (const event of events) {
      if (event.type === 'chime') {
        draft.chimes.push({ tS: view.tS, index: event.index, triple: event.triple });
      } else if (event.type === 'fix') {
        draft.fixes.push({
          tS: event.fix.tS,
          mark: { e: event.fix.mark.e, n: event.fix.mark.n },
          truth: { e: event.fix.truth.e, n: event.fix.truth.n },
        });
      }
    }

    if (view.mapOpen) {
      if (mapOpenSince === null) mapOpenSince = view.tS;
    } else if (mapOpenSince !== null) {
      draft.mapOpens.push({
        openTS: mapOpenSince,
        closeTS: view.tS,
        durationS: view.tS - mapOpenSince,
      });
      mapOpenSince = null;
    }

    if (view.compass.sighting) {
      if (sightSince === null) sightSince = view.tS;
    } else if (sightSince !== null) {
      draft.sights.push({
        startTS: sightSince,
        endTS: view.tS,
        durationS: view.tS - sightSince,
      });
      sightSince = null;
    }

    if (view.tS + 1e-9 >= nextSampleTS) {
      draft.samples.push(makeSample(view));
      nextSampleTS =
        (Math.floor(view.tS * PLAYTEST_SAMPLE_HZ + 1e-9) + 1) * samplePeriodS;
    }
  }

  function finish(view: SimView, door: Vec2): void {
    if (finished) return;
    finished = true;
    if (view.mapOpen && mapOpenSince !== null) {
      draft.mapOpens.push({
        openTS: mapOpenSince,
        closeTS: view.tS,
        durationS: view.tS - mapOpenSince,
      });
      mapOpenSince = null;
    }
    if (view.compass.sighting && sightSince !== null) {
      draft.sights.push({
        startTS: sightSince,
        endTS: view.tS,
        durationS: view.tS - sightSince,
      });
      sightSince = null;
    }
    const dE = view.pos.e - door.e;
    const dN = view.pos.n - door.n;
    const outcome: PlaytestOutcome = view.ended ?? 'abandoned';
    draft.result = {
      outcome,
      distanceToDoorM: Math.round(Math.sqrt(dE * dE + dN * dN) * 10) / 10,
      durationS: view.tS,
      paceErrorPct: paceErrorPercent(view.nominalM, view.pathM),
      nominalM: view.nominalM,
      pathM: view.pathM,
    };
  }

  return { draft, observe, finish };
}

// --- Validator (no dependencies; mirrors docs/playtests/playtest-log.schema.json) ---

type Obj = Record<string, unknown>;

function isObj(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInt(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value);
}

function checkKeys(
  obj: Obj,
  allowed: readonly string[],
  path: string,
  errors: string[],
): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      errors.push(`${path}.${key} is not allowed`);
    }
  }
  for (const key of allowed) {
    if (!(key in obj)) {
      errors.push(`${path}.${key} is required`);
    }
  }
}

function checkVec2(value: unknown, path: string, errors: string[]): void {
  if (!isObj(value)) {
    errors.push(`${path} must be an object`);
    return;
  }
  checkKeys(value, ['e', 'n'], path, errors);
  if (!isFiniteNumber(value.e)) errors.push(`${path}.e must be a finite number`);
  if (!isFiniteNumber(value.n)) errors.push(`${path}.n must be a finite number`);
}

function checkNumberField(
  obj: Obj,
  key: string,
  path: string,
  errors: string[],
  opts: { min?: number; max?: number; int?: boolean } = {},
): void {
  const value = obj[key];
  if (value === undefined) return; // missing reported by checkKeys
  const ok = opts.int ? isInt(value) : isFiniteNumber(value);
  if (!ok) {
    errors.push(`${path}.${key} must be a ${opts.int ? 'finite integer' : 'finite number'}`);
    return;
  }
  const num = value as number;
  if (opts.min !== undefined && num < opts.min) {
    errors.push(`${path}.${key} must be >= ${opts.min}`);
  }
  if (opts.max !== undefined && num > opts.max) {
    errors.push(`${path}.${key} must be <= ${opts.max}`);
  }
}

function checkObjectArray(
  value: unknown,
  path: string,
  keys: readonly string[],
  errors: string[],
  checkItem: (item: Obj, itemPath: string, errors: string[]) => void,
): void {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array`);
    return;
  }
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    const itemPath = `${path}[${i}]`;
    if (!isObj(item)) {
      errors.push(`${itemPath} must be an object`);
      continue;
    }
    checkKeys(item, keys, itemPath, errors);
    checkItem(item, itemPath, errors);
  }
}

const OUTCOMES: readonly string[] = ['arrived', 'cold', 'abandoned'];

/** Returns a list of validation errors; an empty array means the log is valid. */
export function validatePlaytestLog(obj: unknown): string[] {
  const errors: string[] = [];
  if (!isObj(obj)) {
    return ['log must be an object'];
  }
  checkKeys(
    obj,
    [
      'schemaVersion',
      'seedKey',
      'build',
      'samples',
      'mapOpens',
      'sights',
      'fixes',
      'chimes',
      'result',
      'answers',
    ],
    'log',
    errors,
  );

  if (obj.schemaVersion !== PLAYTEST_LOG_SCHEMA_VERSION) {
    errors.push(`log.schemaVersion must be ${PLAYTEST_LOG_SCHEMA_VERSION}`);
  }
  if (typeof obj.seedKey !== 'string' || obj.seedKey.length === 0) {
    errors.push('log.seedKey must be a non-empty string');
  }

  if (!isObj(obj.build)) {
    errors.push('log.build must be an object');
  } else {
    checkKeys(obj.build, ['gitHash'], 'log.build', errors);
    if (typeof obj.build.gitHash !== 'string' || obj.build.gitHash.length === 0) {
      errors.push('log.build.gitHash must be a non-empty string');
    }
  }

  checkObjectArray(
    obj.samples,
    'log.samples',
    ['tS', 'pos', 'yawDeg', 'fatigue', 'doublePaces', 'pathM'],
    errors,
    (item, p, errs) => {
      checkNumberField(item, 'tS', p, errs, { min: 0 });
      checkVec2(item.pos, `${p}.pos`, errs);
      checkNumberField(item, 'yawDeg', p, errs);
      checkNumberField(item, 'fatigue', p, errs, { min: 0, max: 1 });
      checkNumberField(item, 'doublePaces', p, errs, { min: 0, int: true });
      checkNumberField(item, 'pathM', p, errs, { min: 0 });
    },
  );

  checkObjectArray(
    obj.mapOpens,
    'log.mapOpens',
    ['openTS', 'closeTS', 'durationS'],
    errors,
    (item, p, errs) => {
      checkNumberField(item, 'openTS', p, errs, { min: 0 });
      checkNumberField(item, 'closeTS', p, errs, { min: 0 });
      checkNumberField(item, 'durationS', p, errs, { min: 0 });
    },
  );

  checkObjectArray(
    obj.sights,
    'log.sights',
    ['startTS', 'endTS', 'durationS'],
    errors,
    (item, p, errs) => {
      checkNumberField(item, 'startTS', p, errs, { min: 0 });
      checkNumberField(item, 'endTS', p, errs, { min: 0 });
      checkNumberField(item, 'durationS', p, errs, { min: 0 });
    },
  );

  checkObjectArray(
    obj.fixes,
    'log.fixes',
    ['tS', 'mark', 'truth'],
    errors,
    (item, p, errs) => {
      checkNumberField(item, 'tS', p, errs, { min: 0 });
      checkVec2(item.mark, `${p}.mark`, errs);
      checkVec2(item.truth, `${p}.truth`, errs);
    },
  );

  checkObjectArray(
    obj.chimes,
    'log.chimes',
    ['tS', 'index', 'triple'],
    errors,
    (item, p, errs) => {
      checkNumberField(item, 'tS', p, errs, { min: 0 });
      checkNumberField(item, 'index', p, errs, { min: 1, int: true });
      if (typeof item.triple !== 'boolean') {
        errs.push(`${p}.triple must be a boolean`);
      }
    },
  );

  if (!isObj(obj.result)) {
    errors.push('log.result must be an object');
  } else {
    const p = 'log.result';
    checkKeys(
      obj.result,
      ['outcome', 'distanceToDoorM', 'durationS', 'paceErrorPct', 'nominalM', 'pathM'],
      p,
      errors,
    );
    if (typeof obj.result.outcome !== 'string' || !OUTCOMES.includes(obj.result.outcome)) {
      errors.push(`${p}.outcome must be one of ${OUTCOMES.join(', ')}`);
    }
    checkNumberField(obj.result, 'distanceToDoorM', p, errors, { min: 0 });
    checkNumberField(obj.result, 'durationS', p, errors, { min: 0 });
    const pace = obj.result.paceErrorPct;
    if (pace !== null && !isInt(pace)) {
      errors.push(`${p}.paceErrorPct must be an integer or null`);
    }
    checkNumberField(obj.result, 'nominalM', p, errors, { min: 0 });
    checkNumberField(obj.result, 'pathM', p, errors, { min: 0 });
  }

  if (!isObj(obj.answers)) {
    errors.push('log.answers must be an object');
  } else {
    const p = 'log.answers';
    checkKeys(obj.answers, ['q1', 'q2', 'q3', 'q4'], p, errors);
    checkNumberField(obj.answers, 'q1', p, errors, { min: 1, max: 5, int: true });
    checkNumberField(obj.answers, 'q2', p, errors, { min: 1, max: 5, int: true });
    checkNumberField(obj.answers, 'q3', p, errors, { min: 1, max: 5, int: true });
    if (typeof obj.answers.q4 !== 'string') {
      errors.push(`${p}.q4 must be a string`);
    }
  }

  return errors;
}
