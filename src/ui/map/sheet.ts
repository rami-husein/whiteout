// Map sheet (TDD P2.5, P2-T08): the in-run bottom sheet around the Canvas2D
// map renderer. UI layer: imports core and ui/map only. The app passes fix
// marks only (never the truth and never the player's position); this module
// never sees a SimView.

import './sheet.css';

import type { Vec2 } from '../../contracts/world';
import {
  MAP_SHEET_ANIM_MS,
  MAP_SHEET_FRACTION,
  MAP_ZOOM_MAX_PX_PER_M,
  MAP_ZOOM_MIN_PX_PER_M,
  WORLD_SIZE_M,
} from '../../core/constants';
import { heightAt } from '../../core/hf';
import { clamp } from '../../core/math';
import type { MapData } from './mapData';
import { createMapRenderer, type MapOverlay, type MapView } from './renderer';
import { measure } from './ruler';

const BASE_ZOOM_PX_PER_M = 1;
const DRAG_CLICK_THRESHOLD_PX = 4;
const WHEEL_ZOOM_RATE = 0.0015;
const TOOLTIP_OFFSET_PX = 12;
const TOOLTIP_WIDTH_PX = 64;
const TOOLTIP_HEIGHT_PX = 24;
const MAX_DPR = 2;

export interface MapSheetFixMark {
  mark: Vec2;
  index: number;
}

export interface MapSheetOptions {
  data: MapData;
  destinationHutId: string;
  onPlaceFix?: (mark: Vec2) => void;
}

export interface MapSheetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapSheetInfo {
  open: boolean;
  full: boolean;
  view: MapView | null;
  rect: MapSheetRect | null;
  renderCount: number;
}

export interface MapSheet {
  open(): void;
  close(): void;
  setFull(full: boolean): void;
  isOpen(): boolean;
  isFull(): boolean;
  setFixes(fixes: readonly MapSheetFixMark[]): void;
  setRulerKeyHeld(held: boolean): void;
  setAssistElevation(on: boolean): void;
  cursorWorld(): Vec2 | null;
  rulerText(): string | null;
  ruler(): { a: Vec2; b: Vec2 | null } | null;
  view(): MapView | null;
  info(): MapSheetInfo;
  screenPoint(e: number, n: number): { x: number; y: number } | null;
  renderHash(): Promise<string>;
  destroy(): void;
}

function sameFixes(a: readonly MapSheetFixMark[], b: readonly MapSheetFixMark[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x === undefined || y === undefined) return false;
    if (x.index !== y.index) return false;
    if (x.mark.e !== y.mark.e || x.mark.n !== y.mark.n) return false;
  }
  return true;
}

function cloneVec(p: Vec2): Vec2 {
  return { e: p.e, n: p.n };
}

