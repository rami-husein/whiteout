// All gameplay constants (TDD Appendix A + Phase 1 text). Units and tags are noted per line.

// --- Phase 1: world / heightfield ---
export const WORLDGEN_VERSION = 1; // version, Fixed
export const WORLD_SIZE_M = 3200; // m, Fixed
export const CELL_M = 4; // m, Fixed
export const GRID_N = 801; // cells per side, Fixed
export const HF_OFFSET_M = 64; // m, Fixed
export const HF_UNIT_M = 1 / 16; // m, Fixed
export const SEA_LEVEL_M = 0; // m, Fixed
export const STREAM_MASK_N = 1600; // cells per side (2 m cells), Fixed
export const AM = 305; // terrain amplitude m, Tunable
export const AR = 166; // terrain amplitude m, Tunable
export const AH = 3; // terrain amplitude m, Tunable

// --- Phase 1: terrain recipe (TDD P1.1; ADR 0005) ---
export const TERRAIN_WARP_M = 60; // m, Tunable
export const TERRAIN_WARP_SCALE_M = 1560; // m, Tunable
export const TERRAIN_MASS_SCALE_M = 2763; // m, Tunable
export const TERRAIN_RIDGE_SCALE_M = 933; // m, Tunable
export const TERRAIN_RIDGE_GAIN = 0.36; // octave gain, Tunable (ADR 0005)
export const TERRAIN_HILLS_SCALE_M = 543; // m, Tunable
export const TERRAIN_COAST_SCALE_M = 1200; // m, Tunable
export const TERRAIN_BASE_M = 40; // m, Tunable
export const TERRAIN_COAST_NOISE = 0.085; // fraction, Tunable
export const TERRAIN_MASK_EDGE0 = -0.01; // outer radial fraction, Tunable
export const TERRAIN_MASK_EDGE1 = 1.06; // outer radial fraction, Tunable
export const TERRAIN_MASK_INNER_EDGE0 = 0.3; // inner radial fraction, Tunable
export const TERRAIN_MASK_INNER_EDGE1 = 0.83; // inner radial fraction, Tunable
export const TERRAIN_SEABED_M = 14; // m, Tunable

// --- Phase 1: terrain acceptance (TDD P1.9 A2, P2.2; ADR 0005) ---
export const A2_LAND_MIN = 0.45; // fraction, Fixed
export const A2_LAND_MAX = 0.65; // fraction, Fixed
export const A2_MAXH_MIN_M = 345; // m, Fixed
export const A2_MAXH_MAX_M = 600; // m, Fixed
export const A2_RANGE_MIN_M = 300; // m, Fixed
export const A2_MEDGRAD_MIN = 0.12; // gradient, Fixed
export const A2_MEDGRAD_MAX = 0.30; // gradient, Fixed
export const A2_P90GRAD_MAX = 0.90; // gradient, Fixed (ADR 0005)
export const A2_CLIFF_MAX = 0.14; // fraction, Fixed (ADR 0005)
export const SUMMIT_PROMINENCE_M = 25; // m, Fixed (ADR 0005 fallback)
export const TOR_PROMINENCE_M = 20; // m, Fixed (TDD P5.2)
export const PEAK_MIN_HEIGHT_M = 120; // m, Fixed (TDD P2.2)

// --- Phase 1: basic surfaces (TDD P1.2) ---
export const SURF_ROCK_G = 0.62; // gradient (rise/run), Tunable
export const SURF_ROCK_HIGH_M = 420; // m, Tunable
export const SURF_ROCK_HIGH_G = 0.40; // gradient (rise/run), Tunable
export const SURF_SCREE_G = 0.38; // gradient (rise/run), Tunable
export const SURF_SNOW_M = 430; // m, Tunable
export const SURF_SNOW_MAX_G = 0.30; // gradient (rise/run), Tunable
export const SURF_SNOW_NOISE = 0.25; // noise threshold, Tunable
export const SURF_SNOW_SCALE_M = 160; // m, Tunable
export const SURF_BOG_MAX_G = 0.06; // gradient (rise/run), Tunable
export const SURF_BOG_MAX_M = 90; // m, Tunable

