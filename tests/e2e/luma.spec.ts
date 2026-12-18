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

      // Stand at the start cairn and look 30 degrees down at the lowland terrain.
      // (The world centre is high alpine rock/snow after the terrain retune.)
      api.teleport(summary.start.e, summary.start.n, 0);
      api.setPitch(-30);
      api.setVisibility(300);
      api.renderNow();
      const terrain = api.terrainLumaUnfogged();

      // Look up to the debug pitch limit (+70 deg, 35 deg above horizon at the
      // bottom of the frame) and sample a small top-centre box that can only be
      // pure fog background, regardless of terrain relief.
      api.setPitch(90);
      api.renderNow();
      const halfW = 40;
      const top = 16;
      const boxH = 40;
      const cx = window.innerWidth / 2;
      const fog = api.lumaStats(cx - halfW, top, cx + halfW, top + boxH);
      return { terrain, fog };
    });

    console.log(
      `A12 luma ${seed}: terrain mean=${result.terrain.mean.toFixed(4)} std=${result.terrain.std.toFixed(4)} ` +
        `fog mean=${result.fog.mean.toFixed(4)} std=${result.fog.std.toFixed(4)}`,
    );
    expect(result.terrain.mean, `${seed} unfogged terrain luma`).toBeGreaterThanOrEqual(0.22);
    expect(result.terrain.mean, `${seed} unfogged terrain luma`).toBeLessThanOrEqual(0.42);
    expect(result.terrain.std, `${seed} terrain visible in pose`).toBeGreaterThan(0);
    expect(result.fog.std, `${seed} fog box is pure background`).toBeLessThan(0.005);
    expect(result.fog.mean, `${seed} fog luma`).toBeGreaterThanOrEqual(0.7);
    expect(result.fog.mean, `${seed} fog luma`).toBeLessThanOrEqual(0.78);
  }
});
