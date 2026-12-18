# ADR 0007: World.streamWidthM parallel array

- **Date:** 2026-12-18
- **Status:** Accepted

TDD P2.4 draws streams 1 to 3 pixels wide by accumulation, but the public `World` contract only carried `streams: Polyline[]` and `streamMask`, so the map renderer would have had to rerun hydrology or guess widths from geometry. `src/contracts/world.ts` now adds `streamWidthM: number[]`, one entry per polyline in `streams`, holding that reach's maximum stream width in metres (`min(5, 1.5 + 0.8 * bitLength(floor(acc / STREAM_ACC_MIN)))`); the array is populated by the hydrology stage for both generated and draft worlds (synthetic worlds carry an empty parallel array), and `validateWorld` enforces equal lengths and widths in `[1.5, 5]` metres.
