// Wall-clock access (TDD 1.7). Only this module reads performance.now / Date.now.

export interface Clock {
  nowMs(): number;
  utcMs(): number;
}

export let clock: Clock = {
  nowMs: () => performance.now(),
  utcMs: () => Date.now(),
};

export function setClock(c: Clock): void {
  clock = c;
}
