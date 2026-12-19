// WHITEOUT app shell: title, run wiring, pause, resizing and debug API (TDD 1.7, P1.7).

import * as THREE from 'three';
import './style.css';

import type { SimEvent, SimInput, SimView } from '../contracts/sim';
import type { Vec2, World } from '../contracts/world';
import {
  BEZEL_FAST_STEP_DEG,
  BEZEL_REPEAT_HZ,
  BEZEL_STEP_DEG,
  CLICK_DRAG_THRESHOLD_PX,
  FOV_DEG,
  MAP_LOOK_DEG_PER_S,
  MOUSE_RAD_PER_PX,
  PICK_RANGE_FACTOR,
  PLAYTEST_SEED,
  PLAYTEST_TIMEOUT_S,
  SIGHT_SENSITIVITY_FACTOR,
  SIM_DT_S,
  STREAM_AUDIO_TIMEOUT_S,
} from '../core/constants';
import { createSim } from '../core/sim/run';
import { CameraRig, setMapSheetOffset } from '../render/camera';
import { pickTerrain } from '../render/pick';
import { createTerrainScene, type TerrainScene } from '../render/scene';
import { isDebugEnabled } from '../platform/debug';
import { InputController, type InputTuning } from '../platform/input';
import { createCompassHud, type CompassHud } from '../ui/hud/compass';
import { createPaceBeads, type PaceBeads } from '../ui/hud/beads';
import type { MapData } from '../ui/map/mapData';
import { createMapSheet, type MapSheet } from '../ui/map/sheet';
import { createDirector, type Director } from '../audio/director';
import { createAudioEngine, type AudioEngine } from '../audio/engine';
import { ACTIVATION_CHECK_MS } from '../audio/recipes';
import {
  copySimView,
  createDebugApi,
  lumaStatsOfBox,
  type DebugHost,
  type LumaStats,
} from './debugApi';
import { Loop } from './loop';
import {
  buildGitHash,
  createPlaytestRecorder,
  validatePlaytestLog,
  type PlaytestLog,
  type PlaytestLogAnswers,
  type PlaytestRecorder,
} from './playtest/log';
import { computeRunResult } from './result';
import { StateMachine } from './states';
import { clock } from '../platform/clock';
import { loadMapWorld } from './worldClient';

const SUBTITLE = 'Cross the island by map, compass and pace.';
const MAX_SEED_CHARS = 40;
const MISSING_WEBGL2 = 'WHITEOUT needs WebGL2.';
const PLAYTEST_BRIEFING =
  'You are in fog. Press M for a map, hold C for the compass. Your pace is 65 double paces to 100 m on firm, level ground. The hut is marked on the map.';
const PLAYTEST_QUESTIONS: readonly string[] = [
  'Counting paces by ear felt like a chore (1) or a ritual (5)',
  'I understood why I ended up where I did',
  'I would play this again tomorrow',
];

const INPUT_TUNING: InputTuning = {
  mouseRadPerPx: MOUSE_RAD_PER_PX,
  sightSensitivityFactor: SIGHT_SENSITIVITY_FACTOR,
  bezelStepDeg: BEZEL_STEP_DEG,
  bezelFastStepDeg: BEZEL_FAST_STEP_DEG,
  bezelRepeatHz: BEZEL_REPEAT_HZ,
  clickDragThresholdPx: CLICK_DRAG_THRESHOLD_PX,
  mapLookDegPerS: MAP_LOOK_DEG_PER_S,
};

const ZERO_INPUT: SimInput = {
  dtS: SIM_DT_S,
  moveFwd: 0,
  moveStrafe: 0,
  yawDeltaRad: 0,
  pitchDeltaRad: 0,
  sight: false,
  bezelDeltaDeg: 0,
  mapOpen: false,
  walkTarget: null,
  placeFix: null,
  undoFix: false,
};

type RunSim = ReturnType<typeof createSim>;

interface AudioRuntime {
  ctx: AudioContext;
  engine: AudioEngine;
  director: Director;
  checkTimer: number;
  closed: boolean;
}

interface ActiveRun {
  world: World;
  sim: RunSim;
  renderer: THREE.WebGLRenderer;
  terrain: TerrainScene;
  input: InputController;
  rig: CameraRig;
  hud: CompassHud;
  compassEl: HTMLElement | null;
  sheet: MapSheet;
  beads: PaceBeads;
  playtest: PlaytestRecorder | null;
  audio: AudioRuntime | null;
  prevView: SimView;
  curView: SimView;
  lastEvents: SimEvent[];
  lastStreamTS: number | null;
  lastAlpha: number;
  framesRendered: number;
  onResize: () => void;
  loop: Loop;
}

