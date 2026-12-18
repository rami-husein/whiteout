# ADR 0005: Terrain recipe tuning

- **Date:** 2026-12-18
- **Status:** Accepted

## Context

TDD P1.1 gives a terrain recipe with starting amplitudes `AM = 260`, `AR = 110`, `AH = 16` and starting scales `TERRAIN_WARP_SCALE_M = 700`, `TERRAIN_MASS_SCALE_M = 1400`, `TERRAIN_RIDGE_SCALE_M = 650`, `TERRAIN_HILLS_SCALE_M = 220`, `TERRAIN_COAST_SCALE_M = 900`, `TERRAIN_COAST_NOISE = 0.22`, `TERRAIN_MASK_EDGE0 = 0.55`, `TERRAIN_MASK_EDGE1 = 0.98`. The TDD requires tuning these so acceptance test A2 holds over 50 seeds (`whiteout|v1|stat-0` through `stat-49`), land cells only: land fraction in 0.45-0.65, maximum height in 350-600 m, land height range at least 300 m, median gradient in 0.12-0.30, 90th percentile gradient at most 0.65, and share of cells above `MAX_WALKABLE_GRADIENT` (0.78) at most 0.05.

The starting values failed A2 on every seed: land fraction was too high, peaks too low, and gradients far too steep. Ablation showed the largest gradient contributors were the island mask transition multiplied by high `E0` (a steep coastal ring), the coast-noise displacement, and the mass/ridge slopes, while max-height variation across seeds was dominated by the ridge term.

## Decision

Final constants in `src/core/constants.ts`:

| Constant | Starting | Final | Reason |
| --- | --- | --- | --- |
| `AM` | 260 | 480 | Raises the base mass height so minimum peak height clears 350 m with margin. |
| `AR` | 110 | 340 | Raises ridge peaks (which saturate near r = 1) consistently across seeds; keeping AR high relative to AM raises peak height with less typical elevation and less median slope. |
| `AH` | 16 | 8 | Hills add little to peaks but add high-frequency slope; halving reduces gradient tail. |
| `TERRAIN_WARP_SCALE_M` | 700 | 1400 | Doubles warp feature size, reducing warp-induced distortion of slope. |
| `TERRAIN_MASS_SCALE_M` | 1400 | 2800 | Halves mass-slope per metre of height while still sampling several mass features per island; 3300+ sharply widened seed-to-seed max-height spread. |
| `TERRAIN_RIDGE_SCALE_M` | 650 | 2800 | Widens ridged features, cutting steep ridge slopes and cliff share. |
| `TERRAIN_HILLS_SCALE_M` | 220 | 900 | Widens hill features to reduce high-frequency slope. |
| `TERRAIN_COAST_NOISE` | 0.22 | 0.06 | Coast-noise displacement of the island mask created the p90 gradient tail and high cliff share; reduced after land fraction tuning. |
| `TERRAIN_MASK_EDGE0` | 0.55 | -0.19 | Widens the mask transition from 0.43 to 1.20 radial units, reducing the mask-gradient coastal ring while keeping the same coastline radius (~0.9). |
| `TERRAIN_MASK_EDGE1` | 0.98 | 1.01 | Companion to `EDGE0` for the wider transition and land-fraction band. |

`TERRAIN_WARP_M = 60`, `TERRAIN_COAST_SCALE_M = 900`, `TERRAIN_BASE_M = 40`, and `TERRAIN_SEABED_M = 14` were left unchanged. No terms were added to the formula.

**Deviation from the TDD tuning rule.** The TDD names only amplitudes `AM`, `AR`, `AH` and base frequencies for tuning. We also changed `TERRAIN_MASK_EDGE0`, `TERRAIN_MASK_EDGE1`, and `TERRAIN_COAST_NOISE`. The starting land fraction (0.627-0.675) was above the 0.65 bound, and changing the edges/coast noise was required to satisfy A2; the task instructions explicitly permit these three constants when land fraction is out of band. All other constants not listed above stayed at their TDD values.

## Aggregate statistics (min / median / max over 50 seeds)

| Statistic | A2 band | Starting | Final |
| --- | --- | --- | --- |
| landFraction | 0.45-0.65 | 0.6272 / 0.6511 / 0.6754 | 0.5661 / 0.5866 / 0.6007 |
| maxH (m) | 350-600 | 298.44 / 327.50 / 368.63 | 406.44 / 418.31 / 501.88 |
| range (m) | >= 300 | 298.38 / 327.44 / 368.56 | 406.38 / 418.25 / 501.81 |
| medianGradient | 0.12-0.30 | 0.4419 / 0.4818 / 0.5483 | 0.2031 / 0.2323 / 0.2625 |
| p90Gradient | <= 0.65 | 0.8916 / 0.9639 / 1.0748 | 0.4257 / 0.4767 / 0.5441 |
| cliffShare (>0.78) | <= 0.05 | 0.1566 / 0.1986 / 0.2599 | 0.0019 / 0.0121 / 0.0409 |
| generation time (ms) | < 2500 target | 457.5 / 472.4 / 540.7 | 442.2 / 457.2 / 495.3 |
