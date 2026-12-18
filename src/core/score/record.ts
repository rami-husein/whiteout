// Track recorder (TDD P1.7, P4/P6 run record). Samples the track at TRACK_HZ.
// Each stored sample is 4 Int32s: time in tenths of a second, E and N in
// decimetres, yaw in tenths of a degree. Phase 6 appends dead-reckoning columns.

import type { Vec2 } from '../../contracts/world';
import { TRACK_HZ } from '../constants';
import { wrapDeg } from '../math';

const RAD_TO_DEG = 180 / Math.PI;
const PER_SECOND_TENTHS = 10;
const SAMPLE_EPS_S = 1e-9;

export interface TrackSample {
  tS: number;
  e: number;
  n: number;
  yawDeg: number;
}

export class TrackRecorder {
  private readonly periodS: number;
  private nextS = 0;
  private finished = false;
  private readonly ints: number[] = []; // 4 Int32 values per sample

  constructor(hz: number = TRACK_HZ) {
    this.periodS = 1 / hz;
  }

  get count(): number {
    return this.ints.length / 4;
  }

  get nextSampleS(): number {
    return this.nextS;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  // Records when tS >= next sample time; the first sample is at tS = 0.
  sample(tS: number, pos: Vec2, yawRad: number): void {
    if (this.finished) {
      return;
    }
    if (tS + SAMPLE_EPS_S < this.nextS) {
      return;
    }
    this.pushSample(tS, pos, yawRad);
    while (this.nextS <= tS + SAMPLE_EPS_S) {
      this.nextS += this.periodS;
    }
  }

  // Always appends a final sample (even if it duplicates the last one).
  finish(tS: number, pos: Vec2, yawRad: number): void {
    this.pushSample(tS, pos, yawRad);
    this.finished = true;
    this.nextS = tS + this.periodS;
  }

  toInt32(): Int32Array {
    return Int32Array.from(this.ints);
  }

  static decode(a: Int32Array): TrackSample[] {
    const out: TrackSample[] = [];
    const count = Math.floor(a.length / 4);
    for (let k = 0; k < count; k++) {
      const i = k * 4;
      out.push({
        tS: a[i] / PER_SECOND_TENTHS,
        e: a[i + 1] / PER_SECOND_TENTHS,
        n: a[i + 2] / PER_SECOND_TENTHS,
        yawDeg: wrapDeg(a[i + 3] / PER_SECOND_TENTHS),
      });
    }
    return out;
  }

  private pushSample(tS: number, pos: Vec2, yawRad: number): void {
    const yawDeg = wrapDeg(yawRad * RAD_TO_DEG);
    this.ints.push(
      Math.round(tS * PER_SECOND_TENTHS),
      Math.round(pos.e * PER_SECOND_TENTHS),
      Math.round(pos.n * PER_SECOND_TENTHS),
      Math.round(yawDeg * PER_SECOND_TENTHS),
    );
  }
}