function sanitizeSeed(raw: string | null): string {
  if (raw === null) return '';
  if (raw.length < 1 || raw.length > MAX_SEED_CHARS) return '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return '';
  }
  return raw;
}

function checkWebGL2(): boolean {
  try {
    if (typeof WebGL2RenderingContext === 'undefined') return false;
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (gl === null) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose !== null) lose.loseContext();
    return true;
  } catch {
    return false;
  }
}

const appEl = document.getElementById('app');
if (appEl === null) {
  throw new Error('Missing #app element');
}
const hudEl = document.getElementById('hud');
if (hudEl === null) {
  throw new Error('Missing #hud element');
}
const hudRoot: HTMLElement = hudEl;
hudRoot.hidden = true;

const canvas = document.createElement('canvas');
canvas.id = 'view';
canvas.className = 'view-canvas';
canvas.style.display = 'none';
document.body.prepend(canvas);

const title = document.createElement('div');
title.id = 'title';
title.className = 'overlay';
const heading = document.createElement('h1');
heading.textContent = 'WHITEOUT';
const subtitle = document.createElement('p');
subtitle.id = 'subtitle';
subtitle.textContent = SUBTITLE;
const generating = document.createElement('p');
generating.id = 'generating';
generating.textContent = 'Generating island…';
generating.hidden = true;
const startButton = document.createElement('button');
startButton.id = 'start';
startButton.type = 'button';
startButton.textContent = 'Start';
title.append(heading, subtitle, generating, startButton);
appEl.append(title);

const pauseOverlay = document.createElement('div');
pauseOverlay.id = 'pause';
pauseOverlay.className = 'overlay';
pauseOverlay.hidden = true;
const pauseHeading = document.createElement('h2');
pauseHeading.textContent = 'Paused';
const resumeButton = document.createElement('button');
resumeButton.id = 'resume';
resumeButton.type = 'button';
resumeButton.textContent = 'Resume';
const quitButton = document.createElement('button');
quitButton.id = 'quit';
quitButton.type = 'button';
quitButton.textContent = 'Quit to title';
pauseOverlay.append(pauseHeading, resumeButton, quitButton);
appEl.append(pauseOverlay);

// Playtest briefing (TDD P3.4): exact text plus a Walk button.
const briefingOverlay = document.createElement('div');
briefingOverlay.id = 'briefing';
briefingOverlay.className = 'overlay';
briefingOverlay.hidden = true;
const briefingText = document.createElement('p');
briefingText.id = 'briefing-text';
briefingText.textContent = PLAYTEST_BRIEFING;
const walkButton = document.createElement('button');
walkButton.id = 'walk';
walkButton.type = 'button';
walkButton.textContent = 'Walk';
briefingOverlay.append(briefingText, walkButton);
appEl.append(briefingOverlay);

// Playtest four-question form shown after the run ends (TDD P3.4, P3-T11).
const formOverlay = document.createElement('form');
formOverlay.id = 'playtest-form';
formOverlay.className = 'overlay';
formOverlay.hidden = true;
const formHeading = document.createElement('h2');
formHeading.textContent = 'Playtest questions';
formOverlay.append(formHeading);
const ratingNames = ['q1', 'q2', 'q3'] as const;
for (let qi = 0; qi < PLAYTEST_QUESTIONS.length; qi++) {
  const name = ratingNames[qi]!;
  const fieldset = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = PLAYTEST_QUESTIONS[qi]!;
  fieldset.append(legend);
  const row = document.createElement('div');
  row.className = 'rating-row';
  for (let value = 1; value <= 5; value++) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = name;
    radio.value = String(value);
    label.append(radio, ` ${value}`);
    row.append(label);
  }
  fieldset.append(row);
  formOverlay.append(fieldset);
}
const q4Label = document.createElement('label');
q4Label.id = 'playtest-q4-label';
q4Label.textContent = 'Anything else? (optional)';
const q4Input = document.createElement('textarea');
q4Input.id = 'playtest-q4';
q4Input.name = 'q4';
q4Input.rows = 3;
q4Label.append(q4Input);
formOverlay.append(q4Label);
const formError = document.createElement('p');
formError.id = 'playtest-error';
formError.className = 'form-error';
formError.hidden = true;
formOverlay.append(formError);
const submitButton = document.createElement('button');
submitButton.id = 'playtest-submit';
submitButton.type = 'submit';
submitButton.textContent = 'Submit and download log';
submitButton.disabled = true;
formOverlay.append(submitButton);
appEl.append(formOverlay);

