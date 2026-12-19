import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';

interface Vec2 {
  e: number;
  n: number;
}

interface FixView {
  tS: number;
  mark: Vec2;
  truth: Vec2;
}

interface SimViewDebug {
  tS: number;
  pos: Vec2;
  eyeU: number;
  yawRad: number;
  mapOpen: boolean;
  fixes: FixView[];
}

interface SheetInfo {
  open: boolean;
  full: boolean;
  view: {
    centerE: number;
    centerN: number;
    pxPerM: number;
    widthPx: number;
    heightPx: number;
    dpr: number;
  } | null;
  rect: { x: number; y: number; width: number; height: number } | null;
  renderCount: number;
}

interface SheetDebugApi {
  getView(): SimViewDebug | null;
  getWorldSummary(): { start: Vec2; hut: Vec2; seedKey: string } | null;
  teleport(e: number, n: number, yawDeg: number): void;
  renderNow(): void;
  setSeed(key: string): void;
  startRun(): Promise<void>;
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
  lumaStats(x0: number, y0: number, x1: number, y1: number): { mean: number; std: number };
  countDarkPixels(x0: number, y0: number, x1: number, y1: number, threshold: number): number;
  mapTest: {
    rulerText(): string | null;
    ruler(): { a: Vec2; b: Vec2 | null } | null;
    sheetInfo(): SheetInfo | null;
    sheetScreenPoint(e: number, n: number): { x: number; y: number } | null;
    sheetHash(): Promise<string>;
  };
}

const OUT_DIR = fileURLToPath(new URL('../../docs/playtests/p2/', import.meta.url));
const FLAT_HEIGHT_M = 50;
const RAD_TO_DEG = 180 / Math.PI;

test.describe.configure({ timeout: 300_000 });

async function waitForView(page: Page, timeout = 60_000): Promise<void> {
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __whiteout?: SheetDebugApi };
      return w.__whiteout !== undefined && w.__whiteout.getView() !== null;
    },
    undefined,
    { timeout },
  );
}

async function startFlat(page: Page, extraQuery = ''): Promise<void> {
  await page.goto(`/?debug=1&seed=synthetic:flat${extraQuery}`);
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await waitForView(page);
}

async function openSheet(page: Page): Promise<SheetInfo> {
  await page.keyboard.press('m');
  await page.waitForTimeout(220);
  const info = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return w.__whiteout.mapTest.sheetInfo();
  });
  if (info === null || !info.open) throw new Error('map sheet did not open');
  return info;
}

async function projectBox(page: Page, box: Vec2 & { u: number }): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ({ e, n, u }) => {
      const w = window as unknown as { __whiteout: SheetDebugApi };
      return w.__whiteout.projectToScreen(e, n, u);
    },
    box,
  );
}

