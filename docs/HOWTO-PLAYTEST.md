# WHITEOUT G1 playtest — owner self-playtest how-to

Phase 3 gate **G1** is an owner self-playtest, not 5 outside participants (ADR 0003). The build, protocol, log and form are the same as TDD P3.4/P3.7; the owner gives pass/fail and chooses any levers.

## 1. Open the playtest build

- Deployed (after deploy): <https://rami-husein.github.io/whiteout/?playtest=1>
- Or locally:

  ```sh
  npm run build && npm run preview
  ```

  then open <http://localhost:4173/?playtest=1>

`?playtest=1` loads the fixed seed `playtest-1`, shows the briefing and sets the 25-minute timeout. The page makes no network calls; the log downloads locally.

## 2. Before you start

- Use **headphones** (footsteps, chimes and the wind/stream beds carry the distance and terrain cues).
- Keep the URL as `?playtest=1` (add `&debug=1` only if you want the debug API; it is not needed for a normal run).
- Play **once, without help** — no moderator, no peeking at the code or the map key beyond what is on screen. Read only the briefing on screen:

  > You are in fog. Press M for a map, hold C for the compass. Your pace is 65 double paces to 100 m on firm, level ground. The hut is marked on the map.

- **25 minutes maximum.** The run ends on arrival at the hut or at 25:00; you can also pause with Escape and give up.
- Also useful: note down whether you counted paces/chimes aloud or in your head, and the first time you heard a chime.

## 3. What to watch for (G1 criteria, adapted for one player)

The full G1 pass criteria are in TDD P3.7. For this one-player self-playtest, keep these in mind and answer the form honestly afterwards:

1. **Ritual rating** — the form's question 1: did counting paces by ear feel like a chore (1) or a ritual (5)? (Gate target: median ≥ 3.5 across participants; for this single run record your own 1–5.)
2. **Did you finish within 100 m of the hut?** — did you arrive, and how close (the result screen shows final distance to the door and the log records it)? Gate target: at least 2 of 5 finish within 100 m.
3. **Did you use chimes or steps for distance?** — mention or use them when judging how far you had walked. Gate target: at least 4 of 5 mention or use them.
4. **How often did you open the map?** — the log counts each map open and its duration. Gate target: mean map opens per run ≥ 3.
5. **Did you quit from confusion before 8 min?** — gate target: nobody quits before 8 min from confusion.
6. **Map legibility** — if you did not finish and the map was the cause (not the pacing), note that too; the map fallback levers in TDD P3.7 are elevation assist on, 5 m contour interval for lowland, then larger labels.

## 4. After the run

1. When the run ends (arrived or abandoned/timeout) the four-question form appears. Answer questions 1–3 (1–5) and question 4 (free text). **Submit** is disabled until questions 1–3 are answered.
2. Press **Submit and download log**. The browser downloads `playtest-log-playtest-1-<yyyymmdd-hhmm>.json` locally. It contains: briefing-seed and build hash, map opens/durations, compass sights, fixes (mark and truth), chimes, 1 Hz samples (position, yaw, fatigue, double paces, path distance), final outcome/distance/pace error/duration, and your answers.
3. Hand that JSON file to the agent (drop it in the repo or the shared workspace) — no upload happens from the browser. The digest of the log schema is `docs/playtests/playtest-log.schema.json`.
4. Review the plain result screen (outcome, final distance to the door, time, pace error percent) and note anything surprising about where the pace count drifted.

## 5. Levers if the ritual rating fails (copied from TDD P3.7)

If the ritual rating fails, apply these levers **in order** and re-test with 3 new people (for the owner self-playtest: choose the lever(s) you want applied and re-run after the agent lands them):

- **(L1)** visual beads on by default;
- **(L2)** chime every 33 double paces, about 50 m nominal;
- **(L3)** add the line *Steep or rough ground shortens your stride* to the briefing;
- **(L4)** remove the breath cue;
- **(L5)** switch to the true-distance chime (D1 alternative).

**Kill rule (BLOCKING):** If the median is still below 3.0 after L1 to L3, stop and escalate to the product owner; the outline's own test says the game dies if pacing is a chore.

Record the run in `docs/playtests/p3-report.md` (template provided) with the raw log, ratings, observations, pass/fail per criterion, levers applied and the decision.
