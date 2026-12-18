# Phase 1 Phase Report — Walk

Date: 2026-12-18 · Gate: G0 (automated; no human gate)

All acceptance tests A1–A11 pass; A12 screenshots (information) are attached in this directory. Evidence below was originally measured at commit `e371e89` (code commits `6909394`, `7768e96`, `10d018b`) and updated on 2026-12-18 after the terrain retune `13ca4fb` (ADR 0005) and the black-wedge render fix `8b96ce0`.

## Acceptance results

| Test | Result | Evidence |
| --- | --- | --- |
| A1 Golden worlds | Pass | Node unit golden test and browser `golden.spec.ts` pass for `alpha`, `bravo`, `charlie`, `delta`, `echo` in Chromium, Firefox and WebKit; hashes match `tests/golden/worlds.json`. |
| A2 Terrain statistics | Pass | `terrain-stats-0..4.test.ts` and `terrain-summits.test.ts` pass over 50 seeds. Final retuned ranges (ADR 0005, commit `13ca4fb`): landFraction 0.5902–0.6378 (band 0.45–0.65), maxH 347.25–404.75 m (345–600), range 347.19–404.69 m (≥300), medianGradient 0.2307–0.2975 (0.12–0.30), p90Gradient 0.7188–0.8767 (≤0.90), cliffShare 0.0812–0.1305 (≤0.14). Summit rule: ≥6 peaks at 25 m prominence (height ≥120 m) in 45/50 seeds (min/median/max 3/8/12). Top-down terrain previews: `terrain-alpha.png`, `terrain-stat-0.png`, `terrain-stat-1.png`, `terrain-stat-2.png`. |
| A3 Determinism lint | Pass | ESLint banned-property/global rules and `determinism-scan.test.ts` pass; vendored noise source scanned. |
| A4 | N/A | No A4 acceptance test is defined in TDD P1.9. |
| A5 Sim | Pass | Scripted 60 s sequence twice gives identical state hash `a6c3f818` and 84 events; uphill 0.30 slope measured 0.6400 m/s vs expected 0.6364 m/s (0.571%, within 1%). |
| A6 Blocking | Pass | Cliff stops at N=1699.285 with 5 `blocked` events at steps 450/510/570/630/690 (at most one per second); sea stops at E=1698.542 with reason `sea`; slide final E=1604.446, N=1699.446 preserves tangential movement. |
| A7 Compass | Pass | Normal 90° step: overshoot 19.16% (10–25%), settling 0.867 s (≤1.2 s). Sighting: overshoot 0.57% (<3%), settling 0.417 s (≤0.8 s). |
| A8 Fog | Pass | Re-run after terrain retune: unchanged. Patched radial fog: box A/B mean luma 0.6281/0.6259 (Chromium, 0.34% difference), 0.6281/0.6255 (Firefox, 0.41%), 0.6281/0.6255 (WebKit, 0.40%), all ≤2%. `&nofogpatch=1` control: 9.90% Chromium, 10.35% Firefox, 10.35% WebKit (reported, not asserted). |
| A9 Render budget | Pass | Chromium, 5 seeds × 3 poses at V=38 m: max calls 5 (≤150), max triangles 11,520 (≤250,000), max visible chunks 7 (≤25). Numbers below updated after the terrain retune (seed sites moved with the new terrain). |
| A10 Worldgen time | Pass | 5 seeds: totals 788.7–857.5 ms (≤2500 ms), no seed above 1500 ms warning threshold. Full numbers below. |
| A11 e2e | Pass | Page loads with no console errors/cross-origin requests in all three browsers; Start enters run; pause freezes sim and resume advances; injected W for ~10 s moves ~14 m within 2%: Chromium 9.9333 s / 13.7433 m vs 13.9067 m, Firefox 10.0500 s / 14.0233 m vs 14.0700 m, WebKit 10.0333 s / 14.0467 m vs 14.0467 m. |
| A12 Screenshots | Pass (information) | 30 PNGs (5 seeds × 3 views × V=38/V=300) at 1280×720 in this directory, listed in `README.md`; regenerated after the terrain retune and the black-wedge fix. |
| Luma proxy (TDD 1.10) | Pass | Terrain mean 0.3185 / 0.4075 / 0.3356 on alpha/bravo/charlie (band 0.22–0.42); pure-fog mean 0.7381, std 0.0000 (band 0.70–0.78). See below. |

Additional Phase 1 checks: P1-T12 compass HUD e2e (visible in run, `C` adds `compass--sighting`, matching `^\d{3}$` readout, release removes class) passes on Chromium, Firefox and WebKit; P1-T09/T10 click-to-move e2e arrives at 1.497 m from a target 20 m away after 20 s sim; terrain picker unit tests pass (flat pick ~9.64 m ahead within 0.3 m, look-up null, beyond max-distance null). The black-wedge render bug (black triangular wedges at the start views; camera spawned on a heightfield grid vertex, near-plane clipped triangles produced zero-length flat-shading derivative normals → `normalize(0)` NaN) is fixed in `8b96ce0` by guarding the flat-normal shader and always supplying vertex normals. Regression test `tests/e2e/render-holes.spec.ts` passes for alpha/bravo/charlie × yaw 0/180 × V=38/300 on Chromium, Firefox and WebKit with 0 dark pixels (luma < 0.04) in the lower half.

## Luma proxy (probe, retune, and colour space)

Measured by `tests/e2e/luma.spec.ts` (Chromium, V=300): terrain pose is the start cairn looking 30° down; fog pose looks up to the debug pitch limit (+70°) and samples an 80×40 box at the top centre, asserting its std < 0.005 so only pure fog background is measured for any terrain relief.

