# Race Tracks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three hand-designed race circuits in every world (coast, desert, mountains), drivable in the car game with a lap timer, and the only place Knuckle Run races (3 laps, random track).

**Architecture:** Tracks are placed like cities: pure data and placement in `src/world/tracks.ts`, levelled ground and "as if sea" in `fields.ts`, their roads (circuit, perimeter ring, access lane) added in `roads.ts` like `cityStreets`. Everything trackside that is not road (kerbs, run-off, barriers, stands, pits, boards, lights, paddock café) is a view, `src/track.ts`, made near a track like `createCityView`. The race takes the circuit's points repeated per lap as its `line`.

**Tech Stack:** TypeScript, Vite, three.js `three/webgpu` + TSL, Rapier (`@dimforge/rapier3d-compat`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-17-race-tracks-design.md`

## Global Constraints

- `src/world/` stays pure: no DOM, no renderer, no `Math.random`; one seed always builds the same world (workers and `node --test` rely on it).
- Dependencies pinned to releases at least two weeks old; add none for this.
- 3 laps; lap 3–5 km; circuit half width 7 m; one track per layout (coast, desert, mountains) per world where it fits.
- 60 fps on an M1-class laptop at a track with 14 bikes (check `?debug`).
- Commits: the user commits. Executors do not run `git commit` unless the user asks.
- When done, update `PLAN.md` (Phase 6) per `CLAUDE.md`.
- Run everything with `npm test`, `npx tsc --noEmit -p .`, `npx oxlint src`; browser checks with `npm run build && npx vite preview --port 4173` and the Playwright scripts pattern in the session scratchpad (`ride.mjs`, `visit.mjs`).

## Review Focus

1. A seed where a layout fits nowhere: fewer tracks, nothing breaks; zero tracks → Knuckle Run says so instead of starting. Test in Task 1 (all-sea probe → `[]`), check in Task 7.
2. A rider crossing the start/finish line on laps 1 and 2 must not finish. Test in Task 7.
3. Driving the circuit backwards, or a reset (R) dropping the car across the line, must not count a lap. Test in Task 6.
4. Rivals must not leave by the access lane where it meets the circuit. Assertion in Task 7's race test.
5. The floating origin moving while on a track: kerbs, barriers, stands and their colliders move with it. Browser check in Task 5 (ride > 1 km on the circuit).

---

### Task 1: Layouts and placement (`src/world/tracks.ts`)

**Files:**
- Create: `src/world/tracks.ts`, `src/world/tracks.test.ts`
- Modify: `package.json` (add `src/world/tracks.test.ts` to `test`), `src/world/roads.ts` (export `catmullRom`)

**Interfaces:**
- Consumes: `rand` from `./hash.ts`; `Probe`, `City` from `./cities.ts`; `catmullRom`, `MS` from `./roads.ts`.
- Produces:
  - `interface Layout { id: 'coast' | 'desert' | 'mountains'; name: string; points: [number, number][]; start: number; pit: number; stands: number[]; boards: number[] }` — `points`: closed control points in metres, own frame, middle at (0, 0); `start`, `pit`, `stands`, `boards`: fractions 0–1 of the lap. The land kind is the `id`.
  - `const LAYOUTS: Layout[]` (three).
  - `interface Track { id: Layout['id']; name: string; x: number; z: number; turn: number; mirror: boolean; level: number; ring: number }` — `ring`: the perimeter road's radius.
  - `circuit(t: Track): { x: number[]; z: number[]; along: number[]; length: number }` — the closed centreline in world metres, every `MS` m, index 0 on the start line, in the racing direction; the first point is not repeated at the end.
  - `placeTracks(seed: number, p: Probe, cities: City[]): Track[]`
  - `trackFade(t: Track, x: number, z: number): number`, `trackGround(t: Track, x: number, z: number, h: number): number`, `trackGap(t: Track, x: number, z: number): number` — the roles `cityFade`, `cityGround`, `cityGap` play for cities.

- [ ] **Step 1: Write the failing tests** in `src/world/tracks.test.ts`:
  - `each layout is a closed lap of 3–5 km a car can take`: each layout placed at `{ x: 0, z: 0, turn: 0, mirror: false, level: 20, ring: 900 }`: `3000 <= length <= 5000`; every point's turning radius (circle through points k-3, k, k+3) `>= 15`; any two points more than 80 m apart along the lap are `>= 40` m apart in space; every point within `ring - 120` of the middle.
  - `the same seed places the same tracks, clear of cities and each other, on level land`: `makeFields(1).tracks` deep-equals `makeFields(1).tracks`; at least 2 tracks; each farther than `c.ring + REACH + t.ring` from every city's middle and `a.ring + b.ring + 1000` from each other; `fields.smooth` at 40 circuit points within 0.5 m of `t.level`. (Passes after Task 2.)
  - `no land, no tracks`: `placeTracks(1, { continent: () => -1, alpine: () => 0, arid: () => 0, base: () => 0 }, [])` deep-equals `[]`.
- [ ] **Step 2: Run** `node --test src/world/tracks.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Layouts, hand-drawn: coast (a long straight into a hairpin, fast sweepers back, a chicane before the line, ~4 km); desert (two long straights, a tight hairpin, an infield of esses, ~4.5 km); mountains (a plateau, a double-apex corner, a chicane, ~3.5 km). `circuit`: the points through a closed Catmull-Rom, turned by `turn`, x flipped if `mirror`, moved to (x, z), resampled every `MS`, rotated so index 0 is at `start`. `placeTracks` as `placeCities`: per layout a seeded turn and mirror; spots on circles from 3 km out, every 1 km to 40 km, ~2 km apart round each; a spot fits if every sample (the middle, 12 at ring/2, 12 at ring, 12 at ring + 300) is land (`continent >= 0.12`; the coast layout instead needs some sample within 1.5 km to have `continent < 0.05` and no circuit point over it) of its kind (desert `arid >= 0.6`; mountains `alpine >= 0.6`; coast `alpine <= 0.25` and `arid <= 0.35`), within 40 m (mountains 90 m) of the samples' mean `base`, and clear of cities and tracks already placed. `ring` = the farthest circuit point + 150 m; `level` = the mean; the land comes back over 600 m past the ring.
- [ ] **Step 4: Run** the same command — Expected: the layout and no-land tests PASS.

### Task 2: The land knows the tracks (`fields.ts`)

**Files:**
- Modify: `src/world/fields.ts` (`Fields`; `makeFields` ~lines 110–130), `src/world/villages.ts` (keep houses off tracks as off cities)
- Test: `src/world/world.test.ts`, `src/world/tracks.test.ts`

**Interfaces:**
- Consumes: Task 1's `placeTracks`, `trackGround`, `trackGap`.
- Produces: `Fields.tracks: Track[]`; `Fields.trackAt(x: number, z: number, reach?: number): Track | null`.

- [ ] **Step 1: Write the failing test** in `world.test.ts`: `no grid node and no house inside a track's ring` — for each of `makeWorld(1).fields.tracks`: no node of `fields.nodes` within `t.ring + 200` of its middle; `world.villages.houses(...)` over the ring's box has none within the ring.
- [ ] **Step 2: Run** `node --test src/world/world.test.ts src/world/tracks.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** In `makeFields`: `const tracks = placeTracks(seed, probe, cities)` with the same probe cities get; `open` also takes `Math.min(c, COAST_C + trackGap(t, x, z))` per track; `smoothAt` applies `trackGround` where `trackAt(x, z)` is set (tracks never overlap cities). In `villages.ts`, skip tracks where cities are skipped.
- [ ] **Step 4: Run** `npm test` — Expected: PASS, including Task 1's placement test.

### Task 3: Track roads (`roads.ts`, `pois.ts`)

**Files:**
- Modify: `src/world/roads.ts` (`Road`; `grid()` ~line 380; `ringTees` ~line 397 and `onRing` take `{ x: number; z: number; ring: number }`; new `trackRoads` beside `cityStreets`), `src/world/pois.ts` (skip `track` roads as it skips `city` ones)
- Test: `src/world/tracks.test.ts`

**Interfaces:**
- Consumes: `circuit(t)`, `Fields.tracks`.
- Produces: `Road.track?: true`; `Road.loop?: true` (the circuit: its last point joins its first); each track's roads in `grid()`; a junction where the access lane meets the circuit.

- [ ] **Step 1: Write the failing tests:**
  - `a track's roads: the circuit closed, a ring the network reaches, one lane between them`: in `world.area(...)` over each track: exactly one road with `loop` (and `track`, `half === 7`, last point within `MS` of the first); a `track` ring road whose points lie within 2 m of `t.ring` from the middle; at least one inland road ending on the ring (`ringTees` non-empty); exactly one other `track` road, its ends within 2 m of the ring and within 8 m of the circuit, meeting the circuit within 150 m of the lap's `pit` point.
  - `nothing stands on a track`: no `world.area(...).pois` within `t.ring` of a track's middle.
- [ ] **Step 2: Run** `node --test src/world/tracks.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `trackRoads(f, t, tees)` returning `{ roads, boxes, junctions }` as `cityStreets` does: the circuit (`h` = level, `loop: true`, half 7), the ring (a circle every `MS`, half `LOCAL_HALF`), the lane (straight from the ring point nearest the pit point to it), junctions at the lane's ends and at the tees. Add a tracks loop in `grid()` beside the cities one, cached in a `Map<Track, …>`. Wherever road segments are walked as `0 … x.length - 1` (`RoadIndex`, `roadMesh`, autodrive), a `loop` road also gets its last→first segment.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.

### Task 4: Paint and map

**Files:**
- Modify: `src/world/chunk.ts` (`roadMesh` ~line 440), `src/streaming.ts` (the road material), `src/map.ts` (`BADGES` ~line 76; road colours; the places panel), `src/mapworker.ts` if it draws roads

**Interfaces:**
- Consumes: `Road.track`, `Fields.tracks`.
- Produces: track ribbons marked `mark >= 2` (paint fade `mark - 2`); the map badge kind `track`.

- [ ] **Step 1: Implement.** `roadMesh` pushes `m + 2` as the mark for `track` roads. The road material: `mark >= 2` means no centre dashes and solid white edge lines 0.25 m wide at `|uv.y| > half - 0.5`. The map: track roads in `#ff5d6c`; a badge `['#d62828', 'RT', 'track']` at each track's middle; a "Tracks" section in the panel listing them with distance and Jump here, as cities are.
- [ ] **Step 2: Verify:** `npm test`, `tsc`, `oxlint` clean. In the browser at `?play&at=<x>,<z>,0&debug` on each track (coordinates from a scratch `node --test` printing `makeWorld(1).fields.tracks`): no centre dashes, white edges; the map shows the circuit in red with its badge and its panel row.

### Task 5: The trackside (`src/track.ts`)

**Files:**
- Create: `src/track.ts`
- Modify: `src/world/tracks.ts` (`kerbs`), `src/props.ts` (export `posterMaterial`; export `paddockProp(kind: 'cafe' | 'bookstore'): Prop`, a clone of the race-look café prefab), `src/bike.ts` (the gantry leaves `createRaceView`), `src/main.ts` (make and drop the view)
- Test: `src/world/tracks.test.ts`

**Interfaces:**
- Consumes: `circuit(t)`, `Layout` fractions, `posterMaterial`, `paddockProp`, `addFixed`, `night`.
- Produces:
  - `kerbs(c: ReturnType<typeof circuit>): { from: number; to: number; side: 1 | -1 }[]` — index ranges where the turning radius is under 120 m; `side` the outside of the turn.
  - `createTrackView(scene: THREE.Scene, physics: RAPIER.World, t: Track, origin: { x: number; z: number }): { update(): void; dispose(): void }` — `update`, each frame, keeps its group and fixed body at `-origin`.

- [ ] **Step 1: Write the failing test:** `kerbs mark the corners, not the straights` — coast layout: at least 6 ranges; none covers the start point; every point with turning radius under 40 m lies in a range.
- [ ] **Step 2: Run** `node --test src/world/tracks.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement `kerbs`, then the view**, merged per material (under 40 draws a track): red-and-white kerb strips 1.2 m wide on both edges of each range; run-off laid at level + 0.02 (gravel 8 m past the kerb on corners' outsides, grass elsewhere); steel barriers 12 m out on straights and tyre walls 20 m out on corners' outsides, with box colliders on one fixed body; the start/finish gantry (from `bike.ts`), the start line and 14 grid boxes on the straight before it; two grandstands on the main straight; a pit building with garage doors along the pit; sponsor boards with brand posters at `boards`; floodlight masts every ~300 m whose heads glow with `night`; `paddockProp('cafe')` and `paddockProp('bookstore')` by the pits. `main.ts` makes the view within `t.ring + 500` of a track's middle and disposes it past `t.ring + 900`, as it does the city view.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Verify in the browser** at each track, `t=14` and `t=21`: kerbs only on corners; barriers stop the car; stands, pits, boards, floodlights glowing at night, the paddock café and bookstore. Ride over 1 km of circuit (a rebase): nothing jumps. `?debug`: 60 fps; the view adds under 40 draws.

### Task 6: Lap timer in the car game

**Files:**
- Modify: `src/world/tracks.ts`, `src/main.ts`, `src/hud.ts`
- Test: `src/world/tracks.test.ts`

**Interfaces:**
- Consumes: `circuit(t)`, `Fields.trackAt`.
- Produces:
  - `crossed(t: Track, ax: number, az: number, bx: number, bz: number): 1 | -1 | 0` — over the start line within 25 m of the centreline: 1 in the racing direction, -1 against, 0 not across.
  - `createLaps(): { step(t: Track | null, ax: number, az: number, bx: number, bz: number, now: number): { lap: number | null; done: number | null } }` — `lap`: seconds into the current lap; `done`: a lap just completed, in seconds.

- [ ] **Step 1: Write the failing tests:** `crossing the line forward counts, backward and beside do not` (forward → 1; backward → -1; 40 m to the side → 0). `a lap only counts forward and whole`: forward at t=0 and t=95 → `done === 95`; a backward crossing in between voids it (`done === null` at 95; the next forward crossing restarts); a jump of over 20 m in one step (a reset) never counts.
- [ ] **Step 2: Run** `node --test src/world/tracks.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** both. `main.ts` calls `step` each physics step with the car's previous and current world position and `trackAt` (not in a race); the HUD shows `Lap 1:23.4 · Best 1:20.1` while a lap runs; the best per track is kept with `kept('puzzlecafe.best.<seed>.<track id>')`.
- [ ] **Step 4: Run** `npm test` — Expected: PASS. Browser: a lap of the coast track in the coupé shows its time; the best survives a reload.

### Task 7: Knuckle Run on tracks; the road races go

**Files:**
- Modify: `src/race.ts`, `src/race.test.ts`, `src/main.ts`, `src/landing.ts` (the Knuckle Run disk ~lines 51–58 and 110–113), `src/streaming.ts`, `src/world/tracks.ts`
- Delete: in `race.ts` `COURSES`, `Course`, `courseLine`, `SPOT`, `FOOTPRINT`, `Spot`, `roadside`; in `streaming.ts` `extras`, `clearOf` and the `extras()` method; their use in `main.ts`

**Interfaces:**
- Consumes: `circuit(t)`, `Fields.tracks`, `createRace(..., { line, ... })`.
- Produces: `raceLine(t: Track, laps: number): { start: { x: number; z: number; yaw: number; h: number }; line: [number, number][] }` in `tracks.ts` — `start` 90 m before the line on the main straight, mid right lane; `line`: the run-up, then the circuit `laps` times, ending on the line. URL `?race=track[&track=<id>]`.

- [ ] **Step 1: Write the failing tests** (replacing the coast-sprint test in `race.test.ts`; terrain colliders over the track's chunks, as the old test did round the spawn):
  - `raceLine`: length within 2% of `90 + 3 × length`; ends within 1 m of the circuit's index 0.
  - `a race on a track: the pack rides the circuit, nobody leaves it, and the line counts only at the end`: after 1.5 s the phase is `race`; after 20 s at least 3 rivals have moved over 200 m and every rival is within 25 m of the circuit; a rival set just past the line during lap 1 (`setTranslation`, then `race.snapshot()`) has `finished === null`; with its `seg` on the line's last segments it finishes.
- [ ] **Step 2: Run** `node --test src/race.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** `createRace` finishes a rider by distance (`r.left <= FINISH`), not by nearness to the finish point. Delete the road-race code listed above. `main.ts`: racing when `params.get('race') === 'track'`; the track is `?track=` if that names one of `world.fields.tracks`, else a random one; with none, no race, and the hint says "No race track in this world"; `start` and `line` from `raceLine(track, 3)`. The race HUD shows `Lap n/3`. Landing: the disk drops its Race option and starts `play&race=track&rivals=…&pack=…&chase=…`.
- [ ] **Step 4: Run** `npm test`, `npx tsc --noEmit -p .`, `npx oxlint src` — Expected: clean.
- [ ] **Step 5: Verify in the browser:** start Knuckle Run from the parlour three times: it starts on a track's grid (not always the same), the HUD counts Lap 1/3 to 3/3, the race ends after the third lap with results; 60 fps with 14 bikes.

### Task 8: Docs

**Files:** Modify `PLAN.md` (Phase 6: a step "6.5 Race tracks": what was built and checked, seed 1's track coordinates, the check URLs; mark 6.3's road-course paperboxd note as replaced by tracks).

- [ ] **Step 1:** Write the entry; mark the spec's status done.
