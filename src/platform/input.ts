// Input layer: keyboard, pointer-lock mouse look, drag-look fallback, sighting,
// bezel steps/repeat, click-to-lock (TDD P1.5, P1.6, P1-T10, A11).
// Platform layer imports contracts only; the app injects the gameplay constants.

import type { SimInput } from '../contracts/sim';

export const BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA'],
  right: ['KeyD'],
  sight: ['KeyC'],
  bezelLeft: ['KeyQ'],
  bezelRight: ['KeyE'],
  map: ['KeyM'],
  mapFull: ['KeyF'],
  mapLookLeft: ['ArrowLeft'],
  mapLookRight: ['ArrowRight'],
  placeFix: ['KeyP'],
  undoFix: ['Backspace'],
  ruler: ['KeyR'],
  pause: ['Escape'],
} as const;

export interface InputTuning {
  mouseRadPerPx: number;
  sightSensitivityFactor: number;
  bezelStepDeg: number;
  bezelFastStepDeg: number;
  bezelRepeatHz: number;
  clickDragThresholdPx: number;
  mapLookDegPerS: number;
}

// Mirrors src/core/constants.ts for one-argument construction; the app passes the
// core constants explicitly so gameplay numbers have one source of truth.
export const DEFAULT_INPUT_TUNING: InputTuning = {
  mouseRadPerPx: 0.0022,
  sightSensitivityFactor: 0.5,
  bezelStepDeg: 1,
  bezelFastStepDeg: 5,
  bezelRepeatHz: 10,
  clickDragThresholdPx: 4,
  mapLookDegPerS: 60,
};

const DEG_TO_RAD = Math.PI / 180;

interface BezelHold {
  dir: number;
  stepDeg: number;
  holdS: number;
  emitted: number;
}

function isCodeIn(codes: readonly string[], code: string): boolean {
  for (let i = 0; i < codes.length; i++) {
    if (codes[i] === code) return true;
  }
  return false;
}

export class InputController {
  private readonly target: HTMLElement;
  private readonly tuning: InputTuning;
  private readonly keys = new Set<string>();
  private readonly bezelHeld = new Map<string, BezelHold>();
  private pendingBezelDeg = 0;
  private mouseDx = 0;
  private mouseDy = 0;
  private rightDown = false;
  private dragButtonDown = false;
  private dragDistancePx = 0;
  private lastClientX = 0;
  private lastClientY = 0;
  private hasLastClient = false;
  private wasLocked = false;
  private attached = false;
  private mapOpen = false;
  private rulerDown = false;
  onPause: (() => void) | null = null;
  onPick: ((ndcX: number, ndcY: number) => void) | null = null;
  onMapToggle: (() => void) | null = null;
  onMapFullToggle: (() => void) | null = null;
  onPlaceFix: (() => void) | null = null;
  onUndoFix: (() => void) | null = null;
  onRulerHold: ((held: boolean) => void) | null = null;

  constructor(target: HTMLElement, tuning: InputTuning = DEFAULT_INPUT_TUNING) {
    this.target = target;
    this.tuning = tuning;
  }

  get locked(): boolean {
    return typeof document !== 'undefined' && document.pointerLockElement === this.target;
  }

  get isMapOpen(): boolean {
    return this.mapOpen;
  }

