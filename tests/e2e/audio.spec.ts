import { expect, type Page, test } from '@playwright/test';

import {
  peak,
  rms,
  spectralCentroid,
  toDbfs,
} from '../../tools/audio-analysis';

interface AudioTestApi {
  renderFootsteps(opts: {
    surface: number;
    gradient: number;
    strideM?: number;
    seconds?: number;
    stepsPerSecond?: number;
    sampleRate?: number;
  }): Promise<number[]>;
  renderMix(opts?: { seconds?: number; sampleRate?: number }): Promise<number[]>;
  liveNodesAfterWalk(opts?: { seconds?: number; sampleRate?: number }): number;
}

interface WhiteoutDebug {
  getView(): { tS: number } | null;
  audioTest: AudioTestApi;
}

interface AudioWindow {
  __whiteout?: WhiteoutDebug;
  __audioCtorCount?: number;
  __audioCtx?: AudioContext;
}

const SURFACES: [string, number][] = [
  ['Grass', 0],
  ['Scree', 1],
  ['Rock', 2],
  ['Bog', 3],
  ['Snow', 4],
  ['Ford', 5],
  ['Shore', 6],
];

test.describe.configure({ timeout: 240_000 });

async function openDebug(page: Page): Promise<void> {
  await page.goto('/?debug=1&seed=synthetic:flat');
  await page.waitForFunction(
    () => (window as unknown as AudioWindow).__whiteout !== undefined,
    undefined,
    { timeout: 60_000 },
  );
}

async function renderFootsteps(
  page: Page,
  surface: number,
  gradient: number,
): Promise<Float32Array> {
  const samples = await page.evaluate(
    async ({ surfaceCode, gradientValue }) => {
      const api = (window as unknown as AudioWindow).__whiteout;
      if (api === undefined) throw new Error('debug api missing');
      return api.audioTest.renderFootsteps({
        surface: surfaceCode,
        gradient: gradientValue,
        seconds: 1,
        stepsPerSecond: 2,
        sampleRate: 48000,
      });
    },
    { surfaceCode: surface, gradientValue: gradient },
  );
  return Float32Array.from(samples);
}

function audioInitCounter(): void {
  const w = window as unknown as AudioWindow & {
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
  };
  w.__audioCtorCount = 0;
  const wrap = (Orig: unknown): unknown => {
    if (typeof Orig !== 'function') return Orig;
    return new Proxy(Orig as new () => AudioContext, {
      construct(target, args) {
        w.__audioCtorCount = (w.__audioCtorCount ?? 0) + 1;
        const ctx = Reflect.construct(target, args) as AudioContext;
        w.__audioCtx = ctx;
        return ctx;
      },
    });
  };
  const define = (name: 'AudioContext' | 'webkitAudioContext', value: unknown): void => {
    try {
      Object.defineProperty(w, name, { value, configurable: true, writable: true });
    } catch {
      try {
        w[name] = value;
      } catch {
        // ignore
      }
    }
  };
  if (w.AudioContext !== undefined) define('AudioContext', wrap(w.AudioContext));
  if (w.webkitAudioContext !== undefined) {
    define('webkitAudioContext', wrap(w.webkitAudioContext));
  }
}

function audioInitStalled(): void {
  const w = window as unknown as {
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
  };
  const wrap = (Orig: unknown): unknown => {
    if (typeof Orig !== 'function') return Orig;
    return new Proxy(Orig as new () => AudioContext, {
      construct(target, args) {
        const ctx = Reflect.construct(target, args) as AudioContext;
        try {
          Object.defineProperty(ctx, 'state', {
            get: () => 'suspended',
            configurable: true,
          });
        } catch {
          // ignore
        }
        try {
          ctx.resume = () => Promise.resolve();
        } catch {
          // ignore
        }
        return ctx;
      },
    });
  };
  const define = (name: 'AudioContext' | 'webkitAudioContext', value: unknown): void => {
    try {
      Object.defineProperty(w, name, { value, configurable: true, writable: true });
    } catch {
      try {
        w[name] = value;
      } catch {
        // ignore
      }
    }
  };
  if (w.AudioContext !== undefined) define('AudioContext', wrap(w.AudioContext));
  if (w.webkitAudioContext !== undefined) {
    define('webkitAudioContext', wrap(w.webkitAudioContext));
  }
}

test('P3-A6 surface timbre: scree >= 1.3*grass, bog <= 0.7*grass, snow > grass', async ({
  page,
}, testInfo) => {
  await openDebug(page);
  const centroids: Record<string, number> = {};
  for (const [name, code] of SURFACES) {
    const samples = await renderFootsteps(page, code, 0);
    const centroid = spectralCentroid(samples, 48000);
    centroids[name] = centroid;
    console.log(
      `[${testInfo.project.name}] P3-A6 centroid ${name} = ${centroid.toFixed(1)} Hz`,
    );
  }
  console.log(
    `[${testInfo.project.name}] P3-A6 centroids: ${JSON.stringify(centroids)}`,
  );
  const grass = centroids.Grass ?? 0;
  const scree = centroids.Scree ?? 0;
  const bog = centroids.Bog ?? 0;
  const snow = centroids.Snow ?? 0;
  expect(scree).toBeGreaterThanOrEqual(1.3 * grass);
  expect(bog).toBeLessThanOrEqual(0.7 * grass);
  expect(snow).toBeGreaterThan(grass);
});