// --- Phase 1: rendering / fog / camera / input ---
export const CHUNK_M = 128; // m, Tunable
export const LOD0_MAX_M = 192; // m, Tunable
export const LOD1_MAX_M = 448; // m, Tunable
export const V0_DEFAULT_M = 38; // m, Tunable
export const V0_MIN_M = 30; // m, Tunable
export const V0_MAX_M = 48; // m, Tunable
export const FOG_K = 1.7308; // dimensionless, Fixed
export const R_DRAW_FACTOR = 1.3; // dimensionless, Tunable
export const R_DRAW_MARGIN_M = 128; // m, Tunable
export const EYE_HEIGHT_M = 1.7; // m, Fixed
export const WALK_SPEED_MPS = 1.4; // m/s, Tunable
export const BACK_FACTOR = 0.6; // dimensionless, Tunable
export const STRAFE_FACTOR = 0.8; // dimensionless, Tunable
export const SLOPE_SPEED_K = 4.0; // dimensionless, Tunable
export const MAX_WALKABLE_GRADIENT = 0.78; // gradient (rise/run), Tunable
export const SEA_BLOCK_DEPTH_M = 0.3; // m, Fixed
export const FOV_DEG = 70; // degrees, Tunable
export const SIGHT_FOV_DEG = 45; // degrees, Tunable
export const PITCH_LIMIT_DEG = 70; // degrees, Tunable
export const NEEDLE_ZETA = 0.45; // damping ratio, Tunable
export const NEEDLE_WN = 9; // rad/s, Tunable
export const SIGHT_ZETA = 0.8; // damping ratio, Tunable
export const WOBBLE_DEG = 2.5; // degrees, Tunable
export const BEZEL_STEP_DEG = 1; // degrees, Tunable
export const BEZEL_FAST_STEP_DEG = 5; // degrees, Tunable
export const TRACK_HZ = 2; // samples/s, Fixed
export const SUN_ELEVATION_DEG = 18; // degrees, Fixed (TDD P1.3)
export const DECLINATION_DEG = 0; // degrees, Fixed (D8)

// --- Phase 2: map / hydrology ---
export const LAKE_BLOCK_DEPTH_M = 0.5; // m, Fixed
export const STREAM_ACC_MIN = 3000; // cells, Tunable
export const CONTOUR_INTERVAL_M = 10; // m, Fixed
export const CONTOUR_INDEX_EVERY_M = 50; // m, Fixed
export const GRID_SQUARE_M = 500; // m, Fixed
export const MAX_FIXES = 12; // count, Tunable
export const MAP_SHEET_FRACTION = 0.58; // screen fraction, Tunable

// --- Phase 3: pace, stride, fatigue, audio ---
export const BASE_PACES_PER_100M = 65; // double paces per 100 m, Fixed (briefed)
export const BASE_DOUBLE_PACE_M = 100 / BASE_PACES_PER_100M; // m per double pace, Fixed (briefed)
export const SLOPE_STRIDE_K = 1.2; // dimensionless, Tunable
export const DOWNHILL_STRIDE_MAX = 1.10; // stride factor, Tunable
// Indexed by Surface enum: Grass=0, Scree=1, Rock=2, Bog=3, Snow=4, Ford=5, Shore=6.
export const SURFACE_STRIDE_FACTOR: readonly number[] = [1.00, 0.87, 0.95, 0.88, 0.80, 0.85, 0.95]; // stride factor, Tunable
export const SURFACE_SPEED_FACTOR: readonly number[] = [1.00, 0.85, 0.95, 0.80, 0.80, 0.85, 0.95]; // speed factor, Tunable
export const ASCENT_EFFORT_M = 8.33; // effort m per ascent m, Fixed (Naismith)
export const FATIGUE_TAU_M = 4000; // m, Tunable
export const FATIGUE_MAX_STRIDE_LOSS = 0.18; // stride fraction, Tunable
export const CHIME_EVERY_DOUBLE_PACES = 65; // double paces, Tunable
export const CHIME_BUNDLE = 10; // every Nth chime, Tunable
export const CAMERA_TILT_GAIN = 0.5; // dimensionless, Tunable
export const CAMERA_TILT_MAX_DEG = 7; // degrees, Tunable
export const CAMERA_TILT_TAU_S = 0.25; // s, Tunable
export const STREAM_AUDIBLE_M = 45; // m, Tunable
export const WIND_SHIFT_COUNT_MIN = 2; // count, Tunable
export const WIND_SHIFT_COUNT_MAX = 4; // count, Tunable
export const WIND_SHIFT_WINDOW_MIN_S = 240; // s, Tunable
export const WIND_SHIFT_WINDOW_MAX_S = 1500; // s, Tunable
export const WIND_FIRST_SHIFT_MAX_S = 1200; // s, Fixed (TDD 538: first shift before 1200 s)
export const WIND_SHIFT_MIN_DEG = 25; // degrees, Tunable
export const WIND_SHIFT_MAX_DEG = 70; // degrees, Tunable
export const WIND_SHIFT_RAMP_S = 20; // s, Tunable
export const HEADING_WANDER_DEG_PER_100M = 0; // degrees per 100 m, Fixed (D3)

