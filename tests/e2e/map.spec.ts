import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from '@playwright/test';

interface MapBox {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  kind: string;
  priority: number;
  featureId?: string;
}

interface MapStats {
  visibleContourLines: number;
  labelsPlaced: number;
  labelsDropped: number;
  byKind: Record<string, number>;
}

interface MapLabels {
  boxes: MapBox[];
  summitNames: string[];
  hutNames: string[];
}

interface MapTestDebug {
  getView(): { pos: { e: number; n: number } } | null;
  getWorldSummary(): {
    seedKey: string;
    start: { e: number; n: number };
    hut: { e: number; n: number };
  } | null;
  teleport(e: number, n: number, yawDeg: number): void;
  setSeed(key: string): void;
  startRun(): Promise<void>;
  mapTest: {
    open(
      seedKey: string,
      view?: {
        centerE?: number;
        centerN?: number;
        pxPerM?: number;
        widthPx?: number;
        heightPx?: number;
        dpr?: number;
      },
    ): Promise<MapStats>;
    renderHash(): Promise<string>;
    labels(): MapLabels;
    timeRender(n?: number): number;
  };
}

const OUT_DIR = fileURLToPath(new URL('../../docs/playtests/p2/', import.meta.url));
const SEEDS = ['alpha', 'bravo', 'charlie'] as const;

function boxesOverlap(a: MapBox, b: MapBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

async function waitForApi(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as { __whiteout?: MapTestDebug }).__whiteout !== undefined,
    undefined,
    { timeout: 60_000 },
  );
}

test.describe.configure({ timeout: 300_000 });

test('P2-A4 map isolation: teleporting the player leaves the canvas byte-identical', async ({
  page,
  browserName,
}) => {
  await page.goto('/?debug=1&seed=alpha');
  await expect(page.getByRole('heading', { name: 'WHITEOUT' })).toBeVisible();
  await waitForApi(page);

  const result = await page.evaluate(async () => {
    const api = (window as unknown as { __whiteout: MapTestDebug }).__whiteout;
    api.setSeed('alpha');
    await api.startRun();
    const deadline = performance.now() + 25_000;
    while (api.getView() === null) {
      if (performance.now() > deadline) throw new Error('run did not start');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const summary = api.getWorldSummary();
    if (summary === null) throw new Error('no world summary');
    const a = summary.start;
    const b = summary.hut;

    api.teleport(a.e, a.n, 0);
    await api.mapTest.open('alpha');
    const hashA = await api.mapTest.renderHash();

    api.teleport(b.e, b.n, 137);
    await api.mapTest.open('alpha');
    const hashB = await api.mapTest.renderHash();

    return { hashA, hashB, a, b };
  });

  console.log(
    `P2-A4 [${browserName}] A=(${result.a.e},${result.a.n}) B=(${result.b.e},${result.b.n}) ` +
      `hashA=${result.hashA.slice(0, 16)}... hashB=${result.hashB.slice(0, 16)}...`,
  );
  expect(result.hashA).toHaveLength(64);
  expect(result.hashB).toBe(result.hashA);
});

test('P2-A8 @perf map redraw time at zoom 1, 0.3 and 3', async ({ page, browserName }) => {
  await page.goto('/?debug=1&seed=alpha');
  await waitForApi(page);

  const measurements = await page.evaluate(async () => {
    const api = (window as unknown as { __whiteout: MapTestDebug }).__whiteout;
    const out: { zoom: number; medianMs: number; stats: MapStats }[] = [];
    for (const zoom of [1, 0.3, 3]) {
      const stats = await api.mapTest.open('alpha', {
        centerE: 1600,
        centerN: 1600,
        pxPerM: zoom,
        widthPx: 1920,
        heightPx: 1080,
        dpr: 1,
      });
      const medianMs = api.mapTest.timeRender(20);
      out.push({ zoom, medianMs, stats });
    }
    return out;
  });

  for (const m of measurements) {
    console.log(
      `P2-A8 [${browserName}] zoom=${m.zoom} median=${m.medianMs.toFixed(2)} ms ` +
        `contours=${m.stats.visibleContourLines} labels=${m.stats.labelsPlaced} ` +
        `dropped=${m.stats.labelsDropped}`,
    );
  }
  const atZoom1 = measurements.find((m) => m.zoom === 1);
  expect(atZoom1).toBeDefined();
  expect(atZoom1?.medianMs ?? Infinity).toBeLessThanOrEqual(36);
});

test('P2-A9 labels: no overlaps, >=90% summits and all huts labelled at 1 px/m', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'chromium only');
  await page.goto('/?debug=1&seed=alpha');
  await waitForApi(page);

  // Full-island 3300 x 3300 canvas at 1 px/m so every named summit and hut is
  // in one viewport (documented choice for P2-A9; 1920x1080 cannot contain 3200 m).
  for (const seed of SEEDS) {
    const labels = await page.evaluate(async (s) => {
      const api = (window as unknown as { __whiteout: MapTestDebug }).__whiteout;
      await api.mapTest.open(s, {
        centerE: 1600,
        centerN: 1600,
        pxPerM: 1,
        widthPx: 3300,
        heightPx: 3300,
        dpr: 1,
      });
      return api.mapTest.labels();
    }, seed);

    const overlaps: string[] = [];
    for (let i = 0; i < labels.boxes.length; i++) {
      for (let j = i + 1; j < labels.boxes.length; j++) {
        const a = labels.boxes[i];
        const b = labels.boxes[j];
        if (a !== undefined && b !== undefined && boxesOverlap(a, b)) {
          overlaps.push(`${a.text} vs ${b.text}`);
        }
      }
    }
    expect(overlaps, `${seed} overlaps`).toEqual([]);

    const summitBoxes = labels.boxes.filter((b) => b.kind === 'summit');
    const labelledSummits = labels.summitNames.filter((name) =>
      summitBoxes.some((b) => b.text.startsWith(`${name} `)),
    );
    const hutBoxes = labels.boxes.filter((b) => b.kind === 'hut');
    const labelledHuts = labels.hutNames.filter((name) =>
      hutBoxes.some((b) => b.text === name),
    );
    const summitPct =
      labels.summitNames.length === 0
        ? 100
        : (labelledSummits.length / labels.summitNames.length) * 100;
    const counts = labels.boxes.reduce<Record<string, number>>((acc, b) => {
      acc[b.kind] = (acc[b.kind] ?? 0) + 1;
      return acc;
    }, {});

    console.log(
      `P2-A9 [${browserName}] ${seed} boxes=${labels.boxes.length} ` +
        `summits=${labelledSummits.length}/${labels.summitNames.length} (${summitPct.toFixed(1)}%) ` +
        `huts=${labelledHuts.length}/${labels.hutNames.length} ` +
        `byKind=${JSON.stringify(counts)}`,
    );
    expect(labels.boxes.length, seed).toBeGreaterThan(0);
    expect(labels.hutNames.length, seed).toBeGreaterThan(0);
    expect(labelledHuts, seed).toEqual(labels.hutNames);
    expect(summitPct, seed).toBeGreaterThanOrEqual(90);
  }
});

