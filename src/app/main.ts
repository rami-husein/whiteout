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
  MOUSE_RAD_PER_PX,
  PICK_RANGE_FACTOR,
  SIGHT_SENSITIVITY_FACTOR,
  SIM_DT_S,
} from '../core/constants';
import { createSim } from '../core/sim/run';
import { CameraRig } from '../render/camera';
import { pickTerrain } from '../render/pick';
import { createTerrainScene, type TerrainScene } from '../render/scene';
import { isDebugEnabled } from '../platform/debug';
import { InputController, type InputTuning } from '../platform/input';
import { createCompassHud, type CompassHud } from '../ui/hud/compass';
import {
  copySimView,
  createDebugApi,
  lumaStatsOfBox,
  type DebugHost,
  type LumaStats,
} from './debugApi';
import { Loop } from './loop';
import { StateMachine } from './states';
import { loadWorld } from './worldClient';

const SUBTITLE = 'Cross the island by map, compass and pace.';
const MAX_SEED_CHARS = 40;
const MISSING_WEBGL2 = 'WHITEOUT needs WebGL2.';

const INPUT_TUNING: InputTuning = {
  mouseRadPerPx: MOUSE_RAD_PER_PX,
  sightSensitivityFactor: SIGHT_SENSITIVITY_FACTOR,
  bezelStepDeg: BEZEL_STEP_DEG,
  bezelFastStepDeg: BEZEL_FAST_STEP_DEG,
  bezelRepeatHz: BEZEL_REPEAT_HZ,
  clickDragThresholdPx: CLICK_DRAG_THRESHOLD_PX,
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

interface ActiveRun {
  world: World;
  sim: RunSim;
  renderer: THREE.WebGLRenderer;
  terrain: TerrainScene;
  input: InputController;
  rig: CameraRig;
  hud: CompassHud;
  prevView: SimView;
  curView: SimView;
  lastEvents: SimEvent[];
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
// Daily seeds arrive in Phase 7; 'alpha' is the Phase 1 stand-in.
let pendingSeed = urlSeed !== '' ? urlSeed : 'alpha';

let active: ActiveRun | null = null;
let lastEvents: SimEvent[] = [];
let holdOverride: Partial<SimInput> | null = null;
let pendingWalkTarget: Vec2 | null = null;
let startSeq = 0;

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

function stepRun(run: ActiveRun): void {
  const sampled = run.input.sample(SIM_DT_S, { sensitivity: 1, invertY: false });
  const target = pendingWalkTarget;
  pendingWalkTarget = null;
  const withTarget: SimInput = target === null ? sampled : { ...sampled, walkTarget: target };
  const inputForStep: SimInput =
    holdOverride !== null ? { ...withTarget, ...holdOverride } : withTarget;
  run.prevView = run.curView;
  run.lastEvents = run.sim.step(inputForStep);
  lastEvents = run.lastEvents;
  run.curView = copySimView(run.sim.view());
}

function renderFrame(run: ActiveRun, alpha: number, frameDtS: number): void {
  if (active !== run) return;
  run.lastAlpha = alpha;
  const view = run.curView;
  run.terrain.chunks.update(view.pos.e, view.pos.n, view.visibilityM);
  run.terrain.fog.setVisibility(view.visibilityM);
  run.rig.apply(run.prevView, run.curView, alpha, {
    reducedMotion: prefersReducedMotion(),
    fovDeg: FOV_DEG,
    dtS: frameDtS,
  });
  run.hud.update(view.compass);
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
}

function teardownRun(): void {
  if (active === null) return;
  const run = active;
  active = null;
  pendingWalkTarget = null;
  run.loop.stop();
  run.input.detach();
  run.hud.destroy();
  hudRoot.hidden = true;
  clearTestBoxes();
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
    active.input.requestLock();
  }
}

function quitToTitle(): void {
  if (states.state !== 'run') return;
  states.transition('title');
  pauseOverlay.hidden = true;
  teardownRun();
  title.hidden = false;
  generating.hidden = true;
  startButton.hidden = false;
  subtitle.textContent = SUBTITLE;
}

async function startRun(): Promise<void> {
  const seq = ++startSeq;
  if (active !== null) {
    teardownRun();
  }
  if (states.state === 'run' || states.state === 'briefing') {
    states.transition('title');
  }
  if (states.state === 'boot') {
    states.transition('title');
  }
  if (!webgl2Ok) {
    webgl2Ok = checkWebGL2();
  }
  if (!webgl2Ok) {
    showMissingWebGL2();
    return;
  }
  if (states.state !== 'title') {
    return;
  }

  const seedKey = pendingSeed;
  title.hidden = false;
  subtitle.textContent = SUBTITLE;
  startButton.hidden = true;
  generating.hidden = false;
  pauseOverlay.hidden = true;
  canvas.style.display = 'none';

  let world: World;
  try {
    world = await loadWorld(seedKey);
  } catch {
    if (seq !== startSeq) return;
    generating.hidden = true;
    subtitle.textContent = 'Could not generate the island. Check the seed and reload.';
    startButton.hidden = false;
    return;
  }
  if (seq !== startSeq) return;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: isDebugEnabled(),
    });
  } catch {
    if (seq === startSeq) showMissingWebGL2();
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  canvas.style.display = 'block';
  const terrain = createTerrainScene(world, canvas, { skipFogPatch });
  const sim = createSim(world);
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
  const run: ActiveRun = {
    world,
    sim,
    renderer,
    terrain,
    input,
    rig,
    hud,
    prevView: initialView,
    curView: copySimView(sim.view()),
    lastEvents: [],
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
    const stepInput: SimInput = target === null ? ZERO_INPUT : { ...ZERO_INPUT, walkTarget: target };
    run.prevView = run.curView;
    run.lastEvents = run.sim.step(stepInput);
    lastEvents = run.lastEvents;
    run.curView = copySimView(run.sim.view());
  }
  const view = copySimView(run.sim.view());
  run.prevView = view;
  run.curView = copySimView(run.sim.view());
  run.terrain.chunks.update(view.pos.e, view.pos.n, view.visibilityM);
  run.terrain.fog.setVisibility(view.visibilityM);
  renderFrame(run, 0, 0);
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
  // P3-T04: unlock/start the Web Audio engine on this user gesture.
  void startRun();
});
resumeButton.addEventListener('click', resumeRun);
quitButton.addEventListener('click', quitToTitle);

const debugHost: DebugHost = {
  getSim: () => active?.sim ?? null,
  getWorld: () => active?.world ?? null,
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
