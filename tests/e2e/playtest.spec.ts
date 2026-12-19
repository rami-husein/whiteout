import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';

import { validatePlaytestLog } from '../../src/app/playtest/log';

interface Vec2 {
  e: number;
  n: number;
}

interface PlaytestDebugApi {
  getView(): {
    tS: number;
    pos: Vec2;
    ended: string | null;
    nominalM: number;
    pathM: number;
  } | null;
  getWorldSummary(): { seedKey: string; start: Vec2; hut: Vec2; door: Vec2 } | null;
  teleport(e: number, n: number, yawDeg: number): void;
  advance(seconds: number): void;
}

const BRIEFING =
  'You are in fog. Press M for a map, hold C for the compass. Your pace is 65 double paces to 100 m on firm, level ground. The hut is marked on the map.';

test.describe.configure({ timeout: 240_000 });

async function waitForView(page: Page, timeout = 180_000): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __whiteout?: PlaytestDebugApi };
      return w.__whiteout !== undefined && w.__whiteout.getView() !== null;
    },
    undefined,
    { timeout },
  );
}

test('P3-A14 playtest: exact briefing, Walk, arrive, form blocks submit, download validates', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'download + audio flow tested in chromium');

  await page.goto('/?playtest=1&debug=1');
  await expect(page.locator('#briefing')).toBeVisible();
  const text = await page.locator('#briefing-text').evaluate((el) => el.textContent);
  expect(text).toBe(BRIEFING);
  await expect(page.locator('#briefing-text')).toHaveText(BRIEFING);
  await expect(page.locator('#title')).toBeHidden();

  await page.click('#walk');
  await waitForView(page);
  const summary = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: PlaytestDebugApi }).__whiteout;
    return api.getWorldSummary();
  });
  expect(summary?.seedKey).toBe('playtest-1');
  if (summary === null) throw new Error('no world summary');

  // Teleport to the door and advance: arrival sets ended and shows the form.
  await page.evaluate(
    ({ door }) => {
      const api = (window as unknown as { __whiteout: PlaytestDebugApi }).__whiteout;
      api.teleport(door.e, door.n, 0);
      api.advance(0.1);
    },
    { door: summary.door },
  );
  await expect(page.locator('#playtest-form')).toBeVisible();
  await expect(page.locator('#result')).toBeHidden();
  const view = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: PlaytestDebugApi }).__whiteout;
    return api.getView();
  });
  expect(view?.ended).toBe('arrived');

  const submit = page.locator('#playtest-submit');
  await expect(submit).toBeDisabled();
  await page.locator('input[name="q1"][value="4"]').check();
  await expect(submit).toBeDisabled();
  await page.locator('input[name="q2"][value="5"]').check();
  await expect(submit).toBeDisabled();
  await page.locator('input[name="q3"][value="3"]').check();
  await expect(submit).toBeEnabled();
  await page.locator('#playtest-q4').fill('Counting by ear worked.');

  const downloadPromise = page.waitForEvent('download');
  await submit.click();
  const download = await downloadPromise;
  const filename = download.suggestedFilename();
  console.log(`P3-A14 download filename=${filename}`);
  expect(filename).toMatch(/^playtest-log-playtest-1-\d{8}-\d{4}\.json$/);

  const dir = mkdtempSync(join(tmpdir(), 'whiteout-playtest-'));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, filename);
  await download.saveAs(file);
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const errors = validatePlaytestLog(parsed);
  console.log(`P3-A14 validator errors=${JSON.stringify(errors)}`);
  expect(errors).toEqual([]);

  const log = parsed as {
    seedKey: string;
    build: { gitHash: string };
    answers: { q1: number; q2: number; q3: number; q4: string };
    result: { outcome: string; distanceToDoorM: number; durationS: number };
    samples: unknown[];
  };
  expect(log.seedKey).toBe('playtest-1');
  expect(log.build.gitHash.length).toBeGreaterThan(0);
  expect(log.answers).toEqual({ q1: 4, q2: 5, q3: 3, q4: 'Counting by ear worked.' });
  expect(log.result.outcome).toBe('arrived');
  expect(log.result.distanceToDoorM).toBeLessThanOrEqual(15);
  expect(log.samples.length).toBeGreaterThanOrEqual(1);

  await expect(page.locator('#playtest-form')).toBeHidden();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#result-outcome')).toHaveText('Outcome: arrived');
  await expect(page.locator('#result-distance')).toHaveText(/^Distance to door: \d+ m$/);
  await expect(page.locator('#result-time')).toHaveText(/^Time: \d{2}:\d{2}$/);
  await expect(page.locator('#result-pace-error')).toHaveText(/^Pace error: (n\/a|[+-]\d+%)$/);
  await expect(page.locator('#result-title')).toHaveText('Back to title');
});

test('P3-A14 timeout: advance(1500) -> abandoned -> form appears', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'chromium only');

  await page.goto('/?playtest=1&debug=1');
  await expect(page.locator('#briefing')).toBeVisible();
  await page.click('#walk');
  await waitForView(page);

  await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: PlaytestDebugApi }).__whiteout;
    api.advance(1500);
  });
  await expect(page.locator('#playtest-form')).toBeVisible();
  const view = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: PlaytestDebugApi }).__whiteout;
    return api.getView();
  });
  console.log(`P3-A14 timeout view tS=${view?.tS.toFixed(2)} ended=${view?.ended}`);
  expect(view?.ended).toBe('abandoned');
  expect(view?.tS ?? 0).toBeGreaterThanOrEqual(1500 - 1e-6);
  await expect(page.locator('#result')).toBeHidden();

  await page.locator('input[name="q1"][value="2"]').check();
  await page.locator('input[name="q2"][value="2"]').check();
  await page.locator('input[name="q3"][value="2"]').check();
  await page.click('#playtest-submit');
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#result-outcome')).toHaveText('Outcome: abandoned');
  await expect(page.locator('#result-time')).toHaveText('Time: 25:00');
});
