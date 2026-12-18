# ADR 0010: Hydrology routing jitter

- **Date:** 2026-12-18
- **Status:** Accepted

## Deviation from TDD P2.1 step 3

TDD P2.1 step 3 specifies D8 flow directions on the priority-flooded surface. On the smooth low-relief outer shelf, a planar surface gives every cell in a row or column the same steepest descent, so D8 routes streams in ruler-straight E-W, N-S or diagonal lines for over a kilometre (visible in the earlier `docs/playtests/p2/hydro-*.png` previews). The hydrology stage now adds a deterministic per-cell jitter to the routing surface before priority-flood:

- `jitter = hash32(cellIndex) % (2 * J + 1) - J` in height units (1/16 m), using `hash32` from `src/core/math.ts` (integer-only arithmetic; TDD 1.5 safe).
- `J = HYDRO_ROUTE_JITTER_UNITS = 6` units (0.375 m), a constant in `src/core/constants.ts`.
- Only land cells (`carved > SEA_LEVEL_DATA`) are jittered, and a jittered land height is clamped to at least `SEA_LEVEL_DATA + 1` so discharges still terminate only at sea cells or map edges.
- Priority-Flood runs on the jittered routing surface, so the filled surface still guarantees a strictly lower receiver for every non-outlet cell and no new pits or cycles are introduced. Flow directions, accumulation and the priority-flood epsilon are otherwise unchanged from P2.1.
- The jitter affects routing only: carved output heights are produced from the carved heights plus stream carving as before; the jitter values are never written into the heightfield.

## Why J = 6

J was tested in the 1..8 unit range on `alpha`, `stat-0` and `stat-1`. J=3 removed some long diagonal runs but the shelf streams still read as mostly straight at preview scale; J=6 visibly meanders on the shelf while keeping the 50-seed P2-A1 hydrology suite green (total stream length 10.39-14.27 km on the 50 `stat-*` seeds, at least 5 sources, 2-3 tarns, every stream draining to a sea cell or map edge). J=8 gave no clear visual gain over J=6 and slightly more scattering. Previews regenerated with `PREVIEW=1` are `docs/playtests/p2/hydro-alpha.png`, `hydro-stat-0.png` and `hydro-stat-1.png`.

## Before/after

Before: streams on the outer shelf were straight lines aligned exactly with the 8 D8 directions, with no visible bends over hundreds of metres. After: shelf streams wind across the slope with frequent direction changes (the `alpha` east and west shelf streams, `stat-0` north and south reaches, and the long `stat-1` west-to-east crossing all show meanders), while the interior drainage networks keep their valleys and confluences.

## Flow through filled flats (follow-up)

`priorityFloodWithParents` now also records each cell's discovery parent (the popped neighbour from which the flood pushed it) and the full heap pop order. In the hydrology stage, cells raised by the fill (`filled > jittered routed original`) take their flood parent as flow receiver; non-raised cells keep D8 on the jittered filled surface. Accumulation uses the reversed heap pop order instead of the filled-height counting sort: a parent is always popped before its children, and a D8 receiver always has strictly lower filled height, so reversed pop order processes every cell before its receiver (both receiver kinds have strictly lower filled height or are -1 outlets). This keeps the integer-only determinism rules.

Manual verification on the previews and on the generated stream geometry shows that the parent chain does not, by itself, break every long straight channel. On a sloping epsilon-filled ramp the filled surface rises one unit per cell away from the outlet, so the popped parent of a raised cell is the neighbour with the lowest filled height in the planar gradient direction; parent chains then align with the same straight D8 direction. In `alpha` the longest perfectly straight runs are still 479 m and 335 m, and in `stat-0` one 460 m run; `stat-1` has none over 300 m. Breaking these would need a non-planar fill (for example a varying epsilon raise) or routing raised cells by jitter among lower-filled neighbours, which is outside this change.
