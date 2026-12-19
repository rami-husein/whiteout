// Canvas2D contour map renderer (TDD P2.4, P2-T07).
//
// This module renders a static map from MapData + a view + explicit overlays.
// It never receives a player position or a sim view (P2-A4): there is no player
// marker anywhere in the layer stack.
//
// Contour smoothing: stored contour polylines are unsmoothed (TDD P2.3).
// Chaikin 1-pass Path2D objects are cached per polyline on first draw so the
// redraw path is fast while the stored ContourSet stays untouched.

import { Surface, type Feature, type Polyline, type Vec2, type World } from '../../contracts/world';
import {
  GRID_SQUARE_M,
  STREAM_WIDTH_BASE_M,
  STREAM_WIDTH_MAX_M,
  WORLD_SIZE_M,
} from '../../core/constants';
import { heightAt } from '../../core/hf';
import { chaikin, linesInRect } from '../../core/map/contours';
import { placeLabels, type Box, type LabelBox, type LabelKind } from './labels';
import type { MapData } from './mapData';
import { measure } from './ruler';
import {
  CONTOUR_HSL,
  CONTOUR_INDEX_HSL,
  CONTOUR_INDEX_WIDTH_PX,
  CONTOUR_LABEL_MIN_LINE_M,
  CONTOUR_LABEL_SPACING_M,
  CONTOUR_WIDTH_PX,
  DEST_RUST_HSL,
  FIX_HSL,
  GRID_HSL,
  GRID_WIDTH_PX,
  HILLSHADE_STRENGTH,
  HUT_HSL,
  INK_HSL,
  LABEL_GAP_PX,
  LABEL_PAD_X,
  LABEL_PAD_Y,
  PAPER_HSL,
  RULER_HSL,
  SEA_HSL,
  STREAM_HSL,
  TARN_OUTLINE_HSL,
  TINT_BOG_HSL,
  TINT_ROCK_HSL,
  TINT_SCREE_HSL,
  TINT_SNOW_HSL,
  TINT_STRENGTH,
  UI_FONT_PX,
  cssHsl,
  fontFor,
  hslToRgb,
  labelColor,
  labelKindFont,
  labelKindSize,
} from './style';

export interface MapView {
  centerE: number;
  centerN: number;
  pxPerM: number;
  widthPx: number;
  heightPx: number;
  dpr: number;
}

export interface MapOverlay {
  fixes: readonly { mark: Vec2; index: number }[];
  ruler: { a: Vec2; b: Vec2 | null } | null;
  destinationHutId: string;
  showLegend: boolean;
}

export interface RenderStats {
  visibleContourLines: number;
  labelsPlaced: number;
  labelsDropped: number;
  byKind: Record<string, number>;
}

export interface MapRenderer {
  render(ctx: CanvasRenderingContext2D, view: MapView, overlay: MapOverlay): RenderStats;
  screenToWorld(view: MapView, x: number, y: number): Vec2;
  worldToScreen(view: MapView, p: Vec2): { x: number; y: number };
  placedLabels(): LabelBox[];
}

type BaseCanvas = OffscreenCanvas | HTMLCanvasElement;

const BASE_N = 1600; // 2 m per pixel over the 3200 m world
const BASE_M = 2;
const GRID_MARGIN_TOP = 4;
const GRID_MARGIN_LEFT = 4;
const PANEL_MARGIN = 12;
const NORTH_PANEL_TOP = 34;
const LABEL_PRIORITY_GRID = 1;
const LABEL_PRIORITY_SUMMIT = 10;
const LABEL_PRIORITY_TARN = 20;
const LABEL_PRIORITY_HUT = 30;
const LABEL_PRIORITY_RIDGE = 40;
const LABEL_PRIORITY_SADDLE = 50;
const LABEL_PRIORITY_STREAM = 60;
const LABEL_PRIORITY_CONTOUR = 70;
const LEGEND_ROW_H = 21;
const LEGEND_PAD = 10;
const LEGEND_ROWS = 8;
const LEGEND_W = 232;
const LEGEND_H = LEGEND_PAD * 2 + LEGEND_ROWS * LEGEND_ROW_H;
const SCALE_H = 64;
const NORTH_H = 88;
const SYMBOL_PIN = 6;
const HUT_PIN = 8;
const DEST_RING_PX = 14;
const DEST_PIN = 17;
const RULER_LABEL_OFFSET_PX = 24;
const STREAM_WIDTH_PX_MIN = 1;
const STREAM_WIDTH_PX_MAX = 3;
const GRID_COLUMNS = 'ABCDEFG';

type BoxRect = Box;

interface StreamEntry {
  path: Path2D;
  widthPx: number;
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
}

interface LineMeta {
  path: Path2D;
  lengthM: number;
}

interface MarginLayout {
  legend: BoxRect;
  scale: BoxRect;
  north: BoxRect;
  scaleNiceM: number;
  scaleLenPx: number;
}

function worldToScreenPoint(view: MapView, p: Vec2): { x: number; y: number } {
  const s = view.pxPerM > 0 ? view.pxPerM : 1;
  return {
    x: (p.e - view.centerE) * s + view.widthPx / 2,
    y: (view.centerN - p.n) * s + view.heightPx / 2,
  };
}

function screenToWorldPoint(view: MapView, x: number, y: number): Vec2 {
  const s = view.pxPerM > 0 ? view.pxPerM : 1;
  return {
    e: view.centerE + (x - view.widthPx / 2) / s,
    n: view.centerN - (y - view.heightPx / 2) / s,
  };
}

