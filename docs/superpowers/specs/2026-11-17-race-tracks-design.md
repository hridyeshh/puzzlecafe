# Race tracks in the open world: design

2026-11-17. The first of three projects the user asked for together: race tracks, then bikes that feel more real,
then better graphics. This document covers only the tracks.

## Intent

Knuckle Run's races are cut from public roads today: the GPS joins junctions 0.7–1.4 km apart and riders find their
own way between them, so they wander (in a test the player rode the wrong way along the coast). The user wants proper
race tracks, built into the open world: anyone can drive them in the car game, and the bike game races on one of them,
picked at random.

Agreed with the user, 2026-11-17:

- A track is a **closed circuit raced over 3 laps**, 3–5 km a lap, about 14 m wide, with red-and-white kerbs at the
  corners, gravel and grass run-off, tyre walls and barriers, a start/finish gantry, painted grid boxes, a pit
  straight with a pit building, grandstands, sponsor boards for paperboxd, stickynotes and thelocalcode, and
  floodlights for night.
- **A few per world**, one each on the coast, in the desert and in the mountains, on levelled land the way cities
  sit, joined to the road network; the same seed always puts them in the same places. The map shows them with their
  own badge.
- **In the car game**, drive in any time. Crossing the start line starts a lap timer; the best lap per track is kept.
- **In the bike game**, the race picks a random track and starts on its grid; places come from laps, then distance
  round the lap. Rivals follow the track's racing line.
- **Layouts are hand-designed** (the user picked this over generated loops and over generated corner pieces): about
  three, each with real corners (a hairpin, a chicane, esses, long straights), placed at the world's spots and
  sometimes mirrored.

## Goals

- Races where nobody gets lost and every corner is worth riding.
- Tracks that belong to the world: reached by road, on the map, there in every drive.
- Lap times worth beating, in both games.

## Non-goals (now)

- How bikes handle, and the graphics pass: the next two projects.
- Elevation changes along a lap: v1 tracks are flat at their site's level.
- Generated layouts, a track editor, online lap records, multiplayer.

## Anti-goals

- Anything that breaks the world's purity: tracks are a function of the seed, built without DOM, renderer or
  `Math.random`, so workers and `node --test` keep working.
- Public roads that cross the circuit, or traffic onto it from a side road mid-lap.
- Under 60 fps on an M1-class laptop at a track with 14 bikes and its grandstands.

## Constraints

- `CLAUDE.md`: `src/world/` stays pure; dependencies pinned two weeks old; brand art from the sibling repos via
  Figma (the existing posters in `public/brands/` serve the sponsor boards); `PLAN.md` gets the phase and its status.
- Built the way cities are: `placeCities` in `cities.ts` (spots tried on circles round the origin, kept if the land
  fits), `cityGround` levelling inside a ring, `fields.open()` treating a city as sea so inland roads end on its ring
  road in T-junctions, `cityStreets` in `roads.ts` adding its roads to `grid()` for any area that overlaps them.

## Approaches considered

For the layouts:

1. **Hand-designed, about three** (chosen). Deliberate corners, a good racing line, predictable for the rivals. The
   same shapes recur across worlds, which hardly shows with three tracks a world.
2. Generated per spot from the seed. Endless variety, but most loops come out bland or awkward unless a lot of rules
   and checks hold them in.
3. Generated from hand-made corner pieces. Variety with decent corners, but the most work, and closing a loop
   cleanly out of pieces is fiddly. Could follow later if three feel few.

For how a track enters the world, there was one sensible way: as roads in the existing road system (a new flag on
`Road`, like `city`), on a site levelled like a city's. The ribbon mesh, carving, colliders, `RoadIndex`, autodrive and
the map all work on it unchanged. A separate track system would duplicate all of that.

## The design

**Layouts** (`src/world/tracks.ts`, pure). Each layout is data: a name, the land it suits (coast, desert, mountains),
a closed list of control points in metres in its own frame, where the start line and the pit lane are along it, and
its grandstand and board positions. The centreline is a closed Catmull-Rom spline through the points (`roads.ts`
already has `catmullRom`), resampled every `MS` m. Three layouts to start:

