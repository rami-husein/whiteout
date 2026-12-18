import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';

import type { Heightfield, Polyline } from '../../src/contracts/world';
import { CONTOUR_INDEX_EVERY_M, CONTOUR_INTERVAL_M } from '../../src/core/constants';
import { createHeightfield, heightAt, idx, quantizeHeightM } from '../../src/core/hf';
import { chaikin, extractContours, linesInRect } from '../../src/core/map/contours';
import { generateWorld } from '../../src/core/worldgen/index';

function buildCone(): Heightfield {
  const hf = createHeightfield();
  const cx = 1600;
  const cy = 1600;
  for (let j = 0; j < hf.n; j++) {
    for (let i = 0; i < hf.n; i++) {
      const dx = i * hf.cellM - cx;
      const dy = j * hf.cellM - cy;
      const r = Math.sqrt(dx * dx + dy * dy);
      const h = r < 400 ? 120 - r * 0.3 : -14;
      hf.data[idx(i, j)] = quantizeHeightM(h);
    }
  }
  return hf;
}

function polylineLength(line: Polyline): number {
  const pts = line.pts;
  let len = 0;
  const count = pts.length / 2;
  for (let i = 0; i < count; i++) {
    const j = line.closed ? (i + 1) % count : i + 1;
    if (j >= count) break;
    const dx = pts[j * 2] - pts[i * 2];
    const dy = pts[j * 2 + 1] - pts[i * 2 + 1];
    len += Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

function onMapEdge(e: number, n: number): boolean {
  const eps = 1e-3;
  return (
    Math.abs(e) <= eps ||
    Math.abs(e - 3200) <= eps ||
    Math.abs(n) <= eps ||
    Math.abs(n - 3200) <= eps
  );
}

function bboxOverlaps(line: Polyline, e0: number, n0: number, e1: number, n1: number): boolean {
  const pts = line.pts;
  let minE = pts[0];
  let maxE = pts[0];
  let minN = pts[1];
  let maxN = pts[1];
  for (let p = 2; p < pts.length; p += 2) {
    const e = pts[p];
    const n = pts[p + 1];
    if (e < minE) minE = e;
    if (e > maxE) maxE = e;
    if (n < minN) minN = n;
    if (n > maxN) maxN = n;
  }
  return maxE >= e0 && minE <= e1 && maxN >= n0 && minN <= n1;
}

describe('contours (P2-T05, P2-A3)', () => {
  it('synthetic cone: one closed ring per 10..110 m level at the expected radius', () => {
    const hf = buildCone();
    const set = extractContours(hf);
    expect(set.levels[0]?.levelM).toBe(0);
    expect(set.levels[0]?.index).toBe(false);

    for (let levelM = 10; levelM <= 110; levelM += CONTOUR_INTERVAL_M) {
      const level = set.levels.find((l) => l.levelM === levelM);
      expect(level, `level ${levelM}`).toBeDefined();
      if (level === undefined) continue;
      expect(level.index).toBe(levelM % CONTOUR_INDEX_EVERY_M === 0);
      expect(level.lines.length, `level ${levelM} line count`).toBe(1);
      const line = level.lines[0];
      expect(line.closed, `level ${levelM} closed`).toBe(true);
      const pts = line.pts;
      let sumR = 0;
      let count = 0;
      for (let p = 0; p < pts.length; p += 2) {
        const dx = pts[p] - 1600;
        const dy = pts[p + 1] - 1600;
        sumR += Math.sqrt(dx * dx + dy * dy);
        count++;
      }
      const meanR = sumR / count;
      const expectedR = (120 - levelM) / 0.3;
      expect(Math.abs(meanR - expectedR), `level ${levelM} radius`).toBeLessThanOrEqual(4);
    }

    const l50 = set.levels.find((l) => l.levelM === 50);
    const l100 = set.levels.find((l) => l.levelM === 100);
    expect(l50?.index).toBe(true);
    expect(l100?.index).toBe(true);
    const l10 = set.levels.find((l) => l.levelM === 10);
    expect(l10?.index).toBe(false);
  });

  it('cone vertices lie on their level threshold (bilinear height within 0.05 m)', () => {
    const hf = buildCone();
    const set = extractContours(hf);
    for (const level of set.levels) {
      for (const line of level.lines) {
        const pts = line.pts;
        for (let p = 0; p < pts.length; p += 2) {
          const h = heightAt(hf, pts[p], pts[p + 1]);
          const err = Math.abs(h - (level.levelM + 1 / 32));
          expect(err, `cone level ${level.levelM} height err`).toBeLessThanOrEqual(0.05);
        }
      }
    }
  });

  it('alpha world satisfies P2-A3 and logs timing', () => {
    const world = generateWorld('alpha');
    const t0 = performance.now();
    const set = extractContours(world.hf);
    const elapsedMs = performance.now() - t0;

    let levels = 0;
    let lines = 0;
    let vertices = 0;
    let shortLines = 0;
    let bounded = 0;
    let maxErrOffset = 0;
    let maxErrLevel = 0;

    expect(set.levels[0]?.levelM).toBe(0);
    expect(set.levels[0]?.index).toBe(false);

    for (const level of set.levels) {
      levels++;
      if (level.levelM > 0) {
        expect(level.levelM % CONTOUR_INTERVAL_M).toBe(0);
        expect(level.index).toBe(level.levelM % CONTOUR_INDEX_EVERY_M === 0);
      } else {
        expect(level.index).toBe(false);
      }
      for (const line of level.lines) {
        lines++;
        const pts = line.pts;
        vertices += pts.length / 2;
        if (polylineLength(line) < 12 - 1e-4) {
          shortLines++;
        }
        if (line.closed) {
          bounded++;
        } else {
          const last = pts.length - 2;
          if (onMapEdge(pts[0], pts[1]) || onMapEdge(pts[last], pts[last + 1])) {
            bounded++;
          }
        }
        for (let p = 0; p < pts.length; p += 2) {
          const e = pts[p];
          const n = pts[p + 1];
          const h = heightAt(world.hf, e, n);
          const errOffset = Math.abs(h - (level.levelM + 1 / 32));
          const errLevel = Math.abs(h - level.levelM);
          if (errOffset > maxErrOffset) maxErrOffset = errOffset;
          if (errLevel > maxErrLevel) maxErrLevel = errLevel;
          expect(errOffset, `vertex height offset level ${level.levelM}`).toBeLessThanOrEqual(0.05);
          expect(errLevel, `vertex height level ${level.levelM}`).toBeLessThanOrEqual(0.05);
        }
      }
    }

    const boundedPct = lines > 0 ? (bounded / lines) * 100 : 100;
    console.log(
      `contours alpha: ${elapsedMs.toFixed(1)} ms, ${levels} levels, ${lines} lines, ` +
        `${vertices} vertices, bounded ${boundedPct.toFixed(2)}%, ` +
        `maxErrOffset ${maxErrOffset.toFixed(5)} m, maxErrLevel ${maxErrLevel.toFixed(5)} m`,
    );

    expect(shortLines).toBe(0);
    expect(vertices).toBeLessThanOrEqual(600_000);
    expect(boundedPct).toBeGreaterThanOrEqual(95);
    // Unit test allows CI noise; the strict 400 ms budget is asserted in bench.test.ts.
    expect(elapsedMs).toBeLessThanOrEqual(1500);
  }, 30_000);

  it('linesInRect covers every line once over the world and matches bbox overlap on a rect', () => {
    const hf = buildCone();
    const set = extractContours(hf);
    const all: Polyline[] = [];
    for (const level of set.levels) {
      for (const line of level.lines) all.push(line);
    }

    const whole = linesInRect(set, 0, 0, 3200, 3200);
    expect(whole.length).toBe(all.length);
    const ids = new Set<Polyline>();
    for (const entry of whole) {
      expect(entry.level.lines.includes(entry.line)).toBe(true);
      expect(ids.has(entry.line)).toBe(false);
      ids.add(entry.line);
    }
    for (const line of all) {
      expect(ids.has(line)).toBe(true);
    }

    const e0 = 1500;
    const n0 = 1500;
    const e1 = 1600;
    const n1 = 1600;
    const small = linesInRect(set, e0, n0, e1, n1);
    const expected: Polyline[] = [];
    for (const level of set.levels) {
      for (const line of level.lines) {
        if (bboxOverlaps(line, e0, n0, e1, n1)) expected.push(line);
      }
    }
    expect(small.length).toBe(expected.length);
    expect(new Set(small.map((s) => s.line)).size).toBe(small.length);
    const smallIds = new Set(small.map((s) => s.line));
    for (const line of expected) {
      expect(smallIds.has(line)).toBe(true);
    }

    // Unordered corners and out-of-world rects behave sensibly.
    expect(linesInRect(set, e1, n1, e0, n0).length).toBe(small.length);
    expect(linesInRect(set, 4000, 4000, 4100, 4100).length).toBe(0);
  });

  it('buckets on the alpha world: whole-world query returns every line exactly once', () => {
    const world = generateWorld('alpha');
    const set = extractContours(world.hf);
    let total = 0;
    for (const level of set.levels) total += level.lines.length;
    expect(set.buckets.cellM).toBe(256);
    expect(set.buckets.nx).toBe(13);
    expect(set.buckets.ny).toBe(13);
    expect(set.buckets.cells.length).toBe(13 * 13);
    const whole = linesInRect(set, 0, 0, 3200, 3200);
    expect(whole.length).toBe(total);
    expect(new Set(whole.map((entry) => entry.line)).size).toBe(total);
  }, 30_000);

  it('chaikin: closed square doubles to 8 points, open line keeps endpoints', () => {
    const square = new Float32Array([0, 0, 10, 0, 10, 10, 0, 10]);
    const smoothSquare = chaikin(square, true, 1);
    expect(smoothSquare.length).toBe(8 * 2);
    // First cut point on the bottom edge: 0.75 * (0,0) + 0.25 * (10,0) = (2.5, 0).
    expect(smoothSquare[0]).toBeCloseTo(2.5, 5);
    expect(smoothSquare[1]).toBeCloseTo(0, 5);

    const line = new Float32Array([0, 0, 10, 0, 20, 10]);
    const smoothLine = chaikin(line, false, 1);
    expect(smoothLine.length).toBe(6 * 2);
    expect(smoothLine[0]).toBeCloseTo(0, 5);
    expect(smoothLine[1]).toBeCloseTo(0, 5);
    const last = smoothLine.length - 2;
    expect(smoothLine[last]).toBeCloseTo(20, 5);
    expect(smoothLine[last + 1]).toBeCloseTo(10, 5);

    // Zero passes returns an equal copy.
    const copy = chaikin(line, false, 0);
    expect(Array.from(copy)).toEqual(Array.from(line));
  });
});