function wrapDeg180(deg: number): number {
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

test('P2-A6 sheet: horizon recentres to 0.21 H, W is ignored, closing restores 0.5 H', async ({
  page,
  browserName,
}) => {
  await startFlat(page);
  await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    w.__whiteout.teleport(1600, 1600, 0);
    w.__whiteout.renderNow();
  });

  const view0 = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const v = w.__whiteout.getView();
    if (v === null) throw new Error('no view');
    const id = w.__whiteout.addTestBox(1600, 1630, v.eyeU, 2, [10, 0.5, 0.5]);
    return { id, eyeU: v.eyeU };
  });
  expect(view0.id).toContain('testbox');
  const box = { e: 1600, n: 1630, u: view0.eyeU };
  const dims = await page.evaluate(() => ({
    W: window.innerWidth,
    H: window.innerHeight,
  }));

  await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    w.__whiteout.renderNow();
  });
  const closedBefore = await projectBox(page, box);
  expect(Math.abs(closedBefore.y - 0.5 * dims.H)).toBeLessThanOrEqual(0.03 * dims.H);

  const info = await openSheet(page);
  expect(info.full).toBe(false);
  expect(info.rect).not.toBeNull();
  expect(info.rect?.height ?? 0).toBeCloseTo(0.58 * dims.H, 0);
  expect(Math.abs((info.rect?.height ?? 0) - 0.58 * dims.H)).toBeLessThanOrEqual(2);

  const openY = (await projectBox(page, box)).y;
  const openFrac = openY / dims.H;
  console.log(
    `P2-A6 [${browserName}] open horizon y=${openY.toFixed(2)} of ${dims.H} (${(openFrac * 100).toFixed(2)}%, target 21%)`,
  );
  expect(openY).toBeGreaterThanOrEqual(0.18 * dims.H);
  expect(openY).toBeLessThanOrEqual(0.24 * dims.H);

  // Full-screen toggle (F) keeps the sheet open and covers the window.
  await page.keyboard.press('f');
  await page.waitForTimeout(80);
  const fullInfo = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return w.__whiteout.mapTest.sheetInfo();
  });
  expect(fullInfo?.full).toBe(true);
  expect(Math.abs((fullInfo?.rect?.height ?? 0) - dims.H)).toBeLessThanOrEqual(2);
  await page.keyboard.press('f');
  await page.waitForTimeout(80);
  const backInfo = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return w.__whiteout.mapTest.sheetInfo();
  });
  expect(backInfo?.full).toBe(false);
  expect(Math.abs((backInfo?.rect?.height ?? 0) - 0.58 * dims.H)).toBeLessThanOrEqual(2);

  const before = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const v = w.__whiteout.getView();
    if (v === null) throw new Error('no view');
    return { tS: v.tS, pos: v.pos, mapOpen: v.mapOpen };
  });
  expect(before.mapOpen).toBe(true);
  await page.keyboard.down('w');
  await page.waitForTimeout(5000);
  await page.keyboard.up('w');
  const after = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const v = w.__whiteout.getView();
    if (v === null) throw new Error('no view');
    return { tS: v.tS, pos: v.pos, mapOpen: v.mapOpen };
  });
  console.log(
    `P2-A6 [${browserName}] W while open: posBefore=(${before.pos.e},${before.pos.n}) ` +
      `posAfter=(${after.pos.e},${after.pos.n}) dtS=${(after.tS - before.tS).toFixed(3)}`,
  );
  expect(after.pos.e).toBeCloseTo(before.pos.e, 6);
  expect(after.pos.n).toBeCloseTo(before.pos.n, 6);
  expect(after.tS - before.tS).toBeGreaterThan(4);

  await page.keyboard.press('m');
  await page.waitForTimeout(220);
  const closed = await projectBox(page, box);
  console.log(
    `P2-A6 [${browserName}] closed horizon y=${closed.y.toFixed(2)} (${((closed.y / dims.H) * 100).toFixed(2)}%)`,
  );
  expect(Math.abs(closed.y - 0.5 * dims.H)).toBeLessThanOrEqual(0.03 * dims.H);
});

