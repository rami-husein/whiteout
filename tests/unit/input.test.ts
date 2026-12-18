import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  BINDINGS,
  DEFAULT_INPUT_TUNING,
  InputController,
  type InputTuning,
} from '../../src/platform/input';

type Listener = (event: never) => void;

class FakeEmitter {
  listeners = new Map<string, Listener[]>();

  addEventListener(type: string, fn: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, fn: Listener): void {
    const list = this.listeners.get(type);
    if (list === undefined) return;
    this.listeners.set(
      type,
      list.filter((entry) => entry !== fn),
    );
  }

  emit(type: string, event: unknown): void {
    const list = this.listeners.get(type) ?? [];
    for (const fn of list) {
      (fn as unknown as (e: unknown) => void)(event);
    }
  }
}

class FakeTarget extends FakeEmitter {
  requestLockCalls = 0;
  requestPointerLock(): void {
    this.requestLockCalls++;
  }
}

class FakeDocument extends FakeEmitter {
  pointerLockElement: unknown = null;
  exitLockCalls = 0;
  exitPointerLock(): void {
    this.exitLockCalls++;
  }
}

function keyEvent(code: string, extra: Record<string, unknown> = {}): unknown {
  return {
    code,
    repeat: false,
    shiftKey: false,
    preventDefault: () => undefined,
    ...extra,
  };
}