// Plain text result screen (TDD P3.4, P3-T12).
const resultOverlay = document.createElement('div');
resultOverlay.id = 'result';
resultOverlay.className = 'overlay';
resultOverlay.hidden = true;
const resultHeading = document.createElement('h2');
resultHeading.textContent = 'Result';
const resultOutcome = document.createElement('p');
resultOutcome.id = 'result-outcome';
const resultDistance = document.createElement('p');
resultDistance.id = 'result-distance';
const resultTime = document.createElement('p');
resultTime.id = 'result-time';
const resultPace = document.createElement('p');
resultPace.id = 'result-pace-error';
const resultTitleButton = document.createElement('button');
resultTitleButton.id = 'result-title';
resultTitleButton.type = 'button';
resultTitleButton.textContent = 'Back to title';
resultOverlay.append(
  resultHeading,
  resultOutcome,
  resultDistance,
  resultTime,
  resultPace,
  resultTitleButton,
);
appEl.append(resultOverlay);

const reducedMotionQuery =
  typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

function prefersReducedMotion(): boolean {
  return reducedMotionQuery?.matches ?? false;
}

function showMissingWebGL2(): void {
  subtitle.textContent = MISSING_WEBGL2;
  generating.hidden = true;
  startButton.hidden = true;
  title.hidden = false;
  canvas.style.display = 'none';
}

let webgl2Ok = checkWebGL2();
if (!webgl2Ok) {
  showMissingWebGL2();
}

const states = new StateMachine();
states.transition('title');

const urlParams = new URLSearchParams(location.search);
const urlSeed = sanitizeSeed(urlParams.get('seed'));
const playtestMode = urlParams.get('playtest') === '1';
// Daily seeds arrive in Phase 7; 'alpha' is the Phase 1 stand-in.
// Playtest mode always uses the fixed seed (TDD P3.4).
let pendingSeed = playtestMode ? PLAYTEST_SEED : urlSeed !== '' ? urlSeed : 'alpha';
const beadsForced = urlParams.get('beads') === '1';
const assistElevation = urlParams.get('assist') === '1';

if (playtestMode && webgl2Ok) {
  states.transition('briefing');
  title.hidden = true;
  briefingOverlay.hidden = false;
}

let active: ActiveRun | null = null;
let lastEvents: SimEvent[] = [];
let holdOverride: Partial<SimInput> | null = null;
let pendingWalkTarget: Vec2 | null = null;
let pendingFixes: Vec2[] = [];
let pendingUndoCount = 0;
let startSeq = 0;

// Audio lifecycle (TDD P3.3): no AudioContext exists until the Start click
// handler creates it. The toast and pace beads are the fallback when audio
// cannot run (P3-A9).
type AudioContextCtor = new () => AudioContext;
let pendingAudio: AudioRuntime | null = null;
let audioBlocked = false;
let audioToast: HTMLDivElement | null = null;

function resetAudioUi(): void {
  audioBlocked = false;
  if (audioToast !== null) {
    audioToast.remove();
    audioToast = null;
  }
}

function showAudioBlocked(): void {
  audioBlocked = true;
  if (audioToast === null) {
    const toast = document.createElement('div');
    toast.id = 'audio-toast';
    toast.className = 'audio-toast';
    toast.setAttribute('role', 'status');
    toast.textContent = 'Sound is off — your browser blocked audio. Pace beads are on.';
    toast.style.position = 'fixed';
    toast.style.top = '24px';
    toast.style.left = '50%';
    toast.style.transform = 'translateX(-50%)';
    toast.style.padding = '0.5rem 1rem';
    toast.style.background = 'hsl(210 12% 10% / 0.92)';
    toast.style.color = 'hsl(210 8% 94%)';
    toast.style.borderRadius = '4px';
    toast.style.font = '0.95rem/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    toast.style.zIndex = '30';
    toast.style.pointerEvents = 'none';
    toast.style.whiteSpace = 'nowrap';
    document.body.append(toast);
    audioToast = toast;
  }
  audioToast.hidden = false;
  if (active !== null) {
    active.beads.setEnabled(true);
  }
}