// --- Phase 4: glimpse / weather ---
export const FAR_TILE_M = 512; // m, Tunable
export const FAR_TILE_STEP_M = 16; // m, Tunable
export const GLIMPSE_FIRST_MIN_S = 60; // s, Tunable
export const GLIMPSE_FIRST_MAX_S = 90; // s, Tunable
export const GLIMPSE_GAP_MIN_S = 180; // s, Tunable
export const GLIMPSE_GAP_MAX_S = 300; // s, Tunable
export const GLIMPSE_PREWARM_S = 1.0; // s, Tunable
export const GLIMPSE_RAMP_IN_S = 0.5; // s, Tunable
export const GLIMPSE_HOLD_S = 1.1; // s, Tunable
export const GLIMPSE_RAMP_OUT_S = 1.0; // s, Tunable
export const GLIMPSE_MAX_PER_RUN = 8; // count, Tunable
export const GLIMPSE_PEAK_BASE_M = 350; // m, Tunable
export const GLIMPSE_PEAK_PER_RELIEF = 5; // m per m of relief, Tunable
export const GLIMPSE_PEAK_MAX_M = 900; // m, Tunable
export const EARNED_RELIEF_M = 12; // m, Tunable
export const EARNED_MAX_GRADIENT = 0.15; // gradient (rise/run), Tunable
export const EARNED_DWELL_S = 3; // s, Tunable
export const EARNED_COOLDOWN_S = 90; // s, Tunable
export const GLIMPSE_WINDOW_FULL_DEG = 35; // degrees, Tunable
export const GLIMPSE_WINDOW_NONE_DEG = 75; // degrees, Tunable
export const GLIMPSE_LIFT = 0.2; // dimensionless, Tunable
export const GLIMPSE_FIX_WINDOW_S = 20; // s, Tunable

// --- Phase 5: run / cold / beacon ---
export const RUN_DIST_MIN_M = 1100; // m, Tunable
export const RUN_DIST_MAX_M = 1700; // m, Tunable
export const ARRIVE_RADIUS_M = 15; // m, Tunable
export const COLD_MOVING_MINUTES = 50; // minutes, Tunable
export const COLD_STANDING_FACTOR = 0.25; // rate factor, Tunable
export const COLD_EXPOSURE_GAIN = 0.5; // dimensionless, Tunable
export const BEACON_FOG_FACTOR = 0.30; // dimensionless, Tunable

// --- Phase 7: share / daily seed / adaptive quality ---
export const SHARE_GRID = 10; // cells per side, Fixed
export const SHARE_CELL_M = 320; // m, Fixed
export const SHARE_MAX_CHARS = 280; // characters, Fixed
export const SHARE_URL = 'https://rami-husein.github.io/whiteout'; // URL, Fixed
export const DAY_ONE_UTC = '2027-01-01'; // ISO date, Open (Appendix D)
export const AQ_LOWER_MS = 22; // ms (p95 frame time), Tunable
export const AQ_RAISE_MS = 12; // ms (p95 frame time), Tunable
export const AQ_RAISE_AFTER_S = 15; // s, Tunable

// --- Phase 1: render meshing (TDD P1.3) ---
export const SKIRT_M = 8; // m, Fixed (TDD P1.3)
export const CHUNKS_PER_SIDE = 25; // chunks per side, Fixed (3200 m / 128 m)
export const CHUNK_CACHE_MAX = 400; // geometries, Fixed (TDD P1.3)
export const CHUNK_BUILD_BUDGET = 2; // chunk geometries per frame, Fixed (TDD P1.3)
export const TERRAIN_JITTER = 0.04; // fraction of vertex lightness, Fixed (TDD P1.3)