test('P2.5 sheet pixel view: top band keeps showing the world and a test box is visible at ~0.21 H', async ({
  page,
  browserName,
}) => {
  await page.goto('/?debug=1&seed=alpha');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await waitForView(page, 120_000);
  await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const summary = w.__whiteout.getWorldSummary();
    if (summary === null) throw new Error('no world summary');
    w.__whiteout.teleport(summary.start.e, summary.start.n, 0);
  });
  await openSheet(page);
  await page.waitForTimeout(250);

  const result = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const post = w.__whiteout;
    const summary = post.getWorldSummary();
    const view = post.getView();
    if (summary === null || view === null) throw new Error('no run state');
    const W = window.innerWidth;
    const H = window.innerHeight;
    const topBand = post.lumaStats(0, 0, W, 0.42 * H);
    const darkPixels = post.countDarkPixels(0, 0, W, 0.42 * H, 0.04);

    // Test box dead ahead at eye height, 30 m north of the start cairn.
    const boxE = summary.start.e;
    const boxN = summary.start.n + 30;
    post.addTestBox(boxE, boxN, view.eyeU, 4, [0, 0, 0.05]);
    post.renderNow();
    const projected = post.projectToScreen(boxE, boxN, view.eyeU);
    const px = Math.round(projected.x);
    const py = Math.round(projected.y);
    const boxLuma = post.lumaStats(px - 1, py - 1, px + 1, py + 1).mean;
    const leftLuma = post.lumaStats(px - 60, py - 1, px - 58, py + 1).mean;
    const rightLuma = post.lumaStats(px + 58, py - 1, px + 60, py + 1).mean;
    const aboveLuma = post.lumaStats(px - 1, py - 60, px + 1, py - 58).mean;
    post.clearTestBoxes();
    post.renderNow();

    return {
      W,
      H,
      topBand,
      darkPixels,
      projected,
      boxLuma,
      leftLuma,
      rightLuma,
      aboveLuma,
    };
  });

  console.log(
    `P2.5 pixels [${browserName}] topBandMean=${result.topBand.mean.toFixed(4)} ` +
      `topBandStd=${result.topBand.std.toFixed(4)} dark(<0.04)=${result.darkPixels} ` +
      `boxY=${result.projected.y.toFixed(2)}/${result.H} (${((result.projected.y / result.H) * 100).toFixed(2)}%) ` +
      `boxLuma=${result.boxLuma.toFixed(4)} surrounds=${result.leftLuma.toFixed(4)},` +
      `${result.rightLuma.toFixed(4)},${result.aboveLuma.toFixed(4)}`,
  );
  expect(result.topBand.mean).toBeGreaterThan(0.3);
  expect(result.darkPixels).toBe(0);
  expect(result.projected.y).toBeGreaterThanOrEqual(0.18 * result.H);
  expect(result.projected.y).toBeLessThanOrEqual(0.24 * result.H);
  const surroundingMin = Math.min(result.leftLuma, result.rightLuma, result.aboveLuma);
  expect(result.boxLuma).toBeLessThan(surroundingMin - 0.005);
});

test('P2-A7 fixes via the sheet UI: 13 placements store 12, truth matches pos, Backspace removes last', async ({
  page,
  browserName,
}) => {
  await startFlat(page);
  await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    w.__whiteout.teleport(1600, 1600, 0);
  });
  await openSheet(page);

  const rect = await page.evaluate(() => {
    const el = document.getElementById('map-sheet-canvas');
    if (el === null) throw new Error('no map sheet canvas');
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });
  const countBefore = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return w.__whiteout.mapTest.sheetInfo()?.renderCount ?? 0;
  });

  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 13; i++) {
    const fx = 0.15 + (i % 5) * 0.17;
    const fy = 0.25 + Math.floor(i / 5) * 0.27;
    const point = {
      x: rect.left + rect.width * fx,
      y: rect.top + rect.height * fy,
    };
    points.push(point);
    await page.mouse.move(point.x, point.y);
    await page.keyboard.press('p');
    if (i < 12) {
      await page.waitForFunction(
        (expected) => {
          const w = window as unknown as { __whiteout?: SheetDebugApi };
          return (w.__whiteout?.getView()?.fixes.length ?? 0) >= expected;
        },
        i + 1,
        { timeout: 5000 },
      );
    }
  }
  await page.waitForTimeout(180);

  const twelve = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const v = w.__whiteout.getView();
    if (v === null) throw new Error('no view');
    return {
      fixes: v.fixes,
      pos: v.pos,
      renderCount: w.__whiteout.mapTest.sheetInfo()?.renderCount ?? 0,
    };
  });
  console.log(
    `P2-A7 [${browserName}] 13 placements -> fixes=${twelve.fixes.length} ` +
      `pos=(${twelve.pos.e},${twelve.pos.n}) renderCount delta=${twelve.renderCount - countBefore}`,
  );
  expect(twelve.fixes.length).toBe(12);
  expect(twelve.renderCount).toBeGreaterThan(countBefore);
  for (const fix of twelve.fixes) {
    expect(fix.truth.e).toBeCloseTo(twelve.pos.e, 2);
    expect(fix.truth.n).toBeCloseTo(twelve.pos.n, 2);
    expect(Math.hypot(fix.truth.e - twelve.pos.e, fix.truth.n - twelve.pos.n)).toBeLessThan(0.01);
  }
  // Clicks mapped to distinct map marks.
  const marks = twelve.fixes.map((f) => `${f.mark.e.toFixed(2)},${f.mark.n.toFixed(2)}`);
  expect(new Set(marks).size).toBe(12);

  await page.keyboard.press('Backspace');
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __whiteout?: SheetDebugApi };
      return w.__whiteout?.getView()?.fixes.length === 11;
    },
    undefined,
    { timeout: 5000 },
  );
  const eleven = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const v = w.__whiteout.getView();
    return v === null ? null : { len: v.fixes.length, last: v.fixes[10]?.mark ?? null };
  });
  expect(eleven?.len).toBe(11);
  expect(eleven?.last).not.toBeNull();
});