function getAudioContextCtor(): AudioContextCtor | null {
  const w = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function createAudioRuntime(): AudioRuntime | null {
  audioBlocked = false;
  const Ctor = getAudioContextCtor();
  if (Ctor === null) {
    showAudioBlocked();
    return null;
  }
  let ctx: AudioContext;
  try {
    ctx = new Ctor();
  } catch {
    showAudioBlocked();
    return null;
  }
  try {
    void ctx.resume().catch(() => undefined);
  } catch {
    // ignore: resume rejection is handled by the state check
  }
  const engine = createAudioEngine(ctx);
  const director = createDirector(engine);
  const runtime: AudioRuntime = {
    ctx,
    engine,
    director,
    checkTimer: 0,
    closed: false,
  };
  runtime.checkTimer = window.setTimeout(() => {
    if (runtime.closed) return;
    if (ctx.state !== 'running') {
      showAudioBlocked();
    }
  }, ACTIVATION_CHECK_MS);
  return runtime;
}

function disposeAudio(runtime: AudioRuntime | null): void {
  if (runtime === null || runtime.closed) return;
  runtime.closed = true;
  window.clearTimeout(runtime.checkTimer);
  try {
    runtime.director.dispose();
  } catch {
    // ignore teardown errors
  }
  try {
    runtime.engine.dispose();
  } catch {
    // ignore teardown errors
  }
  if (runtime.ctx.state !== 'closed') {
    try {
      void runtime.ctx.close().catch(() => undefined);
    } catch {
      // ignore close errors
    }
  }
}

interface TestBoxEntry {
  mesh: THREE.Mesh;
  scene: THREE.Scene;
}
const testBoxes = new Map<string, TestBoxEntry>();
let testBoxSeq = 0;

function clearTestBoxes(): void {
  for (const entry of testBoxes.values()) {
    entry.scene.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    const mats = Array.isArray(entry.mesh.material)
      ? entry.mesh.material
      : [entry.mesh.material];
    for (const mat of mats) mat.dispose();
  }
  testBoxes.clear();
}

const skipFogPatch = isDebugEnabled() && urlParams.get('nofogpatch') === '1';

function consumePendingFixInput(): { placeFix: Vec2 | null; undoFix: boolean } {
  let placeFix: Vec2 | null = null;
  if (pendingFixes.length > 0) {
    placeFix = pendingFixes.shift() ?? null;
  }
  let undoFix = false;
  if (pendingUndoCount > 0) {
    pendingUndoCount--;
    undoFix = true;
  }
  return { placeFix, undoFix };
}

function stepRun(run: ActiveRun): void {
  const sampled = run.input.sample(SIM_DT_S, { sensitivity: 1, invertY: false });
  const target = pendingWalkTarget;
  pendingWalkTarget = null;
  const pending = consumePendingFixInput();
  const withTarget: SimInput = {
    ...sampled,
    walkTarget: target,
    placeFix: pending.placeFix,
    undoFix: pending.undoFix,
  };
  const inputForStep: SimInput =
    holdOverride !== null
      ? {
          ...withTarget,
          ...holdOverride,
          placeFix: pending.placeFix ?? holdOverride.placeFix ?? null,
          undoFix: pending.undoFix || Boolean(holdOverride.undoFix),
        }
      : withTarget;
  run.prevView = run.curView;
  run.lastEvents = run.sim.step(inputForStep);
  lastEvents = run.lastEvents;
  run.curView = copySimView(run.sim.view());
  handleStepAudio(run);
  if (run.playtest !== null) {
    run.playtest.observe(run.lastEvents, run.curView);
  }
  if (run.curView.ended !== null) {
    handleRunEnded(run);
  }
}

function handleStepAudio(run: ActiveRun): void {
  // SimEvent carries no time field: the step that produced the batch has sim
  // time = view.tS after that step, and it is also simNow at this instant.
  const stepSimT = run.curView.tS;
  let sawStream = false;
  for (const event of run.lastEvents) {
    if (event.type === 'streamNear') {
      run.lastStreamTS = stepSimT;
      sawStream = true;
      if (run.audio !== null) {
        run.audio.director.setStreamDistance(event.distM, event.bearingDeg);
      }
    }
  }
  if (run.audio !== null) {
    if (
      !sawStream &&
      (run.lastStreamTS === null || stepSimT - run.lastStreamTS >= STREAM_AUDIO_TIMEOUT_S)
    ) {
      run.audio.director.setStreamDistance(Infinity, 0);
    }
    run.audio.director.handleEvents(run.lastEvents, stepSimT, stepSimT);
  }
  for (const event of run.lastEvents) {
    if (event.type === 'chime') {
      run.beads.onChime(event.index);
    }
  }
}

function renderFrame(run: ActiveRun, alpha: number, frameDtS: number): void {
  if (active !== run) return;
  run.lastAlpha = alpha;
  const view = run.curView;
  run.terrain.chunks.update(view.pos.e, view.pos.n, view.visibilityM);
  run.terrain.fog.setVisibility(view.visibilityM);
  run.terrain.hut.setSceneFogDensity(run.terrain.fog.density);
  run.rig.apply(run.prevView, run.curView, alpha, {
    reducedMotion: prefersReducedMotion(),
    fovDeg: FOV_DEG,
    dtS: frameDtS,
  });
  run.hud.update(view.compass);
  // Only fix marks cross the UI boundary; truth and player position never do.
  run.sheet.setFixes(view.fixes.map((fix, index) => ({ mark: fix.mark, index: index + 1 })));
  if (run.audio !== null) {
    run.audio.director.update(view, view.tS);
  }
  run.renderer.render(run.terrain.scene, run.terrain.camera);
  run.framesRendered++;
}

function applyResize(run: ActiveRun): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  run.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  run.renderer.setSize(width, height);
  run.terrain.camera.aspect = width / Math.max(1, height);
  run.terrain.camera.updateProjectionMatrix();
  if (run.sheet.isOpen()) {
    setMapSheetOffset(run.terrain.camera, true, width, height);
  }
}

