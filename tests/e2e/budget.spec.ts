import { expect, type Page, test } from '@playwright/test';

interface WorldSummary {
  seedKey: string;
  start: { e: number; n: number };
  hut: { e: number; n: number };
}

interface BudgetDebug {
  getView(): unknown | null;
  getWorldSummary(): WorldSummary | null;
  heightAt(e: number, n: number): number;
  teleport(e: number, n: number, yawDeg: number): void;
  setPitch(pitchDeg: number): void;
  setVisibility(m: number): void;
  renderNow(): void;
  rendererInfo(): { calls: number; triangles: number; visibleChunks: number };
}

interface Pose {
  name: string;
  e: number;
  n: number;
  yawDeg: number;
}

const SEEDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'] as const;

async function waitForView(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const api = (window as unknown as { __whiteout?: BudgetDebug }).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout: 120_000 },
  );
}

test.describe.configure({ timeout: 180_000 });

for (const seed of SEEDS) {
  test(`A9 render budget: ${seed} at V=38 m`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'chromium only');

    await page.goto(`/?debug=1&seed=${seed}`);
    await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
    await page.click('#start');
    await waitForView(page);

    const poses = await page.evaluate((): Pose[] => {
      const api = (window as unknown as { __whiteout: BudgetDebug }).__whiteout;
      const summary = api.getWorldSummary();
      if (summary === null) throw new Error('no world summary');
      let centreE = 1600;
      let centreN = 1600;
      if (!(api.heightAt(centreE, centreN) > 0)) {
        let found = false;
        for (let r = 20; r <= 800 && !found; r += 20) {
          for (let k = 0; k < 16; k++) {
            const a = (k * Math.PI) / 8;
            const e = 1600 + Math.sin(a) * r;
            const n = 1600 + Math.cos(a) * r;
            if (e > 0 && e < 3200 && n > 0 && n < 3200 && api.heightAt(e, n) > 0) {
              centreE = e;
              centreN = n;
              found = true;
              break;
            }
          }
        }
      }
      return [
        { name: 'start', e: summary.start.e, n: summary.start.n, yawDeg: 0 },
        { name: 'centre', e: centreE, n: centreN, yawDeg: 90 },
        { name: 'hut', e: summary.hut.e, n: summary.hut.n, yawDeg: 225 },
      ];
    });

    for (const pose of poses) {
      const info = await page.evaluate((p: Pose) => {
        const api = (window as unknown as { __whiteout: BudgetDebug }).__whiteout;
        api.teleport(p.e, p.n, p.yawDeg);
        api.setPitch(0);
        api.setVisibility(38);
        api.renderNow();
        api.renderNow();
        return api.rendererInfo();
      }, pose);
      console.log(
        `A9 budget ${seed} ${pose.name}: calls=${info.calls} triangles=${info.triangles} visibleChunks=${info.visibleChunks}`,
      );
      expect(info.calls).toBeGreaterThan(0);
      expect(info.calls).toBeLessThanOrEqual(150);
      expect(info.triangles).toBeLessThanOrEqual(250_000);
      expect(info.visibleChunks).toBeLessThanOrEqual(25);
    }
  });
}