function refIsValid(ref: { e: number; n: number }): boolean {
  return Number.isFinite(ref.e) && Number.isFinite(ref.n);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function polylineLengthM(pts: Float32Array, closed: boolean): number {
  const count = pts.length / 2;
  if (count < 2) return 0;
  let len = 0;
  for (let i = 0; i < count - 1; i++) {
    const dx = pts[(i + 1) * 2] - pts[i * 2];
    const dy = pts[(i + 1) * 2 + 1] - pts[i * 2 + 1];
    len += Math.sqrt(dx * dx + dy * dy);
  }
  if (closed) {
    const dx = pts[0] - pts[(count - 1) * 2];
    const dy = pts[1] - pts[(count - 1) * 2 + 1];
    len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

function pointOnPolyline(pts: Float32Array, closed: boolean, targetM: number): Vec2 {
  const count = pts.length / 2;
  if (count < 2) {
    return { e: pts[0] ?? 0, n: pts[1] ?? 0 };
  }
  let remaining = targetM;
  const segCount = closed ? count : count - 1;
  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % count;
    const e0 = pts[i * 2];
    const n0 = pts[i * 2 + 1];
    const e1 = pts[j * 2];
    const n1 = pts[j * 2 + 1];
    const dx = e1 - e0;
    const dy = n1 - n0;
    const seg = Math.sqrt(dx * dx + dy * dy);
    if (seg <= 0) continue;
    if (remaining <= seg || i === segCount - 1) {
      const t = clamp(remaining / seg, 0, 1);
      return { e: e0 + dx * t, n: n0 + dy * t };
    }
    remaining -= seg;
  }
  const last = (count - 1) * 2;
  return { e: pts[last], n: pts[last + 1] };
}

// Anchor positions along an index contour at least 400 m apart (TDD P2.4).
function contourAnchors(line: Polyline, lengthM: number): Vec2[] {
  if (lengthM <= CONTOUR_LABEL_MIN_LINE_M) return [];
  const spacingM = CONTOUR_LABEL_SPACING_M;
  const samples: number[] = [];
  if (line.closed) {
    const count = Math.max(1, Math.floor(lengthM / spacingM));
    const step = lengthM / count;
    for (let k = 0; k < count; k++) {
      samples.push(step * (k + 0.5));
    }
  } else {
    const usable = lengthM - 100;
    if (usable <= 0) {
      samples.push(lengthM / 2);
    } else {
      const count = Math.max(1, Math.floor(usable / spacingM) + 1);
      if (count === 1) {
        samples.push(lengthM / 2);
      } else {
        const step = usable / (count - 1);
        for (let k = 0; k < count; k++) {
          samples.push(50 + step * k);
        }
      }
    }
  }
  const out: Vec2[] = [];
  for (const sample of samples) {
    out.push(pointOnPolyline(line.pts, line.closed, sample));
  }
  return out;
}

function streamWidthPx(widthM: number): number {
  const w = Number.isFinite(widthM) ? widthM : STREAM_WIDTH_BASE_M;
  const t = clamp(
    (w - STREAM_WIDTH_BASE_M) / (STREAM_WIDTH_MAX_M - STREAM_WIDTH_BASE_M),
    0,
    1,
  );
  return STREAM_WIDTH_PX_MIN + t * (STREAM_WIDTH_PX_MAX - STREAM_WIDTH_PX_MIN);
}

function createBaseCanvas(world: World, hillshade: Uint8Array): BaseCanvas {
  let canvas: BaseCanvas;
  if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(BASE_N, BASE_N);
  } else {
    const el = document.createElement('canvas');
    el.width = BASE_N;
    el.height = BASE_N;
    canvas = el;
  }
  const ctx = canvas.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (ctx === null) {
    throw new Error('createMapRenderer: 2D context unavailable for base map');
  }
  const image = ctx.createImageData(BASE_N, BASE_N);
  const pixels = image.data;

  const paper = hslToRgb(PAPER_HSL);
  const sea = hslToRgb(SEA_HSL);
  const tintForSurface = (code: number): [number, number, number] => {
    if (code === Surface.Rock) return hslToRgb(TINT_ROCK_HSL);
    if (code === Surface.Scree) return hslToRgb(TINT_SCREE_HSL);
    if (code === Surface.Snow) return hslToRgb(TINT_SNOW_HSL);
    if (code === Surface.Bog) return hslToRgb(TINT_BOG_HSL);
    return paper;
  };
  const landBySurface: [number, number, number][] = [];
  for (let code = 0; code <= 6; code++) {
    const tint = tintForSurface(code);
    landBySurface.push([
      lerp(paper[0], tint[0], TINT_STRENGTH),
      lerp(paper[1], tint[1], TINT_STRENGTH),
      lerp(paper[2], tint[2], TINT_STRENGTH),
    ]);
  }

  const hf = world.hf;
  const data = hf.data;
  const surface = world.surface;
  const hfN = hf.n;
  const heightOffset = hf.offsetM;
  const unitM = 1 / 16;
  const shadeAlpha = HILLSHADE_STRENGTH;

  let p = 0;
  for (let y = 0; y < BASE_N; y++) {
    const cellJ = 799 - (y >> 1);
    const cellRow = cellJ * hfN;
    const shadeRow = y * BASE_N;
    for (let x = 0; x < BASE_N; x++) {
      const shade = hillshade[shadeRow + x] ?? 180;
      const cell = cellRow + (x >> 1);
      const heightM = data[cell] * unitM - heightOffset;
      if (heightM <= 0) {
        pixels[p] = sea[0];
        pixels[p + 1] = sea[1];
        pixels[p + 2] = sea[2];
      } else {
        const base = landBySurface[surface[cell]] ?? paper;
        const factor = 1 - shadeAlpha + shadeAlpha * (shade / 255);
        pixels[p] = clamp(base[0] * factor, 0, 255);
        pixels[p + 1] = clamp(base[1] * factor, 0, 255);
        pixels[p + 2] = clamp(base[2] * factor, 0, 255);
      }
      pixels[p + 3] = 255;
      p += 4;
    }
  }
  ctx.putImageData(image, 0, 0);

  // Tarns sit on top of the terrain base, filled sea colour and outlined.
  const baseSizeM = BASE_N * BASE_M;
  ctx.setTransform(1 / BASE_M, 0, 0, -1 / BASE_M, 0, baseSizeM / BASE_M);
  ctx.fillStyle = cssHsl(SEA_HSL);
  ctx.strokeStyle = cssHsl(TARN_OUTLINE_HSL);
  ctx.lineWidth = 1.5 / (1 / BASE_M);
  for (const lake of world.lakes) {
    const pts = lake.outline.pts;
    if (pts.length < 6) continue;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let k = 2; k < pts.length; k += 2) {
      ctx.lineTo(pts[k], pts[k + 1]);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  return canvas;
}

function createStreamEntries(world: World): StreamEntry[] {
  const entries: StreamEntry[] = [];
  for (let i = 0; i < world.streams.length; i++) {
    const line = world.streams[i];
    if (line === undefined) continue;
    const pts = line.pts;
    if (pts.length < 4) continue;
    const path = new Path2D();
    path.moveTo(pts[0], pts[1]);
    let minE = pts[0];
    let maxE = pts[0];
    let minN = pts[1];
    let maxN = pts[1];
    for (let k = 2; k < pts.length; k += 2) {
      const e = pts[k];
      const n = pts[k + 1];
      path.lineTo(e, n);
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
      if (n < minN) minN = n;
      if (n > maxN) maxN = n;
    }
    if (line.closed) path.closePath();
    const widthM = world.streamWidthM[i] ?? STREAM_WIDTH_BASE_M;
    entries.push({
      path,
      widthPx: streamWidthPx(widthM),
      minE,
      maxE,
      minN,
      maxN,
    });
  }
  return entries;
}

function createGridPath(): Path2D {
  const path = new Path2D();
  for (let e = 0; e <= WORLD_SIZE_M; e += GRID_SQUARE_M) {
    path.moveTo(e, 0);
    path.lineTo(e, WORLD_SIZE_M);
  }
  for (let n = 0; n <= WORLD_SIZE_M; n += GRID_SQUARE_M) {
    path.moveTo(0, n);
    path.lineTo(WORLD_SIZE_M, n);
  }
  return path;
}

function measureLabelSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  kind: LabelKind,
): { width: number; height: number } {
  const fontPx = labelKindSize(kind);
  ctx.font = labelKindFont(kind);
  const width = Math.ceil(ctx.measureText(text).width) + LABEL_PAD_X * 2;
  const height = Math.ceil(fontPx * 1.3) + LABEL_PAD_Y * 2;
  return { width, height };
}

function makeLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  kind: LabelKind,
  priority: number,
  x: number,
  y: number,
  featureId?: string,
): LabelBox {
  const size = measureLabelSize(ctx, text, kind);
  const box: LabelBox = {
    x,
    y,
    width: size.width,
    height: size.height,
    text,
    kind,
    priority,
  };
  if (featureId !== undefined) {
    box.featureId = featureId;
  }
  return box;
}