function syncMapUi(run: ActiveRun): void {
  const open = run.sheet.isOpen();
  const full = run.sheet.isFull();
  if (run.compassEl !== null) {
    run.compassEl.classList.toggle('compass--map-open', open && !full);
    run.compassEl.classList.toggle('compass--map-full', open && full);
  }
  setMapSheetOffset(run.terrain.camera, open, window.innerWidth, window.innerHeight);
}

function setMapOpen(run: ActiveRun, open: boolean): void {
  if (open === run.sheet.isOpen()) return;
  if (open) {
    // Mark the input controller first so releasing pointer lock is not treated
    // as a pause request.
    run.input.setMapOpen(true);
    run.sheet.open();
    if (document.pointerLockElement === canvas && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // ignore: lock already released
      }
    }
  } else {
    run.sheet.close();
    run.input.setMapOpen(false);
  }
  syncMapUi(run);
}

function teardownRun(): void {
  if (active === null) return;
  const run = active;
  active = null;
  pendingWalkTarget = null;
  run.loop.stop();
  run.input.detach();
  run.sheet.destroy();
  run.hud.destroy();
  run.beads.destroy();
  disposeAudio(run.audio);
  resetAudioUi();
  hudRoot.hidden = true;
  clearTestBoxes();
  pendingFixes = [];
  pendingUndoCount = 0;
  window.removeEventListener('resize', run.onResize);

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  run.terrain.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (mat) materials.add(mat);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  run.renderer.dispose();
  canvas.style.display = 'none';
}

function pauseRun(): void {
  if (states.state !== 'run' || states.paused) return;
  states.setPaused(true);
  pauseOverlay.hidden = false;
  if (active !== null) {
    active.loop.paused = true;
    if (active.audio !== null) {
      void active.audio.ctx.suspend().catch(() => undefined);
    }
    if (document.pointerLockElement === canvas && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // ignore: lock already lost
      }
    }
  }
}

function resumeRun(): void {
  if (states.state !== 'run' || !states.paused) return;
  states.setPaused(false);
  pauseOverlay.hidden = true;
  if (active !== null) {
    active.loop.paused = false;
    if (!active.sheet.isOpen()) {
      active.input.requestLock();
    }
    if (active.audio !== null) {
      void active.audio.ctx.resume().catch(() => undefined);
    }
  }
}

function formatLocalStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function downloadPlaytestLog(log: PlaytestLog, seedKey: string): void {
  const safeSeed = seedKey.replace(/[^A-Za-z0-9._-]/g, '_');
  const filename = `playtest-log-${safeSeed}-${formatLocalStamp(clock.utcMs())}.json`;
  const blob = new Blob([`${JSON.stringify(log, null, 2)}\n`], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showResult(run: ActiveRun): void {
  const result = computeRunResult(run.curView, run.world.door);
  resultOutcome.textContent = `Outcome: ${result.outcome}`;
  resultDistance.textContent = `Distance to door: ${result.distanceText}`;
  resultTime.textContent = `Time: ${result.timeText}`;
  resultPace.textContent = `Pace error: ${result.paceErrorText}`;
  resultOverlay.hidden = false;
}

function readFormAnswers(): PlaytestLogAnswers | null {
  const values: number[] = [];
  for (const name of ratingNames) {
    const checked = formOverlay.querySelector<HTMLInputElement>(
      `input[name="${name}"]:checked`,
    );
    if (checked === null) return null;
    values.push(Number(checked.value));
  }
  return {
    q1: values[0]!,
    q2: values[1]!,
    q3: values[2]!,
    q4: q4Input.value,
  };
}

function updateFormSubmitState(): void {
  submitButton.disabled = readFormAnswers() === null;
}

function resetPlaytestForm(): void {
  for (const input of formOverlay.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
    input.checked = false;
  }
  q4Input.value = '';
  formError.hidden = true;
  formError.textContent = '';
  submitButton.disabled = true;
}

function showPlaytestForm(): void {
  resetPlaytestForm();
  resultOverlay.hidden = true;
  formOverlay.hidden = false;
  hudRoot.hidden = true;
}

function handleRunEnded(run: ActiveRun): void {
  if (active !== run) return;
  if (states.state !== 'run') return;
  if (run.curView.ended === null) return;
  run.loop.paused = true;
  if (run.playtest !== null) {
    run.playtest.finish(run.curView, run.world.door);
  }
  states.transition('ending');
  if (playtestMode && run.playtest !== null) {
    showPlaytestForm();
  } else {
    states.transition('result');
    showResult(run);
  }
}

formOverlay.addEventListener('change', updateFormSubmitState);
q4Input.addEventListener('input', updateFormSubmitState);
formOverlay.addEventListener('submit', (event) => {
  event.preventDefault();
  const run = active;
  if (run === null || run.playtest === null) return;
  const answers = readFormAnswers();
  if (answers === null) return;
  const draft = run.playtest.draft;
  draft.answers = answers;
  const errors = validatePlaytestLog(draft);
  if (errors.length > 0) {
    formError.textContent = `Log validation failed: ${errors.join('; ')}`;
    formError.hidden = false;
    return;
  }
  downloadPlaytestLog(draft as PlaytestLog, run.world.spec.seedKey);
  formOverlay.hidden = true;
  if (states.state === 'ending') {
    states.transition('result');
  }
  showResult(run);
});

function returnToTitle(): void {
  teardownRun();
  if (states.state === 'ending') {
    states.transition('result');
  }
  if (states.state !== 'title') {
    states.transition('title');
  }
  pauseOverlay.hidden = true;
  resultOverlay.hidden = true;
  formOverlay.hidden = true;
  briefingOverlay.hidden = true;
  title.hidden = false;
  generating.hidden = true;
  startButton.hidden = false;
  subtitle.textContent = SUBTITLE;
  walkButton.disabled = false;
}

function quitToTitle(): void {
  if (states.state !== 'run') return;
  returnToTitle();
}

async function startRun(): Promise<void> {
  const seq = ++startSeq;
  const pending = pendingAudio;
  pendingAudio = null;
  let audio = pending;
  if (active !== null) {
    teardownRun();
  }
  if (states.state === 'run' || states.state === 'ending' || states.state === 'result') {
    if (states.state === 'ending') states.transition('result');
    states.transition('title');
  }
  if (states.state === 'boot') {
    states.transition('title');
  }
  if (!webgl2Ok) {
    webgl2Ok = checkWebGL2();
  }
  if (!webgl2Ok) {
    disposeAudio(audio);
    resetAudioUi();
    showMissingWebGL2();
    return;
  }
  if (states.state !== 'title' && states.state !== 'briefing') {
    disposeAudio(audio);
    resetAudioUi();
    return;
  }

  const seedKey = pendingSeed;
  resultOverlay.hidden = true;
  formOverlay.hidden = true;
  briefingOverlay.hidden = true;
  title.hidden = false;
  subtitle.textContent = SUBTITLE;
  startButton.hidden = true;
  generating.hidden = false;
  pauseOverlay.hidden = true;
  canvas.style.display = 'none';

  let mapData: MapData;
  try {
    mapData = await loadMapWorld(seedKey);
  } catch {
    if (seq !== startSeq) {
      disposeAudio(audio);
      return;
    }
    disposeAudio(audio);
    resetAudioUi();
    generating.hidden = true;
    subtitle.textContent = 'Could not generate the island. Check the seed and reload.';
    startButton.hidden = false;
    return;
  }
  if (seq !== startSeq) {
    disposeAudio(audio);
    return;
  }
  const world = mapData.world;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: isDebugEnabled(),
    });
  } catch {
    disposeAudio(audio);
    resetAudioUi();
    if (seq === startSeq) showMissingWebGL2();
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  canvas.style.display = 'block';
  const terrain = createTerrainScene(world, canvas, { skipFogPatch });
  const sim = createSim(world, playtestMode ? { timeoutS: PLAYTEST_TIMEOUT_S } : {});
  const input = new InputController(canvas, INPUT_TUNING);
  input.onPause = pauseRun;
  input.onPick = (ndcX: number, ndcY: number) => {
    const run = active;
    if (run === null || states.state !== 'run' || states.paused) return;
    const hit = pickTerrain(
      run.terrain.camera,
      ndcX,
      ndcY,
      run.world,
      PICK_RANGE_FACTOR * run.curView.visibilityM,
    );
    if (hit !== null) pendingWalkTarget = hit;
  };
  const rig = new CameraRig(terrain.camera);
  const hud = createCompassHud(hudRoot);
  const compassEl = hudRoot.querySelector<HTMLElement>('#compass');
  const sheet = createMapSheet({
    data: mapData,
    destinationHutId: world.hut.id,
    onPlaceFix: (mark) => {
      pendingFixes.push(mark);
    },
  });
  sheet.setAssistElevation(assistElevation);
  input.onMapToggle = () => {
    const run = active;
    if (run === null || states.state !== 'run' || states.paused) return;
    setMapOpen(run, !run.sheet.isOpen());
  };
  input.onMapFullToggle = () => {
    const run = active;
    if (run === null || states.state !== 'run' || states.paused) return;
    if (!run.sheet.isOpen()) return;
    run.sheet.setFull(!run.sheet.isFull());
    syncMapUi(run);
  };
  input.onPlaceFix = () => {
    const run = active;
    if (run === null || states.state !== 'run' || states.paused) return;
    if (!run.sheet.isOpen()) return;
    const mark = run.sheet.cursorWorld();
    if (mark !== null) pendingFixes.push(mark);
  };
  input.onUndoFix = () => {
    const run = active;
    if (run === null || states.state !== 'run' || states.paused) return;
    if (!run.sheet.isOpen()) return;
    pendingUndoCount++;
  };
  input.onRulerHold = (held: boolean) => {
    const run = active;
    if (run === null) return;
    run.sheet.setRulerKeyHeld(held);
  };
  if (audio === null) {
    audio = createAudioRuntime();
  }
  const beads = createPaceBeads(hudRoot);
  beads.setEnabled(beadsForced || audioBlocked);
  const runAudio = audio;

  let runRef: ActiveRun | null = null;
  const onResize = (): void => {
    const run = runRef;
    if (run === null || active !== run) return;
    applyResize(run);
    renderFrame(run, run.lastAlpha, 0);
  };
  const loop = new Loop(
    () => {
      if (runRef !== null) stepRun(runRef);
    },
    (alpha, frameDtS) => {
      if (runRef !== null) renderFrame(runRef, alpha, frameDtS);
    },
  );
  const initialView = copySimView(sim.view());
  const playtestRecorder = playtestMode
    ? createPlaytestRecorder(world.spec.seedKey, buildGitHash(), initialView)
    : null;
  const run: ActiveRun = {
    world,
    sim,
    renderer,
    terrain,
    input,
    rig,
    hud,
    compassEl,
    sheet,
    beads,
    playtest: playtestRecorder,
    audio: runAudio,
    prevView: initialView,
    curView: copySimView(sim.view()),
    lastEvents: [],
    lastStreamTS: null,
    lastAlpha: 0,
    framesRendered: 0,
    onResize,
    loop,
  };
  runRef = run;
  active = run;
  window.addEventListener('resize', onResize);
  input.attach();

  states.transition('run');
  title.hidden = true;
  briefingOverlay.hidden = true;
  generating.hidden = true;
  hudRoot.hidden = false;
  renderFrame(run, 0, 0);
  run.loop.start();
}

