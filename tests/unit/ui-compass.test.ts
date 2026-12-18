import { describe, expect, it } from 'vitest';

import {
  NORMAL_SIZE_PX,
  SIGHTING_SIZE_PX,
  compassTransforms,
  tickList,
} from '../../src/ui/hud/compassGeometry';

describe('compassTransforms', () => {
  it('does not rotate the card at heading 0', () => {
    const t = compassTransforms({ needleDeg: 0, bezelDeg: 0, sighting: false });
    expect(t.cardRotationDeg).toBe(0);
    expect(Object.is(t.cardRotationDeg, -0)).toBe(false);
  });

  it('rotates the card by minus the heading (heading 90 -> -90)', () => {
    const t = compassTransforms({ needleDeg: 90, bezelDeg: 0, sighting: false });
    expect(t.cardRotationDeg).toBe(-90);
  });

  it('keeps the card rotation in (-360, 0] for wrapped headings', () => {
    const t = compassTransforms({ needleDeg: 270, bezelDeg: 0, sighting: false });
    expect(t.cardRotationDeg).toBe(-270);
  });

  it('puts the bezel marker at top when heading equals bezel', () => {
    const t = compassTransforms({ needleDeg: 90, bezelDeg: 90, sighting: false });
    expect(t.bezelMarkerDeg).toBe(0);
    expect(t.aligned).toBe(true);
  });

  it('offsets the bezel marker by bezel minus heading', () => {
    const t = compassTransforms({ needleDeg: 90, bezelDeg: 100, sighting: false });
    expect(t.bezelMarkerDeg).toBe(10);
    expect(t.aligned).toBe(false);
  });

  it('wraps the bezel marker across north', () => {
    const t = compassTransforms({ needleDeg: 350, bezelDeg: 10, sighting: false });
    expect(t.bezelMarkerDeg).toBe(20);
    expect(t.aligned).toBe(false);
  });

  it('treats heading within 0.5 degrees of bezel as aligned', () => {
    const within = compassTransforms({ needleDeg: 90, bezelDeg: 90.4, sighting: false });
    expect(within.aligned).toBe(true);

    const edge = compassTransforms({ needleDeg: 90, bezelDeg: 90.5, sighting: false });
    expect(edge.aligned).toBe(true);

    const outside = compassTransforms({ needleDeg: 90, bezelDeg: 90.6, sighting: false });
    expect(outside.aligned).toBe(false);
  });

  it('treats alignment across 0/360 as aligned', () => {
    const t = compassTransforms({ needleDeg: 359.8, bezelDeg: 0.2, sighting: false });
    expect(t.aligned).toBe(true);
    expect(t.bezelMarkerDeg).toBeCloseTo(0.4, 10);
  });

  it('sighting: 360 px bottom-centre, shows number', () => {
    const t = compassTransforms({ needleDeg: 90, bezelDeg: 0, sighting: true });
    expect(t.sizePx).toBe(SIGHTING_SIZE_PX);
    expect(t.sizePx).toBe(360);
    expect(t.position).toBe('bottom-center');
    expect(t.showNumber).toBe(true);
    expect(t.headingText).toBe('090');
  });

  it('normal: 140 px bottom-left, hides number', () => {
    const t = compassTransforms({ needleDeg: 90, bezelDeg: 0, sighting: false });
    expect(t.sizePx).toBe(NORMAL_SIZE_PX);
    expect(t.sizePx).toBe(140);
    expect(t.position).toBe('bottom-left');
    expect(t.showNumber).toBe(false);
    expect(t.headingText).toBeNull();
  });

  it('zero-pads heading text and rounds 359.6 to 000', () => {
    const at = (needleDeg: number) =>
      compassTransforms({ needleDeg, bezelDeg: 0, sighting: true }).headingText;
    expect(at(359.6)).toBe('000');
    expect(at(7.2)).toBe('007');
    expect(at(0)).toBe('000');
    expect(at(359.4)).toBe('359');
    expect(at(90)).toBe('090');
  });
});

describe('tickList', () => {
  it('has 180 ticks, every 2 degrees', () => {
    const ticks = tickList();
    expect(ticks).toHaveLength(180);
    for (let i = 0; i < ticks.length; i++) {
      expect(ticks[i].deg).toBe(i * 2);
    }
  });

  it('marks 0/90/180/270 as cardinals with N/E/S/W', () => {
    const ticks = tickList();
    const cardinals = ticks.filter((t) => t.kind === 'cardinal');
    expect(cardinals).toHaveLength(4);
    expect(cardinals.map((t) => [t.deg, t.label])).toEqual([
      [0, 'N'],
      [90, 'E'],
      [180, 'S'],
      [270, 'W'],
    ]);
  });

  it('marks every 10 degrees (non-cardinal) as major', () => {
    const ticks = tickList();
    const majors = ticks.filter((t) => t.kind === 'major');
    expect(majors).toHaveLength(32);
    expect(majors.every((t) => t.deg % 10 === 0 && t.deg % 90 !== 0)).toBe(true);
  });

  it('labels every 30 degrees', () => {
    const ticks = tickList();
    const labelled = ticks.filter((t) => t.label !== null);
    expect(labelled).toHaveLength(12);
    for (let deg = 0; deg < 360; deg += 30) {
      const tick = ticks.find((t) => t.deg === deg);
      expect(tick?.label).not.toBeNull();
      expect(tick?.label).toBeDefined();
    }
  });

  it('labels non-cardinal 30-degree marks with tens of degrees', () => {
    const ticks = tickList();
    const numbers = ticks.filter(
      (t) => t.kind !== 'cardinal' && t.label !== null,
    );
    expect(numbers.map((t) => [t.deg, t.label])).toEqual([
      [30, '03'],
      [60, '06'],
      [120, '12'],
      [150, '15'],
      [210, '21'],
      [240, '24'],
      [300, '30'],
      [330, '33'],
    ]);
  });

  it('leaves ticks that are not multiples of 30 unlabelled', () => {
    const ticks = tickList();
    const unlabelledAt30 = ticks.filter(
      (t) => t.deg % 30 === 0 && t.label === null,
    );
    expect(unlabelledAt30).toEqual([]);
    const labelledOff30 = ticks.filter(
      (t) => t.deg % 30 !== 0 && t.label !== null,
    );
    expect(labelledOff30).toEqual([]);
  });
});