export function createMapSheet(opts: MapSheetOptions): MapSheet {
  const { data } = opts;
  const renderer = createMapRenderer(data);

  const root = document.createElement('div');
  root.id = 'map-sheet';
  root.className = 'map-sheet';
  root.setAttribute('aria-hidden', 'true');
  root.style.setProperty('--map-sheet-height', `${MAP_SHEET_FRACTION * 100}vh`);
  root.style.setProperty('--map-sheet-anim-ms', `${MAP_SHEET_ANIM_MS}ms`);
  document.documentElement.style.setProperty(
    '--map-sheet-height',
    `${MAP_SHEET_FRACTION * 100}vh`,
  );

  const canvas = document.createElement('canvas');
  canvas.id = 'map-sheet-canvas';
  canvas.className = 'map-sheet__canvas';
  const ctx = canvas.getContext('2d');

  const rulerBtn = document.createElement('button');
  rulerBtn.id = 'map-ruler';
  rulerBtn.type = 'button';
  rulerBtn.className = 'map-sheet__ruler-btn';
  rulerBtn.textContent = 'Ruler';
  rulerBtn.setAttribute('aria-pressed', 'false');

  const tooltip = document.createElement('div');
  tooltip.id = 'map-elevation';
  tooltip.className = 'map-sheet__elevation';
  tooltip.hidden = true;

  root.append(canvas, rulerBtn, tooltip);
  document.body.append(root);

  let isOpen = false;
  let isFull = false;
  let destroyed = false;
  let hasOpened = false;

  let centerE = data.world.start.pos.e;
  let centerN = data.world.start.pos.n;
  let pxPerM = BASE_ZOOM_PX_PER_M;

  let fixes: MapSheetFixMark[] = [];
  let rulerA: Vec2 | null = null;
  let rulerB: Vec2 | null = null;
  let rulerHeld = false;
  let rulerLatched = false;

  let assistElevation = false;
  let altHeld = false;
  let pointerInside = false;
  let lastClientX = 0;
  let lastClientY = 0;

  let dragging = false;
  let dragPointerId: number | null = null;
  let dragDist = 0;
  let lastDragX = 0;
  let lastDragY = 0;

  let renderScheduled = false;
  let renderCount = 0;

  function dpr(): number {
    return Math.min(window.devicePixelRatio || 1, MAX_DPR);
  }

  function clampCenter(): void {
    centerE = clamp(centerE, 0, WORLD_SIZE_M);
    centerN = clamp(centerN, 0, WORLD_SIZE_M);
  }

  function viewFromRect(rect: DOMRect | MapSheetRect): MapView {
    return {
      centerE,
      centerN,
      pxPerM,
      widthPx: Math.max(1, rect.width),
      heightPx: Math.max(1, rect.height),
      dpr: dpr(),
    };
  }

  function currentView(): MapView | null {
    if (destroyed || !isOpen) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return viewFromRect(rect);
  }

  function syncCanvasSize(rect: DOMRect): void {
    const ratio = dpr();
    const backingW = Math.max(1, Math.round(rect.width * ratio));
    const backingH = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== backingW) canvas.width = backingW;
    if (canvas.height !== backingH) canvas.height = backingH;
  }

  function overlay(): MapOverlay {
    return {
      fixes: fixes.map((f) => ({ mark: f.mark, index: f.index })),
      ruler: rulerA !== null ? { a: rulerA, b: rulerB } : null,
      destinationHutId: opts.destinationHutId,
      showLegend: true,
    };
  }

  function drawNow(): void {
    renderScheduled = false;
    if (destroyed || !isOpen || ctx === null) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    syncCanvasSize(rect);
    renderer.render(ctx, viewFromRect(rect), overlay());
    renderCount++;
  }

  function requestRender(): void {
    if (destroyed || !isOpen || renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(() => {
      if (!destroyed) drawNow();
      else renderScheduled = false;
    });
  }

  function worldAtClient(clientX: number, clientY: number): Vec2 | null {
    if (!isOpen) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || x > rect.width || y < 0 || y > rect.height) return null;
    return renderer.screenToWorld(viewFromRect(rect), x, y);
  }

  function rulerActive(): boolean {
    return rulerHeld || rulerLatched;
  }

  function updateRulerUi(): void {
    rulerBtn.setAttribute('aria-pressed', String(rulerLatched));
    canvas.style.cursor = rulerActive() ? 'crosshair' : 'grab';
  }

  function addRulerPoint(p: Vec2): void {
    if (rulerA === null || rulerB !== null) {
      rulerA = cloneVec(p);
      rulerB = null;
    } else {
      rulerB = cloneVec(p);
    }
    requestRender();
  }

  function cancelRuler(): void {
    const hadAny = rulerA !== null || rulerB !== null || rulerLatched;
    rulerA = null;
    rulerB = null;
    rulerLatched = false;
    updateRulerUi();
    if (hadAny) requestRender();
  }

  function computeElevation(): number | null {
    if (!assistElevation || !altHeld || !pointerInside || !isOpen) return null;
    const p = worldAtClient(lastClientX, lastClientY);
    if (p === null) return null;
    return heightAt(data.world.hf, p.e, p.n);
  }

  function updateTooltip(): void {
    const elev = computeElevation();
    if (elev === null) {
      tooltip.hidden = true;
      return;
    }
    const rect = root.getBoundingClientRect();
    const x = clamp(
      lastClientX - rect.left + TOOLTIP_OFFSET_PX,
      4,
      Math.max(4, rect.width - TOOLTIP_WIDTH_PX),
    );
    const y = clamp(
      lastClientY - rect.top - TOOLTIP_HEIGHT_PX,
      4,
      Math.max(4, rect.height - TOOLTIP_HEIGHT_PX),
    );
    tooltip.style.left = `${Math.round(x)}px`;
    tooltip.style.top = `${Math.round(y)}px`;
    tooltip.textContent = `${Math.round(elev)} m`;
    tooltip.hidden = false;
  }

  const onPointerDown = (event: PointerEvent): void => {
    if (!isOpen) return;
    lastClientX = event.clientX;
    lastClientY = event.clientY;
    pointerInside = true;
    updateTooltip();
    if (event.button === 2) {
      event.preventDefault();
      cancelRuler();
      return;
    }
    if (event.button !== 0) return;
    dragging = true;
    dragPointerId = event.pointerId;
    dragDist = 0;
    lastDragX = event.clientX;
    lastDragY = event.clientY;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture may be unavailable in headless browsers.
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!isOpen) return;
    lastClientX = event.clientX;
    lastClientY = event.clientY;
    pointerInside = true;
    updateTooltip();
    if (!dragging || event.pointerId !== dragPointerId) return;
    const dx = event.clientX - lastDragX;
    const dy = event.clientY - lastDragY;
    lastDragX = event.clientX;
    lastDragY = event.clientY;
    dragDist += Math.hypot(dx, dy);
    if (dx !== 0 || dy !== 0) {
      centerE = clamp(centerE - dx / pxPerM, 0, WORLD_SIZE_M);
      centerN = clamp(centerN + dy / pxPerM, 0, WORLD_SIZE_M);
      requestRender();
    }
  };

  const endDrag = (event: PointerEvent, cancelled: boolean): void => {
    if (event.pointerId === dragPointerId) {
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {
        // ignore: capture already lost
      }
    }
    const wasDragging = dragging && event.pointerId === dragPointerId;
    dragging = false;
    dragPointerId = null;
    if (cancelled || !wasDragging) {
      dragDist = 0;
      return;
    }
    if (event.button === 0 && dragDist < DRAG_CLICK_THRESHOLD_PX && rulerActive()) {
      const p = worldAtClient(event.clientX, event.clientY);
      if (p !== null) addRulerPoint(p);
    }
    dragDist = 0;
  };

  const onPointerUp = (event: PointerEvent): void => {
    endDrag(event, false);
  };

  const onPointerCancel = (event: PointerEvent): void => {
    endDrag(event, true);
  };

  const onPointerLeave = (): void => {
    pointerInside = false;
    updateTooltip();
  };

  const onWheel = (event: WheelEvent): void => {
    if (!isOpen) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const view = viewFromRect(rect);
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const before = renderer.screenToWorld(view, x, y);
    const unit =
      event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
    const factor = Math.exp(-event.deltaY * unit * WHEEL_ZOOM_RATE);
    const nextZoom = clamp(pxPerM * factor, MAP_ZOOM_MIN_PX_PER_M, MAP_ZOOM_MAX_PX_PER_M);
    if (nextZoom === pxPerM) return;
    centerE = clamp(before.e - (x - rect.width / 2) / nextZoom, 0, WORLD_SIZE_M);
    centerN = clamp(before.n + (y - rect.height / 2) / nextZoom, 0, WORLD_SIZE_M);
    pxPerM = nextZoom;
    requestRender();
  };

  const onDblClick = (event: MouseEvent): void => {
    if (!isOpen) return;
    const p = worldAtClient(event.clientX, event.clientY);
    if (p !== null) opts.onPlaceFix?.(p);
  };

  const onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (isOpen) cancelRuler();
  };

  const onRulerClick = (event: MouseEvent): void => {
    event.stopPropagation();
    rulerLatched = !rulerLatched;
    updateRulerUi();
  };

  const onWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Alt' || event.code === 'AltLeft' || event.code === 'AltRight') {
      altHeld = true;
      updateTooltip();
    }
  };

  const onWindowKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Alt' || event.code === 'AltLeft' || event.code === 'AltRight') {
      altHeld = false;
      updateTooltip();
    }
  };

  const onWindowBlur = (): void => {
    altHeld = false;
    pointerInside = false;
    dragging = false;
    dragPointerId = null;
    dragDist = 0;
    tooltip.hidden = true;
  };

  const onResize = (): void => {
    if (!isOpen) return;
    requestRender();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDblClick);
  canvas.addEventListener('contextmenu', onContextMenu);
  rulerBtn.addEventListener('click', onRulerClick);
  window.addEventListener('keydown', onWindowKeyDown);
  window.addEventListener('keyup', onWindowKeyUp);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onResize);
  updateRulerUi();

  function open(): void {
    if (destroyed || isOpen) return;
    isOpen = true;
    isFull = false;
    if (!hasOpened) {
      centerE = data.world.start.pos.e;
      centerN = data.world.start.pos.n;
      pxPerM = BASE_ZOOM_PX_PER_M;
      hasOpened = true;
    }
    clampCenter();
    root.classList.toggle('map-sheet--full', isFull);
    root.classList.add('map-sheet--open');
    root.setAttribute('aria-hidden', 'false');
    updateRulerUi();
    drawNow();
  }

  function close(): void {
    if (!isOpen) return;
    isOpen = false;
    isFull = false;
    root.classList.remove('map-sheet--open', 'map-sheet--full');
    root.setAttribute('aria-hidden', 'true');
    rulerA = null;
    rulerB = null;
    rulerLatched = false;
    dragging = false;
    dragPointerId = null;
    dragDist = 0;
    pointerInside = false;
    tooltip.hidden = true;
    updateRulerUi();
  }

  function setFull(full: boolean): void {
    if (destroyed) return;
    isFull = full;
    root.classList.toggle('map-sheet--full', isOpen && isFull);
    if (isOpen) drawNow();
  }

  function setFixes(next: readonly MapSheetFixMark[]): void {
    if (sameFixes(fixes, next)) return;
    fixes = next.map((f) => ({
      mark: cloneVec(f.mark),
      index: f.index,
    }));
    if (isOpen) requestRender();
  }

  function setRulerKeyHeld(held: boolean): void {
    rulerHeld = held;
    updateRulerUi();
  }

  function setAssistElevation(on: boolean): void {
    assistElevation = on;
    updateTooltip();
  }

  function cursorWorld(): Vec2 | null {
    if (!isOpen || !pointerInside) return null;
    return worldAtClient(lastClientX, lastClientY);
  }

  function rulerText(): string | null {
    if (rulerA === null || rulerB === null) return null;
    const m = measure(rulerA, rulerB, data.world.declinationDeg);
    let text = `${m.distRoundedM} m  ${m.gridBearingText}°`;
    if (m.magneticBearingDeg !== null) {
      const mag = Math.round(m.magneticBearingDeg) % 360;
      text += `  mag ${String(mag).padStart(3, '0')}°`;
    }
    return text;
  }

  function info(): MapSheetInfo {
    const irect = root.getBoundingClientRect();
    return {
      open: isOpen,
      full: isFull,
      view: currentView(),
      rect:
        irect.width > 0 && irect.height > 0
          ? { x: irect.x, y: irect.y, width: irect.width, height: irect.height }
          : null,
      renderCount,
    };
  }

  function screenPoint(e: number, n: number): { x: number; y: number } | null {
    if (!isOpen) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const p = renderer.worldToScreen(viewFromRect(rect), { e, n });
    return { x: rect.left + p.x, y: rect.top + p.y };
  }

  async function renderHash(): Promise<string> {
    if (ctx === null || canvas.width <= 0 || canvas.height <= 0) {
      throw new Error('map sheet renderHash: canvas is not ready');
    }
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const digest = await crypto.subtle.digest('SHA-256', image.data);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    isOpen = false;
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerCancel);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('wheel', onWheel);
    canvas.removeEventListener('dblclick', onDblClick);
    canvas.removeEventListener('contextmenu', onContextMenu);
    rulerBtn.removeEventListener('click', onRulerClick);
    window.removeEventListener('keydown', onWindowKeyDown);
    window.removeEventListener('keyup', onWindowKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', onResize);
    root.remove();
  }

  return {
    open,
    close,
    setFull,
    isOpen: () => isOpen,
    isFull: () => isFull,
    setFixes,
    setRulerKeyHeld,
    setAssistElevation,
    cursorWorld,
    rulerText,
    ruler: () => (rulerA === null ? null : { a: cloneVec(rulerA), b: rulerB ? cloneVec(rulerB) : null }),
    view: currentView,
    info,
    screenPoint,
    renderHash,
    destroy,
  };
}
