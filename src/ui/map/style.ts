// Map style tokens and helpers (TDD 1.10, P2.4, P2-T07).
// Colours are HSL arrays: [hueDeg, saturation 0..1, lightness 0..1].
// The only saturated UI accent is DEST_RUST (10, 0.60, 0.45), allowed for the
// destination ring/label and the north needle tip by TDD 1.10.

export type Hsl = readonly [number, number, number];

// Layer 1 paper.
export const PAPER_HSL: Hsl = [45, 0.14, 0.85];

// Layer 2 sea/tarns and surface tints (each at MAP_TINT_STRENGTH = 12%).
export const SEA_HSL: Hsl = [205, 0.25, 0.78];
export const TARN_OUTLINE_HSL: Hsl = [205, 0.30, 0.50];
export const TINT_ROCK_HSL: Hsl = [210, 0.06, 0.45];
export const TINT_SCREE_HSL: Hsl = [210, 0.05, 0.47];
export const TINT_SNOW_HSL: Hsl = [0, 0, 1];
export const TINT_BOG_HSL: Hsl = [195, 0.14, 0.45];
export const HILLSHADE_STRENGTH = 0.35;
export const TINT_STRENGTH = 0.12;

// Layer 3 streams.
export const STREAM_HSL: Hsl = [205, 0.35, 0.50];

// Layer 4 contours.
export const CONTOUR_HSL: Hsl = [28, 0.35, 0.40];
export const CONTOUR_INDEX_HSL: Hsl = [28, 0.35, 0.30];
export const CONTOUR_WIDTH_PX = 0.7;
export const CONTOUR_INDEX_WIDTH_PX = 1.5;

// Layer 5 grid.
export const GRID_HSL: Hsl = [210, 0.08, 0.45];
export const GRID_WIDTH_PX = 0.5;

// Layer 6/7 symbols and ink.
export const INK_HSL: Hsl = [28, 0.35, 0.22];
export const DEST_RUST_HSL: Hsl = [10, 0.60, 0.45];
export const HUT_HSL: Hsl = [28, 0.35, 0.22];
export const STREAM_LABEL_HSL: Hsl = [205, 0.35, 0.35];

// Layer 8 overlay: pencil fixes and ruler.
export const GRAPHITE_HSL: Hsl = [210, 0.06, 0.30];
export const RULER_HSL: Hsl = [210, 0.10, 0.28];
export const FIX_HSL: Hsl = [210, 0.05, 0.32];

// Labels and annotation.
// Feature names and UI text are 14 px (TDD 1.10). Contour elevation labels are
// map annotation and use 12 px (documented in the task brief).
export const FEATURE_FONT_PX = 14;
export const CONTOUR_FONT_PX = 12;
export const UI_FONT_PX = 14;
export const FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export const LABEL_PAD_X = 4;
export const LABEL_PAD_Y = 3;
export const LABEL_GAP_PX = 2;

// TDD P2.4 label rules.
export const CONTOUR_LABEL_MIN_LINE_M = 300;
export const CONTOUR_LABEL_SPACING_M = 400;

export function cssHsl(hsl: Hsl, alpha = 1): string {
  const h = hsl[0];
  const s = hsl[1] * 100;
  const l = hsl[2] * 100;
  if (alpha >= 1) {
    return `hsl(${h}, ${s}%, ${l}%)`;
  }
  return `hsla(${h}, ${s}%, ${l}%, ${alpha})`;
}

export function hslToRgb(hsl: Hsl): [number, number, number] {
  const h = (hsl[0] % 360 + 360) % 360;
  const s = Math.max(0, Math.min(1, hsl[1]));
  const l = Math.max(0, Math.min(1, hsl[2]));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) {
    r1 = c;
    g1 = x;
  } else if (hp < 2) {
    r1 = x;
    g1 = c;
  } else if (hp < 3) {
    g1 = c;
    b1 = x;
  } else if (hp < 4) {
    g1 = x;
    b1 = c;
  } else if (hp < 5) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  const m = l - c / 2;
  return [(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255];
}

export function fontFor(sizePx: number, weight = 400, italic = false): string {
  return `${italic ? 'italic ' : ''}${weight} ${sizePx}px ${FONT_STACK}`;
}

export function labelKindFont(kind: string): string {
  switch (kind) {
    case 'summit':
      return fontFor(FEATURE_FONT_PX, 700);
    case 'tarn':
      return fontFor(FEATURE_FONT_PX, 500);
    case 'hut':
      return fontFor(FEATURE_FONT_PX, 600);
    case 'ridge':
      return fontFor(FEATURE_FONT_PX, 400, true);
    case 'saddle':
      return fontFor(FEATURE_FONT_PX, 400);
    case 'stream':
      return fontFor(FEATURE_FONT_PX, 400, true);
    case 'contour':
      return fontFor(CONTOUR_FONT_PX, 400, true);
    case 'grid':
      return fontFor(UI_FONT_PX, 600);
    default:
      return fontFor(FEATURE_FONT_PX, 400);
  }
}

export function labelKindSize(kind: string): number {
  return kind === 'contour' ? CONTOUR_FONT_PX : FEATURE_FONT_PX;
}

export function labelColor(kind: string, isDestination = false): string {
  if (isDestination) {
    return cssHsl(DEST_RUST_HSL);
  }
  switch (kind) {
    case 'stream':
      return cssHsl(STREAM_LABEL_HSL);
    case 'contour':
      return cssHsl([28, 0.35, 0.30]);
    case 'grid':
      return cssHsl([210, 0.10, 0.28]);
    case 'ruler':
      return cssHsl(RULER_HSL);
    case 'fix':
      return cssHsl(FIX_HSL);
    default:
      return cssHsl(INK_HSL);
  }
}
