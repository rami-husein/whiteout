# Vendored simplex-noise

Source package: `simplex-noise@4.0.3` from npm (MIT License, see `LICENSE`).
Vendored on 2026-12-18 to freeze worldgen output, so a dependency update can never change a daily world (TDD 1.5).

The file `simplex-noise.ts` is copied verbatim from the published package tarball except for these edits:

- `createNoise2D`: removed the `= Math.random` default from the `random` parameter so the RNG is required (determinism rule 1.5.1 bans `Math.random` under `src/vendor/`).
- `createNoise3D`: removed the `= Math.random` default from the `random` parameter (same reason).
- `createNoise4D`: removed the `= Math.random` default from the `random` parameter (same reason).

No noise math, constants, or algorithms were changed.
