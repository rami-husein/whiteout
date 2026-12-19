// App state machine (TDD 1.7, P1-T13). Illegal transitions throw in dev, ignored in prod.

export type AppState = 'boot' | 'title' | 'briefing' | 'run' | 'ending' | 'result';

export const LEGAL_TRANSITIONS: Readonly<Record<AppState, readonly AppState[]>> = {
  boot: ['title'],
  title: ['run', 'briefing'],
  briefing: ['run'],
  run: ['title', 'ending'],
  ending: ['result'],
  result: ['title'],
};

export function isLegalTransition(from: AppState, to: AppState): boolean {
  return LEGAL_TRANSITIONS[from].includes(to);
}

export class StateMachine {
  private current: AppState;
  private pausedFlag = false;
  private readonly dev: boolean;

  constructor(initial: AppState = 'boot', dev: boolean = import.meta.env.DEV) {
    this.current = initial;
    this.dev = dev;
  }

  get state(): AppState {
    return this.current;
  }

  get paused(): boolean {
    return this.pausedFlag;
  }

  transition(to: AppState): boolean {
    if (!isLegalTransition(this.current, to)) {
      if (this.dev) {
        throw new Error(`Illegal app state transition: ${this.current} -> ${to}`);
      }
      return false;
    }
    this.current = to;
    if (to !== 'run') {
      this.pausedFlag = false;
    }
    return true;
  }

  setPaused(paused: boolean): boolean {
    if (paused && this.current !== 'run') {
      if (this.dev) {
        throw new Error(`Cannot pause in state ${this.current}`);
      }
      return false;
    }
    this.pausedFlag = paused && this.current === 'run';
    return true;
  }
}
