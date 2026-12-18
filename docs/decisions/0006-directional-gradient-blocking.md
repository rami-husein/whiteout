# ADR 0006: Directional gradient blocking and deferred click-to-move picking

- **Date:** 2026-12-18
- **Status:** Accepted

## Context

TDD P1.5 says a move is "blocked if the destination height is below -0.3 m (sea) or the absolute gradient exceeds `MAX_WALKABLE_GRADIENT = 0.78`". The slope speed rule in the same section already samples the gradient *along the movement direction* 1.5 m ahead (`SLOPE_LOOKAHEAD_M`), while the blocking sentence could be read as a scalar gradient magnitude at the current cell. A scalar-magnitude block would forbid walking along the contour of any steep hillside even when the path itself is level.

Separately, TDD P1.5 defines click-to-move (`walkTarget` turns the player toward a picked terrain point and walks forward). Picking needs a raycast against the rendered terrain from the camera; the input layer landed before the app shell and in Phase 1 the move controller and keyboard/mouse look are the acceptance path (A11). Building the picker now would couple `platform/input.ts` to the renderer and add untested surface area ahead of the map work in Phase 2.

## Decision

Blocking uses the **directional gradient** along the attempted movement direction measured over the 1.5 m lookahead (`directionalGradient` in `src/core/sim/move.ts`). A steep slope therefore blocks walking up or down it when `|g| > 0.78`, but the player can traverse it along its contour because the gradient along that move is small. When a negative-gradient block has terrain dropping below `-0.3 m` within 4 m along the move (`CELL_M`, the next heightfield cell), the block reason is reported as `'sea'` rather than `'cliff'`. Sliding along the obstacle still tries the E-only and N-only components independently.

Click-to-move picking is **deferred**. `SimInput.walkTarget` remains in the contract and the sim still honors it, but the app's input layer currently always emits `walkTarget: null`. The click picker (terrain raycast within `1.3 * V` metres) will be added as a follow-up when the renderer/camera wiring can own it; this does not affect the keyboard movement, blocking, or A11 acceptance tests.
