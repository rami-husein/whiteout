# WHITEOUT: Technical Design Document

Dec 15, 2026 · @dude

## 0. Purpose and operating rules

WHITEOUT is a browser game in which the player crosses a fogged alpine island using only a contour map, a compass and a pace count; this document splits it into seven phases that an LLM agent team can build in order, each ending in a gate that is checked by running commands.

**Product scope (v1).** Desktop browsers (current Chromium, Firefox and WebKit), keyboard and mouse. A static site with no backend that also runs offline. One world per UTC day, plus free practice seeds. No accounts and no network calls.

**Non-goals (v1).** Touch controls, multiplayer, server leaderboards, scripted story, localization, user-generated content, VR.

### Rules for agents

1. **Precedence.** Appendix A (constants) overrides phase text; phase text overrides the original outline; the outline overrides agent preference. All gameplay constants live in `src/core/constants.ts`. A literal gameplay number anywhere else fails review.
2. **Normative words.** MUST and MUST NOT block a gate. SHOULD is expected unless an ADR says otherwise. MAY is optional.
3. **Tags.** **\[Default\]** is a decision made here to settle an ambiguity in the outline (table below). **\[Tunable\]** is a number expected to change after playtests; change it in `constants.ts` only. **\[Human gate\]** needs a person: agents prepare the build and the protocol, then stop.
4. **You cannot see or hear the game.** Every visual or audio requirement therefore carries a proxy metric that code can measure (luma contrast, fog factor, spectral centroid, event timing). Meet the proxy, then attach screenshots or audio renders to the phase report for a human to check.
5. **Phases are sequential.** Do not start work that depends on a phase whose gate is open. Inside a phase, tasks in different lanes with no shared dependency run in parallel.
6. **Task completion.** A task is done when `npm run check` is green, its acceptance tests exist and pass, `docs/progress.md` has a line with the task ID and commit hash, and any deviation from this document has an ADR in `docs/decisions/`. No `TODO` without a task ID.
7. **Ambiguity.** Take the \[Default\], record an ADR of one paragraph, continue. Stop only at a \[Human gate\] or at an Appendix D item marked BLOCKING.

### Roadmap and gates

Seven phases and three human gates. Phases 2 and 3 can run in parallel once Phase 1 closes; every other phase waits for its predecessor.

*Diagram: Seven phases, with human gates after Phases 3, 4 and 7 (roadmap · 7 phases, 7 gates)*

Three gates need people to play the build; the other four are checks that agents run themselves.

### Where each outline element is built

| Outline element | Built in |
| --- | --- |
| Seeded heightmap terrain, fog, walking, compass (build step 1) | Phase 1 |
| Contour map rendered from the same heightfield (build step 2) | Phase 2 |
| Footstep and pacing audio, fatigue-driven pace corruption, terrain sense (build step 3) | Phase 3 |
| Glimpse system (build step 4) | Phase 4 |
| Landmark silhouettes, hut endpoint with light, cold meter (build step 5) | Phase 5 |
| Score screen, post-run path reveal, share image (Goal and scoring) | Phase 6 |
| Daily seed, share string, streaks (build step 6) | Phase 7 |

### Decisions taken where the outline was open

Each is a **\[Default\]**. Change one only through an ADR; the open product questions are in Appendix D.

| ID | Question | Decision | Reason |
| --- | --- | --- | --- |
| D1 | What does the 100 m chime measure? | Nominal distance: it fires every 65 double paces counted, whatever the ground. | A chime at true distance would be a free odometer and cancel the slope and fatigue corruption the outline asks for. The nominal chime still removes the chore of counting. |
| D2 | What is the confident mental path? | Two things: an automatic dead-reckoned ghost path (nominal stride along the true heading), and optional pencil fixes the player places on the map. | The reveal needs a measurable record of what the player believed. Only the ghost can be computed without input; fixes make the comparison real and also score glimpse recognition. Fixes are an addition to the outline. |
| D3 | Is artificial heading drift added? | No. Flag `HEADING_WANDER_DEG_PER_100M` exists and is 0. | Drift in the walking-in-circles literature comes from accumulating random errors when external cues are missing, not from a built-in bias. The player has no external cue in fog, so their own yaw errors are the drift. |
| D4 | How does the map coexist with the glimpse? | The map is a bottom sheet covering 58% of the screen height; the top 42% keeps showing the world, with the horizon re-centred in that band. The clock keeps running. | The glimpse mechanic needs the world and the map in view together. |
| D5 | How does cold behave? | Full rate while moving, one quarter rate while standing (map reading). | The outline wants carelessness, not speed, to be the killer. |
| D6 | How many scored attempts per day? | One per UTC day. Later runs of the same seed are practice and do not count toward streaks or share strings. | Replaying a known map teaches the answer. |
| D7 | Which day starts the count? | Day 1 is 2027-01-01 UTC (placeholder). | Needed to number puzzles; confirm the launch date. |
| D8 | Is magnetic declination modelled? | The data contract exists; the default is 0 degrees (off). | Realistic but adds a rule new players must learn; enable after playtests. |
| D9 | Where does audio come from? | All sound is synthesized at runtime with Web Audio; no sample files. | Agents cannot audition or license samples; procedural voices are testable offline and keep the bundle small. |
| D10 | Which huts are lit? | The map shows all huts and rings the destination. Only the destination has a lit window; the rest are dark decoys. | Gives the player a goal on the map while keeping a dark hut useful as a relocation point. |
| D11 | Is there a points score? | No. Distance from the hut door is the score; time breaks ties. | Matches the outline's score screen and keeps the share string readable. |

### Glossary

| Term | Meaning |
| --- | --- |
| Heightfield | 801 by 801 grid at 4 m spacing covering 3200 m by 3200 m. Stored as Uint16 in 1/16 m units with a 64 m offset. |
| Whiteout visibility (V0) | Distance at which terrain contrast falls to 5 percent. Default 38 m. |
| Glimpse | A 2.6 s window in which visibility rises to several hundred metres. |
| Double pace | Two steps. One double pace is 100/65 m = 1.538 m on firm level ground for the player's briefed stride. |
| Nominal distance | Double paces counted times 1.538 m. What the chime and the player believe. |
| Effort metres | Horizontal distance plus 8.33 times ascent in metres. Drives fatigue. |
| Fix | A pencil mark the player places on the map to say where they think they are. |
| DR path | Dead-reckoned ghost path: nominal stride along the true heading at each step. |
| Door | The point 2 m in front of the destination hut's door; arrival is measured to it. |
| Day number | Integer count of UTC days since Day 1; the seed key for the daily world. |

## 1. Global architecture and conventions

The game is one TypeScript codebase in which a pure `core/` package owns the world, the simulation and the scoring, while render, audio and UI layers only read from it; that split is what lets agents work in parallel and test without a screen.

### 1.1 Stack \[Default\]

| Concern | Choice | Notes |
| --- | --- | --- |
| Language | TypeScript, `strict: true`, ES modules | Node LTS current at scaffold time. |
| Build | Vite | Static output in `dist/`. |
| 3D | three.js with `WebGLRenderer` (WebGL2) | Pin an exact version at scaffold: run `npm view three version`, write it to `package.json` without a caret, record it in `docs/STACK.md`. Do not copy a version number from this document; npm mirrors disagreed on the latest release while this was researched. |
| Noise | `simplex-noise` 4.x (MIT), vendored into `src/vendor/` | Vendoring freezes the output so a dependency update can never change a daily world. Its docs say to give each `createNoise2D` call its own fresh PRNG instance. |
| PRNG | Own `sfc32`, seeded from a `cyrb128` string hash (`core/rng.ts`) | A published JS PRNG survey rates sfc32 best of the 128-bit options; the same survey says mulberry32 skips about a third of 32-bit values, so do not use it. |
| Audio | Web Audio API only | Procedural voices, no sample files (D9). |
| UI | Vanilla DOM and SVG for the HUD, Canvas2D for the map | No UI framework. |
| Tests | Vitest (Node), Playwright (Chromium, Firefox, WebKit) | Headless GL through SwiftShader or the browser's software path. |
| Workers | One module Web Worker for worldgen and contour extraction | `core/` MUST run unchanged in Node, a Worker and the main thread. |
| Hosting | Static files, no runtime network | Enforced by an e2e test that fails on any cross-origin request. |

### 1.2 Repository layout

```text
whiteout/
  package.json  tsconfig.json  vite.config.ts  playwright.config.ts
  docs/        STACK.md  progress.md  decisions/  playtests/
  src/
    contracts/   types and enums only; imports nothing; changes need an ADR
    core/        pure TS: no DOM, no three, no Date.now, no Math.random
      constants.ts  rng.ts  noise.ts  math.ts
      worldgen/    index.ts terrain.ts sites.ts flatten.ts hydrology.ts surfaces.ts features.ts names.ts
      sim/         step.ts stride.ts fatigue.ts cold.ts glimpse.ts compass.ts fixes.ts run.ts
      score/       metrics.ts dr.ts record.ts
      share/       day.ts seedkey.ts string.ts
    render/      terrain/ fog.ts sky.ts landmarks/ hut.ts camera.ts
    audio/       engine.ts mixer.ts voices/ director.ts
    ui/          hud/ map/ screens/ share/
    platform/    input.ts clock.ts storage.ts debug.ts
    app/         main.ts loop.ts states.ts
    vendor/      simplex-noise/
  tests/         unit/ e2e/ golden/
  tools/         balance.ts golden.ts bench.ts
```

### 1.3 Layering rules

- `contracts` imports nothing. `core` imports `contracts` and `vendor` only. `render`, `audio` and `ui` import `core` and `contracts`, never each other. `platform` imports `contracts` only. `app` imports everything and wires it together.
- MUST be enforced twice: an ESLint `no-restricted-imports` rule per directory, and `tests/unit/layering.test.ts`, which parses every import and fails on a violation.
- Render, audio and UI receive state through a read-only `SimView` and a per-frame list of `SimEvent`. They never mutate the sim.

*Diagram: Core stays pure; render, audio and UI only read it (layering · 5 layers, read-only flow)*

The app calls into core and the presentation layers; presentation layers read a view of core and never write to it.

### 1.4 Coordinates and units

- World frame: E (east, m), N (north, m), U (up, m). Origin at the south-west corner; E and N run 0 to 3200.
- Bearing: degrees clockwise from grid north, in \[0, 360). The forward unit vector in (E, N) is (sin b, cos b).
- three.js mapping: `x = E`, `y = U`, `z = -N`. Camera yaw is `rotation.y = -bearingRad`; pitch is `rotation.x`.
- Heightfield: column `i = E / 4`, row `j = N / 4`, index `j * 801 + i`. Height in metres is `data / 16 - 64`.
- Sim time is seconds, float, advanced in fixed steps of 1/60 s, and does not advance while paused.
- Name every quantity with its unit: `distM`, `timeS`, `bearingDeg`, `yawRad`.

### 1.5 Determinism rules

Everyone must get the same daily world. The ECMAScript spec lets engines approximate many `Math` functions, and MDN warns that different browsers, or the same engine on a different OS or architecture, can return different results; one analysis counts 22 of the 37 `Math` functions as implementation-approximated. Worldgen therefore follows these rules.

1. Code under `src/core/worldgen/` and `src/vendor/` MUST use only `+ - * /`, `Math.sqrt`, `floor`, `ceil`, `round`, `trunc`, `abs`, `min`, `max`, `fround`, `imul`, `clz32`. It MUST NOT use `sin`, `cos`, `tan`, `atan`, `atan2`, `exp`, `log`, `pow`, `cbrt`, `hypot`, `random`, `**` with a non-integer exponent, `Date`, `performance.now` or `Intl`. Enforce with an ESLint `no-restricted-properties` rule and a test that scans the vendored noise code.
2. All randomness comes from `Rng`. Each stage calls `rng.fork('<stage-name>')`, so adding a consumer never shifts another stage's stream.
3. Quantize before output: heights to 1/16 m with `Math.round`; hydrology in integers; every tie broken by cell index.
4. Golden hashes. `tests/golden/worlds.json` holds SHA-256 of the heightfield bytes (little-endian) and of the canonical JSON of `features`, for seeds `alpha`, `bravo`, `charlie`, `delta`, `echo`. The golden test MUST pass in Node, Chromium, Firefox and WebKit.
5. Before the Phase 7 freeze, regenerate goldens with `npm run golden:update` and review the diff. After the freeze, any change to generated output MUST bump `WORLDGEN_VERSION`.
6. The sim need not match bit for bit across engines (scores stay on the device) but MUST be reproducible within one engine: the same input sequence gives the same final state hash.
7. Render and audio code MAY use any `Math` function.

### 1.6 Core contracts

These files are the interface between lanes. Phases add fields only through an ADR.

```ts
// src/contracts/world.ts
export const enum Surface { Grass = 0, Scree = 1, Rock = 2, Bog = 3, Snow = 4, Ford = 5, Shore = 6 }
export type FeatureKind = 'cairn' | 'hut' | 'tarn' | 'mine' | 'tor' | 'summit' | 'saddle' | 'ridge' | 'stream' | 'wall' | 'fold';
export interface Vec2 { e: number; n: number }
export interface Heightfield { n: number; cellM: number; offsetM: number; data: Uint16Array }
export interface Polyline { pts: Float32Array; closed: boolean } // e,n pairs
export interface Feature { id: string; kind: FeatureKind; name: string; pos: Vec2; radiusM: number; history: string; geom?: Polyline }
export interface Weather { visibilityM: number; windFromDeg: number; windShiftAtS: number[]; windShiftDeg: number[]; sunAzimuthDeg: number; sunElevationDeg: number }
export interface World {
  spec: { seedKey: string; worldgenVersion: number; dayNo: number | null };
  hf: Heightfield;
  surface: Uint8Array;      // one Surface code per heightfield cell
  streamMask: Uint8Array;   // 1600 x 1600, 2 m cells, 1 = stream water
  streams: Polyline[];
  lakes: { surfaceM: number; outline: Polyline }[];
  features: Feature[]; start: Feature; hut: Feature; huts: Feature[];
  door: Vec2; startYawDeg: number;
  weather: Weather; declinationDeg: number; hash: string;
}
```