- *Coast*: a long seafront straight into a hairpin, fast sweepers back, a chicane before the line. About 4 km.
- *Desert*: two long straights joined by a tight hairpin and a technical infield of esses. About 4.5 km.
- *Mountains*: short and twisty: a plateau circuit with a double-apex corner and a chicane. About 3.5 km.

**Placing them** (`placeTracks(seed, probe, cities)`, called from `makeFields` after cities). For each layout, try
spots on circles round the origin (as `placeCities` does), with a seeded turn and a seeded mirror; keep the first whose
land is right for its kind (the coast one: land within ~1.5 km of the coast, not over the sea), level within a
tolerance over its whole site, and clear of cities and other tracks. A `Track` records its layout, middle, turn,
mirror, level and site radius.

**Ground**. Inside the site the land levels to the track's level and fades back over a margin outside it, as
`cityGround` does. `open()` treats the site as sea, so inland roads stop at it.

**Roads** (in `roads.ts`, like `cityStreets`). Each track adds:
- the circuit: a closed `Road` with `track: true`, half width 7 m;
- a perimeter road round the site (like a city's ring), where inland roads end in T-junctions;
- one access lane from the perimeter to the pit lane, joining the circuit at pit exit: the only way on.
Roads with `track` get no cafés, stations or hoardings (as `city` streets don't), and chunk.ts draws them with track
markings (no centre line; a white edge line; grid boxes and the start line on the straight). The map draws the
circuit in its own colour with a badge, like the café and station badges.

**The trackside** (`src/track.ts`, a view like `city.ts`'s `createCityView`, made when the car comes within reach of
a track and removed when it leaves): kerbs (red-and-white strips on the inside and outside of corners, where the
centreline's curvature is high); gravel and grass run-off (the terrain's colour inside the site, by distance from the
centreline); tyre walls and steel barriers beyond the run-off, with colliders; the start/finish gantry (moved here from
`bike.ts`); grandstands along the main straight; a pit building with garage doors; sponsor boards with the brands'
posters; floodlight masts that light up at night. Built from primitives and merged per material, as props are.

**Lap timing in the car game** (main.ts and hud.ts). On a track, crossing the start line in the racing direction starts
or completes a lap; the HUD shows the lap time and the best; the best per track is kept in localStorage.

**The bike race** (race.ts, main.ts, landing.ts). `?race=track` (the parlour's Knuckle Run disk) picks one of the
world's tracks at random (or `?track=` names one); the start is its grid. `createRace` already takes a `line`; for a
track the line is the circuit's points, repeated for the 3 laps and ending on the start line, so places and the
finish work as now. The rivals ride it with autodrive as now; a spread of lines across the 14 m keeps the pack from
riding single file.

**The road races go** (the user, 2026-11-17: "remove them"). Knuckle Run races only on tracks: the coast sprint,
mountain pass and city dash (`COURSES`, `courseLine`), the paperboxd places along them (`roadside`, `FOOTPRINT`,
`Spot`) and `streaming.ts`'s `extras` are deleted, with their test. paperboxd moves to the tracks: a paperboxd café
and a bookstore in each paddock, in race colours (`STYLES.race`, which stays), beside the sponsor boards. While racing,
every world café and bookstore keeps the race colours (`raceLook`, as now).

**Tests**. `world.test.ts`: the same seed places the same tracks; each track's circuit is closed, clear of cities and
other tracks, on level ground, and reachable (the access lane meets the perimeter, the perimeter meets the network).
`race.test.ts`: a race on a track finishes after 3 laps, places by lap then distance.

## The builder's calls

- The exact control points of the three layouts, their straights' lengths and where stands and boards go.
- Kerb and run-off widths, barrier distances, grandstand size.
- How the track view budgets draw calls (one or two meshes per material for the whole track).
- Site radius and level tolerance per layout.

Calls made in writing this (the user can overrule any):
- Adding tracks reshapes the land and roads where they sit, so a few saved spots or map pins near a site may move.
  Nothing is released yet.
- The paddock gets one paperboxd café and one bookstore (the procedural race-look café, no new model).
- Flat tracks in v1; a mountain track sits on a levelled plateau.
- `?track=` names a track for testing; the parlour disk always picks at random, as the user asked.
