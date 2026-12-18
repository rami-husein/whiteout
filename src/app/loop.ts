// Fixed 60 Hz accumulator loop (TDD 1.7, P1-T13).

import { MAX_FRAME_DT_S, MAX_STEPS_PER_FRAME, SIM_DT_S } from '../core/constants';
import { clock } from '../platform/clock';

export class Loop {
  private readonly stepFn: () => void;
  private readonly renderFn: (alpha: number, frameDtS: number) => void;
  private rafId: number | null = null;
  private running = false;
  private lastMs = 0;
  private accS = 0;
  paused = false;

  constructor(step: () => void, render: (alpha: number, frameDtS: number) => void) {
    this.stepFn = step;
    this.renderFn = render;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastMs = clock.nowMs();
    this.schedule();
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private schedule(): void {
    this.rafId = requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    this.rafId = null;
    if (!this.running) return;

    const nowMs = clock.nowMs();
    let dtS = (nowMs - this.lastMs) / 1000;
    this.lastMs = nowMs;
    if (!(dtS > 0)) dtS = 0;
    if (dtS > MAX_FRAME_DT_S) dtS = MAX_FRAME_DT_S;

    if (!this.paused) {
      this.accS += dtS;
      let steps = 0;
      while (this.accS >= SIM_DT_S && steps < MAX_STEPS_PER_FRAME) {
        this.stepFn();
        this.accS -= SIM_DT_S;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME && this.accS >= SIM_DT_S) {
        // Discard excess whole steps beyond the per-frame cap.
        this.accS = this.accS % SIM_DT_S;
      }
    }

    const alpha = this.accS / SIM_DT_S;
    this.renderFn(alpha, dtS);
    if (this.running) {
      this.schedule();
    }
  };
}
