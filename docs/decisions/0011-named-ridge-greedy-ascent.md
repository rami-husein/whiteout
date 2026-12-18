# ADR 0011: Named ridge tracing as bounded maximin ("widest") paths

- **Date:** 2026-12-18
- **Status:** Accepted (supersedes the greedy-ascent version of the same date)

## Context

TDD P2.2 says each ridge is traced from the key col to the summit and "dropped if shorter than 150 m". A first implementation used a strictly greedy ascent (highest 8-neighbour, ties by index). On the current multifractal terrain (ADR 0005) a strict greedy ascent stalls on metre-scale local maxima within 1-13 steps, so only 2 of 50 `stat-*` seeds kept one ridge. Ridges are needed for glimpse silhouettes and map labels, so this was replaced.

## Decision

`features.ts` now traces a maximin ("widest") 8-connected path from the key col cell to the summit cell: it maximises the minimum height along the path (including both endpoints), with ties preferring fewer steps, then lower cell indices. The search is a Dijkstra-like relaxation on a new `MaxHeap` in `src/core/worldgen/heap.ts` keyed by `(bottleneck height units descending, steps ascending, cell index ascending)` using integer keys only (TDD 1.5). It runs inside the bounding box of col and summit expanded by `RIDGE_SEARCH_MARGIN_M = 300` m, clamped to the heightfield. Because the col cell is on every such path, the maximin bottleneck equals the col height by construction (verified: path minimum equals first-vertex height for every ridge). The resulting cell-centre polyline is stored unsmoothed, `pos` is its midpoint vertex, and ridges shorter than `RIDGE_MIN_LENGTH_M = 150` m are dropped per TDD.

## Counts over the 50 `stat-*` seeds

- Eligible slots (top 4 named summits that have a key col cell): **198** across 50 seeds (2 seeds have fewer than 4 eligible summits; 0 slots fail to trace).
- Maximin path traced successfully: **198/198 (100%)** of eligible slots — meets the >= 90 percent path-existence target.
- Surviving ridge features after the 150 m TDD drop: **130/198 (65.7%)** of slots; per seed **min 1, median 3, max 4** ridges; **10/50 seeds (20%)** keep a ridge for every eligible top-4 summit; all 50 seeds have at least one ridge. Traces are 0.9 ms each.
- Note: the 150 m cutoff removes many low-prominence peaks (25-50 m prominence cols are often only 76-131 m from their summit on this terrain), so the 90 percent target holds before the length drop but not after it; meeting 90 percent after the drop would require changing the 150 m TDD rule or choosing different summit candidates.
