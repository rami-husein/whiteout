// Floating-card baseplate compass HUD (TDD P1.6). Vanilla DOM + SVG, no framework.
// Layering: ui may import core and contracts only.

import './compass.css';
import {
  compassTransforms,
  tickList,
  type CompassInput,
} from './compassGeometry';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Dial geometry in viewBox units (viewBox -100 -100 200 200).
const R_BASEPLATE = 99;
const R_BEZEL_RING = 92.5;
const R_CARD = 86;
const R_TICK_MINOR = 82;
const R_TICK_MAJOR = 78.5;
const R_TICK_CARDINAL = 76;
const R_NUMBER_LABEL = 65;
const R_CARDINAL_LABEL = 60;

const BEZEL_MARKER_POINTS = '0,-99 -6.5,-87 6.5,-87';
const NORTH_TIP_POINTS = '0,-85 -5.5,-73 5.5,-73';

// Lubber line is fixed at the top of the dial, pointing at 0 degrees.
const LUBBER_TOP = -99;
const LUBBER_BOTTOM = -85;

export interface CompassHudOptions {
  highContrast?: boolean;
}

export interface CompassHud {
  update(c: CompassInput): void;
  setHighContrast(on: boolean): void;
  destroy(): void;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string>> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return el;
}

function formatDeg(deg: number): string {
  const rounded = Math.round(deg * 100) / 100;
  // Avoid "-0" in the attribute string.
  return String(rounded === 0 ? 0 : rounded);
}

export function createCompassHud(
  parent: HTMLElement,
  opts: CompassHudOptions = {},
): CompassHud {
  const root = document.createElement('div');
  root.id = 'compass';
  root.className = 'compass';
  root.setAttribute('aria-hidden', 'true');

  const svg = svgEl('svg', {
    viewBox: '-100 -100 200 200',
    preserveAspectRatio: 'xMidYMid meet',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.classList.add('compass__svg');

  // Baseplate.
  const baseplate = svgEl('circle', { r: String(R_BASEPLATE) });
  baseplate.classList.add('compass__baseplate');
  svg.append(baseplate);

  // Outer bezel ring with one bearing marker (rotated with the bezel).
  const bezelGroup = svgEl('g');
  bezelGroup.classList.add('compass__bezel');
  const bezelRing = svgEl('circle', { r: String(R_BEZEL_RING) });
  bezelRing.classList.add('compass__bezel-ring');
  const bezelMarker = svgEl('polygon', { points: BEZEL_MARKER_POINTS });
  bezelMarker.classList.add('compass__bezel-marker');
  bezelGroup.append(bezelRing, bezelMarker);
  svg.append(bezelGroup);

  // Card face: ticks and labels, rotated by -needleDeg.
  const card = svgEl('g');
  card.classList.add('compass__card');
  const cardFace = svgEl('circle', { r: String(R_CARD) });
  cardFace.classList.add('compass__card-face');
  card.append(cardFace);

  for (const tick of tickList()) {
    const rInner =
      tick.kind === 'cardinal'
        ? R_TICK_CARDINAL
        : tick.kind === 'major'
          ? R_TICK_MAJOR
          : R_TICK_MINOR;
    const line = svgEl('line', {
      x1: '0',
      y1: String(-R_CARD),
      x2: '0',
      y2: String(-rInner),
      transform: `rotate(${tick.deg})`,
    });
    line.classList.add('compass__tick', `compass__tick--${tick.kind}`);
    card.append(line);

    if (tick.label === null) {
      continue;
    }
    const isCardinal = tick.kind === 'cardinal';
    const label = svgEl('text', {
      x: '0',
      y: String(isCardinal ? -R_CARDINAL_LABEL : -R_NUMBER_LABEL),
      dy: '0.35em',
      'text-anchor': 'middle',
      transform: `rotate(${tick.deg})`,
    });
    label.classList.add(isCardinal ? 'compass__cardinal' : 'compass__number');
    label.textContent = tick.label;
    card.append(label);
  }

  // Rust north tip at the card's north point.
  const northTip = svgEl('polygon', { points: NORTH_TIP_POINTS });
  northTip.classList.add('compass__north-tip');
  card.append(northTip);
  svg.append(card);

  // Fixed lubber line at the top of the dial.
  const lubber = svgEl('line', {
    x1: '0',
    y1: String(LUBBER_TOP),
    x2: '0',
    y2: String(LUBBER_BOTTOM),
  });
  lubber.classList.add('compass__lubber');
  svg.append(lubber);

  // Sighting readout (integer heading, visible only while sighting).
  const readout = svgEl('text', {
    x: '0',
    y: '0',
    dy: '0.35em',
    'text-anchor': 'middle',
  });
  readout.classList.add('compass__readout');
  svg.append(readout);

  root.append(svg);
  parent.append(root);

  let highContrast = false;
  let lastCardRotation: string | null = null;
  let lastBezelMarker: string | null = null;
  let lastSighting: boolean | null = null;
  let lastAligned: boolean | null = null;
  let lastHeading: string | null = null;

  function setHighContrast(on: boolean): void {
    if (on === highContrast) {
      return;
    }
    highContrast = on;
    root.classList.toggle('compass--high-contrast', on);
  }

  setHighContrast(opts.highContrast ?? false);

  function update(c: CompassInput): void {
    const t = compassTransforms(c);

    const cardRotation = formatDeg(t.cardRotationDeg);
    if (cardRotation !== lastCardRotation) {
      card.setAttribute('transform', `rotate(${cardRotation})`);
      lastCardRotation = cardRotation;
    }

    const bezelMarkerDeg = formatDeg(t.bezelMarkerDeg);
    if (bezelMarkerDeg !== lastBezelMarker) {
      bezelGroup.setAttribute('transform', `rotate(${bezelMarkerDeg})`);
      lastBezelMarker = bezelMarkerDeg;
    }

    if (c.sighting !== lastSighting) {
      root.classList.toggle('compass--sighting', c.sighting);
      lastSighting = c.sighting;
    }

    if (t.aligned !== lastAligned) {
      root.classList.toggle('compass--aligned', t.aligned);
      lastAligned = t.aligned;
    }

    if (t.headingText !== null && t.headingText !== lastHeading) {
      readout.textContent = t.headingText;
      lastHeading = t.headingText;
    }
  }

  function destroy(): void {
    root.remove();
  }

  return { update, setHighContrast, destroy };
}