| Seed | Unfogged terrain mean | Terrain std | Fog mean | Fog std |
| --- | --- | --- | --- | --- |
| alpha | 0.3185 | 0.0123 | 0.7381 | 0.0000 |
| bravo | 0.4075 | 0.0025 | 0.7381 | 0.0000 |
| charlie | 0.3356 | 0.0023 | 0.7381 | 0.0000 |

After the terrain retune (`13ca4fb`) the world centre at (1600, 1600) is high alpine rock/snow (~290–330 m), so the terrain probe uses the lowland start cairn for all seeds. The fog probe no longer uses pitch +30° over the upper third (that framed a ridge after the retune); at +70° the top-centre box is pure fog (std 0.0000) and the terrain pose still looks down at terrain on all three seeds. No light intensities or palette entries were changed. The mechanism: palette tokens are display sRGB values; `FOG_COLOR` is built with `THREE.Color.setHSL(..., THREE.SRGBColorSpace)` so three converts to linear working space, and `renderer.outputColorSpace = THREE.SRGBColorSpace` converts output back to sRGB. Thus the fog colour renders as its palette HSL lightness 0.74 (measured luma 0.7381, matching sRGB 0.74) rather than linear 0.74. Terrain vertex colours are raw palette HSL→RGB in linear working space and lit by the hemisphere (1.0) + directional sun (2.0 at 18°); the resulting sRGB displayed terrain means land inside 0.22–0.42.

## A9 render budget numbers (V=38 m, Chromium)

Format: calls / triangles / visibleChunks. Re-run after the terrain retune (`13ca4fb`):

| Seed | Start, yaw 0 | Centre (or land fallback), yaw 90 | Hut, yaw 225 |
| --- | --- | --- | --- |
| alpha | 5 / 11,520 / 7 | 4 / 9,216 / 5 | 5 / 11,520 / 6 |
| bravo | 4 / 9,216 / 7 | 4 / 9,216 / 5 | 3 / 6,912 / 4 |
| charlie | 5 / 11,520 / 7 | 4 / 9,216 / 5 | 4 / 9,216 / 6 |
| delta | 2 / 4,608 / 4 | 4 / 9,216 / 5 | 4 / 9,216 / 5 |
| echo | 4 / 9,216 / 6 | 4 / 9,216 / 5 | 4 / 9,216 / 7 |

Budget: calls ≤ 150, triangles ≤ 250,000, visible chunks ≤ 25. Maximum measured: 5 calls, 11,520 triangles, 7 chunks. A9 is run Chromium-only (budget test skips other browsers).

## A10 worldgen benchmark numbers

`npx vitest run tests/unit/bench.test.ts --reporter=verbose` (Node, standalone):

| Seed | terrain | hydrology | surfaces | sites | flatten | features | names | totalMs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alpha | 497.2 | 0.1 | 117.0 | 243.2 | 0.0 | 0.0 | 0.0 | 857.5 |
| bravo | 479.2 | 0.2 | 108.8 | 231.0 | 0.0 | 0.0 | 0.0 | 819.2 |
| charlie | 474.4 | 0.1 | 107.2 | 222.2 | 0.0 | 0.0 | 0.0 | 803.9 |
| delta | 469.1 | 0.1 | 110.6 | 208.9 | 0.0 | 0.0 | 0.0 | 788.7 |
| echo | 453.9 | 0.7 | 104.6 | 249.7 | 0.0 | 0.0 | 0.0 | 808.9 |

All totals ≤ 2500 ms; none exceeded the 1500 ms warning threshold. Stages not yet implemented in Phase 1 (flatten, features, names) measure ~0 ms as expected.

## Architecture decisions (ADR 0001–0006)

- ADR 0001: TypeScript pinned to 6.0.3
- ADR 0002: GitHub Pages hosting
- ADR 0003: Human gates G1 and G2 run as owner self-playtests
- ADR 0004: Pencil fixes accepted
- ADR 0005: Terrain recipe tuning
- ADR 0006: Directional gradient blocking and click-to-move picking (updated 2026-12-18: click-to-move implemented; locked click picks at crosshair, unlocked click requests pointer lock)

## Gate and build summary

- Verification on 2026-12-18 after the retune and render fix: `npx tsc --noEmit` and `npx eslint .` pass; Vitest 124 passed / 1 skipped; full Playwright across Chromium, Firefox and WebKit 48 passed / 15 skipped (screenshots skipped unless `SCREENSHOTS=1`; A9/luma/screenshots skipped outside Chromium); `vite build` runs as part of the Playwright webServer.
- `SCREENSHOTS=1 npx playwright test tests/e2e/screenshots.spec.ts --project=chromium` regenerated all 30 screenshots and `docs/playtests/p1/README.md`.

## Open items

- G0 screenshot/compass sighting-view review by a human is still pending (no human gate in Phase 1, but the TDD asks for screenshots attached to the report).
- The `phase-1` git tag is intentionally not created; the reviewer creates it after review.
- A9 budget, luma proxy, and A12 screenshots run Chromium-only; A8 fog, render-holes, and A11/compass/click-to-move run in all three browsers.
- Pointer lock is unavailable in headless browsers, so the locked left-click-to-crosshair path is covered by the `InputController.onPick` hook + `pickTerrain` unit tests, and the e2e uses `debug.clickToMove`; an actual locked mouse click is not exercised in CI.
- A9 measures V=38 m only; V=300 m screenshots rely on LOD1 (far tiles arrive in Phase 4 at glimpse peak).
- The `nofogpatch=1` control is a debug-only URL parameter used to prove A8 can fail; it is not part of the shipping path.