```ts
// src/contracts/sim.ts
export type RunOutcome = 'arrived' | 'cold' | 'abandoned';
export interface SimInput {
  dtS: number; moveFwd: number; moveStrafe: number;       // -1..1
  yawDeltaRad: number; pitchDeltaRad: number;
  sight: boolean; bezelDeltaDeg: number; mapOpen: boolean;
  walkTarget: Vec2 | null; placeFix: Vec2 | null; undoFix: boolean;
}
export interface Fix { tS: number; mark: Vec2; truth: Vec2 }
export interface GlimpseView { g: number; peakVisibilityM: number; windowAzDeg: number; active: boolean }
export interface SimView {
  tS: number; pos: Vec2; eyeU: number; yawRad: number; pitchRad: number; tiltRad: number;
  stepPhase: number; moving: boolean; mapOpen: boolean;
  fatigue: number; cold: number; visibilityM: number; glimpse: GlimpseView;
  compass: { needleDeg: number; bezelDeg: number; sighting: boolean };
  surfaceUnderfoot: Surface; fixes: readonly Fix[]; ended: RunOutcome | null;
}
export type SimEvent =
  | { type: 'step'; foot: 'L' | 'R'; surface: Surface; strideM: number; gradient: number; speedMps: number }
  | { type: 'chime'; index: number }
  | { type: 'glimpsePrewarm' } | { type: 'glimpseStart'; peakM: number } | { type: 'glimpseEnd' }
  | { type: 'fix'; fix: Fix } | { type: 'windShift'; fromDeg: number; toDeg: number }
  | { type: 'streamNear'; distM: number; bearingDeg: number }
  | { type: 'blocked'; reason: 'cliff' | 'sea' }
  | { type: 'arrive' } | { type: 'coldOut' } | { type: 'abandon' };
export interface Sim { view(): SimView; step(input: SimInput): SimEvent[]; snapshot(): unknown }
```

### 1.7 Main loop and app states

- Fixed 60 Hz sim step with an accumulator capped at 5 steps per frame. Render runs at display rate and interpolates position and yaw.
- Each `SimEvent` carries sim time; the audio layer converts it to an `AudioContext` time and schedules it with a 40 ms lookahead.
- App states: `boot`, `title`, `briefing`, `run` (pausable), `ending`, `result`.
- Wall-clock time is read only through `platform/clock.ts`, which tests replace with a fake.

### 1.8 Debug and test API

`window.__whiteout` exists only when the URL has `?debug=1` or the build mode is `test`. Without it, agents cannot reach specific states deterministically. It MUST provide:

| Method | Purpose |
| --- | --- |
| `getView()`, `getWorldSummary()` | Read sim state and world metadata. |
| `teleport(e, n, yawDeg)` | Place the player; clears pending steps. |
| `advance(seconds)` | Run the sim headless with no input. |
| `setFatigue(f)`, `setVisibility(m)`, `forceGlimpse(peakM?)` | Force states for tests. |
| `setSeed(key)`, `startRun()` | Load a world and begin. |
| `screenshot()` | PNG data URL of the canvas. |
| `rendererInfo()` | Draw calls and triangle count from `renderer.info`. |
| `lumaStats(x0, y0, x1, y1)` | Mean and standard deviation of luma in a pixel box, for contrast tests. |
| `exportRunRecord()` | The run record JSON (Phase 6). |

### 1.9 Budgets \[Tunable\]

| Metric | Budget | Measured by |
| --- | --- | --- |
| All worldgen stages | 2.5 s or less on a 4-core 3 GHz machine | `tools/bench.ts` |
| Contour extraction | 400 ms or less | `tools/bench.ts` |
| Draw calls in view | 150 or fewer | `renderer.info.render.calls` |
| Triangles in view | 250 k whiteout, 400 k at glimpse peak | `renderer.info.render.triangles` |
| Frame rate | 60 fps on an integrated-GPU laptop | Human check; CI records software-GL timing as information only |
| JS bundle | 450 KB gzip or less | Build script |
| Binary assets | None except favicon and share-card font fallback | Build script |
| JS heap after worldgen and map | 250 MB or less | Playwright `performance.memory` where available |

### 1.10 Art direction rules

Every phase MUST follow these. Hue is in degrees, saturation and lightness in 0 to 1.

| Token | HSL | Use |
| --- | --- | --- |
| `FOG` | 205, 0.07, 0.74 | Fog colour and scene background (no sky dome). |
| `GRASS` | 95, 0.12, 0.30 | Base terrain. |
| `ROCK` | 210, 0.06, 0.32 | Steep and high ground. |
| `SCREE` | 40, 0.05, 0.36 | Loose slopes. |
| `BOG` | 80, 0.10, 0.22 | Wet flats. |
| `SNOW` | 210, 0.04, 0.62 | Small high patches. |
| `WATER` | 205, 0.10, 0.20 | Streams and tarns. |
| `WARM` | 32, 0.90, 0.58 | Hut window and dawn only. |

- Terrain, fog and sky saturation MUST be 0.18 or less. `WARM` is the only saturated colour in the 3D world. UI chrome may use one muted rust (saturation 0.6 or less) for the north needle tip and the destination ring on the map.
- Proxy metric: mean unfogged luma of rendered terrain MUST fall in 0.22 to 0.42 and fog luma in 0.70 to 0.78, so distant ridges stay readable in a glimpse (Phase 4).
- Flat shading, no textures, no shadows, no post effects.

### 1.11 Check commands

- `npm run check` = `tsc --noEmit`, `eslint .`, `vitest run`, `vite build`, `playwright test --project=chromium`.
- `npm run check:all` adds Firefox and WebKit and the cross-engine golden test.
- Each phase lists any extra command its gate needs.

### 1.12 Lanes and file ownership

| Lane | Owns | Typical work |
| --- | --- | --- |
| A: Core and worldgen | `src/core/worldgen`, `src/core/noise.ts`, `src/core/rng.ts` | Terrain, hydrology, features, names |
| B: Sim and score | `src/core/sim`, `src/core/score`, `src/core/share` | Stride, fatigue, glimpse, metrics |
| C: Render | `src/render` | Chunks, fog shader, landmarks, camera |
| D: Audio | `src/audio` | Voices, mixer, director |
| E: UI and map | `src/ui`, `src/app` | HUD, map, screens, share image |
| F: QA and tooling | `tests`, `tools`, CI, `src/platform` | Goldens, e2e, balance harness |

A lane edits another lane's directory only through that lane's task. A change to `src/contracts` needs an ADR and a note in `docs/progress.md`; all lanes then rebase.

## Phase 1. Walk: scaffold, seeded terrain, fog, controller, compass

Phase 1 ends when a player can walk a seeded, fogged island with a working compass, and the same seed produces the same terrain bytes in every supported engine. This is the outline's weekend prototype.

**Depends on:** nothing. **Gate:** G0, below.

### P1.1 Terrain recipe (lane A)

Worldgen runs these stages in order: `terrain`, `hydrology`, `surfaces`, `sites`, `flatten`, `features`, `names`. Phase 1 implements `terrain` and a basic `surfaces`; `sites` is a placeholder that picks a start and a hut on any walkable flat ground (Phase 5 replaces it); the rest are stubs that return their input unchanged. Each stub MUST already have its final function signature so later phases only fill bodies.

For every grid point (E, N) in metres:

1. **Warp.** `wx = E + 60 * fbm(warpA, E/700, N/700, 2)` and `wy = N + 60 * fbm(warpB, E/700, N/700, 2)`.
2. **Mass.** `m = 0.5 + 0.5 * fbm(mass, wx/1400, wy/1400, 3)`, in \[0, 1\].
3. **Ridges.** Ridged multifractal: for octave k = 0..4, frequency `fk = 2^k / 650`, amplitude `ak = 0.5^k`, signal `s = (1 - abs(noise(ridge, wx*fk, wy*fk)))^2`, weighted by the previous octave's signal (`w = clamp(2 * prev, 0, 1)`, `w = 1` for k = 0). `r` is the weighted sum divided by the sum of the `ak`, in \[0, 1\].
4. **Hills.** `h = fbm(hills, wx/220, wy/220, 4)`, in \[-1, 1\].
5. **Raw elevation.** `E0 = 40 + AM*m + AR*r*m + AH*h` with starting values `AM = 260`, `AR = 110`, `AH = 16` **\[Tunable\]**.
6. **Island mask.** `d = sqrt(dx*dx + dy*dy) + 0.22 * fbm(coast, E/900, N/900, 3)` where `dx = (E - 1600)/1600`, `dy = (N - 1600)/1600`; `mask = 1 - smoothstep(0.55, 0.98, d)`.
7. **Height.** `H = E0 * mask - (1 - mask) * 14`, then `data = round((H + 64) * 16)` clamped to Uint16. Sea level is 0 m.

`fbm(field, x, y, octaves)` sums `gain^k * noise(field, x * 2^k, y * 2^k)` with gain 0.5 and divides by the sum of gains. `smoothstep(a, b, x)` is `t*t*(3 - 2*t)` with `t = clamp((x - a)/(b - a), 0, 1)`. Each field is `createNoise2D(rng.fork('terrain/<field>').float)`. Use only the operations allowed in section 1.5.

**Tuning rule.** The starting amplitudes are a first guess. The agent MUST adjust `AM`, `AR`, `AH` and the base frequencies until the statistics in A2 hold over 50 seeds, and record the final values in `constants.ts` with an ADR. Do not add terms.

### P1.2 Basic surfaces (lane A)

For each cell compute gradient `g` (central difference of the four neighbours, rise over run) and classify, first match wins. Thresholds are **\[Tunable\]**.

| Order | Surface | Rule |
| --- | --- | --- |
| 1 | Rock | `g > 0.62`, or height above 420 m and `g > 0.40` |
| 2 | Scree | `g > 0.38` |
| 3 | Snow | height above 430 m, `g < 0.30`, and `noise(snow, E/160, N/160) > 0.25` |
| 4 | Bog | `g < 0.06` and height below 90 m |
| 5 | Grass | everything else |

Phase 2 adds Ford and Shore and refines Bog using hydrology. Cells at or below 0 m are sea and carry no surface code that the sim reads.

### P1.3 Meshing and rendering (lane C)

- **Chunks.** The world is 25 by 25 chunks of 128 m (32 cells). Two chunk levels of detail: LOD0 every cell (4 m) under 192 m and LOD1 every second cell (8 m) under 448 m, measured from the chunk centre to the camera. Beyond 448 m, Phase 4 adds 512 m far tiles at 16 m spacing; Phase 1 may stop at LOD1.
- **Skirts.** Every chunk edge gets a skirt 8 m deep to hide cracks between levels.
- **Visibility radius.** `R_draw = 1.3 * V + 128` metres, where V is the current visibility. At V = 38 m this is 177 m, so only LOD0 chunks are drawn. Prefetch one chunk ring beyond `R_draw`.
- **Geometry.** `BufferGeometry` with `Float32` positions and `Uint8` normalized vertex colours. Index buffers are shared per level. Build at most 2 chunk meshes per frame; keep an LRU cache of 400 geometries.
- **Material.** `MeshLambertMaterial({ vertexColors: true, flatShading: true })`. Vertex colour is the surface colour from section 1.10 with lightness jittered by up to 4 percent using an integer hash of the cell index (not the RNG). One hemisphere light plus one directional sun at the weather's azimuth and 18 degrees elevation. No shadows.
- **Camera.** FOV 70 degrees (setting range 60 to 90), near 0.1, far `R_draw + 200`.
- **Background.** `scene.background` is the fog colour; there is no sky dome.

### P1.4 Fog (lane C)

- `scene.fog = new FogExp2(FOG, density)`. Density from visibility V: `density = FOG_K / V` with `FOG_K = 1.7308` (the square root of `-ln 0.05`, so terrain contrast has fallen to 5 percent at distance V). Expose `setVisibility(V)` in `render/fog.ts`.
- **Radial depth patch.** FogExp2 computes `1 - exp(-(density * depth)^2)`, and three.js feeds it the camera-space depth, not the straight-line distance. At the screen edge a point at the same real distance would then look clearer than one at the centre, which is wrong for a whiteout. At startup replace `vFogDepth = - mvPosition.z;` in `THREE.ShaderChunk.fog_vertex` with `vFogDepth = length( mvPosition.xyz );`. The patch function MUST throw if the original string is absent (the chunk text can change between three.js versions) and a unit test MUST read the chunk and assert the original string, so a version bump fails loudly.
- Verify the patch with test A8, not by trusting this paragraph.

### P1.5 Player controller (lane B)

`createSim(world, opts)` runs the controller; Phase 1 implements movement only.