test('P2-A7 double click also places a fix', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'chromium only');
  await startFlat(page);
  await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    w.__whiteout.teleport(1600, 1600, 0);
  });
  await openSheet(page);
  const rect = await page.evaluate(() => {
    const el = document.getElementById('map-sheet-canvas');
    if (el === null) throw new Error('no map sheet canvas');
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * 0.4, y: r.top + r.height * 0.5 };
  });
  await page.mouse.dblclick(rect.x, rect.y);
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __whiteout?: SheetDebugApi };
      return w.__whiteout?.getView()?.fixes.length === 1;
    },
    undefined,
    { timeout: 5000 },
  );
  const len = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return w.__whiteout.getView()?.fixes.length ?? 0;
  });
  expect(len).toBe(1);
});

test('P2-A5 ruler in the sheet: hold R, 100 m north-south, third click restarts, right click cancels', async ({
  page,
  browserName,
}) => {
  await startFlat(page);
  await openSheet(page);

  const pts = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return {
      a: w.__whiteout.mapTest.sheetScreenPoint(1600, 1650),
      b: w.__whiteout.mapTest.sheetScreenPoint(1600, 1550),
    };
  });
  expect(pts.a).not.toBeNull();
  expect(pts.b).not.toBeNull();
  if (pts.a === null || pts.b === null) return;
  expect(Math.abs(pts.a.x - pts.b.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(Math.abs(pts.a.y - pts.b.y) - 100)).toBeLessThanOrEqual(1);

  await page.keyboard.down('r');
  await page.waitForTimeout(40);
  await page.mouse.click(pts.a.x, pts.a.y);
  await page.waitForTimeout(60);
  const afterA = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return w.__whiteout.mapTest.rulerText();
  });
  expect(afterA).toBeNull();

  await page.mouse.click(pts.b.x, pts.b.y);
  await page.waitForTimeout(80);
  const text = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return w.__whiteout.mapTest.rulerText();
  });
  console.log(`P2-A5 [${browserName}] ruler text="${text}"`);
  expect(text).not.toBeNull();
  expect(text).toContain('100 m');
  expect(text).toMatch(/(000|180)°/);

  // Third click starts over (new A, no B).
  await page.mouse.click(pts.a.x + 8, pts.a.y + 4);
  await page.waitForTimeout(80);
  const reset = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return { ruler: w.__whiteout.mapTest.ruler(), text: w.__whiteout.mapTest.rulerText() };
  });
  expect(reset.ruler).not.toBeNull();
  expect(reset.ruler?.b).toBeNull();
  expect(reset.text).toBeNull();

  // Right click cancels.
  await page.mouse.click(pts.a.x, pts.a.y, { button: 'right' });
  await page.waitForTimeout(80);
  const cancelled = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return { ruler: w.__whiteout.mapTest.ruler(), text: w.__whiteout.mapTest.rulerText() };
  });
  expect(cancelled.ruler).toBeNull();
  expect(cancelled.text).toBeNull();
  await page.keyboard.up('r');
});