  setMapOpen(open: boolean): void {
    this.mapOpen = open;
    if (open) {
      // While the map is open the pointer belongs to the sheet, not the view.
      this.dragButtonDown = false;
      this.dragDistancePx = 0;
      this.hasLastClient = false;
      this.mouseDx = 0;
      this.mouseDy = 0;
      this.rightDown = false;
    }
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    this.wasLocked = this.locked;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    this.target.addEventListener('contextmenu', this.onContextMenu);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    this.target.removeEventListener('contextmenu', this.onContextMenu);
    this.clearState();
    this.wasLocked = false;
    if (this.locked && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // ignore: browser denies exit when not locked
      }
    }
  }

  requestLock(): void {
    if (this.locked) return;
    try {
      const result = this.target.requestPointerLock() as unknown;
      if (result !== null && typeof result === 'object') {
        const maybePromise = result as { catch?: (cb: (err: unknown) => void) => unknown };
        if (typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {
            // Pointer lock can be denied (headless browsers, permissions); keep drag-look.
          });
        }
      }
    } catch {
      // ignore: requestPointerLock not available or denied
    }
  }

  sample(dtS: number, opts: { sensitivity: number; invertY: boolean }): SimInput {
    this.advanceBezel(dtS);
    const sight = this.isSighting();
    const factor = opts.sensitivity * (sight ? this.tuning.sightSensitivityFactor : 1);
    const dx = this.mouseDx;
    const dy = this.mouseDy;
    this.mouseDx = 0;
    this.mouseDy = 0;
    const invert = opts.invertY ? -1 : 1;
    let yawDeltaRad = dx * this.tuning.mouseRadPerPx * factor;
    const pitchDeltaRad = -dy * this.tuning.mouseRadPerPx * factor * invert;

    let moveFwd = 0;
    let moveStrafe = 0;
    if (this.mapOpen) {
      // Look while reading: arrow keys turn the view at a fixed rate.
      let look = 0;
      if (this.anyDown(BINDINGS.mapLookLeft)) look -= 1;
      if (this.anyDown(BINDINGS.mapLookRight)) look += 1;
      if (look !== 0) {
        yawDeltaRad += look * this.tuning.mapLookDegPerS * DEG_TO_RAD * dtS;
      }
    } else {
      if (this.anyDown(BINDINGS.forward)) moveFwd += 1;
      if (this.anyDown(BINDINGS.back)) moveFwd -= 1;
      if (this.anyDown(BINDINGS.right)) moveStrafe += 1;
      if (this.anyDown(BINDINGS.left)) moveStrafe -= 1;
    }

    const bezelDeltaDeg = this.pendingBezelDeg;
    this.pendingBezelDeg = 0;

    return {
      dtS,
      moveFwd,
      moveStrafe,
      yawDeltaRad,
      pitchDeltaRad,
      sight,
      bezelDeltaDeg,
      mapOpen: this.mapOpen,
      walkTarget: null,
      placeFix: null,
      undoFix: false,
    };
  }

  private isSighting(): boolean {
    if (this.rightDown) return true;
    for (const code of BINDINGS.sight) {
      if (this.keys.has(code)) return true;
    }
    return false;
  }

  private anyDown(codes: readonly string[]): boolean {
    for (let i = 0; i < codes.length; i++) {
      if (this.keys.has(codes[i])) return true;
    }
    return false;
  }

  private advanceBezel(dtS: number): void {
    if (this.bezelHeld.size === 0) return;
    if (!(dtS > 0)) return;
    for (const held of this.bezelHeld.values()) {
      held.holdS += dtS;
      const total = Math.floor(held.holdS * this.tuning.bezelRepeatHz + 1e-9);
      while (held.emitted < total) {
        held.emitted++;
        this.pendingBezelDeg += held.dir * held.stepDeg;
      }
    }
  }

  private clearState(): void {
    this.keys.clear();
    this.bezelHeld.clear();
    this.pendingBezelDeg = 0;
    this.mouseDx = 0;
    this.mouseDy = 0;
    this.rightDown = false;
    this.dragButtonDown = false;
    this.dragDistancePx = 0;
    this.hasLastClient = false;
    this.rulerDown = false;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat) return;
    if (isCodeIn(BINDINGS.pause, event.code)) {
      this.onPause?.();
      return;
    }
    if (isCodeIn(BINDINGS.map, event.code)) {
      this.onMapToggle?.();
      return;
    }
    if (this.mapOpen) {
      if (isCodeIn(BINDINGS.mapFull, event.code)) {
        this.onMapFullToggle?.();
        return;
      }
      if (isCodeIn(BINDINGS.placeFix, event.code)) {
        this.onPlaceFix?.();
        return;
      }
      if (isCodeIn(BINDINGS.undoFix, event.code)) {
        this.onUndoFix?.();
        event.preventDefault();
        return;
      }
      if (
        isCodeIn(BINDINGS.mapLookLeft, event.code) ||
        isCodeIn(BINDINGS.mapLookRight, event.code) ||
        isCodeIn(BINDINGS.forward, event.code) ||
        isCodeIn(BINDINGS.back, event.code)
      ) {
        event.preventDefault();
      }
    }
    if (isCodeIn(BINDINGS.ruler, event.code)) {
      if (!this.rulerDown) {
        this.rulerDown = true;
        this.onRulerHold?.(true);
      }
    }
    const bezelCode = isCodeIn(BINDINGS.bezelLeft, event.code)
      ? 'left'
      : isCodeIn(BINDINGS.bezelRight, event.code)
        ? 'right'
        : null;
    if (bezelCode !== null) {
      const dir = bezelCode === 'left' ? -1 : 1;
      const stepDeg = event.shiftKey ? this.tuning.bezelFastStepDeg : this.tuning.bezelStepDeg;
      this.pendingBezelDeg += dir * stepDeg;
      this.bezelHeld.set(event.code, { dir, stepDeg, holdS: 0, emitted: 0 });
    }
    this.keys.add(event.code);
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
    this.bezelHeld.delete(event.code);
    if (isCodeIn(BINDINGS.ruler, event.code) && this.rulerDown) {
      this.rulerDown = false;
      this.onRulerHold?.(false);
    }
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.bezelHeld.clear();
    this.rightDown = false;
    this.dragButtonDown = false;
    this.dragDistancePx = 0;
    this.hasLastClient = false;
    if (this.rulerDown) {
      this.rulerDown = false;
      this.onRulerHold?.(false);
    }
  };

  private onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private onPointerLockChange = (): void => {
    const now = this.locked;
    if (this.wasLocked && !now) {
      this.mouseDx = 0;
      this.mouseDy = 0;
      this.rightDown = false;
      this.dragButtonDown = false;
      this.dragDistancePx = 0;
      // Releasing the pointer to read the map is not a pause request.
      if (!this.mapOpen) {
        this.onPause?.();
      }
    }
    this.wasLocked = now;
  };

  private onPointerLockError = (): void => {
    // Denied pointer lock is not fatal; drag-look remains available.
  };

  private onMouseDown = (event: MouseEvent): void => {
    if (this.mapOpen) return;
    if (event.button === 2) {
      if (this.locked || event.target === this.target) {
        this.rightDown = true;
      }
      return;
    }
    if (event.button !== 0) return;
    if (event.target !== this.target) return;
    if (this.locked) {
      // Locked click picks at the crosshair (screen centre).
      this.onPick?.(0, 0);
      return;
    }
    this.dragButtonDown = true;
    this.dragDistancePx = 0;
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;
    this.hasLastClient = true;
  };

  private onMouseUp = (event: MouseEvent): void => {
    if (this.mapOpen) {
      this.rightDown = false;
      this.dragButtonDown = false;
      this.dragDistancePx = 0;
      this.hasLastClient = false;
      return;
    }
    if (event.button === 2) {
      this.rightDown = false;
      return;
    }
    if (event.button !== 0) return;
    const wasDragging = this.dragButtonDown;
    const dist = this.dragDistancePx;
    this.dragButtonDown = false;
    this.dragDistancePx = 0;
    this.hasLastClient = false;
    if (wasDragging && !this.locked && dist < this.tuning.clickDragThresholdPx) {
      this.requestLock();
    }
  };

  private onMouseMove = (event: MouseEvent): void => {
    if (this.mapOpen) return;
    const locked = this.locked;
    const dragLook = !locked && this.dragButtonDown;
    if (!locked && !dragLook) return;

    let dx = event.movementX;
    let dy = event.movementY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
      dx = 0;
      dy = 0;
    }
    if (dx === 0 && dy === 0 && this.hasLastClient) {
      dx = event.clientX - this.lastClientX;
      dy = event.clientY - this.lastClientY;
    }
    this.lastClientX = event.clientX;
    this.lastClientY = event.clientY;
    this.hasLastClient = true;
    if (dragLook) {
      this.dragDistancePx += Math.hypot(dx, dy);
    }
    this.mouseDx += dx;
    this.mouseDy += dy;
  };
}