- **Speed.** `v = WALK_SPEED_MPS * dirFactor * slopeFactor(g)`. `WALK_SPEED_MPS = 1.4` (Naismith's 12 minutes per kilometre is 1.39 m/s). `dirFactor` is 1.0 forward, 0.6 backward, 0.8 sideways; a diagonal input is normalized.
- **Slope factor.** `g` is the gradient along the movement direction, sampled 1.5 m ahead. Uphill `slopeFactor = 1 / (1 + SLOPE_SPEED_K * g)` with `SLOPE_SPEED_K = 4.0` **\[Tunable\]**; Naismith's own rule works out to about 8.3, and 4.0 halves that for playability. Downhill `slopeFactor = 1 + 0.5 * min(-g, 0.2)`.
- **Blocking.** Blocked if the destination height is below -0.3 m (sea) or the absolute gradient exceeds `MAX_WALKABLE_GRADIENT = 0.78` (about 38 degrees, cliff). On a block try the E and N components separately so the player slides along the obstacle. Emit `blocked` at most once per second.
- **Click to move.** `walkTarget` makes the sim turn yaw toward the target at up to 180 degrees per second and walk forward; any WASD input, or arrival within 1.5 m, cancels it. The picker raycasts the terrain within `1.3 * V` metres only.
- **Look.** Pointer lock. Pitch clamped to plus or minus 70 degrees. Yaw has no limit.
- **Eye.** `eyeU = height + 1.7`, smoothed with a 0.1 s time constant. Head bob is 0.025 m peak at the step rate and is disabled by the reduced-motion setting.
- **Step phase.** `stepPhase` advances by distance divided by step length. Phase 1 uses a constant step of `BASE_DOUBLE_PACE_M / 2` (0.769 m); Phase 3 replaces it with the stride model.
- **Spawn.** The player starts 4 m from the start cairn with yaw `world.startYawDeg`, drawn from `rng.fork('spawn-yaw')`, so the heading is unknown until the compass is read.

### P1.6 Compass (lane B model, lane E HUD)

The compass is a floating-card baseplate: the card carries the cardinal marks and 2 degree ticks and swings so that the current magnetic heading sits under a fixed lubber line; an outer bezel ring carries a bearing marker that the player sets.

- **Needle model.** Second-order spring on the card angle: `acc = wn^2 * wrap(target - needle) - 2 * zeta * wn * vel`, integrated semi-implicitly at 60 Hz. Normal use `zeta = 0.45`, `wn = 9` rad/s (about 20 percent overshoot, settling in about 1 s). Sighting uses `zeta = 0.8` (under 2 percent overshoot, settling in about 0.6 s).
- **Target.** `target = trueHeadingDeg - world.declinationDeg`. Declination is 0 in v1 (D8).
- **Walking wobble.** While moving and not sighting, add `2.5 * sin(pi * stepPhase)` degrees to the target. It is a function of step phase, so it is deterministic.
- **Bezel.** Q and E move the bezel marker by 1 degree per key press, held keys repeat at 10 per second; with Shift the step is 5. The marker lines up with the lubber line when heading equals the bezel bearing.
- **Sighting.** Hold right mouse button or `C`. The dial enlarges to 360 px at bottom centre, FOV narrows from 70 to 45 degrees over 0.25 s, mouse sensitivity halves, and the heading is also printed as an integer. The always-on pinned dial is 140 px at bottom left and prints no number.

### P1.7 Application shell and recorder

- Title screen with a Start button (this click later unlocks audio), a pause menu on Escape that freezes the sim, and the debug API from section 1.8.
- `core/score/record.ts` samples the track at 2 Hz: sim time, E and N in decimetres (Int32), yaw in tenths of a degree. Phase 6 builds scoring on it.

### P1.8 Tasks

| ID | Task | Lane | Needs | Done when |
| --- | --- | --- | --- | --- |
| P1-T01 | Scaffold, scripts, ESLint rules, CI, layering test | F | none | `npm run check` green on an empty app |
| P1-T02 | `constants.ts`, `math.ts`, `rng.ts` (cyrb128, sfc32, `fork`) | A | T01 | Unit tests: same seed gives same stream; forks are independent |
| P1-T03 | Vendor simplex-noise, banned-function lint and scan | A, F | T01 | A3 passes |
| P1-T04 | `terrain.ts` per 1.1 | A | T02, T03 | A1, A2 |
| P1-T05 | `surfaces.ts` basic, `sites.ts` placeholder, stubs for the other stages | A | T04 | World object validates against `contracts/world.ts` |
| P1-T06 | Worker wrapper, world hash, golden tool | A, F | T05 | A1 in Node and three browsers |
| P1-T07 | Chunk renderer with LOD, skirts, cache | C | T05 | A9 |
| P1-T08 | Fog controller and radial patch | C | T07 | A8 |
| P1-T09 | Sim controller, blocking, click-to-move | B | T05 | A5, A6 |
| P1-T10 | Input layer, pointer lock, camera rig | F, C | T09 | A11 |
| P1-T11 | Compass model | B | T01 | A7 |
| P1-T12 | Compass HUD and sighting view | E | T11 | Screenshot review in G0 |
| P1-T13 | App shell, title, pause, debug API | E, F | T10 | A11 |
| P1-T14 | Track recorder | B | T09 | Round-trip unit test |
| P1-T15 | Screenshot set and benchmark tool | F | T08, T13 | A10, A12 |

### P1.9 Acceptance tests

Test IDs A1 to A12 are local to this phase; other phases cite them as P1-A1 and so on. Section numbers without a P prefix (for example section 1.5) point to the global architecture in section 1.

- **A1 Golden worlds.** Hashes for seeds `alpha`, `bravo`, `charlie`, `delta`, `echo` match in Node, Chromium, Firefox and WebKit.
- **A2 Terrain statistics** over 50 seeds, land cells only (height above 0 m): land fraction of the 3200 m square between 0.45 and 0.65; maximum height between 350 and 600 m; height range at least 300 m; median gradient between 0.12 and 0.30; 90th percentile gradient at most 0.65; share of cells above `MAX_WALKABLE_GRADIENT` at most 5 percent. Failing seeds are listed in the test output.
- **A3 Determinism lint.** No banned function appears in `core/worldgen` or `vendor`; the scan also reads the vendored noise source.
- **A5 Sim.** A scripted 60 s input sequence run twice yields identical state hashes. On a synthetic uniform slope of 0.30 uphill, speed is `1.4 / (1 + 4.0 * 0.30) = 0.636 m/s` within 1 percent.
- **A6 Blocking.** A synthetic cliff above 0.78 and a synthetic sea edge both stop the player and emit `blocked`; sliding along a wall preserves the tangential component.
- **A7 Compass.** Step response of 90 degrees: overshoot between 10 and 25 percent, settled within 2 percent in 1.2 s or less (normal); overshoot under 3 percent and settled in 0.8 s or less (sighting).
- **A8 Fog.** The patch assertion passes. In an e2e scene, two identical boxes at 30 m radial distance, one at the screen centre and one 30 degrees off axis, differ in mean luma by at most 2 percent.
- **A9 Render budget.** For 5 seeds and 3 poses each at V = 38 m: at most 150 draw calls, 250 k triangles and 25 visible chunks.
- **A10 Worldgen time.** At most 2.5 s per seed in the Node benchmark; warn above 1.5 s.
- **A11 e2e.** The page loads with no console errors and no cross-origin requests; Start enters the run; injected W input for 10 s on flat ground moves the player 14 m within 2 percent.
- **A12 Screenshots (information).** 5 seeds, 3 views each, at V = 38 m and V = 300 m, saved to `docs/playtests/p1/`.

### P1.10 Gate G0

All of A1 to A11 pass with `npm run check:all`; A12 images are attached to the phase report; tag `phase-1`. No human gate.

## Phase 2. Map: hydrology, names, contours, map sheet

Phase 2 ends when the player can open a map drawn from the same heightfield they are walking on, measure bearings and distances on it, and pencil in where they think they are, while the map itself never shows where they actually are.

**Depends on:** Phase 1 gate G0. **Runs in parallel with:** Phase 3. **Gate:** G1a, below (automated only).

### P2.1 Hydrology (lane A)

The `hydrology` stage works in integer height units (1/16 m) and breaks every tie by cell index, so it obeys the determinism rules in section 1.5.

1. **Tarns first.** From candidate benches (gradient under 0.12, height 180 to 380 m, at least 150 m from the coast) pick 2 or 3 with a seeded shuffle. Excavate each as a bowl: radius R in \[25, 55\] m, depth `D` in \[3, 6\] m, floor `h - D * (1 - (r/R)^2)`. Water surface `S` is the lowest height on the ring at radius R minus 0.3 m. Cells whose floor is below `S` are lake. Each tarn MUST cover at least 40 cells.
2. **Fill depressions.** Priority-Flood on a binary heap implemented in `core` (no library), with each filled cell raised at least 1 unit above its spill neighbour. Outlets are sea cells and the map edge. The filled surface is for routing only; output heights stay as carved.
3. **Flow direction.** D8 on the filled surface. Neighbour order N, NE, E, SE, S, SW, W, NW. Compare drops as `drop * 1000` for edge neighbours and `drop * 707` for diagonals; ties go to the earlier neighbour.
4. **Accumulation.** Sort cells by filled height descending (counting sort on the integer height, then index) and add each cell's count to its receiver. Store as Uint32.
5. **Streams.** A cell is stream if accumulation is at least `STREAM_ACC_MIN = 3000` cells (about 4.8 ha) **\[Tunable\]**.
6. **Carving.** Lower each stream cell by `min(3.0, 0.6 * (1 + bitLength(floor(acc / STREAM_ACC_MIN))))` metres, where `bitLength(x) = 32 - clz32(x)`, and its 8 neighbours by 40 percent of that. Re-quantize.
7. **Polylines and mask.** Trace each reach downstream, split at confluences, smooth with 2 Chaikin passes, store in `world.streams`. Rasterize into `streamMask` (2 m cells) with width `1.5 + 0.8 * bitLength(floor(acc / STREAM_ACC_MIN))` metres, capped at 5 m.
8. **Surface refinement.** Ford: stream-mask cells. Shore: within 6 m of a lake edge. Bog: gradient under 0.08, height under 250 m, and either accumulation of at least 400 or within 25 m of a stream.
9. **Lakes.** `world.lakes` holds each surface height and outline. The sim blocks movement into water deeper than 0.5 m (`surface - floor`) with `blocked` reason `sea`.

### P2.2 Names (lane A)

- **Prominence tree.** Local maxima are cells higher than all 8 neighbours (ties by index) and at least 120 m high. Sweep cells from highest to lowest with union-find; when a cell joins two components, the lower peak's key col is that cell and its prominence is peak height minus col height.
- **Named features.** The 8 summits with highest prominence (each at least 35 m); the key col of each as a saddle; for the top 4 summits a ridge, traced as a greedy ascent from the col to the summit (highest 8-neighbour, ties by index), dropped if shorter than 150 m; the 6 streams with the greatest accumulation; every tarn.
- **Name generation.** `names.ts` holds word lists and per-kind templates; each name is drawn with `rng.fork('names/' + feature.id)`. Names are ASCII only. Uniqueness is enforced per world: on a clash take the next candidate, after 20 tries prefix `Little` or `Great`.

| Kind | Template | Example words |
| --- | --- | --- |
| summit | `[Adj] [SummitNoun]` or `[Animal] [SummitNoun]` | Pike, Knott, Fell, Crag, Nab, Dod, Law, Tor, Head, Man |
| ridge | `[Adj] [RidgeNoun]` | Ridge, Rigg, Edge, Spine |
| saddle | `[Adj] [SaddleNoun]` | Hause, Col, Gap, Notch |
| stream | `[Adj] [StreamNoun]` | Beck, Gill, Burn, Water |
| tarn | `[Adj] Tarn` or `[Adj] Lochan` | Tarn, Lochan, Pool |

Adjectives and animals: at least 24 and 8 respectively, for example Black, Grey, White, High, Low, Old, Long, Broad, Steep, Hollow, Cold, Stony, Lone, Wet, Dry, Bleak, Mossy, Narrow, Pale, Dark, Windy, Sheep, Crow, Fox, Hare, Kite, Raven, Hart.

### P2.3 Contours (lane A)

`core/map/contours.ts`, pure and worker-safe.

- Marching squares on the 4 m grid, interval `CONTOUR_INTERVAL_M = 10`, index contour every 50 m, plus the 0 m coastline. Levels are offset by +1/32 m so no grid height equals a level exactly.
- Join segments into polylines by hashing endpoints quantized to 1/64 m. Drop polylines shorter than 12 m. Output `{ levelM, index, lines: Polyline[] }[]`.
- Chaikin smoothing (1 pass) is applied at draw time, not stored.
- Bucket every polyline into a 256 m spatial grid for culling.

### P2.4 Map renderer (lane E)

Canvas2D, drawn on demand when the view changes, never every frame.

| Layer | Style (HSL: hue, saturation, lightness) |
| --- | --- |
| Paper | 45, 0.14, 0.85 |
| Hillshade | Precomputed 1600 by 1600 bitmap at 2 m per pixel in the worker; light from 315 degrees at 45 degrees elevation; multiply at 0.35 |
| Surface tint | Rock and scree grey, snow white, bog blue-grey, each at 12 percent |
| Sea, tarns | 205, 0.25, 0.78; tarn outline 205, 0.30, 0.50 |
| Streams | 205, 0.35, 0.50; 1 to 3 px by accumulation |
| Contours | 28, 0.35, 0.40 at 0.7 px; index lines 28, 0.35, 0.30 at 1.5 px with elevation labels |
| Grid | 500 m lines, 210, 0.08, 0.45 at 0.5 px; squares labelled A to G across and 1 to 7 down |
| Symbols | Start cairn (triangle with dot); huts (house outline); summit spot heights (triangle and metres) |
| Destination | Hut ring and label in the one muted rust accent (10, 0.60, 0.45) |
| Margin | Scale bar, north arrow with grid north and, when declination is not 0, magnetic north, legend, `Contour interval 10 m` |

- Labels are placed greedily in priority order (summits, tarns, huts, ridges, saddles, streams) with box collision; a label that collides is dropped, never overlapped. Index-contour labels go on lines longer than 300 m, at least 400 m apart.
- **No player marker, ever.** The map renderer MUST NOT receive the player's position.

### P2.5 Map interaction and layout (lane E)

- **Open and close.** `M`. The map is a bottom sheet covering 58 percent of the screen height (D4); `F` toggles full screen. Opening takes 150 ms. While the map is open the sim receives `mapOpen = true`: movement input is ignored, cold runs at the standing rate, and the pointer is released for the map.
- **Look while reading.** Left and right arrow keys turn yaw at 60 degrees per second so the player can scan the world through the top band.
- **Horizon re-centring.** With the sheet open call `camera.setViewOffset(W, H, 0, 0.29 * H, W, H)` so the centre of projection sits at 0.21 H, the middle of the visible band. Clear it when the sheet closes.
- **View.** Drag to pan, wheel to zoom from 0.3 to 3 pixels per metre, anchored at the cursor. First open centres on the start cairn; later opens restore the last view. Clamp to the world.
- **Ruler.** Hold `R` or press the ruler button; click point A then point B. It shows distance in metres (rounded to 5), grid bearing and, if declination is not 0, magnetic bearing. A third click starts over; right click cancels. The ruler never sets the bezel; the player does it with Q and E, which also work while the map is open.
- **Pencil fixes.** `P` or double click places a fix at the cursor, up to `MAX_FIXES = 12`; `Backspace` removes the last. Each is drawn as a pencil cross with its number. The sim stores `{ tS, mark, truth }`; the truth is never shown during the run.
- **Elevation assist.** Holding Alt shows the elevation under the cursor. Setting `assistElevation`, default off; the training run (Phase 7) turns it on.

### P2.6 Tasks

| ID | Task | Lane | Needs | Done when |
| --- | --- | --- | --- | --- |
| P2-T01 | Priority-Flood, D8, accumulation | A | G0 | P2-A1 |
| P2-T02 | Tarn excavation, stream carving, mask, polylines | A | T01 | P2-A1, P2-A2 |
| P2-T03 | Surface refinement, lake blocking in sim | A, B | T02 | Unit tests for Ford, Shore, Bog and water depth blocking |
| P2-T04 | Prominence tree, named features, name generator | A | T02 | P2-A1 (names) |
| P2-T05 | Marching squares, joining, spatial buckets | A | G0 | P2-A3 |
| P2-T06 | Hillshade bitmap in worker | E | G0 | Unit test: flat plane gives uniform value; known slope gives expected shade |
| P2-T07 | Map renderer, layers, label placement | E | T04, T05, T06 | P2-A4, P2-A8, P2-A9 |
| P2-T08 | Map sheet, view offset, input handling | E, C | T07 | P2-A6 |
| P2-T09 | Ruler and grid reference helper | E | T07 | P2-A5 |
| P2-T10 | Fixes in sim and on map | B, E | T08 | P2-A7 |
| P2-T11 | Golden update, screenshots, bench | F | all | P2-A2, P2-A10 |

### P2.7 Acceptance tests

- **P2-A1 Hydrology and names**, 50 seeds. Every stream path reaches the sea or a lake within 3000 steps with no cycle; total stream length 8 to 30 km; at least 5 distinct stream sources; 2 or 3 tarns, each at least 40 cells; at least 6 named summits in 90 percent of seeds; all names unique and ASCII.
- **P2-A2 Goldens.** Updated hashes (heightfield, `streamMask`, features, names) match in Node, Chromium, Firefox and WebKit.
- **P2-A3 Contours.** Every vertex's bilinear height is within 0.05 m of its level; at least 95 percent of lines are closed or end on the map edge or coast; at most 600 k vertices; extraction at most 400 ms.
- **P2-A4 Map isolation.** Rendering the map with the player at two different positions gives a byte-identical canvas; the renderer's signature has no position parameter.
- **P2-A5 Ruler.** (0, 0) to (0, 100) reads 0 degrees and 100 m; (0, 0) to (100, 100) reads 45 degrees and 140 m (141.4 rounded to 5); grid reference of (1250, 3150) is `C1` (columns A to G from the west edge, rows 1 to 7 from the north edge).
- **P2-A6 Sheet.** With the sheet open a test box dead ahead appears at 0.21 H, plus or minus 0.03 H; 5 s of W input leaves the position unchanged; cold advances at the standing rate.
- **P2-A7 Fixes.** Thirteen placements store 12; each fix's truth equals the sim position at that time to 0.01 m; `Backspace` removes the last; `SimView.fixes` reports them.
- **P2-A8 Map redraw.** At most 12 ms per redraw at 1920 by 1080 on the reference machine; in software-GL CI the limit is 36 ms.
- **P2-A9 Labels.** No two placed labels overlap; at least 90 percent of named summits and all huts are labelled at zoom 1.
- **P2-A10 Screenshots (information).** Three seeds at zoom 1 and 0.5 in `docs/playtests/p2/`.

### P2.8 Gate G1a

All of P2-A1 to P2-A9 pass under `npm run check:all`; screenshots attached; tag `phase-2`. No human gate; the map is judged for legibility in the Phase 3 playtest.

## Phase 3. Pace: stride, fatigue, audio, terrain sense

Phase 3 ends when walking sounds and feels like a counting ritual: footsteps and a nominal 100 m chime tell the player how far they have gone on paper, while slope, ground and fatigue silently make that number wrong. A human playtest decides whether the ritual works.

**Depends on:** Phase 1 gate G0 (Phase 2 can run alongside). **Gate:** G1, a human gate.

### P3.1 Stride and fatigue model (lane B)

Background used for calibration: most walkers take 60 to 70 double paces per 100 m, and a person of average height takes about 65; a pace in this usage is two steps. On the flat that gives the briefed `BASE_DOUBLE_PACE_M = 100 / 65 = 1.538` m. Uphill, one guide puts the increase at a third to a half more paces, while downhill is described as very random (roughly 40 to 80 per 100 m). Terrain adjustments of 50, 60, 70 and 80 double paces for hard, firm, rough and drifted ground circulate in the mountaineering literature, but the source we found is a reader comment attributed to a book, so treat the surface multipliers below as **\[Tunable\]** guesses, not facts.

| Factor | Rule |
| --- | --- |
| Slope | `g` is the gradient along the movement direction. Uphill `1 / (1 + 1.2 * g)`; downhill `min(1.10, 1 + 0.5 * (-g))`. At `g = 0.3` the stride is 0.735 (36 percent more paces); at `g = 0.4`, 0.676 (48 percent more). |
| Surface (stride) | Grass 1.00, Rock 0.95, Shore 0.95, Bog 0.88, Scree 0.87, Ford 0.85, Snow 0.80 |
| Surface (speed) | Grass 1.00, Rock 0.95, Shore 0.95, Bog 0.80, Scree 0.85, Ford 0.85, Snow 0.80; multiplies the Phase 1 speed |
| Fatigue | `F = 1 - exp(-E / 4000)` where `E` is effort metres: horizontal distance plus 8.33 times each metre climbed (Naismith: 1 minute per 10 m of ascent at 12 minutes per km). Stride factor `1 - 0.18 * F`. Fatigue never recovers. |

- Double-pace length `strideM = BASE_DOUBLE_PACE_M * slope * surface * fatigue`; one step is half of it.
- `stepPhase` advances by distance divided by step length. Each integer crossing emits a `step` event, alternating feet, the first being `L`.
- A **double pace** is counted on every `L` event, so a player counting only left-foot falls gets the figure the chime uses.
- **Chime.** `CHIME_EVERY_DOUBLE_PACES = 65`. On the `L` event that completes the 65th, 130th and so on, emit `chime`. Setting `chimeMode`: `nominal` (default, D1), `true` (fires every 100.0 m of real distance), `off`. Every tenth chime is a triple chime unless the setting `bundleKm` is off **\[Default: on\]**.
- Standing still adds no steps and no effort.
- Hidden state exposed to scoring: `doublePaces`, `nominalM = doublePaces * BASE_DOUBLE_PACE_M`, `pathM` (real distance walked).

### P3.2 Terrain sense (lanes B and C)

- **Camera tilt.** Display pitch offset `= clamp(0.5 * atan(g_view), -7, 7)` degrees, where `g_view` is the gradient straight ahead of the camera, smoothed with a 0.25 s time constant. Uphill looks up the slope. The aim direction used by the sim and compass is unchanged. The sign is **\[Tunable\]**; the playtest checks that it reads as natural.
- **Stream proximity.** Build a coarse index at world load: an 8 m grid that stores, for each cell, the nearest `streamMask` cell (multi-source breadth-first search). `nearestStream(pos)` returns distance and bearing. Emit `streamNear` at 10 Hz while the distance is 45 m or less.
- **Crest exposure.** `exposure = clamp((H(p) - mean of H at 8 points on a 120 m ring) / 25, -1, 1)`, recomputed every 0.25 s. Positive on crests, negative in hollows.
- **Wind.** Direction `= weather.windFromDeg + sum(windShiftDeg[i] * smoothstep((t - windShiftAtS[i]) / 20))`. The seeded weather has 2 to 4 shifts at times in \[240, 1500\] s with magnitudes of 25 to 70 degrees either way. The shift is never announced; the player can only notice the sound move. Test: every world has at least one shift of 25 degrees or more before 1200 s.

**Contract additions (approved by this document).** `SimView` gains `exposure: number`, `windFromDeg: number`, `doublePaces: number`, `nominalM: number`, `pathM: number`. `SimEvent` is unchanged.

### P3.3 Audio engine (lane D)

- **Lifecycle.** Create the `AudioContext` inside the Start click handler (browsers keep a context suspended until a user gesture, and `resume()` must be called from one). If the state is not `running` after 1 s, show a one-line toast and switch visual pace beads on.
- **Graph.** Buses `sfx`, `ambience`, `body` feed a master gain, then a `DynamicsCompressor` (threshold -18 dB, ratio 3, attack 5 ms, release 120 ms), then the destination. Setting sliders map `gain = v^2`.
- **Noise.** One shared 2 s mono noise buffer filled from a fixed-seed PRNG, so offline renders are reproducible. Per-step variation (frequency plus or minus 6 percent, gain plus or minus 1.5 dB) uses an integer hash of the step index, never `Math.random`.
- **Voice limit.** 12 simultaneous voices; each voice disconnects its nodes when it ends.
- **Scheduling.** Events carry sim time. The director converts it to context time plus a 40 ms lookahead; an event already in the past plays immediately.
- **Footstep voice.** Left-foot gain 1.0, right-foot 0.72 so counting left falls is easy. Per-surface recipe (**\[Tunable\]**):

| Surface | Noise path | Envelope | Extra |
| --- | --- | --- | --- |
| Grass | lowpass 900 Hz, Q 0.7 | attack 4 ms, decay 90 ms | thump sine 70 Hz at 0.5; swish layer highpass 2500 Hz, gain 0.08, decay 140 ms |
| Scree | bandpass 3200 Hz, Q 0.9 | 5 grains in 60 ms, 8 ms decay each | gain 0.6 |
| Rock | bandpass 1800 Hz, Q 2.5 | attack 1 ms, decay 35 ms | thump 110 Hz at 0.25 |
| Bog | lowpass 450 Hz, Q 1.2 | decay 160 ms | thump 55 Hz at 0.6; squelch sine gliding 220 to 90 Hz over 120 ms at 0.25 |
| Snow | highpass 1200 Hz then bandpass 2400 Hz, Q 1.5 | 2 grains, decay 110 ms | thump 60 Hz at 0.2 |
| Ford | bandpass 1400 Hz, Q 0.6 | attack 6 ms, decay 220 ms | second layer lowpass 600 Hz, gain 0.5, decay 300 ms |
| Shore | bandpass 2200 Hz, Q 0.8 | 3 grains | thump 90 Hz at 0.2 |

Slope shifts every filter frequency by `2^(-0.8 * g)` (lower uphill, brighter downhill). Decay scales with `clamp(strideM / BASE_DOUBLE_PACE_M, 0.7, 1.2)`.

- **Chime.** Two sine partials at 880 and 1318 Hz, attack 5 ms, exponential decay 1.4 s, second partial 20 ms late, level -14 dBFS. The triple chime repeats it three times 220 ms apart at 440 and 660 Hz.
- **Wind bed.** Looped noise through a bandpass at 500 Hz (Q 0.4), gain modulated by a 0.07 to 0.2 Hz low-frequency oscillator at 30 percent depth. Gain `= 0.25 + 0.55 * max(exposure, 0) - 0.10 * max(-exposure, 0)`; lowpass cutoff `400 + 1600 * max(exposure, 0)` Hz; an added whistle (bandpass 1100 Hz, Q 8) at gain `0.12 * exposure^2`. Stereo pan `= sin(windFromDeg - yawDeg)` so wind from the right sounds on the right. Phase 4 ducks it during a glimpse.
- **Stream bed.** Noise, highpass 300 Hz, bandpass 800 Hz (Q 0.5), 6 Hz gain flutter at 15 percent. Gain `= (1 - d/45)^1.5`; lowpass cutoff `600 + 2400 * (1 - d/45)` Hz; pan from the bearing relative to yaw.
- **Body.** Soft breath noise bursts; rate `0.3 + 0.35 * F` Hz and gain `0.02 + 0.10 * max(F, 0.8 * cold)`. This is a faint acoustic hint of fatigue and cold; drop it if the playtest shows it makes fatigue too easy to read.
- **UI sounds.** Bezel tick per degree and a 2.4 kHz click when the marker aligns within 0.5 degrees; paper rustle on map open and close (bandpass 2 kHz, 180 ms); pencil scratch on a fix (highpass 3 kHz, 90 ms).
- **Visual pace beads (assist).** Setting, default off, on when audio is unavailable: a row of 10 beads under the compass; one lights per chime; resets after 10.

### P3.4 Playtest harness (lanes E and F)

Phase 5 is not built yet, so the playtest build uses stand-ins: the placeholder hut from `sites` drawn as a warm emissive box visible within 110 m, arrival at 15 m, a 25 min timeout, and a plain text result (final distance, time, pace error percent).

- URL `?playtest=1` loads the fixed seed `playtest-1` and shows the briefing: *You are in fog. Press M for a map, hold C for the compass. Your pace is 65 double paces to 100 m on firm, level ground. The hut is marked on the map.*
- After the run, a four-question form: (1) counting paces by ear felt like a chore (1) or a ritual (5); (2) I understood why I ended up where I did (1 to 5); (3) I would play this again tomorrow (1 to 5); (4) free text.
- A local log (no network) records map opens and durations, compass sights, fixes, chimes, final distance, pace error, and the answers, and downloads as JSON.

### P3.5 Tasks

| ID | Task | Lane | Needs | Done when |
| --- | --- | --- | --- | --- |
| P3-T01 | Stride, surface speed, fatigue, step events, chime | B | G0 | P3-A1 to P3-A4 |
| P3-T02 | Stream index, exposure, wind model | B, A | G0 | P3-A11, P3-A12 |
| P3-T03 | Camera tilt | C | T01 | P3-A13 |
| P3-T04 | Audio engine, buses, noise buffer, lifecycle | D | G0 | P3-A9, P3-A10 |
| P3-T05 | Footstep voices and surface recipes | D | T04 | P3-A6, P3-A7 |
| P3-T06 | Chime, UI sounds | D | T04 | P3-A5 |
| P3-T07 | Wind, stream, body beds | D | T02, T04 | P3-A8, P3-A11 |
| P3-T08 | Director: event to voice mapping and scheduling | D | T05, T06 | P3-A5 |
| P3-T09 | Visual pace beads and settings entries | E | T01 | Screenshot plus unit test of bead state |
| P3-T10 | Offline render test utilities (FFT, centroid, RMS) | F | T04 | Used by P3-A6 to P3-A8 |
| P3-T11 | Playtest harness, log, form | E, F | T01 | P3-A14 |
| P3-T12 | Placeholder hut marker and timeout | C, B | G0 | Arrival test |
| P3-T13 | Playtest build, moderator script, report template | F | all | G1 prepared |

### P3.6 Acceptance tests

- **P3-A1 Stride table.** Grass, flat, `F = 0`: 1.538 m. Grass, `g = 0.3` uphill: 1.130 m (plus or minus 0.01). Bog, flat: 1.354 m. Scree, `g = -0.2`, `F = 0.5`: `1.538 * 1.10 * 0.87 * 0.91 = 1.339` m.
- **P3-A2 Fatigue.** At `E = 4000` effort metres `F = 0.632` and the fatigue stride factor is 0.886; `F` never decreases over a 1 h simulated walk.
- **P3-A3 Counting.** Walking 100 m on flat grass at `F = 0` yields 65 plus or minus 1 `L` events and the first chime within 1.5 m of 100 m. On a uniform 0.3 uphill the first chime fires at 73.5 m plus or minus 1.5 m of real distance.
- **P3-A4 Chime modes.** `true` fires at 100.0 m plus or minus 1 m regardless of ground; `off` never fires; the tenth nominal chime is flagged triple.
- **P3-A5 Timing.** In a fake-clock harness, every scheduled sound time is within 5 ms of the converted event time.
- **P3-A6 Surface timbre.** Render 1 s per surface with `OfflineAudioContext`. Spectral centroid: scree is at least 1.3 times grass; bog is at most 0.7 times grass; snow exceeds grass.
- **P3-A7 Slope timbre.** Centroid at `g = 0.3` uphill is at most 0.9 times flat; at `g = -0.3` it is at least 1.1 times flat.
- **P3-A8 Level.** Peak at most -3 dBFS; RMS of a 30 s mixed walk between -36 and -22 dBFS.
- **P3-A9 Lifecycle.** No `AudioContext` exists before the Start click; the state is `running` after it; with a stubbed `suspended` context, the toast and beads appear.
- **P3-A10 No leaks.** A simulated 10 min walk at 2 steps per second ends with at most 64 live audio nodes.
- **P3-A11 Wind.** After each shift ramp the direction equals base plus shift within 1 degree; pan equals `sin(relative angle)` within 0.01; every test world has a 25 degree or larger shift before 1200 s.
- **P3-A12 Stream proximity.** `nearestStream` agrees with brute force on 1000 random points within 4 m; `streamNear` fires at 10 Hz plus or minus 1 inside 45 m and never outside.
- **P3-A13 Tilt.** On a uniform 0.3 slope the offset converges to 7 degrees (clamped) within 0.2 degree; 63 percent of the way in 0.25 s plus or minus 0.05 s.
- **P3-A14 Harness.** The log validates against its JSON schema and downloads; the form blocks submission until questions 1 to 3 are answered.

### P3.7 Gate G1 (human)

Agents stop after P3-A1 to P3-A14 pass and the playtest build is tagged `playtest-1`. A human then runs the protocol; agents analyse the logs.

1. **Participants.** At least 5, none on the team, at least 3 who have never read a contour map. Sessions of 25 min, one at a time, seed `playtest-1`, headphones.
2. **Moderator.** Reads only the briefing text above; answers no navigation questions; notes what the person does when the first chime sounds and whether they count aloud.
3. **Pass criteria.** Median ritual rating at least 3.5; at least 2 of 5 finish within 100 m of the hut; at least 4 of 5 mention or use chimes or steps for distance; mean map opens per run at least 3; nobody quits before 8 min from confusion.
4. **If the ritual rating fails**, apply these levers in order and re-test with 3 new people: (L1) visual beads on by default; (L2) chime every 33 double paces, about 50 m nominal; (L3) add the line *Steep or rough ground shortens your stride* to the briefing; (L4) remove the breath cue; (L5) switch to the true-distance chime (D1 alternative).
5. **Kill rule.** If the median is still below 3.0 after L1 to L3, stop and escalate to the product owner; the outline's own test says the game dies if pacing is a chore. This is BLOCKING.
6. **If map legibility fails** (fewer than 2 of 5 finish and observers note the map is the cause), apply: elevation assist on, 5 m contour interval for lowland, larger labels, then re-test.
7. **Report.** `docs/playtests/p3-report.md` with raw logs, medians, observations and the levers applied.

## Phase 4. Glimpse: the fog tears

Phase 4 ends when, a few times per run, the fog opens for 2.6 s in one direction and shows real ridge lines and lake edges that the player can match to the map. This is the mechanic everything else serves, so it has its own human gate.

**Depends on:** Phase 1 (fog, camera) and Phase 3 (audio, wind). Phase 2 is needed for the in-run check that the map and the view are visible together. **Gate:** G2, a human gate.

### P4.1 Glimpse director (lane B)

`core/sim/glimpse.ts`, driven only by sim time, so a glimpse is reproducible.

- **Phases.** Prewarm event 1.0 s before the start; then ramp in 0.5 s, hold 1.1 s, ramp out 1.0 s (2.6 s total).
- **Envelope.** With `tau` seconds since the start: `g = smoothstep(0, 0.5, tau)` for `tau` up to 0.5; `g = 1` up to 1.6; then `g = 1 - smoothstep(0, 1.0, tau - 1.6)`; `g = 0` after 2.6.
- **Visibility.** `V(g) = V0 * (Vpeak / V0)^g`, interpolated in log space so the opening does not feel like a step. `V0` is the weather's base visibility (30 to 48 m, default 38).
- **Peak.** `Vpeak = clamp(350 + 5 * relief, 350, 900)` metres, where `relief = max(0, H(p) - mean of H at 12 points on a 150 m ring)`. A hilltop sees farther than a hollow.
- **Scheduled trigger.** The first glimpse at a seeded time in \[60, 90\] s (a teaching glimpse near the start), then every 180 to 300 s. Times come from `rng.fork('glimpse/' + k)` of the run seed, so every player on a daily seed gets the same schedule in run time.
- **Earned trigger.** Relief at least 12 m, gradient under 0.15, standing within that for 3 s, at least 90 s since the last glimpse ended.
- **Limits.** At most `GLIMPSE_MAX_PER_RUN = 8` in total. A scheduled glimpse that would start within 20 s after an earned one slides 60 s later.
- **Window direction.** Cast 8 rays from the player at 45 degree steps; for each, find the greatest elevation angle `atan((H(d) - eyeU) / d)` for `d` between 100 and 900 m; the ray with the greatest angle is the window azimuth (ties to the lower azimuth). The window points where the skyline is most informative, and the player does not know where it is until they look around.
- **Record.** Each glimpse stores `{ index, tS, pos, yawDeg, windowAzDeg, peakVisibilityM, trigger, fixWithin20s }`. The first fix placed within `GLIMPSE_FIX_WINDOW_S = 20` of the glimpse's end is attached.

**Contract additions.** `SimView` gains `glimpseCount: number`. `GlimpseView` is as in section 1.6 (`g`, `peakVisibilityM`, `windowAzDeg`, `active`). The run record gains `glimpses`.

### P4.2 Directional fog (lane C)

The outline calls for one shader uniform. The baseline below is that: a global fog density driven by `g`. The directional window is the default on top of it and can be switched off with `GLIMPSE_DIRECTIONAL = false`.

- **Global (fallback).** `scene.fog.density = FOG_K / V(g)`, one value for the whole frame.
- **Directional.** Extend the Phase 1 radial patch. In the vertex chunk add `varying vec3 vWorldDir` (world position minus camera position). Replace the exponential branch of `fog_fragment` with:

```glsl
float az = atan(vWorldDir.x, -vWorldDir.z);
float dA = abs(wrapPi(az - uWindowAz));
float w  = 1.0 - smoothstep(0.611, 1.309, dA);       // full inside 35 deg, none past 75 deg
float e  = uG * (uLift + (1.0 - uLift) * w);        // uLift = 0.2
float dens = fogDensity * exp(-e * uLogRatio);      // uLogRatio = ln(Vpeak / V0)
float fogFactor = 1.0 - exp(-dens * dens * vFogDepth * vFogDepth);
```

`fogDensity` stays at `FOG_K / V0`. Uniforms `uG`, `uWindowAz`, `uLogRatio`, `uLift`. As in Phase 1, the patch function MUST throw when the expected chunk text is missing and a unit test asserts it.

- **Tear tint.** Fog and background lightness rise from 0.74 to 0.77 as `g` goes to 1.
- **Draw radius.** `R_draw = 1.3 * V(g) + 128` using the window-direction visibility, so terrain beyond the normal radius appears.
- **Far tiles.** The world is covered by 7 by 7 far tiles of 512 m at 16 m spacing, built once at load (about 100 k triangles in total) and kept for the session. Chunk LOD1 and LOD0 sit on top as before. This keeps peak draw calls near 110: at most 49 far tiles, about 50 LOD1 chunks, about 12 LOD0 chunks.
- **Prewarm.** On `glimpsePrewarm`, raise the chunk build budget to 8 per frame and queue every LOD1 chunk within the peak radius first.

### P4.3 Cues and audio (lane D)

- On `glimpsePrewarm`, duck the wind bed to 25 percent over 0.6 s; this is the pre-cue, the sound of the wind dropping.
- During the hold, add a low air hush: lowpass noise at 200 Hz, gain 0.15, faded in over 0.4 s.
- After `glimpseEnd`, restore the wind over 1.5 s.
- No HUD element, no flash. The compass stays visible.

### P4.4 Tasks

| ID | Task | Lane | Needs | Done when |
| --- | --- | --- | --- | --- |
| P4-T01 | Envelope, visibility curve, peak and relief | B | G1 | P4-A1, P4-A3 |
| P4-T02 | Scheduler, earned trigger, limits | B | T01 | P4-A2 |
| P4-T03 | Window selection by ray casting | B | T01 | P4-A4 |
| P4-T04 | Glimpse record and fix association | B | T02 | P4-A12 |
| P4-T05 | Directional fog patch, uniforms, fallback | C | G1 | P4-A5, P4-A6 |
| P4-T06 | Far tiles and prewarm queue | C | G1 | P4-A8, P4-A9 |
| P4-T07 | Tear tint and radius control | C | T05 | P4-A7 |
| P4-T08 | Audio ducking, hush, restore | D | T01 | P4-A10 |
| P4-T09 | Debug API additions (`forceGlimpse(peakM, windowAzDeg)`) and synthetic ridge test world | F | T05 | Used by P4-A5, P4-A7 |
| P4-T10 | Playtest 2 build, 10 Hz yaw logging, form | E, F | all | G2 prepared |

### P4.5 Acceptance tests

- **P4-A1 Envelope.** `g(0) = 0`, `g(0.5) = 1`, `g(1.6) = 1`, `g(2.6) = 0`; ramps are monotone; total duration 2.6 s within one frame; `V(g)` matches the log-space formula.
- **P4-A2 Schedule.** Same seed gives the same schedule; the first is in \[60, 90\] s and later gaps in \[180, 300\] s; never more than 8; different seeds differ. On a synthetic hill with relief 20 m, 3 s of standing earns a glimpse; on a plateau with relief 5 m it does not; the 90 s cooldown holds; the slide rule applies.
- **P4-A3 Peak.** Relief 0 gives 350 m, relief 60 gives 650 m, relief 200 gives 900 m.
- **P4-A4 Window.** On a synthetic world with one tall ridge due east and flat ground elsewhere, the window azimuth is 90 degrees within 22.5; the choice is deterministic.
- **P4-A5 Shader.** Chunk assertions pass. A CPU reference of the fog formula matches a GPU read-back of a flat plane at three azimuths within 2 percent luma. With `GLIMPSE_DIRECTIONAL = false` the frame is uniform in azimuth.
- **P4-A6 Restore.** 3.1 s after the start the effective density is within 0.1 percent of baseline.
- **P4-A7 Silhouette contrast** (proxy for readable ridges). In the synthetic ridge world at `Vpeak = 600` and `g = 1`: luma difference between terrain and sky at the skyline is at least 0.10 for a ridge at 40 percent of `Vpeak` and at least 0.05 at 70 percent. If it fails, lower terrain luma in the art palette in section 1.10 within the 0.22 to 0.42 range before changing fog maths.
- **P4-A8 No pop-in.** For 5 seeds with a forced glimpse, at most 4 chunk or tile builds start after `glimpseStart`, and no frame has a missing far tile in view.
- **P4-A9 Budgets.** At `Vpeak = 900`: at most 150 draw calls and 400 k triangles.
- **P4-A10 Audio.** Wind gain is at most 0.3 times normal 0.6 s after prewarm and at least 0.95 times normal 1.5 s after the end.
- **P4-A11 Sheet and window.** With the map sheet open and the camera aimed at the window azimuth, a screenshot of the top 42 percent band has luma standard deviation at least 1.5 times that of the same view without a glimpse. (Information for the human gate.)
- **P4-A12 Association.** A fix placed 12 s after a glimpse's end attaches to it; one placed 25 s after does not.

### P4.6 Gate G2 (human)

The outline's own test: if the player leans forward when the fog opens, the game works. Operationalized as follows.

1. **Participants.** At least 5; at least 3 who did not take part in G1. Seed `playtest-2`, headphones, 25 min, screen recorded with consent.
2. **Telemetry.** Yaw at 10 Hz, glimpse events, fixes, map-open state.
3. **Pass criteria.**
   - In at least 60 percent of glimpses the yaw moves 20 degrees or more toward the window within 1.0 s of `glimpseStart`.
   - At least 50 percent of glimpses are followed by a fix within 20 s.
   - For at least 60 percent of those fixes the error is 200 m or less.
   - Median answer to *When the fog opened I wanted to look* is at least 4 of 5, and to *I recognised something on the map* at least 3 of 5.
4. **If it fails**, try in order and re-test with 3 new people: (L1) hold 1.6 s; (L2) widen the full-visibility window from 35 to 50 degrees; (L3) raise the minimum `Vpeak` to 450 m; (L4) earlier pre-cue at 1.5 s; (L5) after each glimpse, mark `windowAzDeg` as a faint tick on the compass bezel ring for 5 s.
5. **Report.** `docs/playtests/p4-report.md` with logs, medians, levers applied. If the criteria still fail after L1 to L5, escalate to the product owner (BLOCKING).

## Phase 5. Hut: sites, landmarks, beacon, cold, run lifecycle

Phase 5 ends when a complete run exists: a briefing, a start at a named cairn, a destination hut with the only lit window on the island, a cold meter that ends the run, and a world that validates itself so every daily seed is winnable.

**Depends on:** gate G2 (Phases 2 to 4). **Gate:** G3 (automated).

### P5.1 Sites and flattening (lane A)

The stage order is now fixed: `terrain`, `hydrology`, `surfaces`, `sites`, `flatten`, `features`, `names`. Streams and lakes are known before sites are chosen, so no hut can land on water. The Phase 2 prominence tree moves to `worldgen/prominence.ts`, is computed once after `terrain`, and is shared by `sites` and `names`.

1. **Start cairn.** Candidates are summits (prominence at least 35 m) and the point 60 percent of the way up each named ridge from its col. Keep those with gradient at most 0.35 within 10 m, at least 200 m from the coast and at least 25 m from stream or lake. Choose by seeded shuffle.
2. **Destination hut.** Candidates are flat ground: gradient at most 0.10 within 20 m, height 20 to 300 m, at least 25 m from any stream cell, 150 m from the coast and 100 m from the start. A candidate is accepted when all hold:
   - straight-line distance from the start is 1100 to 1700 m (`RUN_DIST_MIN_M`, `RUN_DIST_MAX_M`);
   - the straight line, sampled every 8 m, has cumulative absolute height change of at least 120 m and passes within 100 m of at least one stream cell;
   - a least-cost path exists (A\* on 8 neighbours over the 4 m grid, step cost `dist * (1 + 4 * max(0, g))`, cells blocked by the Phase 1 and 2 rules) with length at most 2400 m and at most 1.6 times the straight distance.
3. **Decoy huts.** 4 to 7 more huts, at least 250 m from each other and from start and destination, on the same flat-ground rule. At least 2 MUST lie within 600 m of the start-to-destination line so a dark hut can serve as a fix.
4. **Hut facing.** The door faces the direction of lowest mean height on a 40 m ring. The door point `world.door` is 2 m in front of the door.
5. **Flatten.** Each hut gets a platform of radius 12 m at the centre height, blended to the surrounding terrain out to 24 m with a smoothstep. The start cairn gets a 3 m disc.
6. **Self-validation.** After all stages, run the oracle check (A\* path exists and its walking time at base speed is at most 30 min). On failure re-roll deterministically with seed key suffix `#1`, `#2`, up to `#9`, and record `spec.rerolls`. Across 200 seeds at least 99 percent MUST pass with no re-roll.

**Contract additions.** `World.spec.rerolls: number`; `Feature.on?: string`, the name of the named place a landmark stands on (the nearest named summit, ridge or saddle within 150 m).

### P5.2 Landmarks (lane A data, lane C meshes)

| Kind | Count | Placement rule | Map symbol |
| --- | --- | --- | --- |
| tor | 5 to 8 | Summit or ridge point, prominence at least 20 m, gradient at least 0.25, 150 m apart | Black triangle, letter T |
| mine | 1 | Slope with gradient 0.25 to 0.5, height 150 to 350 m, within 120 m of a stream, at least 300 m from huts. Carve a 3 m notch and set a 40 m patch to scree | Circle with cross |
| wall | 1 to 3 | Dry-stone wall 200 to 600 m long, following a contour (height within 3 m) between 120 and 300 m. Walkable; a handrail, not a barrier | Dashed line |
| fold | 2 to 3 | Ring of radius 8 to 12 m on flat ground near a stream | Open circle |
| cairn | start plus 3 to 5 waymarks | Ridges and summits | Dot in triangle |
| hut | 5 to 8 | As in P5.1 | House outline |

- Minimum spacing between any two features is 60 m; none within 30 m of a lake edge.
- Names: tor `[Adj] Tor`; mine `Old [Noun] Level`; hut `[Adj] Bothy` or `[Noun] Hut`; fold `[Noun] Fold`; cairn `[Adj] Cairn`; walls are unnamed. Uniqueness rules as in P2.2.
- **History line** per feature from seeded templates, for example *Built 1887 by the Fell Club. Sleeps six.* or *Worked for lead until 1911.* Years 1790 to 1935. This text is invented flavour and appears in the reveal (Phase 6) and the map legend popup; no gameplay depends on it.
- The map renderer (P2.4) gains the symbols above, and labels follow the P2.4 priority order after summits, tarns and huts.

### P5.3 Meshes, hut and beacon (lane C)

All meshes are procedural, flat shaded, at most 1500 triangles each, merged per kind so landmarks cost at most 12 draw calls. Colours come from the art palette in section 1.10; wood is HSL 30, 0.10, 0.25.

- **Tor.** 4 to 7 stacked slabs. Base radius `r` in \[3, 6\] m; slab `i` has width `r * (1 - 0.12 * i) * (0.8 + 0.4 * h_i)`, height 1.5 to 3 m, rotation and offset from an integer hash of the feature id and `i`. Total height 6 to 14 m.
- **Mine.** Two A-frame legs of 0.4 m beams, 12 m tall; an octagonal sheave wheel at the top; a lean-to shed 6 by 4 by 3 m; a conical spoil heap 14 m radius and 4 m tall in scree colour.
- **Cairn.** Five stacked frustums, 1.8 m tall (start cairn 2.4 m with a flat cap stone, waymarks 1.2 m).
- **Wall.** Box segments 0.8 m wide, 1.2 m tall, top jittered 0.15 m.
- **Fold.** Ring of box segments 1.2 m tall with a 2 m gap.
- **Hut.** Body 5 by 4 m, walls 2.4 m, gable roof 1.8 m to the ridge, chimney 0.6 by 0.6 by 1.2 m, door 0.9 by 1.9 m, window 0.8 by 0.8 m on the door wall.
- **Beacon (destination only).** A window quad in `WARM` plus a soft additive sprite of radius 3 m. Its fog density is `0.30 * fogDensity`, so with `V0 = 38` it fades out near 127 m, and it stays visible at several hundred metres in a glimpse. A 6 percent flicker at about 7 Hz from deterministic noise of sim time. One `PointLight` in `WARM`, intensity 2.5, distance 30 m, destination only. Decoy windows are dark rock grey. A test counts emissive objects: exactly one beacon exists.

### P5.4 Run lifecycle and cold (lane B, lane E)

- **States.** `title` to `briefing` to `run` to `ending` to `result`. `run` can pause. Legal transitions only; anything else throws in dev and is ignored in production.
- **Briefing** (one screen). Day number and date; *Start: the cairn on {Feature.on}.*; *A lit window waits at {hut name}. Find it before the cold finds you.*; *Your pace: 65 double paces to 100 m on firm, level ground.*; weather as words (visibility `V0` under 34 m: Thick; 34 to 42: Dense; over 42: Heavy; wind from the eight-point compass word); declination only if not 0; a Walk button. It MUST NOT show any coordinate or any distance to the hut.
- **Cold.** `cold` runs 0 to 1. Rate per second `= (1 / (COLD_MOVING_MINUTES * 60)) * (moving ? 1 : 0.25) * (1 + 0.5 * max(exposure, 0))` with `COLD_MOVING_MINUTES = 50` **\[Tunable\]**. Standing or reading the map costs a quarter as much (D5).
- **Cold effects.** Frost vignette alpha `0.6 * smoothstep(0.35, 1, cold)`; camera shiver of 0.25 degrees at 9 Hz scaled by `smoothstep(0.6, 1, cold)` (off with reduced motion); the breath voice (P3.3); five warmth pips at top centre, lit count `ceil((1 - cold) * 5)`, no numbers.
- **Cold out.** At `cold >= 1` emit `coldOut`, fade to black over 2 s, outcome `cold`.
- **Arrival.** Within `ARRIVE_RADIUS_M = 15` of `world.door`: emit `arrive` once, freeze movement, brighten the beacon, and over 6 s tint fog and background to dawn (HSL 32, 0.35, 0.78); outcome `arrived`.
- **Abandon.** Escape then Give up, with a confirm. Outcome `abandoned`. It counts as the day's attempt (D6).
- **Checkpoint.** `sim.snapshot()` every 5 s: position, yaw, counters, fatigue, cold, glimpse state, track and fixes. Phase 7 stores it; Phase 5 only provides and tests `snapshot` and `restore`.

### P5.5 Balance harness (lane F)

`tools/balance.ts` runs three bots over 200 seeds and writes `docs/balance.md`. Bands are **\[Tunable\]** and informational except the oracle.

| Bot | Behaviour | Target |
| --- | --- | --- |
| Oracle | Knows true position; follows the least-cost path | At least 99 percent arrive, cold at most 0.65 (a MUST: otherwise worlds or constants are wrong) |
| Dead reckoner | Knows start and pace; walks the straight bearing for the nominal distance, then searches a square spiral with 20 m spacing; no glimpses | 10 to 35 percent arrive |
| Dead reckoner with glimpses | As above, but at each glimpse relocates to the truth with 80 m error and re-aims | 50 to 80 percent arrive |

If the bands are missed, adjust in this order: `COLD_MOVING_MINUTES`, beacon radius factor, `ARRIVE_RADIUS_M`, glimpse count and `Vpeak` floor. Record each change in an ADR.

### P5.6 Tasks

| ID | Task | Lane | Needs | Done when |
| --- | --- | --- | --- | --- |
| P5-T01 | Shared prominence pass; new stage order | A | G2 | Goldens regenerated; P2 tests still pass |
| P5-T02 | Start and hut selection, decoys, A\* | A | T01 | P5-A1 |
| P5-T03 | Flatten, self-validation and re-roll | A | T02 | P5-A1, P5-A3 |
| P5-T04 | Landmark placement, names, history lines | A | T02 | P5-A2 |
| P5-T05 | Landmark meshes and merge | C | T04 | P5-A4 |
| P5-T06 | Hut, window, beacon, point light | C | T02 | P5-A5 |
| P5-T07 | Cold model and effects | B, E | G2 | P5-A6 |
| P5-T08 | Arrival, dawn tint, cold-out, abandon | B, C | T06, T07 | P5-A7 |
| P5-T09 | App states, briefing, checkpoint snapshot | E, B | T07 | P5-A8, P5-A9 |
| P5-T10 | Map symbols and legend for new kinds | E | T04 | Screenshot review; P2-A9 still passes |
| P5-T11 | Balance harness and bots | F | T03, T08 | P5-A10 |

### P5.7 Acceptance tests

- **P5-A1 Sites,** 200 seeds. Straight distance 1100 to 1700 m; path length at most 2400 m and 1.6 times straight; route interest and a stream crossing in at least 90 percent; door gradient at most 0.10 within 20 m; no stream cell within 25 m of the door; 5 to 8 huts; at least 2 decoys near the line in at least 90 percent; at least 99 percent need no re-roll.
- **P5-A2 Features.** Counts within the table ranges; spacing at least 60 m; names unique; history lines non-empty; goldens updated and equal across engines.
- **P5-A3 Flatten.** Height standard deviation within 12 m of each door is at most 0.1 m.
- **P5-A4 Silhouettes.** Each kind at most 1500 triangles; at most 12 merged draws; rendering each kind as a black 32 by 32 silhouette from 300 m, pairwise overlap (intersection over union) between kinds tor, mine, cairn, hut and fold is at most 0.6.
- **P5-A5 Beacon.** With `V0 = 38` the beacon differs from its surroundings by at least 0.15 luma at 100 m and not at 160 m; in a forced glimpse with `Vpeak = 600` it is visible at 400 m with hue 20 to 45 degrees and saturation at least 0.5; exactly one emissive beacon exists.
- **P5-A6 Cold.** Moving 3000 s on flat ground gives `cold = 1` within 1 percent; standing 600 s gives 0.05 plus or minus 0.002; at exposure 1 the moving rate is 1.5 times faster.
- **P5-A7 Arrival.** Within 15 m the `arrive` event fires once; at 15.1 m it does not; afterwards input is ignored; the dawn tint reaches its target in 6 s plus or minus 0.2.
- **P5-A8 Lifecycle.** Only legal transitions occur; Give up ends the run with outcome `abandoned`; restoring a snapshot and running 60 s of the same input gives the same state hash as an uninterrupted run.
- **P5-A9 Briefing.** Contains day number, start name, hut name, pace line and weather words; contains no digits other than the day number, the date and the pace figures; contains no coordinates.
- **P5-A10 Balance.** The oracle band holds; the other bands are reported in `docs/balance.md`.

### P5.8 Gate G3

P5-A1 to P5-A9 and the oracle band pass under `npm run check:all`; five full-run screenshots (briefing, start, beacon approach, cold, arrival) are attached; tag `phase-5`. No human gate; the balance report goes to the product owner.

## Phase 6. Reveal: scoring, path reveal, share image

Phase 6 ends when every finished run produces a compact record, a score screen that overlays the confident path on the true one, and a share image that people will want to post.

**Depends on:** gate G3. **Gate:** G4 (automated).

### P6.1 Run record (lane B)

The sim samples a track at 2 Hz from the first step. Each sample is six integers: time in tenths of a second, E and N in decimetres, yaw in tenths of a degree, and the dead-reckoned (DR) position E and N in decimetres. The sim updates the DR position on every `step` by adding the nominal stride `BASE_DOUBLE_PACE_M / 2` along the heading at that step, ignoring slope, ground and fatigue. This is the ghost path of D2.

```ts
// src/core/score/record.ts
export interface GlimpseRecord { index: number; tS: number; pos: Vec2; yawDeg: number; windowAzDeg: number; peakVisibilityM: number; trigger: 'scheduled' | 'earned'; fixWithin20s: Fix | null }
export interface RunRecord {
  v: 1;
  seedKey: string; dayNo: number | null; worldHash: string; worldgenVersion: number; rerolls: number;
  scored: boolean;                 // false for practice runs
  startedAtUtcMs: number;          // from platform/clock, informational
  outcome: RunOutcome;
  durationS: number; movingS: number;
  track: Int32Array;               // 6 ints per sample, see above
  fixes: Fix[]; glimpses: GlimpseRecord[];
  counters: { doublePaces: number; pathM: number; fatigueEnd: number; coldEnd: number; mapOpenS: number; mapOpens: number; sights: number };
  final: { pos: Vec2; distToDoorM: number };
}
export function encodeRecord(r: RunRecord): Promise<Uint8Array>;   // JSON header plus zigzag-varint deltas, gzip when CompressionStream exists
export function decodeRecord(b: Uint8Array): Promise<RunRecord>;   // throws RecordError on bad data or unknown version
```

Budget: a 25 min run encodes to 16 KB or less.

### P6.2 Metrics (lane B)

`core/score/metrics.ts` is a pure function `computeMetrics(record, world)`. Every value that can be undefined is `null`, never `NaN`.

| Metric | Definition |
| --- | --- |
| `finalDistanceM` | Distance from the final position to `world.door`. For `arrived` runs it is at most 15 m and is not shown as the headline. |
| Headline | `arrived`: duration as `mm:ss`. Otherwise `finalDistanceM`. For ordering runs: arrived runs by time, then failed runs by distance. |
| `straightM` | Distance from the start position to the door. |
| `pathM` | Real distance walked. |
| `wanderFactor` | `pathM / straightM`, or null when `pathM` is 0. |
| `thoughtM` | `doublePaces * BASE_DOUBLE_PACE_M`, the distance the chime and pace count say you walked. |
| `paceErrorPct` | `(thoughtM - pathM) / pathM * 100`, or null when `pathM` is 0. Positive means you believed you had walked farther than you did. |
| `driftCurve` | For every 10 s of run time, the distance between the true position and the DR position, interpolated from the track. |
| `maxDriftM`, `finalDriftM` | Maximum and last value of `driftCurve`. |
| `fixErrors` | For each fix, the distance from `mark` to `truth`. |
| `glimpseStats` | Count; number followed by a fix within 20 s; median error of those fixes; each glimpse's fix error or null. |
| `passedFeatures` | Features whose nearest approach to the track is 60 m or less, with that distance, nearest first, at most 5. |
| Time split | `movingS`, `mapOpenS`, `mapOpens`. |

There is no composite points score (D11).

### P6.3 Reveal screen (lane E)

Built on the Phase 2 map renderer with an overlay layer. The renderer still receives no live player position; during the reveal it receives a finished record.

- **Layout.** At 1000 px wide or more: map on the left two thirds, panel on the right third. Below that, stacked.
- **Timeline.** 0 to 1 s: fit the view to the path bounds plus 200 m. 1 to 7 s: draw the true path at up to 12 times real time (capped so the whole draw takes at most 6 s) as a bold 3 px line (HSL 215, 0.20, 0.22), and in sync the DR ghost as a dashed line in muted rust (10, 0.45, 0.45). When the draw reaches each fix time, show the pencil mark, a thin line to the true position and the error in metres. At each glimpse show an eye icon at the true position with a wedge toward `windowAzDeg`. At the end show the final position, the hut ring, a 100 m circle around the hut, and for failed runs a dashed line with the final distance. Click or Space skips to the end. With reduced motion the end state shows at once.
- **Panel.** Headline as in P6.2 with the outcome words (*Found Fell Bothy in 17:32* or *Cold. 212 m short of Fell Bothy.*); rows for time, distance walked against distance you counted, pace error, route efficiency, glimpses recognised as `k of n`, mean fix error, maximum drift; the drift chart; the hut's history line; up to 3 passed features with distance, for example *Old Tor, 22 m*.
- **Drift chart.** Line of `driftCurve` against time, 120 px high, y axis from 0 to the maximum rounded up to the next 50 m (at least 100), glimpse ticks along the bottom, fix dots with their error. Axis titles *minutes* and *metres*. The element has an `aria-label` that states the maximum and the final drift.
- **Actions.** Save image, Copy result, Practice this day again (marks the next run as practice), Close.

### P6.4 Share image (lane E)

`renderShareImage(record, world, opts): Promise<Blob>` returns a 1080 by 1350 PNG.

- **Layout.** Title band `WHITEOUT No. 412`; outcome line; the headline in 96 px type; a 1000 by 900 map area; footer with pace error, glimpses `k of n`, route efficiency and the site address from config key `SHARE_URL` (placeholder until the host is chosen).
- **Map area.** Paper colour, sea, coastline, 50 m index contours only at low contrast, the true path as a bold line, the DR ghost dashed, start and hut markers, fix error lines. Decimate the path with Douglas-Peucker at 6 m, at most 600 points.
- **Fonts.** System sans-serif stack only; no downloaded fonts.
- **Practice runs** carry a `PRACTICE` stamp.
- **Privacy.** The image carries the day number and nothing else about the player or the device; no metadata.
- **Delivery.** If `navigator.canShare({ files })` is true, call `navigator.share` with a file named `whiteout-no-412.png`; otherwise download it. *Copy result* writes the text string from Phase 7 to the clipboard, with a visible textarea fallback if the write is refused.

### P6.5 Tasks

| ID | Task | Lane | Needs | Done when |
| --- | --- | --- | --- | --- |
| P6-T01 | Track sampling with DR position | B | G3 | P6-A3 |
| P6-T02 | Record type, codec | B | T01 | P6-A2 |
| P6-T03 | Metrics | B | T01 | P6-A1, P6-A4 |
| P6-T04 | Reveal overlay layers | E | T03 | P6-A5 |
| P6-T05 | Reveal timeline and panel | E | T04 | P6-A5 |
| P6-T06 | Drift chart | E | T03 | P6-A6 |
| P6-T07 | Share image renderer | E | T03 | P6-A7, P6-A10 |
| P6-T08 | Share delivery and fallbacks | E, F | T07 | P6-A8 |
| P6-T09 | Bot-generated records for screenshots | F | G3 | Used by P6-A5 and G4 |

### P6.6 Acceptance tests

- **P6-A1 Metrics.** (a) A 1000 m straight walk at nominal stride gives pace error 0 percent and final drift 0. (b) The same walk at 0.9 times nominal stride gives pace error plus 11.1 percent and final drift 111 m. (c) A run abandoned before the first step gives `pathM = 0` with `paceErrorPct` and `wanderFactor` null and no `NaN` anywhere. (d) A fix with mark 100 m east of truth reports error 100 m.
- **P6-A2 Codec.** Round trip is exact for a 3000-sample record; a 25 min record is 16 KB or smaller; truncated data and unknown versions raise `RecordError`.
- **P6-A3 Sampling.** Cadence 2 Hz plus or minus one sample over 10 min; a final sample exists at run end; DR position after 65 steps heading north equals 100 m north within 0.2 m.
- **P6-A4 Passed features.** Deterministic, sorted, limited to 5, none beyond 60 m.
- **P6-A5 Reveal.** From a synthetic record: the canvas is not blank; the draw completes within 8 s; skip and reduced motion work; pixels of the true-path colour and the hut ring exist; no console errors.
- **P6-A6 Chart.** Number of points is `floor(duration / 10) + 1`; the y axis maximum follows the rule; the `aria-label` names both drift values.
- **P6-A7 Image.** Size 1080 by 1350; PNG signature; at least 5 percent of pixels differ from the background; with text disabled the image is byte-identical across two renders in the same browser.
- **P6-A8 Delivery.** With stubbed `share` and `canShare` the file name is `whiteout-no-412.png`; without them a download starts; a rejected clipboard write shows the textarea.
- **P6-A9 Privacy.** Neither image nor text contains the seed key (other than the day number), a timestamp more precise than the date, or any device data.
- **P6-A10 Practice.** A practice record's image carries the stamp and its share text is withheld (Phase 7).

### P6.7 Gate G4

All of P6-A1 to P6-A10 pass under `npm run check:all`. Using the three balance bots from P5.5, produce reveal and share images for 5 seeds each (15 images) and attach them for human review; tag `phase-6`. No human gate.

## Phase 7. Daily: seed, share string, streaks, polish, release

Phase 7 ends when strangers can open the site on any day, get the same world as everyone else, finish or fail it, share the result, come back tomorrow with a streak, and learn the rules in a short training walk, all with no server.

**Depends on:** gate G4. **Gate:** G5, a human release gate.

### P7.1 Day number, seed and attempts (lanes B and F)

```ts
// src/core/share/day.ts
export const DAY_ONE_UTC = '2027-01-01';                       // placeholder, Appendix D
export function dayNumber(utcMs: number): number;            // floor((utcMidnight(utcMs) - utcMidnight(DAY_ONE_UTC)) / 86400000) + 1; 0 or less before launch
export function seedKeyForDay(n: number): string;            // 'd' + n
export function msUntilNextDay(utcMs: number): number;
```

- Compute with integer milliseconds and `Date.UTC`; never use local-time getters. Wall-clock time enters only through `platform/clock.ts`.
- The seed string handed to worldgen is `whiteout|v{WORLDGEN_VERSION}|{seedKey}`.
- **Modes.** Today's daily is the only scored mode. `?d=N` (N up to today) opens an archive day and `?seed=text` (ASCII, at most 40 characters) a custom seed; both are practice. `?training=1` starts the training walk. Before launch day, day numbers of 0 or less show a preview that is practice only.
- **Attempt lock** (D6). Starting a scored run writes `attempt.d{N} = { status: 'inProgress', startedAtUtcMs }` and a checkpoint every 5 s. A reload offers Resume. Finishing, including Give up, writes `finished`. A second start of the same day is a practice run and is labelled. If the day rolls over mid-run, the run keeps its seed. Clearing storage clears the lock; with no server this is an accepted limit and is stated in the README.

### P7.2 Share text (lane B)

`buildShareText(record, world, opts): string`, at most 280 characters, withheld for practice runs.

```text
WHITEOUT No. 412
🏠 17:32  🧭 pace +9%  👁 2/3
⬛⬛⬛⬛⬛⬛⬛⬛⬛⬛
(10 rows of 10 cells in all)
whiteout.example/?d=412
```

- Headline stat: `🏠 mm:ss` when arrived; `❄ 212 m` (final distance) when cold; `🏳` with no value when abandoned. Then `🧭 pace +9%` (rounded, omitted if null) and `👁 k/n` glimpses recognised.
- **Grid.** 10 by 10 cells of 320 m, row 1 at the north edge. A cell is visited if any point of the track, interpolated every 40 m, lies in it. Symbols by priority: `🟧` hut cell, `🟥` final cell for a failed run, `⬜` start cell, `🟦` visited, `⬛` otherwise.
- **Variants.** Setting `shareStyle`: `emoji` (above), `plain` (`WHITEOUT No. 412 | FOUND 17:32 | pace +9% | glimpses 2/3`, no emoji, no grid), `none` (text without the grid).
- The address is `SHARE_URL + '/?d=' + dayNo`; `SHARE_URL` is a config constant.

### P7.3 Persistence and streaks (lane F)

All storage goes through `platform/storage.ts`, which wraps every read and write in `try/catch`.

| Key | Content |
| --- | --- |
| `whiteout.v1.profile` | `{ v, created, played, won, streak: { current, best, lastDay }, winStreak: { current, best, lastDay }, history: HistoryEntry[] }`, history limited to the last 60 days |
| `whiteout.v1.records` | The last 10 encoded run records, in IndexedDB when available, otherwise `localStorage` |
| `whiteout.v1.settings` | Settings object with `v` |
| `whiteout.v1.attempt.d{N}` | Attempt lock and checkpoint; keep the last 3 days |

- **Streak.** A scored run counts as played for its day whatever the outcome (D6 keeps one try a day, so giving up costs the day). `streak`: if `lastDay == N - 1` then `current + 1`; if `lastDay == N` no change; otherwise 1. `winStreak` uses the same rule but only for `arrived`, and any non-arrived run resets it. Displayed streaks are 0 if `lastDay` is before yesterday.
- **Failure handling.** A profile that fails to parse is copied to `whiteout.v1.profile.corrupt.{ts}` and a new one starts. A quota error drops the oldest records first. If storage is unavailable, run in memory and show a banner saying progress will not be saved.
- **Migration.** `migrate(obj)` switches on `v`; v1 is the identity. Unknown future versions are read-only.
- **Backup.** Settings has Export progress (JSON download) and Import (file picker, with a confirm that replaces the current profile).

### P7.4 Training walk and primer (lane E)

The title screen offers: Today's Whiteout (disabled once finished, then showing the result and the time to the next one), Training, Practice, How it works, Settings. A first-time visitor sees one line: *New here? Try the 4 minute training walk.*

- **World.** Seed `training`, visibility 400 m, no glimpses, no cold, destination 500 to 800 m from the start (option `runDist` on world generation), `assistElevation` on, and a *you are here* dot on the map. The dot is an app-level overlay enabled only by the `training` flag; the P2.4 renderer stays position-free, and a test proves no non-training run ever draws it.
- **Prompts,** each completing on a measurable state: (1) *Hold C to raise your compass* completes after 1 s of sighting; (2) *Press M. Contour lines join points of equal height; close together means steep* after 3 s with the map open; (3) *Hold R and measure from the cairn to the hut* after a ruler measurement; (4) *Set the bezel with Q and E, then turn until the marker lines up* after 1 s within 2 degrees; (5) *Walk. Each chime is 100 m by your pace on level ground* at the first chime; (6) *Steep ground shortens your stride; climb and listen* at the second chime; (7) *On the map press P to pencil where you think you are* at the first fix.
- **Contour primer.** Three static panels drawn at runtime from a synthetic 120 m cone hill with the contour renderer, no image files: height slices from the side, the same slices from above, and a steep side beside a gentle side. Each panel has at most 25 words.

### P7.5 Settings and accessibility (lane E)

| Setting | Default | Notes |
| --- | --- | --- |
| Master, effects, ambience volume | 0.8, 1.0, 0.8 | Gain is the square of the slider value |
| Mouse sensitivity, invert Y | 1.0, off | Range 0.5 to 2 |
| Field of view | 70 | 60 to 90 |
| Reduced motion | Follows `prefers-reduced-motion` | Turns off head bob, shiver, camera tilt and the reveal animation |
| Chime mode, bundle every tenth chime | nominal, on | D1 |
| Visual pace beads | off | On automatically when audio is unavailable |
| Elevation assist | off | Alt reads height under the cursor |
| Share style | emoji | emoji, plain, none |
| UI scale | 100% | 100 to 150 |
| High-contrast HUD | off | Outlined compass and pips at full contrast |

- Key bindings are fixed in v1 but read from one table in `platform/input.ts` so that rebinding can be added later.
- HUD text is at least 14 px. Nothing depends on colour alone. Menus are keyboard-navigable and labelled. The run itself is not screen-reader playable; say so on the How it works page.
- The sim pauses when the tab is hidden or the window loses focus.

### P7.6 Resilience and performance (lanes C, E, F)

- **Adaptive quality.** If the 95th percentile frame time over 5 s exceeds 22 ms, lower the pixel ratio by 0.15 down to 0.6, then lower the draw-radius factor from 1.3 to 1.15. Raise them again only after 15 s under 12 ms.
- **Context loss.** Handle `webglcontextlost` and `webglcontextrestored`: pause, rebuild GPU resources, resume with the same sim state.
- **Unsupported browsers.** No WebGL2: show a plain page listing requirements. Worker failure: fall back to main-thread worldgen with a progress bar for the stages (terrain, rivers, map).
- **Pointer lock denied.** Fall back to drag-look.
- **Errors.** A global handler shows *Something went wrong. Your attempt is saved.* and a Copy diagnostics button. Nothing is ever sent.
- **Offline.** SHOULD: a service worker precaches the build so the daily world, which is computed locally, plays offline. A new version is applied at the next load or after a run ends, never during one.

### P7.7 Release engineering (lane F)

- `npm run release:check` = `check:all`, bundle size, licence scan, network audit and golden-freeze check.
- **CSP:** `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:; connect-src 'self'`. Hashed assets cached for a year; `index.html` not cached.
- `THIRD_PARTY.md` lists runtime dependencies with licence text (three.js and simplex-noise are MIT).
- **Worldgen freeze.** Set `WORLDGEN_VERSION = 1`, tag `worldgen-v1`, commit goldens (including days 1, 2, 366 and 1000). From then on a CI job fails any change to generated output unless the version is bumped (section 1.5).
- Footer shows the build hash, date and worldgen version. The share-preview image is produced at build time by the P6.4 renderer on a bot run, so no outside artwork is used.
- README with run, test, build and gate instructions; `docs/ARCHITECTURE.md` condensed from this document; `docs/HOWTO-PLAYTEST.md`.

### P7.8 Tasks

| ID | Task | Lane | Needs | Done when |
| --- | --- | --- | --- | --- |
| P7-T01 | Day number, seed key, countdown | B | G4 | P7-A1, P7-A2 |
| P7-T02 | Attempt lock, checkpoint storage, resume | F, B | T01 | P7-A3 |
| P7-T03 | Share text builder and variants | B | G4 | P7-A5 |
| P7-T04 | Storage layer, profile, streaks, migration, backup | F | T01 | P7-A4, P7-A6 |
| P7-T05 | Title screen, mode routing, result and countdown view | E | T02, T04 | P7-A13 |
| P7-T06 | Training world options, prompts, overlay dot | E, A | G4 | P7-A7 |
| P7-T07 | Contour primer panels | E | G4 | Screenshot review |
| P7-T08 | Settings screen and accessibility | E | T04 | P7-A8 |
| P7-T09 | Adaptive quality, context loss, fallbacks, error handler | C, E | G4 | P7-A9, P7-A10 |
| P7-T10 | Service worker and update policy | F | T05 | P7-A11 |
| P7-T11 | Debug API additions: `autopilot('oracle' or 'dr')`, `setClock(utcMs)` | F | G4 | Used by P7-A13 |
| P7-T12 | Release scripts, CSP, licences, freeze job, docs | F | all | P7-A12 |
| P7-T13 | Playtest 3 build and protocol | F | all | G5 prepared |

### P7.9 Acceptance tests

- **P7-A1 Day maths.** `2027-01-01T00:00:00Z` gives 1; `2027-01-01T23:59:59.999Z` gives 1; `2027-01-02T00:00:00Z` gives 2; 29 February 2028 gives 425; before launch gives 0 or less. `msUntilNextDay` at 23:59:59Z is 1000. The suite runs under `TZ=America/Los_Angeles` and `TZ=Pacific/Kiritimati` with identical results.
- **P7-A2 Daily worlds.** The goldens for days 1, 2, 366 and 1000 match in Node, Chromium, Firefox and WebKit.
- **P7-A3 Attempts.** Start marks `inProgress`; reload offers Resume and restores to within one checkpoint; finish and Give up mark `finished`; the next start that day is practice.
- **P7-A4 Streaks,** table-driven. Consecutive days increase; a repeat on the same day changes nothing; a gap resets to 1; `abandoned` counts as played but resets `winStreak`; display is 0 when `lastDay` is before yesterday.
- **P7-A5 Share text.** Golden strings for arrived, cold and abandoned records; at most 280 characters; exactly 10 rows of 10 in `emoji` style; symbol priority holds when hut, final and start cells coincide; `plain` and `none` variants; practice returns no string.
- **P7-A6 Storage.** A corrupt profile is quarantined and replaced; a thrown quota error drops old records; with storage disabled the banner shows and play continues; export then import reproduces the profile.
- **P7-A7 Training.** Prompts complete in order using the debug API; destination 500 to 800 m away; cold stays 0; the dot appears only in training, checked by pixel test in a normal run.
- **P7-A8 Settings.** Values persist and apply; with `prefers-reduced-motion` emulated, bob, shiver, tilt and reveal animation are off.
- **P7-A9 Resilience.** Forced context loss recovers within 3 s with the same sim hash; 10 s of hidden tab adds no sim time; denied pointer lock falls back to drag-look.
- **P7-A10 Adaptive quality.** Injected 30 ms frames lower the pixel ratio stepwise to 0.6 and then the radius factor; injected 8 ms frames restore them only after 15 s.
- **P7-A11 Offline.** After one load, with the network disabled, the app starts and generates today's world; a pending update does not reload during a run.
- **P7-A12 Release.** Bundle at most 450 KB gzip; no binary assets beyond those allowed; zero cross-origin requests; CSP present with no violations in the console over the full journey test; `THIRD_PARTY.md` covers every runtime dependency; the freeze job passes.
- **P7-A13 Full journey** in all three browsers using `autopilot`: title, daily, briefing, run, arrive, reveal, share image and text, reload with state intact; a second run that day is practice; with `setClock` moved one day, the seed changes and the streak is 2.

### P7.10 Gate G5 (human, release)

1. **Playtest 3.** At least 8 people, at least 4 new to the game, on the same device class they will use. Two sessions 24 h apart on consecutive daily seeds.
2. **Pass criteria.** At least 70 percent finish the first run (arrive or cold) with no moderator help; at least 50 percent return for the second day; median answer to *I would post this image* at least 3.5 of 5; no P0 defect (crash, data loss, unwinnable seed) and at most 3 P1 defects.
3. **Owner sign-off.** The product owner confirms every Appendix D item: launch date and `DAY_ONE_UTC`, `SHARE_URL`, the final name and a trademark check on it, and the hosting target.
4. **Release.** Tag `v1.0.0` and `worldgen-v1`, deploy `dist/`.

**Out of scope after release:** touch controls, server leaderboards, further biomes, rebindable keys, localization.

## Appendices

### Appendix A. Constants

Every value below lives in `src/core/constants.ts` under the given name. **\[Tunable\]** values are starting guesses to be adjusted only by playtest or by the tuning rules in the phase text; the others are fixed by design or by units.

| Constant | Value | Tag | Phase |
| --- | --- | --- | --- |
| `WORLDGEN_VERSION` | 1 | Fixed | 1 |
| `WORLD_SIZE_M`, `CELL_M`, `GRID_N` | 3200, 4, 801 | Fixed | 1 |
| `HF_OFFSET_M`, `HF_UNIT_M` | 64, 1/16 | Fixed | 1 |
| `SEA_LEVEL_M` | 0 | Fixed | 1 |
| `AM`, `AR`, `AH` (terrain amplitudes, m) | 260, 110, 16 | Tunable | 1 |
| `CHUNK_M`, `LOD0_MAX_M`, `LOD1_MAX_M` | 128, 192, 448 | Tunable | 1 |
| `FAR_TILE_M`, `FAR_TILE_STEP_M` | 512, 16 | Tunable | 4 |
| `V0_DEFAULT_M`, `V0_RANGE_M` | 38, 30 to 48 | Tunable | 1 |
| `FOG_K` | 1.7308 (square root of -ln 0.05) | Fixed | 1 |
| `R_DRAW_FACTOR`, `R_DRAW_MARGIN_M` | 1.3, 128 | Tunable | 1 |
| `EYE_HEIGHT_M` | 1.7 | Fixed | 1 |
| `WALK_SPEED_MPS` | 1.4 | Tunable | 1 |
| `BACK_FACTOR`, `STRAFE_FACTOR` | 0.6, 0.8 | Tunable | 1 |
| `SLOPE_SPEED_K` | 4.0 | Tunable | 1 |
| `MAX_WALKABLE_GRADIENT` | 0.78 (about 38 degrees) | Tunable | 1 |
| `SEA_BLOCK_DEPTH_M`, `LAKE_BLOCK_DEPTH_M` | 0.3, 0.5 | Fixed | 1, 2 |
| `FOV_DEG`, `SIGHT_FOV_DEG`, `PITCH_LIMIT_DEG` | 70, 45, 70 | Tunable | 1 |
| `NEEDLE_ZETA`, `NEEDLE_WN`, `SIGHT_ZETA` | 0.45, 9, 0.8 | Tunable | 1 |
| `WOBBLE_DEG`, `BEZEL_STEP_DEG`, `BEZEL_FAST_STEP_DEG` | 2.5, 1, 5 | Tunable | 1 |
| `STREAM_ACC_MIN` | 3000 cells | Tunable | 2 |
| `CONTOUR_INTERVAL_M`, `CONTOUR_INDEX_EVERY_M` | 10, 50 | Fixed | 2 |
| `GRID_SQUARE_M` | 500 | Fixed | 2 |
| `MAX_FIXES` | 12 | Tunable | 2 |
| `MAP_SHEET_FRACTION` | 0.58 | Tunable | 2 |
| `BASE_PACES_PER_100M`, `BASE_DOUBLE_PACE_M` | 65, 1.538 | Fixed (briefed) | 3 |
| `SLOPE_STRIDE_K`, `DOWNHILL_STRIDE_MAX` | 1.2, 1.10 | Tunable | 3 |
| Surface stride factors | Grass 1.00, Rock 0.95, Shore 0.95, Bog 0.88, Scree 0.87, Ford 0.85, Snow 0.80 | Tunable | 3 |
| Surface speed factors | Grass 1.00, Rock 0.95, Shore 0.95, Bog 0.80, Scree 0.85, Ford 0.85, Snow 0.80 | Tunable | 3 |
| `ASCENT_EFFORT_M` | 8.33 | Fixed (Naismith) | 3 |
| `FATIGUE_TAU_M`, `FATIGUE_MAX_STRIDE_LOSS` | 4000, 0.18 | Tunable | 3 |
| `CHIME_EVERY_DOUBLE_PACES`, `CHIME_BUNDLE` | 65, every 10th | Tunable | 3 |
| `CAMERA_TILT_GAIN`, `CAMERA_TILT_MAX_DEG`, `CAMERA_TILT_TAU_S` | 0.5, 7, 0.25 | Tunable | 3 |
| `STREAM_AUDIBLE_M` | 45 | Tunable | 3 |
| Wind: shifts, window, magnitude, ramp | 2 to 4, 240 to 1500 s, 25 to 70 degrees, 20 s | Tunable | 3 |
| `GLIMPSE_FIRST_S`, `GLIMPSE_GAP_S` | 60 to 90, 180 to 300 | Tunable | 4 |
| `GLIMPSE_PREWARM_S`, ramp in, hold, ramp out | 1.0, 0.5, 1.1, 1.0 | Tunable | 4 |
| `GLIMPSE_MAX_PER_RUN` | 8 | Tunable | 4 |
| Peak visibility | `clamp(350 + 5 * relief, 350, 900)` m | Tunable | 4 |
| Earned glimpse | relief 12 m, gradient 0.15, dwell 3 s, cooldown 90 s | Tunable | 4 |
| `GLIMPSE_WINDOW_FULL_DEG`, `_NONE_DEG`, `GLIMPSE_LIFT` | 35, 75, 0.2 | Tunable | 4 |
| `GLIMPSE_FIX_WINDOW_S` | 20 | Tunable | 4 |
| `RUN_DIST_MIN_M`, `RUN_DIST_MAX_M` | 1100, 1700 | Tunable | 5 |
| `ARRIVE_RADIUS_M` | 15 | Tunable | 5 |
| `COLD_MOVING_MINUTES`, standing factor, exposure gain | 50, 0.25, 0.5 | Tunable | 5 |
| `BEACON_FOG_FACTOR` | 0.30 | Tunable | 5 |
| `TRACK_HZ` | 2 | Fixed | 1, 6 |
| `SHARE_GRID`, share cell size, `SHARE_MAX_CHARS` | 10, 320 m, 280 | Fixed | 7 |
| `DAY_ONE_UTC`, `SHARE_URL` | 2027-01-01, to be set | Open (Appendix D) | 7 |
| Adaptive quality | p95 above 22 ms lowers; below 12 ms for 15 s raises | Tunable | 7 |

### Appendix B. Gates at a glance

| Gate | After | Kind | Pass condition |
| --- | --- | --- | --- |
| G0 | Phase 1 | Automated | P1 tests A1 to A11 pass in Node and three browsers |
| G1a | Phase 2 | Automated | P2-A1 to P2-A9 pass |
| G1 | Phase 3 | **Human** | Ritual rating median at least 3.5 and the other criteria in P3.7; kill rule below 3.0 after levers |
| G2 | Phase 4 | **Human** | At least 60 percent of glimpses draw a look toward the window, plus the recognition criteria in P4.6 |
| G3 | Phase 5 | Automated | P5-A1 to P5-A9 and the oracle band |
| G4 | Phase 6 | Automated | P6-A1 to P6-A10 |
| G5 | Phase 7 | **Human** | P7-A1 to P7-A13, release playtest and owner sign-off |

### Appendix C. Risk register

| Risk | Why it matters | Mitigation and early signal |
| --- | --- | --- |
| Pacing by ear is a chore | The outline names it as the thing that kills the game | G1 with a pre-planned lever list and a kill rule; visual beads and 50 m chime are already specified |
| Ridge silhouettes unreadable in a glimpse | The whole mechanic depends on recognition | Luma-contrast proxy P4-A7 and a bounded terrain luma range; G2; the lever list in P4.6 |
| Daily world differs between browsers | Players would not share the same puzzle | Banned-function rules, vendored noise, quantized output, goldens in four engines; MDN and the ES spec allow `Math` functions to differ by engine |
| Generated world unwinnable or dull | One bad day costs trust | Oracle path validation with deterministic re-roll; 200-seed tests; balance bots |
| Agents cannot judge look or sound | Subjective quality would go unchecked | Measurable proxies in every phase, attached screenshots, and three human gates |
| Novices cannot read contours | The friend in the outline's test has never seen a map | Elevation assist, ruler, training walk, contour primer; G1 criterion on finishing |
| Frame rate on integrated GPUs | Far tiles and a directional fog shader add cost | Budgets in section 1.9, far-tile merge, adaptive quality |
| three.js update breaks the shader patches | The fog patches replace text inside engine chunks | Pinned exact version; patch functions throw when the text is missing; unit tests read the chunk |
| Terrain, stride and cold numbers are guesses | The stride surface table rests on a secondary source, and cold length is a feel value | Marked Tunable; all adjustment goes through playtest and the balance report |
| Share grid spoils the route | Daily players compare path shape | `shareStyle` can drop the grid; the grid shows only 10 by 10 visited cells |
| Cheating by clock or storage | There is no server | Accepted for v1; scores are local; stated in the README |
| Storage disabled or full | Streaks would vanish silently | In-memory fallback with a banner, export and import |
| Scope growth beyond the outline | Fixes, ruler and training are additions | Each is flagged in D2 and Appendix D; fixes can be removed without breaking other systems |
| Procedural audio sounds thin | Footsteps are the core loop | Recipes are data and tunable; G1 listens; sample-based audio is a later swap behind the same voice interface |

### Appendix D. Open product questions

| ID | Question | Default used | Blocks |
| --- | --- | --- | --- |
| Q1 | Launch date, hence `DAY_ONE_UTC` | 2027-01-01 | G5 |
| Q2 | Final name and a trademark check; WHITEOUT is a working title and a common word | Keep working title | G5, BLOCKING |
| Q3 | Hosting target and `SHARE_URL` | None; static hosting | G5, BLOCKING |
| Q4 | Are pencil fixes (D2) accepted as an addition to the outline? | Yes. If no, drop fixes and glimpse recognition; the reveal shows the ghost path only | Phase 2 start |
| Q5 | Nominal or true-distance chime (D1) | Nominal; revisit after G1 | G1 |
| Q6 | Does giving up count as played for the streak? | Yes | Phase 7 |
| Q7 | Magnetic declination on at launch? | Off | Phase 7 |
| Q8 | Day boundary: UTC or local midnight? | UTC, so everyone has the same world; it resets at an odd local hour in some zones | Phase 7 |
| Q9 | Who runs the human gates, with how many people (5, 5, 8) who are not on the team? | None assigned | G1, BLOCKING |
| Q10 | Touch and mobile support after v1 | Out of scope | None |

### Appendix E. Sources and what they support

Pages opened in full during research:

- [Great Outdoors, pacing and timing](https://www.pressreader.com/uk/the-great-outdoors-uk/20211001/282535841482217): most people take 60 to 70 double paces per 100 m; Naismith's Rule as 12 minutes per km plus 1 minute per 10 m of ascent.
- [OS Maps, measuring distance](https://osmaps.com/discover/guides/advanced-guide-measuring-distance/): about 65 paces per 100 m for average height; a pace is two steps; steep slopes shorten stride.
- [Harvey Maps, what is a pace](https://www.harveymaps.co.uk/acatalog/Pacing---what-is-a-pace-.html): about 65 flat; uphill a third to a half more; downhill very random.
- [Section Hiker comment thread](https://sectionhiker.com/pacing-and-estimating-distance-by-blake-miller/): the 50, 60, 70, 80 double-pace adjustments appear only in a reader comment attributed to a book, so the surface stride factors are marked Tunable.
- [Max Planck Institute press release on Souman et al.](https://www.mpg.de/596269/pressRelease200908171): walkers stayed straight with sun or moon visible, circled without noticing under cloud, and blindfolded walkers circled; the authors attribute it to accumulating random sensory error rather than a leg-length bias. Full citation: Souman, Frissen, Sreenivasa and Ernst, Current Biology 19(18):1538 to 1542, 2009.
- [bryc, JS PRNG notes](https://github.com/bryc/code/blob/master/jshash/PRNGs.md): sfc32 and mulberry32 as the best JS PRNGs; the author later warns mulberry32 skips about a third of 32-bit values.
- [simplex-noise v4 documentation](https://29a.ch/simplex-noise/docs/index.html): seeding through `createNoise2D(prng)` with alea; a fresh PRNG instance per create call; MIT licence.
- [Chromium autoplay policy](https://www.chromium.org/audio-video/autoplay): Web Audio can start suspended; call `resume()` from a user gesture.

Seen only as search results, not opened in full; treat as supporting context, and note that every claim that depends on them is covered by a test in this document:

- MDN `Math` page and an analysis of ECMAScript 2026 `Math` functions: many functions are implementation-approximated and can differ between engines, operating systems and architectures (basis for section 1.5).
- three.js manual on fog, an issue thread on the `FogExp2` shader and a third-party wiki: the exponential-squared fog formula and the use of camera-space depth (basis for the radial patch; verified by test P1-A8, not by trust).
- npm registry mirrors disagreed on the latest three.js release (0.184.0, 0.187.0 and others in different snapshots); hence the instruction to pin at scaffold time.

**Not verified and therefore unsourced:** the slope, fatigue, cold-length and stealth-of-chime numbers are design values, not measurements; Phase 3 and Phase 5 playtests exist to set them.
