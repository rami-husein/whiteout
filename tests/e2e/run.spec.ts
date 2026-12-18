import { expect, type Page, test } from '@playwright/test';

interface DebugView {
  tS: number;
  pos: { e: number; n: number };
}

interface WhiteoutDebug {
  getView(): DebugView | null;
  teleport(e: number, n: number, yawDeg: number): void;
  advance(seconds: number): void;
  clickToMove(e: number, n: number): void;
  rendererInfo(): { calls: number; triangles: number; visibleChunks: number };
  lumaStats(x0: number, y0: number, x1: number, y1: number): { mean: number; std: number };
  screenshot(): string;
  renderNow(): void;
  setSeed(key: string): void;
  startRun(): Promise<void>;
  getWorldSummary(): { seedKey: string } | null;
}

function collectErrors(page: Page, baseURL: string | undefined): {
  consoleErrors: string[];
  crossOriginRequests: string[];
} {
  const consoleErrors: string[] = [];
  const crossOriginRequests: string[] = [];
  const pageOrigin = new URL(baseURL ?? 'http://localhost:4173').origin;
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    consoleErrors.push(error.message);
  });
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (new URL(url).origin !== pageOrigin) {
      crossOriginRequests.push(url);
    }
  });
  return { consoleErrors, crossOriginRequests };
}

async function waitForView(page: Page, timeout: number): Promise<void> {
  await page.waitForFunction(
    () => {
      const api = (window as unknown as { __whiteout?: WhiteoutDebug }).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout },
  );
}

async function readState(page: Page): Promise<{ tS: number; e: number; n: number }> {
  return page.evaluate(() => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    const view = api.getView();
    if (view === null) throw new Error('no view');
    return { tS: view.tS, e: view.pos.e, n: view.pos.n };
  });
}

test.describe.configure({ timeout: 120_000 });

test('A11: W on synthetic:flat for 10 s moves 14 m, pause freezes time, no errors', async ({
  page,
  baseURL,
}) => {
  const { consoleErrors, crossOriginRequests } = collectErrors(page, baseURL);

  await page.goto('/?debug=1&seed=synthetic:flat');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await waitForView(page, 60_000);

  await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    api.teleport(1600, 1600, 0);
  });

  const before = await readState(page);
  await page.keyboard.down('w');
  await page.waitForTimeout(10_000);
  await page.keyboard.up('w');
  const after = await readState(page);

  const elapsedSimS = after.tS - before.tS;
  const displacementM = Math.hypot(after.e - before.e, after.n - before.n);
  console.log(
    `A11 walk: elapsedSimS=${elapsedSimS.toFixed(4)} displacementM=${displacementM.toFixed(4)} expectedM=${(1.4 * elapsedSimS).toFixed(4)}`,
  );

  // Elapsed sim time is 10 s within 5 percent.
  expect(Math.abs(elapsedSimS - 10)).toBeLessThanOrEqual(0.5);
  // Displacement is 1.4 * elapsed sim time within 2 percent.
  const expectedM = 1.4 * elapsedSimS;
  expect(Math.abs(displacementM - expectedM) / expectedM).toBeLessThanOrEqual(0.02);

  // Pause via Escape freezes sim time; Resume advances it again.
  await page.keyboard.press('Escape');
  await expect(page.locator('#pause')).toBeVisible();
  const paused0 = await readState(page);
  await page.waitForTimeout(1000);
  const paused1 = await readState(page);
  console.log(`A11 pause: tS before=${paused0.tS.toFixed(4)} after1s=${paused1.tS.toFixed(4)}`);
  expect(paused1.tS).toBe(paused0.tS);

  await page.click('#resume');
  await expect(page.locator('#pause')).toBeHidden();
  await page.waitForTimeout(600);
  const resumed = await readState(page);
  console.log(`A11 resume: tS=${resumed.tS.toFixed(4)} (was ${paused1.tS.toFixed(4)})`);
  expect(resumed.tS).toBeGreaterThan(paused1.tS + 0.1);

  expect(consoleErrors).toEqual([]);
  expect(crossOriginRequests).toEqual([]);
});

test('P1-T09/T10: click-to-move walks to a target 20 m away via injected walkTarget', async ({
  page,
}) => {
  await page.goto('/?debug=1&seed=synthetic:flat');
  await page.click('#start');
  await waitForView(page, 60_000);

  const result = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    api.teleport(1600, 1600, 0);
    api.clickToMove(1600, 1620);
    const t0 = api.getView()?.tS ?? 0;
    api.advance(20);
    const view = api.getView();
    if (view === null) throw new Error('no view');
    return { e: view.pos.e, n: view.pos.n, dtS: view.tS - t0 };
  });
  const distM = Math.hypot(result.e - 1600, result.n - 1620);
  console.log(
    `click-to-move: pos=(${result.e.toFixed(3)}, ${result.n.toFixed(3)}) distM=${distM.toFixed(3)} dtS=${result.dtS.toFixed(3)}`,
  );
  expect(result.dtS).toBeCloseTo(20, 3);
  expect(distM).toBeLessThanOrEqual(1.5 + 1e-6);
});

test('P1-T12: compass HUD visible in run, C toggles sighting and readout', async ({ page }) => {
  await page.goto('/?debug=1&seed=synthetic:flat');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await expect(page.locator('#hud')).toBeHidden();

  await page.click('#start');
  await waitForView(page, 60_000);

  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#compass')).toBeVisible();
  await expect(page.locator('#compass')).not.toHaveClass(/compass--sighting/);

  await page.keyboard.down('c');
  await expect(page.locator('#compass')).toHaveClass(/compass--sighting/);
  await expect(page.locator('.compass__readout')).toHaveText(/^\d{3}$/);

  await page.keyboard.up('c');
  await expect(page.locator('#compass')).not.toHaveClass(/compass--sighting/);
});

test('A11: alpha seed renders a non-uniform frame with no errors', async ({ page, baseURL }) => {
  const { consoleErrors, crossOriginRequests } = collectErrors(page, baseURL);

  await page.goto('/?debug=1&seed=alpha');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await waitForView(page, 120_000);

  await page.evaluate(async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    }
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    api.renderNow();
  });

  const info = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    return api.rendererInfo();
  });
  console.log(`A11 alpha rendererInfo: ${JSON.stringify(info)}`);
  expect(info.calls).toBeGreaterThan(0);
  expect(info.visibleChunks).toBeGreaterThan(0);

  const luma = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    return api.lumaStats(0, 0, window.innerWidth, window.innerHeight);
  });
  console.log(`A11 alpha lumaStats: ${JSON.stringify(luma)}`);
  expect(luma.std).toBeGreaterThan(0.005);

  const screenshot = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    return api.screenshot();
  });
  expect(screenshot.startsWith('data:image/png;base64,')).toBe(true);

  // Debug startRun tears down the active run and starts the next seed.
  await page.evaluate(async () => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    api.setSeed('synthetic:flat');
    await api.startRun();
  });
  const restarted = await page.evaluate(() => {
    const api = (window as unknown as { __whiteout: WhiteoutDebug }).__whiteout;
    return { summary: api.getWorldSummary(), info: api.rendererInfo() };
  });
  console.log(`A11 restart: ${JSON.stringify(restarted)}`);
  expect(restarted.summary?.seedKey).toBe('synthetic:flat');
  expect(restarted.info.calls).toBeGreaterThan(0);

  expect(consoleErrors).toEqual([]);
  expect(crossOriginRequests).toEqual([]);
});
