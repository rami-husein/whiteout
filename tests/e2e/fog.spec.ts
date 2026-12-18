import { expect, type Page, test } from '@playwright/test';

interface Luma {
  mean: number;
  std: number;
}

interface FogDebug {
  getView(): { eyeU: number } | null;
  teleport(e: number, n: number, yawDeg: number): void;
  setPitch(pitchDeg: number): void;
  setVisibility(m: number): void;
  addTestBox(
    e: number,
    n: number,
    u: number,
    sizeM: number,
    hsl: [number, number, number],
  ): string;
  clearTestBoxes(): void;
  projectToScreen(e: number, n: number, u: number): { x: number; y: number };
  lumaStats(x0: number, y0: number, x1: number, y1: number): Luma;
  renderNow(): void;
}

interface BoxSample {
  meanA: number;
  meanB: number;
  posA: { x: number; y: number };
  posB: { x: number; y: number };
}

async function waitForView(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const api = (window as unknown as { __whiteout?: FogDebug }).__whiteout;
      return api !== undefined && api.getView() !== null;
    },
    undefined,
    { timeout: 60_000 },
  );
}

async function measureFogScene(page: Page, url: string): Promise<BoxSample> {
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await waitForView(page);

  return page.evaluate(() => {
    const api = (window as unknown as { __whiteout: FogDebug }).__whiteout;
    api.teleport(1600, 1600, 0);
    api.setPitch(0);
    api.setVisibility(38);
    const view = api.getView();
    if (view === null) throw new Error('no view');
    const eyeU = view.eyeU;
    const distM = 30;
    const toRad = Math.PI / 180;
    const a = { e: 1600 + distM * Math.sin(0 * toRad), n: 1600 + distM * Math.cos(0 * toRad) };
    const b = { e: 1600 + distM * Math.sin(30 * toRad), n: 1600 + distM * Math.cos(30 * toRad) };
    api.clearTestBoxes();
    api.addTestBox(a.e, a.n, eyeU, 2, [0, 0, 0.1]);
    api.addTestBox(b.e, b.n, eyeU, 2, [0, 0, 0.1]);
    api.renderNow();
    const posA = api.projectToScreen(a.e, a.n, eyeU);
    const posB = api.projectToScreen(b.e, b.n, eyeU);
    const half = 3;
    const lumaA = api.lumaStats(posA.x - half, posA.y - half, posA.x + half, posA.y + half);
    const lumaB = api.lumaStats(posB.x - half, posB.y - half, posB.x + half, posB.y + half);
    return { meanA: lumaA.mean, meanB: lumaB.mean, posA, posB };
  });
}

test.describe.configure({ timeout: 120_000 });

test('A8 fog patch: equal 30 m radial boxes differ by <= 2% luma (and nofogpatch control)', async ({
  page,
  browserName,
}) => {
  const patched = await measureFogScene(page, '/?debug=1&seed=synthetic:flat');
  const relDiff = Math.abs(patched.meanA - patched.meanB) / patched.meanA;
  console.log(
    `A8 fog [${browserName}] patched: meanA=${patched.meanA.toFixed(4)} meanB=${patched.meanB.toFixed(4)} ` +
      `relDiff=${(relDiff * 100).toFixed(2)}% posA=(${patched.posA.x.toFixed(1)}, ${patched.posA.y.toFixed(1)}) ` +
      `posB=(${patched.posB.x.toFixed(1)}, ${patched.posB.y.toFixed(1)})`,
  );
  expect(relDiff).toBeLessThanOrEqual(0.02);

  // Control: skip the radial depth patch at startup (debug only). Reported, not asserted.
  const unpatched = await measureFogScene(
    page,
    '/?debug=1&seed=synthetic:flat&nofogpatch=1',
  );
  const controlDiff = Math.abs(unpatched.meanA - unpatched.meanB) / unpatched.meanA;
  console.log(
    `A8 fog [${browserName}] nofogpatch control: meanA=${unpatched.meanA.toFixed(4)} ` +
      `meanB=${unpatched.meanB.toFixed(4)} relDiff=${(controlDiff * 100).toFixed(2)}%`,
  );
});