function boxInView(box: Box, width: number, height: number): boolean {
  return box.x + box.width >= 0 && box.x <= width && box.y + box.height >= 0 && box.y <= height;
}

function niceFloorM(targetM: number): number {
  if (!(targetM > 0)) return 1;
  const exponent = Math.floor(Math.log10(targetM));
  const base = Math.pow(10, exponent);
  const fraction = targetM / base;
  let nice = 1;
  if (fraction >= 5) nice = 5;
  else if (fraction >= 2) nice = 2;
  return nice * base;
}

function formatDistanceM(m: number): string {
  if (m >= 1000 && m % 1000 === 0) {
    return `${m / 1000} km`;
  }
  return `${Math.round(m)} m`;
}

function computeMarginLayout(
  view: MapView,
  pxPerM: number,
  declinationDeg: number,
): MarginLayout {
  const width = view.widthPx;
  const height = view.heightPx;
  const targetPx = width / 5;
  const scaleNiceM = niceFloorM(targetPx / pxPerM);
  const scaleLenPx = scaleNiceM * pxPerM;
  const scaleWidth = Math.max(220, Math.ceil(scaleLenPx) + 90);
  const scale: BoxRect = {
    x: PANEL_MARGIN,
    y: height - PANEL_MARGIN - SCALE_H,
    width: scaleWidth,
    height: SCALE_H,
  };
  const legend: BoxRect = {
    x: width - PANEL_MARGIN - LEGEND_W,
    y: height - PANEL_MARGIN - LEGEND_H,
    width: LEGEND_W,
    height: LEGEND_H,
  };
  const northWidth = declinationDeg !== 0 ? 156 : 100;
  const north: BoxRect = {
    x: width - PANEL_MARGIN - northWidth,
    y: NORTH_PANEL_TOP,
    width: northWidth,
    height: NORTH_H,
  };
  return { legend, scale, north, scaleNiceM, scaleLenPx };
}

