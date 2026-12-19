import { describe, expect, it } from 'vitest';

import { LEGAL_TRANSITIONS, StateMachine, isLegalTransition } from '../../src/app/states';

describe('P1-T13 app state machine', () => {
  it('starts in boot and allows boot -> title -> run', () => {
    const sm = new StateMachine('boot', true);
    expect(sm.state).toBe('boot');
    expect(sm.transition('title')).toBe(true);
    expect(sm.state).toBe('title');
    expect(sm.transition('run')).toBe(true);
    expect(sm.state).toBe('run');
  });

  it('allows title -> briefing -> run and run -> title', () => {
    const sm = new StateMachine('title', true);
    expect(sm.transition('briefing')).toBe(true);
    expect(sm.transition('run')).toBe(true);
    expect(sm.transition('title')).toBe(true);
    expect(sm.state).toBe('title');
  });

  it('lists the legal transitions including ending and result', () => {
    expect(LEGAL_TRANSITIONS.boot).toEqual(['title']);
    expect(LEGAL_TRANSITIONS.title).toEqual(['run', 'briefing']);
    expect(LEGAL_TRANSITIONS.briefing).toEqual(['run']);
    expect(LEGAL_TRANSITIONS.run).toEqual(['title', 'ending']);
    expect(LEGAL_TRANSITIONS.ending).toEqual(['result']);
    expect(LEGAL_TRANSITIONS.result).toEqual(['title']);
    expect(isLegalTransition('run', 'result')).toBe(false);
  });

  it('allows run -> ending -> result -> title but not skipping ending', () => {
    const sm = new StateMachine('run', true);
    expect(sm.transition('ending')).toBe(true);
    expect(sm.transition('result')).toBe(true);
    expect(sm.transition('title')).toBe(true);
    const direct = new StateMachine('run', true);
    expect(() => direct.transition('result')).toThrow(/Illegal/);
  });

  it('throws on illegal transitions in dev', () => {
    const sm = new StateMachine('title', true);
    expect(() => sm.transition('ending')).toThrow(/Illegal app state transition/);
    expect(sm.state).toBe('title');
    expect(() => sm.transition('boot')).toThrow(/Illegal/);
    const run = new StateMachine('run', true);
    expect(() => run.transition('result')).toThrow(/Illegal/);
  });

  it('ignores illegal transitions in production', () => {
    const sm = new StateMachine('title', false);
    expect(sm.transition('ending')).toBe(false);
    expect(sm.state).toBe('title');
    const run = new StateMachine('run', false);
    expect(run.transition('result')).toBe(false);
    expect(run.state).toBe('run');
  });

  it('paused flag is valid only in run', () => {
    const sm = new StateMachine('title', true);
    expect(() => sm.setPaused(true)).toThrow(/Cannot pause/);
    expect(sm.paused).toBe(false);
    sm.transition('run');
    expect(sm.setPaused(true)).toBe(true);
    expect(sm.paused).toBe(true);
    expect(sm.setPaused(false)).toBe(true);
    expect(sm.paused).toBe(false);

    sm.setPaused(true);
    sm.transition('title');
    expect(sm.paused).toBe(false);

    const prod = new StateMachine('title', false);
    expect(prod.setPaused(true)).toBe(false);
    expect(prod.paused).toBe(false);
    prod.transition('run');
    expect(prod.setPaused(true)).toBe(true);
    expect(prod.paused).toBe(true);
  });
});