test('P3-A7 slope timbre: uphill shifts centroid down, downhill up', async ({
  page,
}, testInfo) => {
  await openDebug(page);
  const flat = spectralCentroid(await renderFootsteps(page, 0, 0), 48000);
  const uphill = spectralCentroid(await renderFootsteps(page, 0, 0.3), 48000);
  const downhill = spectralCentroid(await renderFootsteps(page, 0, -0.3), 48000);
  console.log(
    `[${testInfo.project.name}] P3-A7 grass centroids: flat=${flat.toFixed(1)} Hz uphill(+0.3)=${uphill.toFixed(1)} Hz downhill(-0.3)=${downhill.toFixed(1)} Hz ratios up/flat=${(uphill / flat).toFixed(3)} down/flat=${(downhill / flat).toFixed(3)}`,
  );
  expect(uphill).toBeLessThanOrEqual(0.9 * flat);
  expect(downhill).toBeGreaterThanOrEqual(1.1 * flat);
});

test('P3-A8 level: 30 s mix peak <= -3 dBFS, RMS in [-36, -22] dBFS', async ({
  page,
}, testInfo) => {
  await openDebug(page);
  const samples = await page.evaluate(async () => {
    const api = (window as unknown as AudioWindow).__whiteout;
    if (api === undefined) throw new Error('debug api missing');
    return api.audioTest.renderMix({ seconds: 30, sampleRate: 48000 });
  });
  const data = Float32Array.from(samples);
  const peakVal = peak(data);
  const rmsVal = rms(data);
  const peakDb = toDbfs(peakVal);
  const rmsDb = toDbfs(rmsVal);
  console.log(
    `[${testInfo.project.name}] P3-A8 mix: peak=${peakVal.toFixed(5)} (${peakDb.toFixed(2)} dBFS) rms=${rmsVal.toFixed(5)} (${rmsDb.toFixed(2)} dBFS) samples=${data.length}`,
  );
  expect(peakDb).toBeLessThanOrEqual(-3);
  expect(rmsDb).toBeGreaterThanOrEqual(-36);
  expect(rmsDb).toBeLessThanOrEqual(-22);
});

test('P3-A10 no leaks: 10 min walk at 2 steps/s ends with <= 64 live nodes', async ({
  page,
}, testInfo) => {
  await openDebug(page);
  const live = await page.evaluate(() => {
    const api = (window as unknown as AudioWindow).__whiteout;
    if (api === undefined) throw new Error('debug api missing');
    return api.audioTest.liveNodesAfterWalk({ seconds: 600, sampleRate: 8000 });
  });
  console.log(`[${testInfo.project.name}] P3-A10 liveNodesAfterWalk(600s) = ${live}`);
  expect(live).toBeLessThanOrEqual(64);
});

test('P3-A9 lifecycle: no AudioContext before Start, one running after click', async ({
  page,
}, testInfo) => {
  await page.addInitScript(audioInitCounter);
  await page.goto('/?debug=1&seed=synthetic:flat');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  const before = await page.evaluate(() => {
    const w = window as unknown as AudioWindow;
    return { count: w.__audioCtorCount ?? -1, titleVisible: true };
  });
  console.log(
    `[${testInfo.project.name}] P3-A9 before Start: AudioContext constructions=${before.count}`,
  );
  expect(before.count).toBe(0);

  await page.click('#start');
  await page.waitForFunction(
    () => {
      const api = (window as unknown as AudioWindow).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout: 60_000 },
  );
  const gotRunning = await page
    .waitForFunction(
      () => {
        const w = window as unknown as AudioWindow;
        return w.__audioCtx?.state === 'running';
      },
      undefined,
      { timeout: 3000 },
    )
    .then(() => true)
    .catch(() => false);
  const after = await page.evaluate(() => {
    const w = window as unknown as AudioWindow;
    return {
      count: w.__audioCtorCount ?? -1,
      state: w.__audioCtx?.state ?? 'missing',
    };
  });
  console.log(
    `[${testInfo.project.name}] P3-A9 after Start: AudioContext constructions=${after.count} state=${after.state} running=${gotRunning}`,
  );
  expect(after.count).toBe(1);
  expect(after.state).toBe('running');

  await page.waitForTimeout(1150);
  await expect(page.locator('#audio-toast')).toHaveCount(0);
  await expect(page.locator('#pace-beads')).toBeHidden();
});

test('P3-A9 stalled audio: toast and pace beads appear after 1 s', async ({
  page,
}, testInfo) => {
  await page.addInitScript(audioInitStalled);
  await page.goto('/?debug=1&seed=synthetic:flat');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await page.waitForFunction(
    () => {
      const api = (window as unknown as AudioWindow).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout: 60_000 },
  );
  await page.waitForTimeout(1200);
  const toast = page.locator('#audio-toast');
  await expect(toast).toBeVisible();
  const toastText = await toast.textContent();
  console.log(
    `[${testInfo.project.name}] P3-A9 stalled: toast="${toastText}" beadsVisible=${await page.locator('#pace-beads').isVisible()} beadCount=${await page.locator('.pace-bead').count()}`,
  );
  expect(toastText).toBe('Sound is off — your browser blocked audio. Pace beads are on.');
  await expect(page.locator('#pace-beads')).toBeVisible();
  await expect(page.locator('.pace-bead')).toHaveCount(10);
});

test('P3-T09 ?beads=1 forces pace beads on while audio runs', async ({ page }, testInfo) => {
  await page.goto('/?debug=1&seed=synthetic:flat&beads=1');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await page.waitForFunction(
    () => {
      const api = (window as unknown as AudioWindow).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout: 60_000 },
  );
  await expect(page.locator('#pace-beads')).toBeVisible();
  await expect(page.locator('.pace-bead')).toHaveCount(10);
  console.log(`[${testInfo.project.name}] P3-T09 ?beads=1 beads visible`);
});
