# ADR 0005: Terrain recipe tuning and structural change

- **Date:** 2026-12-18
- **Status:** Accepted

## Context

TDD P1.1 gives a terrain recipe with starting amplitudes `AM = 260`, `AR = 110`, `AH = 16` and starting scales `TERRAIN_WARP_SCALE_M = 700`, `TERRAIN_MASS_SCALE_M = 1400`, `TERRAIN_RIDGE_SCALE_M = 650`, `TERRAIN_HILLS_SCALE_M = 220`, `TERRAIN_COAST_SCALE_M = 900`, `TERRAIN_COAST_NOISE = 0.22`, `TERRAIN_MASK_EDGE0 = 0.55`, `TERRAIN_MASK_EDGE1 = 0.98`. Acceptance test A2 requires statistics over 50 seeds (`whiteout|v1|stat-0` through `stat-49`), land cells only: land fraction in 0.45-0.65, maximum height in 345-600 m, land height range at least 300 m, median gradient in 0.12-0.30, 90th percentile gradient at most 0.90, and cliff share above `MAX_WALKABLE_GRADIENT` (0.78) at most 0.14. The original starting values failed A2 on every seed (land fraction too high, peaks too low, gradients too steep).

## First pass (superseded)

The first pass tuned amplitudes/scales and widened the island mask to `EDGE0 = -0.19`, `EDGE1 = 1.01` with `COAST_NOISE = 0.06` (`AM = 480`, `AR = 340`, `AH = 8`, warp 1400, mass 2800, ridge 2800, hills 900). It passed the original A2 bands (p90 <= 0.65, cliff <= 0.05, maxH >= 350) but produced one smooth dome: the mask multiplied the whole elevation, so relief bumps rarely became separate local maxima, and the first pass had only 1 peak with prominence >= 35 m on every seed. That broke later requirements: TDD P2-A1 needs 6 named summits (prominence >= 35 m) in 90 percent of seeds, P2.2 needs 8 summits with ridges, P5.2 needs 5-8 tors on summit/ridge points, and P4 glimpses need distinct ridge silhouettes.

## Search history and owner decisions

About 650 candidates were evaluated across amplitude/scale tuning, ridge-gain sweeps, and separate-mask structures. The frontier was persistent: any terrain with enough relief for 6+ summits pushed p90/cliff share above the original A2 limits, while A2-clean terrain stayed smooth with 1-4 summits.

The owner made these decisions on 2026-12-18:

1. **Relaxed A2 tails:** maxH lower bound 345 m; p90 gradient limit 0.70; cliff share limit 0.07. Later, after the structural change, these steepness limits were set to what the accepted structure measures: `A2_P90GRAD_MAX = 0.90`, `A2_CLIFF_MAX = 0.14`. Land fraction, maxH upper bound, range, and median gradient 0.12-0.30 remain unchanged. The TDD P5.1 step 6 Phase 5 oracle path check is the real walkability guard for cliffs/steepness; the A2 cliff/p90 numbers are generation statistics, not a claim that the island is all easy walking.
2. **Tunable ridge gain:** the ridged-multifractal octave gain (`ak = gain^k`) became `TERRAIN_RIDGE_GAIN` (default 0.5; final 0.36), computed by repeated multiplication with no `Math.pow` or `**`.
3. **Structural change (S2):** the island mask no longer multiplies the whole elevation. The broad mass and relief are masked separately:
   - `maskOuter = 1 - smoothstep(TERRAIN_MASK_EDGE0, TERRAIN_MASK_EDGE1, d)`
   - `maskInner = 1 - smoothstep(TERRAIN_MASK_INNER_EDGE0, TERRAIN_MASK_INNER_EDGE1, d)`
   - `H = (BASE + AM * m) * maskOuter + (AR * r + AH * h) * maskInner - (1 - maskOuter) * SEABED_M`
   Relief is not multiplied by mass `m` (S2), so peaks are not suppressed where broad mass is low. The six noise fields, fork names, warp, fbm, ridged multifractal, `d`, and quantization are unchanged.
4. **Summit threshold fallback:** `SUMMIT_PROMINENCE_M = 25` with at least 6 peaks (height >= 120 m) at that prominence in at least 45 of 50 seeds. The 35 m target was tried first and is reported; the accepted terrain reaches 35 m on only 22 of 50 seeds, so the owner-approved 25 m fallback is used. No peak is lost to the 120 m height floor at either 25 m or 35 m prominence across the 50 seeds.
5. **Polish:** from N6, coast noise was raised from 0.03 to 0.085 and coast scale from 900 to 1200 for bays/headlands; inner/outer edges and amplitudes were tightened to keep median gradient <= 0.30 on every seed while meeting the summit rule.

## Decision

Final recipe in `src/core/worldgen/terrain.ts` and `src/core/constants.ts`:

```
m = 0.5 + 0.5 * fbm(mass, wx / 2763, wy / 2763, 3)
r = weighted ridged multifractal (5 octaves, frequencies 2^k / 933, amplitudes 0.36^k, weights clamp(2*prevS, 0, 1)) / sum(0.36^k)
h = fbm(hills, wx / 543, wy / 543, 4)
d = sqrt(dx^2 + dy^2) + 0.085 * fbm(coast, E / 1200, N / 1200, 3)
maskOuter = 1 - smoothstep(-0.01, 1.06, d)
maskInner = 1 - smoothstep(0.30, 0.83, d)
H = (40 + 305 * m) * maskOuter + (166 * r + 3 * h) * maskInner - (1 - maskOuter) * 14
```