function debugTeleport(e: number, n: number, yawDeg: number): void {
  const run = active;
  if (run === null) return;
  pendingWalkTarget = null;
  run.sim.teleport(e, n, yawDeg);
  const view = copySimView(run.sim.view());
  run.prevView = view;
  run.curView = copySimView(run.sim.view());
  run.terrain.chunks.update(view.pos.e, view.pos.n, view.visibilityM);
  run.terrain.chunks.buildAllVisibleNow();
  run.terrain.fog.setVisibility(view.visibilityM);
  renderFrame(run, 0, 0);
}

function debugAdvance(seconds: number): void {
  const run = active;
  if (run === null) return;
  const steps = Math.max(0, Math.round(seconds * 60));
  for (let i = 0; i < steps; i++) {
    const target = pendingWalkTarget;
    pendingWalkTarget = null;
    const pending = consumePendingFixInput();
    const stepInput: SimInput = {
      ...ZERO_INPUT,
      mapOpen: run.sheet.isOpen(),
      walkTarget: target,
      placeFix: pending.placeFix,
      undoFix: pending.undoFix,
    };
    run.prevView = run.curView;
    run.lastEvents = run.sim.step(stepInput);
    lastEvents = run.lastEvents;
    run.curView = copySimView(run.sim.view());
    handleStepAudio(run);
    if (run.playtest !== null) {
      run.playtest.observe(run.lastEvents, run.curView);
    }
    if (run.curView.ended !== null) break;
  }
  const view = copySimView(run.sim.view());
  run.prevView = view;
  run.curView = copySimView(run.sim.view());
  run.terrain.chunks.update(view.pos.e, view.pos.n, view.visibilityM);
  run.terrain.fog.setVisibility(view.visibilityM);
  renderFrame(run, 0, 0);
  if (run.curView.ended !== null) {
    handleRunEnded(run);
  }
}