function drawPanel(ctx: CanvasRenderingContext2D, rect: Box): void {
  ctx.save();
  ctx.fillStyle = cssHsl(PAPER_HSL, 0.93);
  ctx.strokeStyle = cssHsl(INK_HSL, 0.32);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCairnSymbol(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = cssHsl(INK_HSL);
  ctx.fillStyle = cssHsl(PAPER_HSL);
  ctx.beginPath();
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x + 6, y + 5);
  ctx.lineTo(x - 6, y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y + 1, 1.6, 0, Math.PI * 2);
  ctx.fillStyle = cssHsl(INK_HSL);
  ctx.fill();
  ctx.restore();
}

function drawHutSymbol(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  const w = 5 * scale;
  const h = 4 * scale;
  const roof = 4 * scale;
  ctx.save();
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = cssHsl(HUT_HSL);
  ctx.fillStyle = cssHsl(PAPER_HSL);
  ctx.beginPath();
  ctx.moveTo(x - w, y + h);
  ctx.lineTo(x - w, y - h * 0.2);
  ctx.lineTo(x, y - h * 0.2 - roof);
  ctx.lineTo(x + w, y - h * 0.2);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSummitSymbol(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = cssHsl(PAPER_HSL);
  ctx.fillStyle = cssHsl(INK_HSL);
  ctx.beginPath();
  ctx.moveTo(x, y - 4.5);
  ctx.lineTo(x + 4, y + 3);
  ctx.lineTo(x - 4, y + 3);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function drawDestinationRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = cssHsl(PAPER_HSL, 0.8);
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = cssHsl(DEST_RUST_HSL);
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

function drawLabelBox(
  ctx: CanvasRenderingContext2D,
  box: LabelBox,
  isDestination: boolean,
): void {
  ctx.save();
  ctx.font = labelKindFont(box.kind);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = cssHsl(PAPER_HSL, 0.88);
  const x = box.x + LABEL_PAD_X;
  const y = box.y + box.height / 2;
  ctx.strokeText(box.text, x, y);
  ctx.fillStyle = labelColor(box.kind, isDestination);
  ctx.fillText(box.text, x, y);
  ctx.restore();
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  view: MapView,
  overlay: MapOverlay,
  declinationDeg: number,
): void {
  // Pencil fixes: graphite crosses with their number.
  for (const fix of overlay.fixes) {
    if (!refIsValid(fix.mark)) continue;
    const p = worldToScreenPoint(view, fix.mark);
    ctx.save();
    ctx.strokeStyle = cssHsl(FIX_HSL);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x - 5, p.y - 5);
    ctx.lineTo(p.x + 5, p.y + 5);
    ctx.moveTo(p.x + 5, p.y - 5);
    ctx.lineTo(p.x - 5, p.y + 5);
    ctx.stroke();
    const text = String(fix.index);
    ctx.font = fontFor(UI_FONT_PX, 600);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 3;
    ctx.strokeStyle = cssHsl(PAPER_HSL, 0.88);
    ctx.strokeText(text, p.x + 7, p.y - 6);
    ctx.fillStyle = cssHsl(FIX_HSL);
    ctx.fillText(text, p.x + 7, p.y - 6);
    ctx.restore();
  }

  if (overlay.ruler === null) return;
  const ruler = overlay.ruler;
  if (!refIsValid(ruler.a)) return;
  const a = worldToScreenPoint(view, ruler.a);
  ctx.save();
  ctx.strokeStyle = cssHsl(RULER_HSL);
  ctx.fillStyle = cssHsl(RULER_HSL);
  ctx.lineWidth = 1.8;
  if (ruler.b !== null && refIsValid(ruler.b)) {
    const b = worldToScreenPoint(view, ruler.b);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
    ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
    ctx.fill();
    const m = measure(ruler.a, ruler.b, declinationDeg);
    let text = `${m.distRoundedM} m  ${m.gridBearingText}°`;
    if (m.magneticBearingDeg !== null) {
      const mag = Math.round(m.magneticBearingDeg) % 360;
      text += `  mag ${String(mag).padStart(3, '0')}°`;
    }
    const size = measureLabelSize(ctx, text, 'ruler');
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    // Offset the readout perpendicular to the line so it clears the midpoint
    // (for example the start cairn symbol) instead of sitting on it.
    const offsetPx = Math.min(RULER_LABEL_OFFSET_PX, Math.max(0, len / 2));
    const nx = len > 0 ? dy / len : 0;
    const ny = len > 0 ? -dx / len : -1;
    let cx = mx + nx * offsetPx;
    let cy = my + ny * offsetPx;
    // Flip to the other side if the label would leave the view.
    const margin = 4;
    if (
      cx - size.width / 2 < margin ||
      cx + size.width / 2 > view.widthPx - margin ||
      cy - size.height / 2 < margin ||
      cy + size.height / 2 > view.heightPx - margin
    ) {
      cx = mx - nx * offsetPx;
      cy = my - ny * offsetPx;
    }
    const box: LabelBox = {
      x: cx - size.width / 2,
      y: cy - size.height / 2,
      width: size.width,
      height: size.height,
      text,
      kind: 'ruler',
      priority: 0,
    };
    // Paper background box behind the haloed text keeps the ruler legible over
    // any symbol or contour.
    ctx.save();
    ctx.fillStyle = cssHsl(PAPER_HSL, 0.92);
    ctx.strokeStyle = cssHsl(RULER_HSL, 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawLabelBox(ctx, box, false);
  } else {
    ctx.beginPath();
    ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  layout: MarginLayout,
): void {
  const rect = layout.scale;
  drawPanel(ctx, rect);
  const x0 = rect.x + 12;
  const y = rect.y + 23;
  const x1 = x0 + layout.scaleLenPx;
  ctx.save();
  ctx.strokeStyle = cssHsl(INK_HSL);
  ctx.fillStyle = cssHsl(INK_HSL);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.moveTo(x0, y - 6);
  ctx.lineTo(x0, y + 6);
  ctx.moveTo(x1, y - 6);
  ctx.lineTo(x1, y + 6);
  ctx.stroke();
  ctx.font = fontFor(UI_FONT_PX, 600);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(formatDistanceM(layout.scaleNiceM), x1 + 10, y);
  ctx.font = fontFor(UI_FONT_PX, 400);
  ctx.fillText('Contour interval 10 m', rect.x + 12, rect.y + 49);
  ctx.restore();
}

function drawNorthArrow(
  ctx: CanvasRenderingContext2D,
  layout: MarginLayout,
  declinationDeg: number,
): void {
  const rect = layout.north;
  drawPanel(ctx, rect);
  const hasMagnetic = declinationDeg !== 0;
  const drawArrow = (
    cx: number,
    baseY: number,
    topY: number,
    angleRad: number,
    shaftColor: string,
    tipColor: string,
  ): void => {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.rotate(angleRad);
    const length = baseY - topY;
    ctx.strokeStyle = shaftColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -length + 10);
    ctx.stroke();
    ctx.fillStyle = tipColor;
    ctx.beginPath();
    ctx.moveTo(0, -length);
    ctx.lineTo(6, -length + 14);
    ctx.lineTo(0, -length + 10);
    ctx.lineTo(-6, -length + 14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  if (hasMagnetic) {
    const cxGrid = rect.x + rect.width * 0.3;
    const cxMag = rect.x + rect.width * 0.7;
    drawArrow(
      cxGrid,
      rect.y + 54,
      rect.y + 12,
      0,
      cssHsl(INK_HSL),
      cssHsl(DEST_RUST_HSL),
    );
    drawArrow(
      cxMag,
      rect.y + 54,
      rect.y + 16,
      (declinationDeg * Math.PI) / 180,
      cssHsl(INK_HSL),
      cssHsl(INK_HSL),
    );
    ctx.save();
    ctx.font = fontFor(UI_FONT_PX, 500);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = cssHsl(INK_HSL);
    ctx.fillText('Grid N', cxGrid, rect.y + 72);
    ctx.fillText('Mag N', cxMag, rect.y + 72);
    ctx.restore();
  } else {
    const cx = rect.x + rect.width / 2;
    drawArrow(
      cx,
      rect.y + 54,
      rect.y + 12,
      0,
      cssHsl(INK_HSL),
      cssHsl(DEST_RUST_HSL),
    );
    ctx.save();
    ctx.font = fontFor(UI_FONT_PX, 500);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = cssHsl(INK_HSL);
    ctx.fillText('Grid N', cx, rect.y + 72);
    ctx.restore();
  }
}

function drawLegend(ctx: CanvasRenderingContext2D, layout: MarginLayout): void {
  const rect = layout.legend;
  drawPanel(ctx, rect);
  const rows = [
    'Start cairn',
    'Hut',
    'Destination hut',
    'Summit',
    'Tarn',
    'Stream',
    'Contour 10 m',
    'Index 50 m',
  ];
  ctx.save();
  ctx.font = fontFor(UI_FONT_PX, 400);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = cssHsl(INK_HSL);
  for (let i = 0; i < rows.length; i++) {
    const cy = rect.y + LEGEND_PAD + i * LEGEND_ROW_H + LEGEND_ROW_H / 2;
    const ix = rect.x + 20;
    switch (i) {
      case 0:
        drawCairnSymbol(ctx, ix, cy);
        break;
      case 1:
        drawHutSymbol(ctx, ix, cy, 0.85);
        break;
      case 2:
        drawHutSymbol(ctx, ix, cy, 0.7);
        drawDestinationRing(ctx, ix, cy, 9);
        break;
      case 3:
        drawSummitSymbol(ctx, ix, cy);
        break;
      case 4: {
        ctx.save();
        ctx.fillStyle = cssHsl(SEA_HSL);
        ctx.strokeStyle = cssHsl(TARN_OUTLINE_HSL);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(ix, cy, 7, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 5: {
        ctx.save();
        ctx.strokeStyle = cssHsl(STREAM_HSL);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ix - 7, cy + 4);
        ctx.quadraticCurveTo(ix - 2, cy - 5, ix + 1, cy);
        ctx.quadraticCurveTo(ix + 4, cy + 5, ix + 8, cy - 3);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 6:
        ctx.save();
        ctx.strokeStyle = cssHsl(CONTOUR_HSL);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(ix - 8, cy + 4);
        ctx.quadraticCurveTo(ix, cy - 6, ix + 8, cy + 2);
        ctx.stroke();
        ctx.restore();
        break;
      default:
        ctx.save();
        ctx.strokeStyle = cssHsl(CONTOUR_INDEX_HSL);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(ix - 8, cy + 4);
        ctx.quadraticCurveTo(ix, cy - 6, ix + 8, cy + 2);
        ctx.stroke();
        ctx.restore();
        break;
    }
    ctx.fillStyle = cssHsl(INK_HSL);
    ctx.fillText(rows[i], rect.x + 38, cy);
  }
  ctx.restore();
}

export function createMapRenderer(data: MapData): MapRenderer {
  const { world } = data;
  const baseCanvas = createBaseCanvas(world, data.hillshade);
  const streamEntries = createStreamEntries(world);
  const gridPath = createGridPath();
  const lineMeta = new Map<Polyline, LineMeta>();
  const lineAnchors = new Map<Polyline, Vec2[]>();
  const lineOrder = new Map<Polyline, number>();
  let order = 0;
  for (const level of data.contours.levels) {
    for (const line of level.lines) {
      lineOrder.set(line, order++);
    }
  }
  const huts = world.huts.length > 0 ? world.huts : [world.hut];
  const namedFeatures = world.features.filter((f) => f.name.length > 0);
  const summits = namedFeatures.filter((f) => f.kind === 'summit');
  const tarns = namedFeatures.filter((f) => f.kind === 'tarn');
  const ridges = namedFeatures.filter((f) => f.kind === 'ridge');
  const saddles = namedFeatures.filter((f) => f.kind === 'saddle');
  const streamFeatures = namedFeatures.filter((f) => f.kind === 'stream');
  let lastPlaced: LabelBox[] = [];

  function getLineMeta(line: Polyline): LineMeta {
    const cached = lineMeta.get(line);
    if (cached !== undefined) return cached;
    const smoothed = chaikin(line.pts, line.closed, 1);
    const path = new Path2D();
    if (smoothed.length >= 2) {
      path.moveTo(smoothed[0], smoothed[1]);
      for (let k = 2; k < smoothed.length; k += 2) {
        path.lineTo(smoothed[k], smoothed[k + 1]);
      }
      if (line.closed) path.closePath();
    }
    const meta: LineMeta = {
      path,
      lengthM: polylineLengthM(line.pts, line.closed),
    };
    lineMeta.set(line, meta);
    return meta;
  }

  function getLineAnchors(line: Polyline, lengthM: number): Vec2[] {
    const cached = lineAnchors.get(line);
    if (cached !== undefined) return cached;
    const anchors = contourAnchors(line, lengthM);
    lineAnchors.set(line, anchors);
    return anchors;
  }

  function screenToWorld(view: MapView, x: number, y: number): Vec2 {
    return screenToWorldPoint(view, x, y);
  }

  function worldToScreen(view: MapView, p: Vec2): { x: number; y: number } {
    return worldToScreenPoint(view, p);
  }

  function render(
    ctx: CanvasRenderingContext2D,
    view: MapView,
    overlay: MapOverlay,
  ): RenderStats {
    const width = view.widthPx;
    const height = view.heightPx;
    const dpr = view.dpr > 0 ? view.dpr : 1;
    const s = view.pxPerM > 0 ? view.pxPerM : 1;
    const declinationDeg = world.declinationDeg;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = cssHsl(PAPER_HSL);
    ctx.fillRect(0, 0, width, height);

    // Layer 2: precomposed hillshade + surface tints + sea + tarns.
    const eMinW = Math.max(0, view.centerE - width / 2 / s);
    const eMaxW = Math.min(WORLD_SIZE_M, view.centerE + width / 2 / s);
    const nMinW = Math.max(0, view.centerN - height / 2 / s);
    const nMaxW = Math.min(WORLD_SIZE_M, view.centerN + height / 2 / s);
    if (eMaxW > eMinW && nMaxW > nMinW) {
      const sx = eMinW / BASE_M;
      const sw = (eMaxW - eMinW) / BASE_M;
      const sy = (WORLD_SIZE_M - nMaxW) / BASE_M;
      const sh = (nMaxW - nMinW) / BASE_M;
      const dx = worldToScreenPoint(view, { e: eMinW, n: nMaxW }).x;
      const dy = worldToScreenPoint(view, { e: eMinW, n: nMaxW }).y;
      const dw = (eMaxW - eMinW) * s;
      const dh = (nMaxW - nMinW) * s;
      ctx.drawImage(baseCanvas as CanvasImageSource, sx, sy, sw, sh, dx, dy, dw, dh);
    }

    const eMin = view.centerE - width / 2 / s;
    const eMax = view.centerE + width / 2 / s;
    const nMin = view.centerN - height / 2 / s;
    const nMax = view.centerN + height / 2 / s;

    const setWorldTransform = (): void => {
      const a = dpr * s;
      const d = -dpr * s;
      const e = dpr * (width / 2 - view.centerE * s);
      const f = dpr * (height / 2 + view.centerN * s);
      ctx.setTransform(a, 0, 0, d, e, f);
    };

    // Layer 3: streams (cached Path2D in world coordinates).
    setWorldTransform();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = cssHsl(STREAM_HSL);
    for (const entry of streamEntries) {
      if (
        entry.maxE < eMin ||
        entry.minE > eMax ||
        entry.maxN < nMin ||
        entry.minN > nMax
      ) {
        continue;
      }
      ctx.lineWidth = entry.widthPx / s;
      ctx.stroke(entry.path);
    }

    // Layer 4: contours, minor pass then index + 0 m coastline pass.
    const entries = linesInRect(data.contours, eMin, nMin, eMax, nMax);
    setWorldTransform();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = cssHsl(CONTOUR_HSL);
    ctx.lineWidth = CONTOUR_WIDTH_PX / s;
    for (const entry of entries) {
      const isIndex = entry.level.index || entry.level.levelM === 0;
      if (isIndex) continue;
      ctx.stroke(getLineMeta(entry.line).path);
    }
    ctx.strokeStyle = cssHsl(CONTOUR_INDEX_HSL);
    ctx.lineWidth = CONTOUR_INDEX_WIDTH_PX / s;
    for (const entry of entries) {
      const isIndex = entry.level.index || entry.level.levelM === 0;
      if (!isIndex) continue;
      ctx.stroke(getLineMeta(entry.line).path);
    }

    // Layer 5: grid lines.
    setWorldTransform();
    ctx.strokeStyle = cssHsl(GRID_HSL);
    ctx.lineWidth = GRID_WIDTH_PX / s;
    ctx.stroke(gridPath);

    // Switch to screen (CSS pixel) space for symbols, labels and margins.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const layout = overlay.showLegend
      ? computeMarginLayout(view, s, declinationDeg)
      : null;
    const pinned: BoxRect[] = [];
    if (layout !== null) {
      const inflate = 2;
      for (const rect of [layout.legend, layout.scale, layout.north]) {
        pinned.push({
          x: rect.x - inflate,
          y: rect.y - inflate,
          width: rect.width + inflate * 2,
          height: rect.height + inflate * 2,
        });
      }
    }

    const candidates: LabelBox[] = [];

    // Layer 5 grid annotations: columns A..G on top, rows 1..7 on the left.
    const gridFont = fontFor(UI_FONT_PX, 600);
    ctx.font = gridFont;
    for (let c = 0; c < GRID_COLUMNS.length; c++) {
      const cellLo = c * GRID_SQUARE_M;
      const cellHi = Math.min((c + 1) * GRID_SQUARE_M, WORLD_SIZE_M);
      const lo = Math.max(cellLo, eMin);
      const hi = Math.min(cellHi, eMax);
      if (hi <= lo) continue;
      const sx = worldToScreenPoint(view, { e: (lo + hi) / 2, n: 0 }).x;
      const text = GRID_COLUMNS[c];
      const size = measureLabelSize(ctx, text, 'grid');
      const box = makeLabel(
        ctx,
        text,
        'grid',
        LABEL_PRIORITY_GRID,
        sx - size.width / 2,
        GRID_MARGIN_TOP,
      );
      if (boxInView(box, width, height)) candidates.push(box);
    }
    for (let r = 0; r < GRID_COLUMNS.length; r++) {
      const cellHi = WORLD_SIZE_M - r * GRID_SQUARE_M;
      const cellLo = Math.max(0, WORLD_SIZE_M - (r + 1) * GRID_SQUARE_M);
      const lo = Math.max(cellLo, nMin);
      const hi = Math.min(cellHi, nMax);
      if (hi <= lo) continue;
      const sy = worldToScreenPoint(view, { e: 0, n: (lo + hi) / 2 }).y;
      const text = String(r + 1);
      const size = measureLabelSize(ctx, text, 'grid');
      const box = makeLabel(
        ctx,
        text,
        'grid',
        LABEL_PRIORITY_GRID,
        GRID_MARGIN_LEFT,
        sy - size.height / 2,
      );
      if (boxInView(box, width, height)) candidates.push(box);
    }

    // Visible symbols and their collision pins.
    const symbolVisible = (x: number, y: number): boolean =>
      x > -24 && x < width + 24 && y > -24 && y < height + 24;

    const startScreen = worldToScreenPoint(view, world.start.pos);
    if (symbolVisible(startScreen.x, startScreen.y)) {
      pinned.push({
        x: startScreen.x - SYMBOL_PIN,
        y: startScreen.y - SYMBOL_PIN,
        width: SYMBOL_PIN * 2,
        height: SYMBOL_PIN * 2,
      });
    }
    for (const hut of huts) {
      const p = worldToScreenPoint(view, hut.pos);
      if (!symbolVisible(p.x, p.y)) continue;
      const isDest = hut.id === overlay.destinationHutId;
      const pin = isDest ? DEST_PIN : HUT_PIN;
      pinned.push({ x: p.x - pin, y: p.y - pin, width: pin * 2, height: pin * 2 });
    }
    for (const summit of summits) {
      const p = worldToScreenPoint(view, summit.pos);
      if (!symbolVisible(p.x, p.y)) continue;
      pinned.push({
        x: p.x - SYMBOL_PIN,
        y: p.y - SYMBOL_PIN,
        width: SYMBOL_PIN * 2,
        height: SYMBOL_PIN * 2,
      });
    }

    // Feature labels in priority order: summits, tarns, huts, ridges,
    // saddles, streams.
    for (const summit of summits) {
      const p = worldToScreenPoint(view, summit.pos);
      if (!symbolVisible(p.x, p.y)) continue;
      const hM = Math.round(heightAt(world.hf, summit.pos.e, summit.pos.n));
      const text = `${summit.name} ${hM} m`;
      const size = measureLabelSize(ctx, text, 'summit');
      const box = makeLabel(
        ctx,
        text,
        'summit',
        LABEL_PRIORITY_SUMMIT,
        p.x + 9,
        p.y - size.height / 2,
        summit.id,
      );
      if (boxInView(box, width, height)) candidates.push(box);
    }
    for (const tarn of tarns) {
      const p = worldToScreenPoint(view, tarn.pos);
      if (!symbolVisible(p.x, p.y)) continue;
      const size = measureLabelSize(ctx, tarn.name, 'tarn');
      const box = makeLabel(
        ctx,
        tarn.name,
        'tarn',
        LABEL_PRIORITY_TARN,
        p.x - size.width / 2,
        p.y - size.height / 2 - 2,
        tarn.id,
      );
      if (boxInView(box, width, height)) candidates.push(box);
    }
    for (const hut of huts) {
      const p = worldToScreenPoint(view, hut.pos);
      if (!symbolVisible(p.x, p.y)) continue;
      const isDest = hut.id === overlay.destinationHutId;
      const name = hut.name.length > 0 ? hut.name : 'Hut';
      const size = measureLabelSize(ctx, name, 'hut');
      const box = makeLabel(
        ctx,
        name,
        'hut',
        LABEL_PRIORITY_HUT,
        p.x + (isDest ? 20 : 12),
        p.y - size.height / 2,
        hut.id,
      );
      if (boxInView(box, width, height)) candidates.push(box);
    }
    const addCentered = (
      features: readonly Feature[],
      kind: LabelKind,
      priority: number,
    ): void => {
      for (const f of features) {
        const p = worldToScreenPoint(view, f.pos);
        if (!symbolVisible(p.x, p.y)) continue;
        const size = measureLabelSize(ctx, f.name, kind);
        const box = makeLabel(
          ctx,
          f.name,
          kind,
          priority,
          p.x - size.width / 2,
          p.y - size.height / 2,
          f.id,
        );
        if (boxInView(box, width, height)) candidates.push(box);
      }
    };
    addCentered(ridges, 'ridge', LABEL_PRIORITY_RIDGE);
    addCentered(saddles, 'saddle', LABEL_PRIORITY_SADDLE);
    addCentered(streamFeatures, 'stream', LABEL_PRIORITY_STREAM);

    // Index-contour elevation labels: lines longer than 300 m, anchors at least
    // 400 m apart; priority below feature names.
    const indexLines = entries
      .filter((entry) => entry.level.index)
      .slice()
      .sort((a, b) => (lineOrder.get(a.line) ?? 0) - (lineOrder.get(b.line) ?? 0));
    const selectedContourAnchors: Vec2[] = [];
    const spacing2 = CONTOUR_LABEL_SPACING_M * CONTOUR_LABEL_SPACING_M;
    for (const entry of indexLines) {
      const meta = getLineMeta(entry.line);
      if (meta.lengthM <= CONTOUR_LABEL_MIN_LINE_M) continue;
      const anchors = getLineAnchors(entry.line, meta.lengthM);
      for (const anchor of anchors) {
        const p = worldToScreenPoint(view, anchor);
        if (p.x < -10 || p.x > width + 10 || p.y < -10 || p.y > height + 10) {
          continue;
        }
        let tooClose = false;
        for (const other of selectedContourAnchors) {
          const de = anchor.e - other.e;
          const dn = anchor.n - other.n;
          if (de * de + dn * dn < spacing2) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        const text = `${entry.level.levelM} m`;
        const size = measureLabelSize(ctx, text, 'contour');
        const box = makeLabel(
          ctx,
          text,
          'contour',
          LABEL_PRIORITY_CONTOUR,
          p.x - size.width / 2,
          p.y - size.height / 2,
        );
        if (boxInView(box, width, height)) {
          selectedContourAnchors.push(anchor);
          candidates.push(box);
        }
      }
    }

    const placed = placeLabels(candidates, pinned, LABEL_GAP_PX);
    lastPlaced = placed;
    const byKind: Record<string, number> = {};
    for (const box of placed) {
      byKind[box.kind] = (byKind[box.kind] ?? 0) + 1;
    }

    // Layer 6: symbols.
    if (symbolVisible(startScreen.x, startScreen.y)) {
      drawCairnSymbol(ctx, startScreen.x, startScreen.y);
    }
    for (const hut of huts) {
      const p = worldToScreenPoint(view, hut.pos);
      if (symbolVisible(p.x, p.y)) {
        drawHutSymbol(ctx, p.x, p.y);
      }
    }
    for (const summit of summits) {
      const p = worldToScreenPoint(view, summit.pos);
      if (symbolVisible(p.x, p.y)) {
        drawSummitSymbol(ctx, p.x, p.y);
      }
    }

    // Layer 7: destination ring.
    for (const hut of huts) {
      if (hut.id !== overlay.destinationHutId) continue;
      const p = worldToScreenPoint(view, hut.pos);
      if (symbolVisible(p.x, p.y)) {
        drawDestinationRing(ctx, p.x, p.y, DEST_RING_PX);
      }
    }

    // Labels: all placed boxes are drawn after symbols with a paper halo.
    // Contour labels first, feature labels after, so names read on top.
    for (const box of placed) {
      if (box.kind === 'contour') {
        drawLabelBox(ctx, box, false);
      }
    }
    for (const box of placed) {
      if (box.kind === 'contour') continue;
      const isDest =
        box.kind === 'hut' &&
        box.featureId !== undefined &&
        box.featureId === overlay.destinationHutId;
      drawLabelBox(ctx, box, isDest);
    }

    // Layer 8: overlay (fixes, ruler).
    drawOverlay(ctx, view, overlay, declinationDeg);

    // Layer 9: margin/legend.
    if (layout !== null) {
      drawScaleBar(ctx, layout);
      drawNorthArrow(ctx, layout, declinationDeg);
      drawLegend(ctx, layout);
    }

    return {
      visibleContourLines: entries.length,
      labelsPlaced: placed.length,
      labelsDropped: candidates.length - placed.length,
      byKind,
    };
  }

  function placedLabels(): LabelBox[] {
    return lastPlaced.map((box) => ({ ...box }));
  }

  return { render, screenToWorld, worldToScreen, placedLabels };
}