// --- Phase 1: sim controller / recorder (P1-T09, P1-T14, TDD P1.5) ---
export const SIM_DT_S = 1 / 60; // s, Fixed (60 Hz fixed sim step, TDD 1.7)
export const SPAWN_OFFSET_M = 4; // m, Fixed (player starts 4 m from the start cairn)
export const SLOPE_LOOKAHEAD_M = 1.5; // m, Fixed (TDD P1.5)
export const DOWNHILL_SPEED_GAIN = 0.5; // dimensionless, Tunable (TDD P1.5)
export const DOWNHILL_SPEED_MAX_G = 0.2; // gradient (rise/run), Tunable (TDD P1.5)
export const WALK_TARGET_TURN_DEG_PER_S = 180; // deg/s, Tunable (TDD P1.5)
export const WALK_TARGET_ARRIVE_M = 1.5; // m, Tunable (TDD P1.5)
export const PICK_RANGE_FACTOR = 1.3; // times visibility, Fixed (TDD P1.5: picker within 1.3 * V)
export const PICK_STEP_M = 0.5; // m, Fixed (ray march step)
export const PICK_BISECT_ITERS = 12; // iterations, Fixed (refinement after first crossing)
export const EYE_SMOOTH_TAU_S = 0.1; // s, Tunable (TDD P1.5)
export const BLOCKED_EVENT_MIN_INTERVAL_S = 1; // s, Fixed (TDD P1.5: blocked at most once per second)

// --- Phase 1: input / camera rig / loop / app shell (P1-T10, P1-T13, TDD P1.5-P1.7) ---
export const MOUSE_RAD_PER_PX = 0.0022; // rad per px, Tunable (look sensitivity at sensitivity 1)
export const SIGHT_SENSITIVITY_FACTOR = 0.5; // dimensionless, Fixed (TDD P1.6: sensitivity halves while sighting)
export const BEZEL_REPEAT_HZ = 10; // repeats/s, Fixed (TDD P1.6: held bezel keys)
export const CLICK_DRAG_THRESHOLD_PX = 4; // px, Fixed (click vs drag-look threshold)
export const HEAD_BOB_M = 0.025; // m peak, Fixed (TDD P1.5)
export const SIGHT_FOV_TRANSITION_S = 0.25; // s, Fixed (TDD P1.6: FOV 70 -> 45)
export const MAX_STEPS_PER_FRAME = 5; // count, Fixed (TDD 1.7)
export const MAX_FRAME_DT_S = 0.25; // s, Fixed (cap one real frame dt)

// --- Phase 3: stride downhill gain (TDD P3.1) ---
export const DOWNHILL_STRIDE_GAIN = 0.5; // dimensionless, Tunable (downhill stride = 1 + 0.5 * -g)
export const CHIME_TRUE_EVERY_M = 100; // m of real distance, Fixed (TDD P3.1/P3-A4 true chime mode)

// --- Phase 2: hydrology (TDD P2.1; ADR 0007, 0008) ---
export const TARN_GRAD_MAX = 0.12; // gradient, Fixed (TDD P2.1)
export const TARN_MIN_HEIGHT_M = 180; // m, Fixed (TDD P2.1)
export const TARN_MAX_HEIGHT_M = 380; // m, Fixed (TDD P2.1)
export const TARN_COAST_MIN_M = 150; // m, Fixed (TDD P2.1)
export const TARN_MIN_SPACING_M = 300; // m, Default (ADR 0008)
export const TARN_RADIUS_MIN_M = 25; // m, Fixed (TDD P2.1)
export const TARN_RADIUS_MAX_M = 55; // m, Fixed (TDD P2.1)
export const TARN_DEPTH_MIN_M = 3; // m, Fixed (TDD P2.1)
export const TARN_DEPTH_MAX_M = 6; // m, Fixed (TDD P2.1)
export const TARN_SURFACE_DROP_M = 0.3; // m, Fixed (TDD P2.1)
export const TARN_RING_HALF_M = 2; // m, Fixed (ring at R plus/minus 2 m)
export const TARN_MIN_CELLS = 40; // cells, Fixed (TDD P2.1)
export const TARN_COUNT_MIN = 2; // count, Fixed (TDD P2.1)
export const TARN_COUNT_MAX = 3; // count, Fixed (TDD P2.1)
export const STREAM_CARVE_MAX_M = 3.0; // m, Fixed (TDD P2.1)
export const STREAM_CARVE_STEP_M = 0.6; // m, Fixed (TDD P2.1)
export const STREAM_BANK_FACTOR = 0.4; // fraction, Fixed (TDD P2.1)
export const STREAM_MIN_LAND_M = 0.1; // m, Fixed (carved land stays at or above this, ADR 0008)
export const STREAM_WIDTH_BASE_M = 1.5; // m, Fixed (TDD P2.1)
export const STREAM_WIDTH_PER_BIT_M = 0.8; // m, Fixed (TDD P2.1)
export const STREAM_WIDTH_MAX_M = 5; // m, Fixed (TDD P2.1)
export const SURF_BOG_REFINE_MAX_G = 0.08; // gradient, Fixed (TDD P2.1 step 8)
export const SURF_BOG_REFINE_MAX_M = 250; // m, Fixed (TDD P2.1 step 8)
export const SURF_BOG_ACC_MIN = 400; // cells, Fixed (TDD P2.1 step 8)
export const SURF_STREAM_NEAR_M = 25; // m, Fixed (TDD P2.1 step 8)
export const SURF_SHORE_DIST_M = 6; // m, Fixed (TDD P2.1 step 8)

