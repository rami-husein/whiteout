import { describe, expect, it } from 'vitest';

import type { SimEvent } from '../../src/contracts/sim';
import { SIM_DT_S } from '../../src/core/constants';
import { createSim } from '../../src/core/sim/run';
import {
  PLAYTEST_LOG_SCHEMA_VERSION,
  createPlaytestRecorder,
  validatePlaytestLog,
  type PlaytestLog,
} from '../../src/app/playtest/log';
import { synthWorld } from './synthWorld';

function validLog(): PlaytestLog {
  return {
    schemaVersion: PLAYTEST_LOG_SCHEMA_VERSION,
    seedKey: 'playtest-1',
    build: { gitHash: 'abc1234' },
    samples: [
      {
        tS: 1,
        pos: { e: 1600, n: 1600 },
        yawDeg: 12.5,
        fatigue: 0.01,
        doublePaces: 3,
        pathM: 4.2,
      },
    ],
    mapOpens: [{ openTS: 2, closeTS: 5, durationS: 3 }],
    sights: [{ startTS: 6, endTS: 7.5, durationS: 1.5 }],
    fixes: [
      { tS: 8, mark: { e: 100, n: 200 }, truth: { e: 110, n: 190 } },
    ],
    chimes: [{ tS: 70, index: 1, triple: false }],
    result: {
      outcome: 'arrived',
      distanceToDoorM: 12.3,
      durationS: 900,
      paceErrorPct: 4,
      nominalM: 1040,
      pathM: 1000,
    },
    answers: { q1: 4, q2: 5, q3: 3, q4: 'Nice walk' },
  };
}

describe('playtest log schema validator (P3-A14)', () => {
  it('accepts a valid log and the recorder output with answers', () => {
    expect(validatePlaytestLog(validLog())).toEqual([]);

    const world = synthWorld(() => 50);
    const sim = createSim(world, {
      startPos: { e: 2000, n: 1596 + 14.9 },
      startYawDeg: 180,
    });
    const rec = createPlaytestRecorder('playtest-1', 'testhash', sim.view());
    const events = sim.step({
      dtS: SIM_DT_S,
      moveFwd: 0,
      moveStrafe: 0,
      yawDeltaRad: 0,
      pitchDeltaRad: 0,
      sight: false,
      bezelDeltaDeg: 0,
      mapOpen: false,
      walkTarget: null,
      placeFix: null,
      undoFix: false,
    });
    rec.observe(events, sim.view());
    rec.finish(sim.view(), world.door);
    rec.draft.answers = { q1: 1, q2: 2, q3: 3, q4: '' };
    expect(validatePlaytestLog(rec.draft)).toEqual([]);
    expect(rec.draft.result?.outcome).toBe('arrived');
    expect(rec.draft.result?.distanceToDoorM).toBeCloseTo(14.9, 1);
    expect(rec.draft.result?.paceErrorPct).toBeNull();
  });

  it('reports malformed logs with paths', () => {
    expect(validatePlaytestLog(null)).toEqual(['log must be an object']);

    const badVersion = { ...validLog(), schemaVersion: 2 };
    expect(validatePlaytestLog(badVersion).join('\n')).toContain('schemaVersion');

    const badAnswer = validLog();
    badAnswer.answers.q2 = 6;
    expect(validatePlaytestLog(badAnswer).join('\n')).toContain('answers.q2');

    const badOutcome = validLog();
    (badOutcome.result as { outcome: string }).outcome = 'lost';
    expect(validatePlaytestLog(badOutcome).join('\n')).toContain('result.outcome');

    const extraKey = { ...validLog(), extra: true };
    expect(validatePlaytestLog(extraKey).join('\n')).toContain('log.extra');

    const missingBuild = validLog() as unknown as Record<string, unknown>;
    delete missingBuild.build;
    expect(validatePlaytestLog(missingBuild).join('\n')).toContain('build');

    const badSample = validLog();
    (badSample.samples[0]!.pos as { e: number }).e = Number.NaN;
    expect(validatePlaytestLog(badSample).join('\n')).toContain('samples[0].pos.e');
  });

  it('records map opens, sights, fixes, chimes and 1 Hz samples', () => {
    const world = synthWorld(() => 50);
    const sim = createSim(world, { startPos: { e: 1600, n: 1600 }, startYawDeg: 0 });
    const rec = createPlaytestRecorder('playtest-1', 'dev', sim.view());
    const base = sim.view();
    const makeView = (tS: number, over: Record<string, unknown> = {}) => ({
      ...base,
      tS,
      pos: { e: 1600 + tS, n: 1600 },
      yawRad: (tS * 10 * Math.PI) / 180,
      fatigue: 0.05,
      doublePaces: Math.floor(tS * 2),
      nominalM: tS * 1.4,
      pathM: tS * 1.4,
      ...over,
      compass: {
        ...base.compass,
        sighting: Boolean((over as { sighting?: boolean }).sighting),
      },
    });

    rec.observe([], makeView(0.5) as typeof base);
    rec.observe([], makeView(1, { mapOpen: true }) as typeof base);
    rec.observe([], makeView(2, { mapOpen: true, sighting: true }) as typeof base);
    rec.observe(
      [
        { type: 'chime', index: 1, triple: false } as SimEvent,
        {
          type: 'fix',
          fix: { tS: 2.5, mark: { e: 1, n: 2 }, truth: { e: 3, n: 4 } },
        } as SimEvent,
      ],
      makeView(2.5, { mapOpen: true, sighting: true }) as typeof base,
    );
    rec.observe([], makeView(3, { mapOpen: false, sighting: false }) as typeof base);
    rec.observe([], makeView(4.2, {}) as typeof base);
    rec.finish(makeView(4.5, { ended: 'abandoned' }) as typeof base, { e: 2000, n: 1600 });
    rec.draft.answers = { q1: 5, q2: 4, q3: 3, q4: 'x' };

    expect(rec.draft.samples.map((s) => Math.floor(s.tS + 1e-9))).toEqual([0, 1, 2, 3, 4]);
    expect(rec.draft.mapOpens).toHaveLength(1);
    expect(rec.draft.mapOpens[0]?.openTS).toBe(1);
    expect(rec.draft.mapOpens[0]?.closeTS).toBe(3);
    expect(rec.draft.mapOpens[0]?.durationS).toBeCloseTo(2, 9);
    expect(rec.draft.sights).toHaveLength(1);
    expect(rec.draft.sights[0]?.startTS).toBe(2);
    expect(rec.draft.sights[0]?.durationS).toBeCloseTo(1, 9);
    expect(rec.draft.fixes).toEqual([
      { tS: 2.5, mark: { e: 1, n: 2 }, truth: { e: 3, n: 4 } },
    ]);
    expect(rec.draft.chimes).toEqual([{ tS: 2.5, index: 1, triple: false }]);
    expect(rec.draft.result?.outcome).toBe('abandoned');
    expect(rec.draft.result?.distanceToDoorM).toBeCloseTo(395.5, 1);
    expect(rec.draft.result?.paceErrorPct).toBe(0);
    expect(validatePlaytestLog(rec.draft)).toEqual([]);
  });
});
