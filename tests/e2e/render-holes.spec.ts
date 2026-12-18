import { expect, test } from '@playwright/test';

interface RenderHolesDebug {
  getView(): unknown | null;
  getWorldSummary(): { seedKey: string; start: { e: number; n: number } } | null;
  teleport(e: number, n: number, yawDeg: number): void;
  setPitch(pitchDeg: number): void;
  setVisibility(m: number): void;
  renderNow(): void;
  rendererInfo(): { calls: number; triangles: number; visibleChunks: number };
  countDarkPixels(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    threshold: number,
  ): number;
}

const SEEDS = ['alpha', 'bravo', 'charlie'] as const;
const DARK_THRESHOLD = 0.04;

async function waitForView(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const api = (window as unknown as { __whiteout?: RenderHolesDebug }).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout: 120_000 },
  );
}

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 240_000 });

for (const seed of SEEDS) {
  test(`render holes regression: ${seed} start, yaw 0/180, pitch -10, V 38/300`, async ({
    page,
    browserName,
  }) => {
    await page.goto(`/?debug=1&seed=${seed}`);
    await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
    await page.click('#start');
    await waitForView(page);

    for (const yawDeg of [0, 180]) {
      for (const visibilityM of [38, 300]) {
        const result = await page.evaluate(
          ({ yaw, vis, threshold }) => {
            const api = (window as unknown as { __whiteout: RenderHolesDebug }).__whiteout;
            const summary = api.getWorldSummary();
            if (summary === null) throw new Error('no world summary');
            api.teleport(summary.start.e, summary.start.n, yaw);
            api.setPitch(-10);
            api.setVisibility(vis);
            api.renderNow();
            api.renderNow();
            const info = api.rendererInfo();
            const dark = api.countDarkPixels(
              0,
              window.innerHeight / 2,
              window.innerWidth,
              window.innerHeight,
              threshold,
            );
            return { dark, info, e: summary.start.e, n: summary.start.n };
          },
          { yaw: yawDeg, vis: visibilityM, threshold: DARK_THRESHOLD },
        );
        console.log(
          `render-holes [${browserName}] ${seed} yaw=${yawDeg} V=${visibilityM}: ` +
            `dark=${result.dark} chunks=${result.info.visibleChunks} ` +
            `triangles=${result.info.triangles} calls=${result.info.calls} start=(${result.e}, ${result.n})`,
        );
        expect(result.info.visibleChunks).toBeGreaterThan(0);
        // Before the flat-normal guard, the near-clipped camera row rendered pure
        // black (~26% of the lower half). Any surviving near-black pixel indicates
        // a NaN/black fragment or hole, so require exactly zero.
        expect(result.dark).toBe(0);
      }
    }
  });
}
