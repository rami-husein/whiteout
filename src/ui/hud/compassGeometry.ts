// Pure compass HUD geometry (TDD P1.6). No DOM: transforms, formatting and
// dial tick layout only, so it can be unit-tested in the Node environment.

import { wrapDeg, wrapDeg180 } from '../../core/math';

// UI layout numbers (not gameplay). Sizes are rendered CSS pixels.
export const NORMAL_SIZE_PX = 140;
export const SIGHTING_SIZE_PX = 360;
export const DIAL_MARGIN_PX = 24;
export const SIGHTING_TRANSITION_MS = 150;

// Dial tick layout in degrees.
export const TICK_STEP_DEG = 2;
export const MAJOR_TICK_STEP_DEG = 10;
export const LABEL_STEP_DEG = 30;
export const ALIGNED_TOLERANCE_DEG = 0.5;

export interface CompassInput {
  needleDeg: number;
  bezelDeg: number;
  sighting: boolean;
}

export type CompassPosition = 'bottom-left' | 'bottom-center';

export interface CompassTransform {
  // Card rotation in SVG degrees. Equals -wrapDeg(needleDeg), so heading 90
  // gives -90 (never -0 at heading 0).
  cardRotationDeg: number;
  // Bearing marker angle from the top: wrap180(bezelDeg - needleDeg).
  // 0 when heading == bezel (marker sits under the lubber line).
  bezelMarkerDeg: number;
  sizePx: number;
  position: CompassPosition;
  showNumber: boolean;
  headingText: string | null;
  aligned: boolean;
}

export function compassTransforms(c: CompassInput): CompassTransform {
  const needle = wrapDeg(c.needleDeg);
  const bezel = wrapDeg(c.bezelDeg);

  const cardRotationDeg = needle === 0 ? 0 : -needle;

  let bezelMarkerDeg = wrapDeg180(bezel - needle);
  if (bezelMarkerDeg === 0) {
    bezelMarkerDeg = 0;
  }

  // Round to nearest whole degree, wrapping 360 to 000 (359.6 -> "000").
  const wholeDeg = Math.round(needle) % 360;

  return {
    cardRotationDeg,
    bezelMarkerDeg,
    sizePx: c.sighting ? SIGHTING_SIZE_PX : NORMAL_SIZE_PX,
    position: c.sighting ? 'bottom-center' : 'bottom-left',
    showNumber: c.sighting,
    headingText: c.sighting ? String(wholeDeg).padStart(3, '0') : null,
    aligned: Math.abs(wrapDeg180(needle - bezel)) <= ALIGNED_TOLERANCE_DEG,
  };
}

export type TickKind = 'minor' | 'major' | 'cardinal';

export interface CompassTick {
  deg: number;
  kind: TickKind;
  label: string | null;
}

const CARDINAL_LABELS: Readonly<Record<number, string>> = {
  0: 'N',
  90: 'E',
  180: 'S',
  270: 'W',
};

export function tickList(): CompassTick[] {
  const ticks: CompassTick[] = [];
  for (let deg = 0; deg < 360; deg += TICK_STEP_DEG) {
    const isCardinal = CARDINAL_LABELS[deg] !== undefined;
    const kind: TickKind = isCardinal
      ? 'cardinal'
      : deg % MAJOR_TICK_STEP_DEG === 0
        ? 'major'
        : 'minor';

    let label: string | null = null;
    if (isCardinal) {
      label = CARDINAL_LABELS[deg] ?? null;
    } else if (deg % LABEL_STEP_DEG === 0) {
      label = String(deg / 10).padStart(2, '0');
    }

    ticks.push({ deg, kind, label });
  }
  return ticks;
}