function debugSetFatigue(f: number): void {
  const run = active;
  if (run === null) return;
  run.sim.setFatigue(f);
  const view = copySimView(run.sim.view());
  run.prevView = view;
  run.curView = copySimView(run.sim.view());
}

function debugSetVisibility(m: number): void {
  const run = active;
  if (run === null) return;
  run.sim.setVisibility(m);
  const view = copySimView(run.sim.view());
  run.prevView = view;
  run.curView = copySimView(run.sim.view());
  run.terrain.chunks.update(view.pos.e, view.pos.n, view.visibilityM);
  run.terrain.chunks.buildAllVisibleNow();
  run.terrain.fog.setVisibility(view.visibilityM);
  renderFrame(run, 0, 0);
}

function debugSetPitch(pitchDeg: number): void {
  const run = active;
  if (run === null) return;
  run.sim.setPitchDeg(pitchDeg);
  const view = copySimView(run.sim.view());
  run.prevView = view;
  run.curView = copySimView(run.sim.view());
  renderFrame(run, 0, 0);
}

function debugAddTestBox(
  e: number,
  n: number,
  u: number,
  sizeM: number,
  hsl: [number, number, number],
): string {
  const run = active;
  if (run === null) return '';
  const id = `testbox-${++testBoxSeq}`;
  const geometry = new THREE.BoxGeometry(sizeM, sizeM, sizeM);
  const color = new THREE.Color().setHSL(
    hsl[0] / 360,
    hsl[1],
    hsl[2],
    THREE.SRGBColorSpace,
  );
  const material = new THREE.MeshBasicMaterial({ color, fog: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(e, u, -n);
  run.terrain.scene.add(mesh);
  testBoxes.set(id, { mesh, scene: run.terrain.scene });
  return id;
}

function debugProjectToScreen(e: number, n: number, u: number): { x: number; y: number } {
  const run = active;
  if (run === null) return { x: 0, y: 0 };
  const camera = run.terrain.camera;
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const ndc = new THREE.Vector3(e, u, -n).project(camera);
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ndc.x * 0.5 + 0.5) * rect.width,
    y: (0.5 - ndc.y * 0.5) * rect.height,
  };
}

function debugTerrainLumaUnfogged(): LumaStats {
  const run = active;
  if (run === null) return { mean: 0, std: 0 };
  const fog = run.terrain.fog.fog;
  const savedDensity = fog.density;
  fog.density = 0;
  run.renderer.render(run.terrain.scene, run.terrain.camera);
  const rect = canvas.getBoundingClientRect();
  const stats = lumaStatsOfBox(canvas, 0, rect.height / 3, rect.width, rect.height);
  fog.density = savedDensity;
  run.renderer.render(run.terrain.scene, run.terrain.camera);
  return stats;
}

startButton.addEventListener('click', () => {
  // P3-T04: create and resume the AudioContext inside this user gesture.
  if (pendingAudio !== null) disposeAudio(pendingAudio);
  pendingAudio = createAudioRuntime();
  void startRun();
});
walkButton.addEventListener('click', () => {
  // Playtest Walk button is the user gesture that creates the AudioContext.
  if (pendingAudio !== null) disposeAudio(pendingAudio);
  pendingAudio = createAudioRuntime();
  void startRun();
});
resumeButton.addEventListener('click', resumeRun);
quitButton.addEventListener('click', quitToTitle);
resultTitleButton.addEventListener('click', returnToTitle);

const debugHost: DebugHost = {
  getSim: () => active?.sim ?? null,
  getWorld: () => active?.world ?? null,
  getMapSheet: () => active?.sheet ?? null,
  getRenderer: () => active?.renderer ?? null,
  getChunks: () => active?.terrain.chunks ?? null,
  getCanvas: () => canvas,
  teleport: debugTeleport,
  advance: debugAdvance,
  setFatigue: debugSetFatigue,
  setVisibility: debugSetVisibility,
  setPitch: debugSetPitch,
  setSeed: (key: string) => {
    const clean = sanitizeSeed(key);
    if (clean !== '') pendingSeed = clean;
  },
  startRun,
  renderNow: () => {
    if (active !== null) renderFrame(active, active.lastAlpha, 0);
  },
  getHold: () => holdOverride,
  setHold: (partial: Partial<SimInput> | null) => {
    holdOverride = partial === null ? null : { ...partial };
  },
  clickToMove: (e: number, n: number) => {
    pendingWalkTarget = { e, n };
  },
  addTestBox: debugAddTestBox,
  clearTestBoxes,
  projectToScreen: debugProjectToScreen,
  terrainLumaUnfogged: debugTerrainLumaUnfogged,
  getLastEvents: () => lastEvents,
};

if (isDebugEnabled()) {
  window.__whiteout = createDebugApi(debugHost);
}
