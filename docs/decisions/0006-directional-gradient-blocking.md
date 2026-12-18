# ADR 0006: Directional gradient blocking and click-to-move picking

- **Date:** 2026-12-18
- **Status:** Accepted (updated 2026-12-18: click-to-move picking implemented)

## Context

TDD P1.5 says a move is "blocked if the destination height is below -0.3 m (sea) or the absolute gradient exceeds `MAX_WALKABLE_GRADIENT = 0.78`". The slope speed rule in the same section already samples the gradient *along the movement direction* 1.5 m ahead (`SLOPE_LOOKAHEAD_M`), while the blocking sentence could be read as a scalar gradient magnitude at the current cell. A scalar-magnitude block would forbid walking along the contour of any steep hillside even when the path itself is level.

Separately, TDD P1.5 defines click-to-move (`walkTarget` turns the player toward a picked terrain point and walks forward). Picking needs a raycast against the rendered terrain from the camera. It was originally deferred past P1-T09/T10 because input landed before the app shell, but Phase 1 closure requires it: the picker is a pure ray march against the heightfield and the app owns it, so `platform/input.ts` stays free of render/core imports.

## Decision

Blocking uses the **directional gradient** along the attempted movement direction measured over the 1.5 m lookahead (`directionalGradient` in `src/core/sim/move.ts`). A steep slope therefore blocks walking up or down it when `|g| > 0.78`, but the player can traverse it along its contour because the gradient along that move is small. When a negative-gradient block has terrain dropping below `-0.3 m` within 4 m along the move (`CELL_M`, the next heightfield cell), the block reason is reported as `'sea'` rather than `'cliff'`. Sliding along the obstacle still tries the E-only and N-only components independently.

Click-to-move picking is **implemented** (`pickTerrain` in `src/render/pick.ts`): a pure-maths ray march in 0.5 m steps from the camera up to `1.3 * V` metres against `heightAt`, refined by bisection at the first crossing; no three.js Raycaster or meshes. While pointer-locked, a left click picks at the crosshair centre (NDC 0, 0); an unlocked left click (no drag) still only requests pointer lock, as before. `InputController.onPick` reports NDC coordinates and the app performs the pick, putting the hit into the next `SimInput.walkTarget`. A non-null hit clears WASD input in the sim; WASD or arrival within 1.5 m cancels the target (TDD P1.5). No target marker is drawn, matching the minimal-HUD direction. `debug.clickToMove(e, n)` injects a walk target for deterministic e2e coverage.