describe('map sheet input (P2-T08, P2.5)', () => {
  let fakeWindow: FakeEmitter;
  let fakeDocument: FakeDocument;
  let target: FakeTarget;
  let originalWindow: unknown;
  let originalDocument: unknown;

  beforeEach(() => {
    fakeWindow = new FakeEmitter();
    fakeDocument = new FakeDocument();
    target = new FakeTarget();
    originalWindow = (globalThis as { window?: unknown }).window;
    originalDocument = (globalThis as { document?: unknown }).document;
    (globalThis as { window?: unknown }).window = fakeWindow;
    (globalThis as { document?: unknown }).document = fakeDocument;
  });

  afterEach(() => {
    (globalThis as { window?: unknown }).window = originalWindow;
    (globalThis as { document?: unknown }).document = originalDocument;
  });

  function makeInput(tuning: InputTuning = DEFAULT_INPUT_TUNING): InputController {
    const input = new InputController(target as unknown as HTMLElement, tuning);
    input.attach();
    return input;
  }

  it('binds the map keys from one table', () => {
    expect(BINDINGS.map).toEqual(['KeyM']);
    expect(BINDINGS.mapFull).toEqual(['KeyF']);
    expect(BINDINGS.mapLookLeft).toEqual(['ArrowLeft']);
    expect(BINDINGS.mapLookRight).toEqual(['ArrowRight']);
    expect(BINDINGS.placeFix).toEqual(['KeyP']);
    expect(BINDINGS.undoFix).toEqual(['Backspace']);
    expect(BINDINGS.ruler).toEqual(['KeyR']);
  });

  it('arrow keys turn yaw at 60 deg/s only while the map is open; movement is dropped', () => {
    const input = makeInput();
    input.setMapOpen(true);
    fakeWindow.emit('keydown', keyEvent('ArrowRight'));
    fakeWindow.emit('keydown', keyEvent('KeyW'));
    const sample = input.sample(0.5, { sensitivity: 1, invertY: false });
    expect(sample.mapOpen).toBe(true);
    expect(sample.moveFwd).toBe(0);
    expect(sample.moveStrafe).toBe(0);
    expect(sample.yawDeltaRad).toBeCloseTo((60 * Math.PI) / 180 * 0.5, 9);

    fakeWindow.emit('keyup', keyEvent('ArrowRight'));
    fakeWindow.emit('keydown', keyEvent('ArrowLeft'));
    const left = input.sample(0.5, { sensitivity: 1, invertY: false });
    expect(left.yawDeltaRad).toBeCloseTo((-60 * Math.PI) / 180 * 0.5, 9);

    input.setMapOpen(false);
    fakeWindow.emit('keyup', keyEvent('ArrowLeft'));
    fakeWindow.emit('keydown', keyEvent('ArrowRight'));
    const closed = input.sample(0.5, { sensitivity: 1, invertY: false });
    expect(closed.yawDeltaRad).toBe(0);
    expect(closed.mapOpen).toBe(false);
  });

  it('Q/E bezel keys keep working while the map is open', () => {
    const input = makeInput();
    input.setMapOpen(true);
    fakeWindow.emit('keydown', keyEvent('KeyQ'));
    const sample = input.sample(1 / 60, { sensitivity: 1, invertY: false });
    expect(sample.bezelDeltaDeg).toBe(-1);
    fakeWindow.emit('keyup', keyEvent('KeyQ'));
    fakeWindow.emit('keydown', keyEvent('KeyE'));
    const sample2 = input.sample(1 / 60, { sensitivity: 1, invertY: false });
    expect(sample2.bezelDeltaDeg).toBe(1);
  });

  it('routes map toggle, full, fixes, undo and ruler hold callbacks', () => {
    const input = makeInput();
    let toggles = 0;
    let fulls = 0;
    let fixes = 0;
    let undos = 0;
    const rulerStates: boolean[] = [];
    input.onMapToggle = () => {
      toggles++;
    };
    input.onMapFullToggle = () => {
      fulls++;
    };
    input.onPlaceFix = () => {
      fixes++;
    };
    input.onUndoFix = () => {
      undos++;
    };
    input.onRulerHold = (held) => {
      rulerStates.push(held);
    };

    fakeWindow.emit('keydown', keyEvent('KeyM'));
    expect(toggles).toBe(1);
    // Shell-only keys do nothing while the map is closed.
    fakeWindow.emit('keydown', keyEvent('KeyF'));
    fakeWindow.emit('keydown', keyEvent('KeyP'));
    fakeWindow.emit('keydown', keyEvent('Backspace'));
    expect(fulls).toBe(0);
    expect(fixes).toBe(0);
    expect(undos).toBe(0);

    input.setMapOpen(true);
    fakeWindow.emit('keydown', keyEvent('KeyF'));
    fakeWindow.emit('keydown', keyEvent('KeyP'));
    fakeWindow.emit('keydown', keyEvent('Backspace'));
    expect(fulls).toBe(1);
    expect(fixes).toBe(1);
    expect(undos).toBe(1);

    fakeWindow.emit('keydown', keyEvent('KeyR'));
    fakeWindow.emit('keydown', keyEvent('KeyR'));
    fakeWindow.emit('keyup', keyEvent('KeyR'));
    expect(rulerStates).toEqual([true, false]);
  });

  it('releasing pointer lock for the map does not pause; an ordinary unlock still does', () => {
    fakeDocument.pointerLockElement = target;
    const input = makeInput();
    let pauses = 0;
    input.onPause = () => {
      pauses++;
    };

    input.setMapOpen(true);
    fakeDocument.pointerLockElement = null;
    fakeDocument.emit('pointerlockchange', undefined);
    expect(pauses).toBe(0);

    input.setMapOpen(false);
    fakeDocument.pointerLockElement = target;
    fakeDocument.emit('pointerlockchange', undefined);
    fakeDocument.pointerLockElement = null;
    fakeDocument.emit('pointerlockchange', undefined);
    expect(pauses).toBe(1);
  });

  it('does not pick or request pointer lock from canvas clicks while the map is open', () => {
    const input = makeInput();
    let picks = 0;
    input.onPick = () => {
      picks++;
    };
    input.setMapOpen(true);
    const ev = { button: 0, target };
    fakeWindow.emit('mousedown', ev);
    fakeWindow.emit('mouseup', ev);
    expect(picks).toBe(0);
    expect(target.requestLockCalls).toBe(0);

    input.setMapOpen(false);
    fakeWindow.emit('mousedown', { button: 0, clientX: 10, clientY: 10, target });
    fakeWindow.emit('mouseup', { button: 0, clientX: 10, clientY: 10, target });
    expect(target.requestLockCalls).toBe(1);
  });
});