test('P2.5 arrow keys while open turn yaw at 60 deg/s (10 percent)', async ({
  page,
  browserName,
}) => {
  await startFlat(page);
  await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    w.__whiteout.teleport(1600, 1600, 0);
  });
  await openSheet(page);
  await page.waitForTimeout(100);

  // Capture sim time and yaw inside the page on the key events themselves so
  // driver round-trip latency after keyup cannot dilute the measured rate.
  async function measureHold(code: string, holdMs: number): Promise<{
    dYawDeg: number;
    dtS: number;
    rateDegPerS: number;
  }> {
    await page.evaluate((targetCode) => {
      const w = window as unknown as {
        __whiteout: SheetDebugApi;
        __arrowProbe?: {
          down?: { tS: number; yawRad: number };
          up?: { tS: number; yawRad: number };
        };
      };
      w.__arrowProbe = {};
      const capture = (kind: 'down' | 'up') => (event: KeyboardEvent): void => {
        if (event.code !== targetCode) return;
        const v = w.__whiteout.getView();
        if (v === null) return;
        if (w.__arrowProbe !== undefined) {
          w.__arrowProbe[kind] = { tS: v.tS, yawRad: v.yawRad };
        }
      };
      window.addEventListener('keydown', capture('down'), { once: true });
      window.addEventListener('keyup', capture('up'), { once: true });
    }, code);
    await page.keyboard.down(code);
    await page.waitForTimeout(holdMs);
    await page.keyboard.up(code);
    const probe = await page.evaluate(() => {
      const w = window as unknown as {
        __arrowProbe?: {
          down?: { tS: number; yawRad: number };
          up?: { tS: number; yawRad: number };
        };
      };
      return w.__arrowProbe ?? {};
    });
    if (probe.down === undefined || probe.up === undefined) {
      throw new Error(`missing arrow probe samples for ${code}`);
    }
    const dtS = probe.up.tS - probe.down.tS;
    const dYawDeg = wrapDeg180((probe.up.yawRad - probe.down.yawRad) * RAD_TO_DEG);
    return { dYawDeg, dtS, rateDegPerS: dYawDeg / dtS };
  }

  const right = await measureHold('ArrowRight', 1000);
  console.log(
    `P2.5 [${browserName}] ArrowRight: dYaw=${right.dYawDeg.toFixed(2)} deg dtS=${right.dtS.toFixed(3)} rate=${right.rateDegPerS.toFixed(2)} deg/s`,
  );
  expect(right.dtS).toBeGreaterThan(0.5);
  expect(Math.abs(right.rateDegPerS - 60) / 60).toBeLessThanOrEqual(0.1);

  const left = await measureHold('ArrowLeft', 500);
  console.log(
    `P2.5 [${browserName}] ArrowLeft: dYaw=${left.dYawDeg.toFixed(2)} deg dtS=${left.dtS.toFixed(3)} rate=${left.rateDegPerS.toFixed(2)} deg/s`,
  );
  expect(left.dtS).toBeGreaterThan(0.25);
  expect(Math.abs(left.rateDegPerS + 60) / 60).toBeLessThanOrEqual(0.1);
});

test('P2-A4 in the real sheet: teleporting leaves the sheet canvas byte-identical and idle does not redraw', async ({
  page,
  browserName,
}) => {
  await startFlat(page);
  await openSheet(page);
  await page.waitForTimeout(120);

  const result = await page.evaluate(async () => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const post = w.__whiteout;
    const frame = (): Promise<void> =>
      new Promise((resolve) => {
        requestAnimationFrame(() => resolve());
      });
    await frame();
    await frame();
    const hashA = await post.mapTest.sheetHash();
    const infoA = post.mapTest.sheetInfo();
    post.teleport(2400, 2300, 137);
    await frame();
    await frame();
    const hashB = await post.mapTest.sheetHash();
    const infoB = post.mapTest.sheetInfo();
    await new Promise((resolve) => setTimeout(resolve, 500));
    const infoC = post.mapTest.sheetInfo();
    return { hashA, hashB, infoA, infoB, infoC };
  });
  console.log(
    `P2-A4 sheet [${browserName}] hashA=${result.hashA.slice(0, 16)}... hashB=${result.hashB.slice(0, 16)}... ` +
      `renderCounts=${result.infoA?.renderCount},${result.infoB?.renderCount},${result.infoC?.renderCount}`,
  );
  expect(result.hashA).toHaveLength(64);
  expect(result.hashB).toBe(result.hashA);
  expect(result.infoB?.renderCount).toBe(result.infoA?.renderCount);
  expect(result.infoC?.renderCount).toBe(result.infoB?.renderCount);
});

