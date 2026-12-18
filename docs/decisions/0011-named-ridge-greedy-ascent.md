# ADR 0011: Named ridge tracing drops ascents that stall or are too short

- **Date:** 2026-12-18
- **Status:** Accepted

## Context and deviation

TDD P2.2 says each ridge is "traced as a greedy ascent from the col to the summit (highest 8-neighbour, ties by index), dropped if shorter than 150 m". In the current terrain recipe (ADR 0005) the multifractal relief has metre-scale local maxima every few cells, so a strict greedy ascent from a key col almost always steps onto a small bump and stalls at a local maximum well before reaching the summit (for `alpha`, the four candidate ascents stall after 1-13 steps and 6-69 m). The prompt for P2-T04 also specifies stopping at a local maximum and dropping paths that never reach the summit.

## Decision

`features.ts` implements the greedy ascent literally: start at the summit's key col cell, repeatedly step to the strictly higher neighbour with the highest height (ties by the lowest cell index), stop at the summit cell or at a local maximum, and reject the path when it does not reach the summit, when it exceeds `RIDGE_MAX_STEPS = 2000`, or when its length is under `RIDGE_MIN_LENGTH_M = 150 m`. Rejected paths produce no ridge feature, so a world can have fewer than four ridges (most seeds have none; 2 of 50 `stat-*` seeds keep one ridge). Named summits and saddles are unaffected. A future Phase 5 pass may replace this with a prominence-tree or watershed ridge trace if named ridges are needed more often; the feature ids and contract stay the same.