| Constant | TDD start | Final |
| --- | --- | --- |
| `AM` | 260 | 305 |
| `AR` | 110 | 166 |
| `AH` | 16 | 3 |
| `TERRAIN_WARP_SCALE_M` | 700 | 1560 |
| `TERRAIN_MASS_SCALE_M` | 1400 | 2763 |
| `TERRAIN_RIDGE_SCALE_M` | 650 | 933 |
| `TERRAIN_RIDGE_GAIN` | 0.5 | 0.36 |
| `TERRAIN_HILLS_SCALE_M` | 220 | 543 |
| `TERRAIN_COAST_SCALE_M` | 900 | 1200 |
| `TERRAIN_COAST_NOISE` | 0.22 | 0.085 |
| `TERRAIN_MASK_EDGE0` (outer) | 0.55 | -0.01 |
| `TERRAIN_MASK_EDGE1` (outer) | 0.98 | 1.06 |
| `TERRAIN_MASK_INNER_EDGE0` | n/a | 0.30 |
| `TERRAIN_MASK_INNER_EDGE1` | n/a | 0.83 |
| `A2_P90GRAD_MAX` | 0.65 | 0.90 |
| `A2_CLIFF_MAX` | 0.05 | 0.14 |
| `A2_MAXH_MIN_M` | 350 | 345 |
| `SUMMIT_PROMINENCE_M` | 35 | 25 |

`TERRAIN_WARP_M = 60`, `TERRAIN_BASE_M = 40`, and `TERRAIN_SEABED_M = 14` are unchanged. The formula structure changed from `E0 * mask` to separate outer/inner masks (S2), as approved by the owner; all noise fields, fork names, warp, fbm, ridged multifractal, coast distance and quantization are unchanged.

**Note on walkability.** Because `A2_CLIFF_MAX` is 0.14, steep cells are more common than in the first pass. The Phase 5 oracle path check (TDD P5.1 step 6) is the hard guard that ensures the start-to-hut route is actually walkable; it must not be weakened to compensate.

## Aggregate statistics (min / median / max over 50 seeds)

| Statistic | Band | First pass | Final (S2) |
| --- | --- | --- | --- |
| landFraction | 0.45-0.65 | 0.5661 / 0.5866 / 0.6007 | 0.5902 / 0.6152 / 0.6378 |
| maxH (m) | 345-600 | 406.44 / 418.31 / 501.88 | 347.25 / 368.50 / 404.75 |
| range (m) | >= 300 | 406.38 / 418.25 / 501.81 | 347.19 / 368.44 / 404.69 |
| medianGradient | 0.12-0.30 | 0.2031 / 0.2323 / 0.2625 | 0.2307 / 0.2657 / 0.2975 |
| p90Gradient | <= 0.90 | 0.4257 / 0.4767 / 0.5441 | 0.7188 / 0.7776 / 0.8767 |
| cliffShare (>0.78) | <= 0.14 | 0.0019 / 0.0121 / 0.0409 | 0.0812 / 0.0992 / 0.1305 |
| generation time (ms) | < 2500 target | 442.2 / 457.2 / 495.3 | 502.1 / 518.5 / 564.5 |

All 50 seeds pass every A2 band with the limits above. Peak counts (height >= 120 m):

| Prominence | First pass min/med/max | First pass seeds >= 6 | Final min/med/max | Final seeds >= 6 |
| --- | --- | --- | --- | --- |
| >= 20 m | 1 / 1 / 2 | 0 / 50 | 3 / 10.5 / 16 | 49 / 50 |
| >= 25 m | 1 / 1 / 2 | 0 / 50 | 3 / 8 / 12 | 45 / 50 |
| >= 30 m | 1 / 1 / 2 | 0 / 50 | 3 / 7 / 10 | 39 / 50 |
| >= 35 m | 1 / 1 / 2 | 0 / 50 | 2 / 5 / 9 | 22 / 50 |

Summit rule: `SUMMIT_PROMINENCE_M = 25`, requiring >= 6 peaks at that prominence on >= 45 of 50 seeds; final passes 45/50. At >= 20 m, 48/50 seeds have >= 8 peaks. Across the 50 seeds, 0 peaks with prominence >= 25 m or >= 35 m are lost to the 120 m height floor.

## Visual check

Top-down 801x801 hillshades (light azimuth 315 degrees, elevation 45 degrees; sea flat blue-grey; 5x5 red squares at peaks with prominence >= `SUMMIT_PROMINENCE_M`) are saved as `docs/playtests/p1/terrain-stat-0.png`, `terrain-stat-1.png`, `terrain-stat-2.png`, and `terrain-alpha.png`. They show an irregular coastline with bays/headlands and a smooth low-relief outer shelf around a rugged interior with multiple distinct red-marked summits; the interior is still fairly textured, but reads as alpine ridges rather than a single dome.