test('P2.5 elevation assist: Alt shows height under cursor only with ?assist=1', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'Alt key hold is unreliable in headless WebKit');
  await startFlat(page, '&assist=1');
  await openSheet(page);
  const point = await page.evaluate(() => {
    const el = document.getElementById('map-sheet-canvas');
    if (el === null) throw new Error('no map sheet canvas');
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(point.x, point.y);
  await page.keyboard.down('Alt');
  await page.waitForTimeout(120);
  await expect(page.locator('#map-elevation')).toBeVisible();
  await expect(page.locator('#map-elevation')).toHaveText(`${FLAT_HEIGHT_M} m`);
  console.log(
    `P2.5 [${browserName}] elevation tooltip="${await page.locator('#map-elevation').textContent()}"`,
  );
  await page.keyboard.up('Alt');
  await page.waitForTimeout(80);
  await expect(page.locator('#map-elevation')).toBeHidden();
});

test('P2-T08 sheet screenshots (information)', async ({ page, browserName }) => {
  test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to generate playtest screenshots');
  test.skip(browserName !== 'chromium', 'chromium only');
  mkdirSync(OUT_DIR, { recursive: true });

  await page.goto('/?debug=1&seed=alpha');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await page.click('#start');
  await waitForView(page, 120_000);
  await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const summary = w.__whiteout.getWorldSummary();
    if (summary === null) throw new Error('no world summary');
    w.__whiteout.teleport(summary.start.e, summary.start.n, 0);
  });
  await openSheet(page);
  await page.waitForTimeout(250);

  const start = await page.evaluate(() => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    const summary = w.__whiteout.getWorldSummary();
    if (summary === null) throw new Error('no summary');
    return summary.start;
  });

  // Two pencil fixes near the start cairn.
  const fixPoints = await page.evaluate((s) => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return [
      w.__whiteout.mapTest.sheetScreenPoint(s.e + 70, s.n + 60),
      w.__whiteout.mapTest.sheetScreenPoint(s.e - 90, s.n + 40),
    ];
  }, start);
  for (let i = 0; i < fixPoints.length; i++) {
    const p = fixPoints[i];
    if (p === null) continue;
    await page.mouse.move(p.x, p.y);
    await page.keyboard.press('p');
    await page.waitForFunction(
      (expected) => {
        const w = window as unknown as { __whiteout?: SheetDebugApi };
        return (w.__whiteout?.getView()?.fixes.length ?? 0) >= expected;
      },
      i + 1,
      { timeout: 5000 },
    );
  }

  // Ruler measurement across the start area.
  const rulerPoints = await page.evaluate((s) => {
    const w = window as unknown as { __whiteout: SheetDebugApi };
    return [
      w.__whiteout.mapTest.sheetScreenPoint(s.e - 110, s.n - 80),
      w.__whiteout.mapTest.sheetScreenPoint(s.e + 110, s.n + 50),
    ];
  }, start);
  await page.keyboard.down('r');
  for (const p of rulerPoints) {
    if (p !== null) await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(40);
  }
  await page.keyboard.up('r');
  await page.mouse.move(10, 10);
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${OUT_DIR}sheet-open.png` });
  console.log('P2-T08 screenshot: sheet-open.png');

  await page.keyboard.press('f');
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${OUT_DIR}sheet-full.png` });
  console.log('P2-T08 screenshot: sheet-full.png');
});