test('P2-A10 map screenshots (information)', async ({ page, browserName }) => {
  test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to generate playtest screenshots');
  test.skip(browserName !== 'chromium', 'chromium only');
  mkdirSync(OUT_DIR, { recursive: true });
  await page.goto('/?debug=1&seed=alpha');
  await waitForApi(page);

  for (const seed of SEEDS) {
    // Zoom 1: 1920x1080 centred on the island centre.
    for (const shot of [
      { name: 'z1', pxPerM: 1, widthPx: 1920, heightPx: 1080 },
      // Zoom 0.5 covers the whole 3200 m island when rendered on a 1920x1920
      // canvas (0.5 * 3200 = 1600 px in both directions).
      { name: 'z0.5', pxPerM: 0.5, widthPx: 1920, heightPx: 1920 },
    ]) {
      await page.evaluate(
        async ({ s, m }) => {
          const api = (window as unknown as { __whiteout: MapTestDebug }).__whiteout;
          await api.mapTest.open(s, {
            centerE: 1600,
            centerN: 1600,
            pxPerM: m.pxPerM,
            widthPx: m.widthPx,
            heightPx: m.heightPx,
            dpr: 1,
          });
        },
        { s: seed, m: shot },
      );
      const dataUrl = await page.evaluate(() => {
        const el = document.getElementById('map-test-canvas') as HTMLCanvasElement | null;
        if (el === null) throw new Error('no map test canvas');
        return el.toDataURL('image/png');
      });
      const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
      const file = `map-${seed}-${shot.name}.png`;
      writeFileSync(`${OUT_DIR}${file}`, Buffer.from(base64, 'base64'));
      console.log(`P2-A10 screenshot: ${file}`);
    }
  }
});
