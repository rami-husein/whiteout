# ADR 0001: TypeScript pinned to 6.0.3

- **Date:** 2026-12-18
- **Status:** Accepted

## Context

TypeScript 7.x is available, but typescript-eslint 8.76.0 requires `typescript <6.1.0`, and the TDD requires ESLint import and determinism rules built on typescript-eslint.

## Decision

TypeScript is pinned to 6.0.3 instead of 7.x because typescript-eslint 8.76.0 only supports TypeScript `<6.1.0`, and the TDD requires the ESLint import and determinism rules.