// --- Phase 3: camera tilt (TDD P3.2, P3-A13) ---
export const CAMERA_TILT_SIGN = 1; // sign, Tunable (1 = uphill looks up; flip if playtest prefers)

// --- Phase 2: named features (TDD P2.2, P2-T04) ---
export const HYDRO_ROUTE_JITTER_UNITS = 6; // height units (1/16 m), Tunable (ADR 0010)
export const NAMED_SUMMIT_COUNT = 8; // count, Fixed (TDD P2.2)
export const NAMED_RIDGE_COUNT = 4; // count, Fixed (TDD P2.2)
export const NAMED_STREAM_COUNT = 6; // count, Fixed (TDD P2.2)
export const SUMMIT_RADIUS_M = 30; // m, Fixed (TDD P2.2)
export const RIDGE_MIN_LENGTH_M = 150; // m, Fixed (TDD P2.2)
export const RIDGE_MAX_STEPS = 2000; // steps, Fixed (TDD P2.2)
export const NAME_CLASH_MAX_TRIES = 20; // tries, Fixed (TDD P2.2)

// --- Phase 3: terrain sense: stream index, crest exposure, wind (TDD P3.2) ---
export const STREAM_INDEX_CELL_M = 8; // m, Fixed (TDD P3.2)
export const STREAM_INDEX_N = 400; // cells per side, Fixed (3200 m / 8 m)
export const STREAM_NEAR_INTERVAL_S = 0.1; // s, Fixed (TDD P3.2: 10 Hz)
export const EXPOSURE_RING_M = 120; // m, Fixed (TDD P3.2)
export const EXPOSURE_RING_POINTS = 8; // count, Fixed (TDD P3.2)
export const EXPOSURE_SCALE_M = 25; // m, Fixed (TDD P3.2)
export const EXPOSURE_UPDATE_S = 0.25; // s, Fixed (TDD P3.2)

// --- Phase 2: named ridges (TDD P2.2, P2-T04) ---
export const RIDGE_SEARCH_MARGIN_M = 300; // m, Fixed (ADR 0011 maximin path bounding box)

// --- Phase 2: map sheet interaction and stream audio timeout (TDD P2.5, P2-T08) ---
export const MAP_LOOK_DEG_PER_S = 60; // degrees/s, Fixed (TDD P2.5 arrow look while map open)
export const MAP_SHEET_ANIM_MS = 150; // ms, Fixed (TDD P2.5 open/close)
export const MAP_ZOOM_MIN_PX_PER_M = 0.3; // px/m, Fixed (TDD P2.5)
export const MAP_ZOOM_MAX_PX_PER_M = 3; // px/m, Fixed (TDD P2.5)
export const STREAM_AUDIO_TIMEOUT_S = 0.25; // s, Fixed (P2-T08 stream silence timeout)

// --- Phase 2: hydrology non-planar fill (TDD P2.1; ADR 0010) ---
export const FILL_JITTER_UNITS = 4; // height units (1/16 m), Tunable (0 = planar epsilon fill)

// --- Phase 3: playtest harness and placeholder hut (TDD P3.4, P3-T11, P3-T12) ---
export const PLAYTEST_SEED = 'playtest-1'; // seed key, Fixed (TDD P3.4)
export const PLAYTEST_TIMEOUT_S = 25 * 60; // s, Fixed (TDD P3.4: 25 min timeout)
export const PLAYTEST_SAMPLE_HZ = 1; // samples/s, Fixed (TDD P3.4 log)
// P3-T12 placeholder stand-in: the warm box gets its own fog density as a
// factor of the scene density (same idea as the TDD P5.3 beacon factor). At
// V0 = 38 m with 0.30 the box is still readable near 110 m and fogged out by 150 m.
export const PLACEHOLDER_HUT_FOG_FACTOR = 0.30; // times scene fog density, Tunable
export const PLACEHOLDER_HUT_WIDTH_M = 4; // m, Fixed (about 4 x 3 x 4 m)
export const PLACEHOLDER_HUT_HEIGHT_M = 3; // m, Fixed
export const PLACEHOLDER_HUT_DEPTH_M = 4; // m, Fixed
