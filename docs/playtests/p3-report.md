# Phase 3 G1 Playtest Report — Pace (template)

Date: YYYY-MM-DD · Gate: G1 (owner self-playtest per ADR 0003) · Build: `playtest-1` (git `<hash>`)

> This file is the template for the G1 report (TDD P3.7 item 7). Fill it in after running the owner self-playtest described in `docs/HOWTO-PLAYTEST.md`.

## Participants

- **Participant:** owner self-playtest, 1 participant (ADR 0003: G1 is an owner self-playtest instead of 5+ outside participants).
- **Seed:** `playtest-1`, headphones, single session, 25 min maximum.
- **Moderator:** none (owner plays alone, no navigation help).

## Raw logs

- Log file(s): `docs/playtests/p3/<playtest-log-playtest-1-YYYYMMDD-HHMM>.json` (download from the form; no network upload).
- Validator: `validatePlaytestLog` in `src/app/playtest/log.ts` returns `[]`; schema is `docs/playtests/playtest-log.schema.json`.
- Build hash in log `build.gitHash`: `<hash or dev>`.
- Summary from log: outcome `<arrived|abandoned|cold>`, duration `<mm:ss>`, distance to door `<n> m`, pace error `<±n% | n/a>`, map opens `<n>`, sighting `<n>`, fixes `<n>`, chimes `<n>`.

## Ratings (form answers)

| Question | Answer |
| --- | --- |
| Q1. Counting paces by ear felt like a chore (1) or a ritual (5) | `<1–5>` |
| Q2. I understood why I ended up where I did (1–5) | `<1–5>` |
| Q3. I would play this again tomorrow (1–5) | `<1–5>` |
| Q4. Free text | `<text>` |

## Observations

- When the first chime sounded (and what the player did; counted aloud or not): `<observation>`
- Did the player use chimes or steps to estimate distance? `<observation>`
- How often the map was opened and what it was used for: `<observation>`
- Did the player understand why they ended up where they did (pace error, terrain, fatigue)? `<observation>`
- Map legibility notes (labels, contours, ruler, sheet): `<observation>`
- Anything about fatigue, breath cue, wind/stream audio, camera tilt: `<observation>`

## Criteria (G1, adapted for the owner self-playtest)

| Criterion | TDD P3.7 target | This run | Pass/Fail |
| --- | --- | --- | --- |
| Ritual rating | Median ≥ 3.5 (single owner run: Q1 rating) | `<n>` | `<Pass/Fail>` |
| Finish within 100 m of hut | ≥ 2 of 5 participants | `<arrived? distance>` | `<Pass/Fail>` |
| Used chimes or steps for distance | ≥ 4 of 5 mention or use | `<yes/no>` | `<Pass/Fail>` |
| Map opens per run | Mean ≥ 3 | `<count>` | `<Pass/Fail>` |
| Quit before 8 min from confusion | Nobody | `<yes/no>` | `<Pass/Fail>` |
| Map legibility | Only fail if fewer than 2 of 5 finish and map is the cause | `<notes>` | `<n/a or Pass/Fail>` |
| Log valid + downloaded | P3-A14 | `<validatePlaytestLog errors>` | `<Pass/Fail>` |

## Levers applied

Levers in TDD order (copy the chosen ones and why):

- [ ] **(L1)** visual beads on by default
- [ ] **(L2)** chime every 33 double paces, about 50 m nominal
- [ ] **(L3)** add the line *Steep or rough ground shortens your stride* to the briefing
- [ ] **(L4)** remove the breath cue
- [ ] **(L5)** switch to the true-distance chime (D1 alternative)
- Map legibility fallback if the map was the cause: [ ] elevation assist on [ ] 5 m contour interval for lowland [ ] larger labels

Notes on the choice: `<why each lever was chosen>`.

Kill rule check (BLOCKING): if the median is still below 3.0 after L1 to L3, stop and escalate to the product owner. `<Not triggered / Triggered: escalation notes>`

## Decision

- **G1 result:** `<Pass / Fail / Re-test after levers>`
- **Next step:** `<proceed to Phase 4 / apply levers L? and re-test / escalate>`
- **Date and sign-off:** `<YYYY-MM-DD, owner>`
