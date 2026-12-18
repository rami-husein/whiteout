# ADR 0002: GitHub Pages hosting

- **Date:** 2026-12-18
- **Status:** Accepted

## Context

Appendix D Q3 (hosting target and `SHARE_URL`) was open; the game is a static site with no backend.

## Decision

Hosting is GitHub Pages at https://rami-husein.github.io/whiteout (repo rami-husein/whiteout, public), answering Appendix D Q3. `SHARE_URL` will be that address. GitHub Pages cannot set HTTP headers, so the CSP (TDD P7.7) is delivered as a `<meta http-equiv>` tag, and the cache policy "hashed assets cached a year, index.html not cached" cannot be configured because Pages uses its own fixed caching; Vite's content-hashed filenames still make updates safe. Vite `base` is set to `./` so assets resolve under the sub-path.
