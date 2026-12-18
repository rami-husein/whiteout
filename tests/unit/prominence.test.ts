import { describe, expect, it } from 'vitest';
import { HF_OFFSET_M, HF_UNIT_M } from '../../src/core/constants';
import { createHeightfield, idx, quantizeHeightM } from '../../src/core/hf';
import { computeProminence } from '../../src/core/worldgen/prominence';

function setHeight(data: Uint16Array, i: number, j: number, hM: number): void {
  data[idx(i, j)] = quantizeHeightM(hM);
}

function heightOf(data: Uint16Array, cell: number): number {
  return data[cell] * HF_UNIT_M - HF_OFFSET_M;
}

describe('prominence tree (TDD P2.2, P5.1)', () => {
  it('two peaks joined by a saddle: lower peak gets col at the saddle and prominence 50 m', () => {
    const hf = createHeightfield();
    const row = 400;

    // Ridge line: 300 m peak at i=100 descending to a 150 m saddle at i=120,
    // then rising to a 200 m peak at i=140.
    for (let i = 100; i <= 140; i++) {
      let hM: number;
      if (i <= 120) {
        hM = 300 - 7.5 * (i - 100);
      } else {
        hM = 150 + 2.5 * (i - 120);
      }
      setHeight(hf.data, i, row, hM);
    }

    const { peaks } = computeProminence(hf);
    expect(peaks).toHaveLength(2);

    const high = peaks.find((p) => Math.abs(p.heightM - 300) < 0.01);
    const low = peaks.find((p) => Math.abs(p.heightM - 200) < 0.01);
    expect(high).toBeDefined();
    expect(low).toBeDefined();
    if (high === undefined || low === undefined) {
      return;
    }

    expect(high.cell).toBe(idx(100, row));
    expect(high.prominenceM).toBeCloseTo(300, 5);

    expect(low.cell).toBe(idx(140, row));
    expect(low.prominenceM).toBeCloseTo(50, 5);
    expect(low.colCell).toBe(idx(120, row));
    expect(heightOf(hf.data, low.colCell)).toBeCloseTo(150, 5);
  });

  it('a single cone yields one peak with prominence equal to its height', () => {
    const hf = createHeightfield();
    const peakCell = idx(400, 400);
    setHeight(hf.data, 400, 400, 250);
    setHeight(hf.data, 401, 400, 200);
    setHeight(hf.data, 399, 400, 200);

    const { peaks } = computeProminence(hf);
    expect(peaks).toHaveLength(1);
    expect(peaks[0]?.cell).toBe(peakCell);
    expect(peaks[0]?.heightM).toBeCloseTo(250, 5);
    expect(peaks[0]?.prominenceM).toBeCloseTo(250, 5);
  });

  it('ignores local maxima below the 120 m minimum peak height by default', () => {
    const hf = createHeightfield();
    setHeight(hf.data, 400, 400, 100);

    expect(computeProminence(hf).peaks).toEqual([]);
    const lowered = computeProminence(hf, 80);
    expect(lowered.peaks).toHaveLength(1);
    expect(lowered.peaks[0]?.prominenceM).toBeCloseTo(100, 5);
  });

  it('breaks equal-height plateau ties by lowest cell index', () => {
    const hf = createHeightfield();
    setHeight(hf.data, 400, 400, 200);
    setHeight(hf.data, 401, 400, 200);
    setHeight(hf.data, 402, 400, 200);

    const { peaks } = computeProminence(hf);
    expect(peaks).toHaveLength(1);
    expect(peaks[0]?.cell).toBe(idx(400, 400));
    expect(peaks[0]?.prominenceM).toBeCloseTo(200, 5);
  });
});
