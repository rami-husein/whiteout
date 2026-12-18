import { expect, type Page, test } from '@playwright/test';

interface Luma {
  mean: number;
  std: number;
}

interface LumaDebug {
  getView(): { eyeU: number; visibilityM: number } | null;
  getWorldSummary(): {
    seedKey: string;
    start: { e: number; n: number };
  } | null;
  heightAt(e: number, n: number): number;
  teleport(e: number, n: number, yawDeg: number): void;
  setPitch(pitchDeg: number): void;
  setVisibility(m: number): void;
  terrainLumaUnfogged(): Luma;
  lumaStats(x0: number, y0: number, x1: number, y1: number): Luma;
  renderNow(): void;
}

const SEEDS = ['alpha', 'bravo', 'charlie'] as const;

async function waitForView(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const api = (window as unknown as { __whiteout?: LumaDebug }).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout: 120_000 },
  );
}

test.describe.configure({ timeout: 180_000 });

test('A12 luma proxy: unfogged terrain 0.22-0.42, fog 0.70-0.78', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'chromium only');

  for (const seed of SEEDS) {
    await page.goto(`/?debug=1&seed=${seed}`);
    await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
    await page.click('#start');
    await waitForView(page);

    const result = await page.evaluate(() => {
      const api = (window as unknown as { __whiteout: LumaDebug }).__whiteout;
      const summary = api.getWorldSummary();
      if (summary === null) throw new Error('no world summary');

      // Stand on the centre when it is land, otherwise at the start cairn.
      let e = 1600;
      let n = 1600;
      if (!(api.heightAt(e, n) > 0)) {
        e = summary.start.e;
        n = summary.start.n;
      }
      api.teleport(e, n, 0);
      api.setPitch(-30);
      api.setVisibility(300);
      api.renderNow();
      const terrain = api.terrainLumaUnfogged();

      // Look up 30 degrees: upper third of the frame is pure fog background.
      api.setPitch(30);
      api.renderNow();
      const fog = api.lumaStats(0, 0, window.innerWidth, window.innerHeight / 3);
      return { terrain, fog };
    });

    console.log(
      `A12 luma ${seed}: terrain mean=${result.terrain.mean.toFixed(4)} std=${result.terrain.std.toFixed(4)} ` +
        `fog mean=${result.fog.mean.toFixed(4)} std=${result.fog.std.toFixed(4)}`,
    );
    expect(result.terrain.mean, `${seed} unfogged terrain luma`).toBeGreaterThanOrEqual(0.22);
    expect(result.terrain.mean, `${seed} unfogged terrain luma`).toBeLessThanOrEqual(0.42);
    expect(result.fog.mean, `${seed} fog luma`).toBeGreaterThanOrEqual(0.7);
    expect(result.fog.mean, `${seed} fog luma`).toBeLessThanOrEqual(0.78);
  }
});
