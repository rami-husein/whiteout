# ADR 0009: Chime event carries a `triple` flag

- **Date:** 2026-12-18
- **Status:** Accepted

## Context

TDD P3.1 says "Every tenth chime is a triple chime unless the setting `bundleKm` is off", P3-A4 requires that "the tenth nominal chime is flagged triple", and the TDD contract list at line 540 says `SimEvent` is unchanged. The Phase 3 sim event for a chime was therefore only `{ type: 'chime'; index: number }`, leaving the audio layer to recompute which chime is the tenth from `index` and the `bundleKm` setting.

## Decision

The `chime` variant of `SimEvent` gains `triple: boolean`. The sim emits `{ type: 'chime'; index, triple }` with `triple = bundleKm && index % CHIME_BUNDLE === 0` in every chime mode (`nominal` and `true`), and `false` when `bundleKm` is off. Carrying the flag on the event keeps the audio director stateless and ensures P3-A4's "flagged triple" is observable directly from the event stream that tests and audio consume; this is an additive contract change beyond the TDD line 540 list and is recorded here per TDD rule 6.
