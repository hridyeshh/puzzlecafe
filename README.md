# puzzlecafe

> *Calm daily puzzles, and an endless drive through places that feel real.*

puzzlecafe is a table of calm games in the browser. Each day brings new puzzles (sudoku today; killer sudoku, nonograms, bridges, word ladders and more as each is built), and behind them waits Open Road: an endless driving game with the peace of slowroads.io (endless roads, a day that turns to night, weather and seasons), richer graphics and distinct places: a Mediterranean coast, countryside, mountain passes, a desert highway and cities. The products of paperboxd, stickynotes and thelocalcode live in it the way brands live in the real world: a bookstore café by the road, a hoarding on a bend, a sticky note pinned to the map. Texture, not ads.

**Play:** [puzzlecafe.in](https://puzzlecafe.in) · **Plan:** [`PLAN.md`](PLAN.md) · **Frame-rate engine:** [`pafe/`](pafe/README.md) · **Contact:** contact@paperboxd.in

---

## Table of Contents

- [What is puzzlecafe?](#what-is-puzzlecafe)
- [The Front Page and the Calm Games](#the-front-page-and-the-calm-games)
- [Repository Map](#repository-map)
- [System Architecture](#system-architecture)
- [How a Tile Streams In](#how-a-tile-streams-in)
- [The World (pure)](#the-world-pure)
- [Places](#places)
- [Rendering](#rendering)
- [Driving and Physics](#driving-and-physics)
- [Space](#space)
- [Brands in the World](#brands-in-the-world)
- [Art Pipeline](#art-pipeline)
- [Controls and URL Parameters](#controls-and-url-parameters)
- [Performance and PAFE](#performance-and-pafe)
- [Accounts and the Backend (coming)](#accounts-and-the-backend-coming)
- [Development Setup](#development-setup)
- [Testing](#testing)
- [Known Limits](#known-limits)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)

---

## What is puzzlecafe?

Open today's puzzle, or get in a car and drive. The road never ends, the clock keeps turning, and every place is built from the same seed every time.

- **Endless and seeded.** The whole world is computed from a seed as you drive: land and sea, a network of roads with junctions, villages, cafés and petrol stations. One seed always builds the same world, so a place can be shared by its coordinates.
- **Places with their own look.** The coast with its cliffs, olive groves and sea; countryside with farmhouses; mountains with passes in hairpins; desert with mesas and saguaros; and cities, Indian cities under fictional names, each with its own twist.
- **Time and weather.** One game hour every two real minutes, slower around golden and blue hour. Clear, cloudy, fog, rain and snow, a spell every few minutes; a season a game day. Move the mouse and a panel steps the hour, the weather and the season.
- **Drive or be driven.** Keyboard or gamepad; Q hands the wheel to autodrive, which keeps its lane and picks a way at junctions. The drive is for computers; phones get the puzzles.
- **Race tracks** by the road: kerbs, grandstands, pits and floodlights, and a lap timer that keeps your best.
- **Smooth on any device.** PAFE, the adaptive fidelity engine, keeps the GPU at 70% of each frame by trading resolution, shadows and bloom, so frames stay on time and a fanless laptop stays cooler ([`pafe/`](pafe/README.md)).
- **A garage** of cars made from the concept art (B), **nitro** (Shift), and an opt-in **chase mode** (P) with police cars and a helicopter.
- **A rocket** on the coast north of the start (F beside it), and all of space past the clouds: a station that turns, with two ships to choose from, the planets where they are today, real stars and galaxies, wormholes to any of them, and a black hole with something past its end. Real physics but for four things, named in `PLAN.md` (Phase 13).
- **A map** (M) of anywhere, drawn without loading it: badges for cafés, bookstores and fuel, region names, travel buttons, and pins in the stickynotes highlighter colours.

### The one rule

> The world is a pure function of (seed, x, z).

Generation code (`src/world/`) imports no DOM and no renderer and never calls `Math.random`. Workers build tiles with it, the map draws any place with it, `node --test` checks it, and the main thread asks it for heights, roads and the nearest pump.

### What it deliberately doesn't do

| It doesn't | Instead |
|---|---|
| Fill the roads with traffic or traffic lights | Empty roads; only chase mode's police, when you turn it on |
| Show ads or pop-ups | Brands are places: a café, a bookstore, a hoarding, a map pin |
| Store the world | Everything is recomputed from the seed, on demand |
| Need a server to play | Puzzle progress, settings and pins live in the browser; accounts (coming) only sync them, and visitors never call a server |
| Put the drive on phones | The site and its puzzles work on phones; the open-world drive is for computers |
| Put puzzles inside the drive | The drive is one card on the table; each puzzle is its own page. The one way out of the drive is up, by the rocket |
| Draw as fast as the screen refreshes | At most one frame per 1/60 s (a 120 Hz screen gets an even 60), and the GPU kept at 70% of each frame, not flat out |

---

## The Front Page and the Calm Games

The front page is a pixel scene with floating cards (`index.html`, `src/landing.ts`): today's puzzles rise out of it, the other games sit below ("Also on the table, any time you like"), and the drive waits behind a dialog. What this browser has played decides the greeting, each card's state, the streak and "Your week" (`src/progress.ts`: one summary per day per game, kept in localStorage; a solved day never un-solves).

| Game | State |
|---|---|
| Sudoku | Playable: a new puzzle each day at several levels, made from the date (`src/sudokugrid.ts`, pure: a bitmask solver and generator; `src/sudoku.ts`: the board) |
| Open Road | The endless drive: everything below |
| Killer Sudoku, Nonogram, Bridges, Word Ladder, Loop, Kakuro, Solitaire, The Mini | Next, one at a time, each lighting up its card when it is built |

`?<game>` opens a game directly (`?sudoku`); `?play` goes straight to the drive.

---

## Repository Map

```
index.html          The front page: a pixel scene with floating cards, one per game; the drive behind a dialog
src/landing.ts      The front page's cards, greeting, streak and week; opens a game, loads the drive only on Start
src/progress.ts     What this browser has played: one summary per day per game (localStorage)
src/sudoku.ts       The sudoku board; src/sudokugrid.ts makes and solves the day's grids (pure)
src/main.ts         The renderer and post chain, the loop, the car, input, fuel, HUD, rebasing; pacing by PAFE
src/world/          The pure world (no DOM, no three.js scene, no Math.random)
  fields.ts           Continentalness, heights, hills, mountains, desert; `open` for roads
  nodes.ts            The inland road grid's nodes and edges
  roads.ts            The coast road (a contour), the grid roads, highways, city streets, RoadIndex
  passes.ts           Mountain passes in hairpins
  pois.ts             Cafés, stations, hoardings and bookstores along roads
  villages.ts         Villages on the hills
  cities.ts           The cities' sites, their water and ground
  blocks.ts           The cities' buildings and landmarks
  chunk.ts            One 256 m chunk: carved heights, road ribbons, plants, walls, guardrails, signs
  places.ts           Biomes, region names, travel, where a drive to the city starts
  tracks.ts           Race tracks: where they sit and their layouts
  world.ts            makeWorld(seed): areas, heightAt, spawn, map data
src/tile.ts         A chunk at a level of detail, built in a worker
src/worker.ts       The tile workers (up to four)
src/streaming.ts    Tiles in and out around the car; terrain, road and wall materials; colliders
src/terrain.ts      Tile vertices, colours and skirts
src/plants.ts       Trees, scrub, grass and flowers: one instanced shader with wind and seasons
src/houses.ts       Village houses, instanced
src/city.ts         The cities drawn: buildings, water, lamps, expressways, landmarks
src/props.ts        Cafés, stations, hoardings, signs; loads the generated models
src/daylight.ts     Sun, moon, sky, clouds, fog, stars; the `night` and `smog` uniforms
src/ocean.ts        The sea: Gerstner waves, depth colour, foam
src/weather.ts      Weather and seasons
src/physics.ts      Rapier: terrain colliders and the car
src/car.ts          The garage's cars and the procedural roadster
src/autodrive.ts    Lane keeping and choosing a way at junctions
src/chase.ts        Chase mode's rules and police AI (pure of three.js)
src/police.ts       Police cars and the helicopter, drawn
src/track.ts        A race track's trackside, made when the car comes near: kerbs, barriers, gantry, grandstands, pits
src/garage.ts       The garage hall
src/map.ts          The map; src/mapworker.ts draws its tiles
src/hud.ts          Speed, fuel, nitro, clock, stars, hints, the controls card
src/audio.ts        Engine, wind, tyres, surf, siren and rotor, all synthesised
src/shaders.ts      Shaders made as things come into view, so that no frame waits for one
src/voyage.ts       From the road to the sky and back: the count, the climb, the way home
src/launchview.ts   The launch site, drawn; src/world/launch.ts is where it stands (pure)
src/space/          Space, loaded when a rocket is boarded
  space.ts            The hands, the eye and the words; opens and closes the rest
  flight.ts           The ship as physics, and its autopilot (pure)
  bodies.ts           The solar system: orbits, spins, gravity, air (pure)
  ground.ts           Every solid world's heights and colours (pure); globe.ts and tileworker.ts draw them
  stage.ts            Draws it all: sky, world, air, ship, bloom; air.ts, sky.ts, rings.ts, hole.ts, wormhole.ts
  ship.ts, looks.ts   The two ships and the booster; station.ts and chakra.ts, the station
  systems.ts          Other stars and their planets; galaxies.ts, whirl.ts the galaxies; deep.ts the strange places
  kerr.ts, plunge.ts  A black hole and the fall into it; nova.ts, burst.ts a great star's end
  fourth.ts           The shelves past the end (pure); tesseract.ts draws them
  starmap.ts, atlas.ts  The star map and everywhere it can go
  hud.ts, sound.ts    What is said and heard out there
pafe/               PAFE, the adaptive fidelity engine: engine, three.js timer, the game's knobs, benchmark, proof
public/             Front page art, brand posters, cars, cafés, props, the cities' models
art-src/            Masters: concepts, posters, studio shots and generated models, processing scripts
PLAN.md             Decisions, phase status, measurements and next steps
CLAUDE.md           Notes for coding agents
docs/superpowers/   Design specs and implementation plans (front page, accounts, Topic of the day)
```

---

## System Architecture

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ Main thread                                                                          │
│                                                                                      │
│  input · autodrive · chase ──► Rapier (fixed 1/60 s steps) ──► car, police           │
│                                                                                      │
│  streaming.ts ◄── finished tiles          map.ts ◄── map tile bitmaps                 │
│      │ meshes, plants, houses,               │ pans and zooms only move pictures      │
│      │ city buildings, colliders             │                                        │
│      ▼                                       │                                        │
│  three.js WebGPURenderer (WebGL2 fallback): scene pass (MSAA) ► bloom ► grade         │
│  at most one frame per 1/60 s · PAFE (see pafe/)                                     │
└───────────────┬───────────────────────────────────────────────┬──────────────────────┘
                │ { seed, cx, cz, lod }                          │ { seed, x0, z0, m, px }
                ▼                                                ▼
┌───────────────────────────────────────┐   ┌──────────────────────────────────────────┐
│ Tile workers (up to 4)                │   │ Map workers (2)                          │
│ buildTile: heights, ribbons, plants,  │   │ land, sea, city and roads on an          │
│ walls, signs, houses, city buildings  │   │ OffscreenCanvas; badges as points        │
└───────────────────┬───────────────────┘   └─────────────────────┬────────────────────┘
                    └──────────────┬──────────────────────────────┘
                                   ▼
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ src/world/: makeWorld(seed). Pure functions of (seed, x, z), cached by area.          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

- **Floating origin.** World positions are float64 in JavaScript; meshes and physics sit relative to an origin that jumps a chunk at a time once the car is 1 km out, so float32 never sees big numbers. A tile's colliders hang off one fixed body, so a rebase moves one body, not thousands.
- **One shader per kind.** Plants, houses and city buildings are plain meshes with instanced attributes sharing one shader each (three.js would compile a shader per `InstancedMesh`). Everything that streams in later is compiled behind the landing page.

---

## How a Tile Streams In

1. **Asked for.** Each frame `streaming.ts` lists the chunks around the car that are missing or at the wrong detail, nearest first, and gives them to idle workers.
2. **Built in a worker.** `buildTile` samples the chunk: at full detail (2 m) with roads carved in, road ribbons, plants, stone walls and guardrails, signs, POIs, village houses and city buildings; coarser tiles (8 m, 16 m) carry the land, houses and buildings so distant hills and the skyline still show.
3. **Sent back** with its typed arrays transferred, not copied.
4. **Placed** under a 6 ms per-frame budget: terrain and road meshes, props, instanced plants, houses and buildings, and, at full detail, a heightfield and colliders for trunks, walls, signs, houses and buildings.
5. **Dropped** when the car moves on: meshes disposed, the tile's body removed with its colliders.

Levels of detail: 2 m within two chunks (roads, props, plants, colliders), 8 m out to five, 16 m out to nine (about 2.4 km). Fog closes at the edge.

---

## The World (pure)

| Piece | What it decides |
|---|---|
| Fields | Continentalness (sea below 0), a road-safe height with sea cliffs and a beach, hills, mountain ranges (30 km noise) and deserts (34 km) |
| The coast road | The C = 0.05 contour, traced by marching squares on a world-aligned grid, so neighbouring chunks agree |
| Inland roads | A jittered 1 km grid; every third line a highway (straighter, wider, shoulders); edges end on the coast road in T-junctions; heights eased so grades stay gentle |
| Mountain passes | Some mountain edges climb over a ridge in hairpins at 8.5%, the land levelled under them |
| POIs | Cafés, stations and hoardings where the coast road crosses 640 m lines; along inland roads, a station, café or bookstore halfway, hoardings a quarter in |
| Villages | At most one per 2.2 km cell, on the hill highest over its surroundings, houses along the contours |
| Places | Biome per point, region names per ~9 km cell, travel to the nearest road of a kind |
| Cities | Where each city sits, its ground, streets and buildings |

The terrain is carved to the roads: a flat strip under each road, hills fading back in over 140 m, pads under cafés and stations. `heightAt(x, z)` equals the meshes at their vertices.

---

## Places

| Place | What makes it |
|---|---|
| Coast | Sea cliffs and beaches, the coast road high above the sea, olives, cypresses and maquis, dry-stone walls, villages on the hills, a deep blue sea that turns turquoise over sand |
| Countryside | Rolling hills, woods, farmhouse cafés, bookstores |
| Mountains | A long climb into ranges with ridged peaks, conifers to the tree line, snow, passes in hairpins, mountain-lodge cafés |
| Desert | Dunes, red rock, flat-topped mesas, saguaros, diners |
| Cities | Below |

The map's buttons (and `?place=coast|country|mountains|desert|city`) start a drive at the nearest road of that kind, at the same hour and season.

### Cities

Indian cities under fictional names, each with its own twist; all in the world as a first pass since 2026-11-10.

| City | After | Its twist |
|---|---|---|
| Indrapuri | Delhi | A hopeful green capital: vertical-forest towers, ring roads and big roundabouts |
| Saptadweep | Mumbai ("seven islands") | A monsoon city half under water: canals between towers, a sea link |
| Gulabgarh | Jaipur | A pink sandstone solar desert city: mirror fields round a solar tower |
| Sutanuti | Kolkata | Foggy retro-futurism: trams on overhead wires, neon Bangla signs |
| Udyanapuri | Bengaluru ("garden city") | The traffic jam has moved into the sky: drone lanes overhead |
| Himmarg | Ladakh ("snow road") | Passes strung with prayer flags, monasteries on crags, frozen lakes |
| Kayalpuram | Kochi | The harbour of spices: a lagoon of houseboats and cheena nets, a port across the water |
| Kurinji | Shillong and Munnar | A hill town in the tea: pines, swan boats on its lakes, a church clock that runs slow |
| Lavanpur | Kutch | A white town on the salt: round huts, a clock palace, a camp of tents and fires |

---

## Rendering

- three.js `WebGPURenderer` with its WebGL2 fallback (`?webgl` forces it); materials written in TSL.
- Bloom on bright things (the sun on the water by day, lamps and windows at night), ACES tone mapping, then a colour grade and vignette like the concept art.
- The sky: a sky model repainted toward the concept's blue by day, fractal cumulus, a violet blue hour, stars; the environment is re-baked into the same target as the sun moves (a new one would recompile every material).
- Fog takes the colour of the sky behind it; haze thickens at dawn and dusk, in mist and rain, and in a city's smog.
- Quality presets: `?q=low|medium|high` (pixel ratio 1, 1.5, 2; shadows off, 2048, 4096; tiles out to 6, 7, 9 chunks; ambient occlusion on High). Medium on computers unless chosen, Low on touch screens; a computer that can't hold its tier moves down one for its next visit.
- MSAA: 4 samples at a pixel ratio of 1, 2 above it; High smooths edges with FXAA after its ambient occlusion.
- The look follows slowroads: natural, textured ground, grass, trees and roads from CC0 libraries (Poly Haven, ambientCG).
- PAFE moves the render scale (the whole chain), the shadow map and the bloom to keep the GPU at 70% of each frame (see Performance).

---

## Driving and Physics

- **Rapier** (`@dimforge/rapier3d-compat`): a raycast vehicle on a fixed 1/60 s step, interpolated for drawing. Terrain is one heightfield per full-detail chunk; trunks, walls, guardrails, signs, buildings and the expressway's deck are solid.
- **Fuel** lasts about 45 km; empty, the car limps at 20 km/h. Stop beside a pump island and hold F. `Z` (or `?zen`) makes it endless.
- **Nitro**: Shift with the throttle down, about 4 s, refilling over 20 s.
- **Autodrive** pursues the right lane, slows for bends and passes, and at a road's end picks a way (or the way toward a target: the police use it).
- **Chase mode** (P, or `?chase=easy|normal|hard`): police cars (the garage's cars in police paint), then a helicopter with a searchlight; break their line of sight to escape, stop beside one and you're busted.
- **Race tracks**: circuits by the road with red-and-white kerbs, gravel run-off, barriers and tyre walls, a start/finish gantry, grandstands, pits, floodlights and a paperboxd café in the paddock; a lap timer keeps the best lap per track.
- A car that ends up in the sea or the river is put back on the nearest road.

---

## Space

Stop on the yellow box by the rocket (`?play&place=launch`) and press F: the count runs down and the rocket goes up through the cloud. Space is `src/space/`, loaded only when a rocket is boarded; the drive waits where the car was left, and the ship comes home to a pad beside it.

| Where | What is there |
|---|---|
| **Chakra**, the station | A wheel 136 m across, 420 km up, that turns once in 16.3 s to make weight as at home. Two ships stand on its deck: Hamsa and Garuda |
| **The solar system** | 44 worlds where they are today, 40 of them with ground to land on: planets, moons, asteroids. Each has its own gravity, air and ground; the Moon, Mars and the Earth have their measured heights |
| **The stars** | 119,625 real ones, seen as they stand from wherever the ship is, and 6,445 known planets round them |
| **The galaxies** | 43,535 real ones, where they were measured, each to be entered |
| **Kaal**, a black hole | 100 million Suns, in the heart of Andromeda. Its light is followed ray by ray through Kerr's space; at the last stable orbit an hour is seven years at home. Three real ones too, and three pulsars |
| **The shelves** | Past the end of the fall: every place in your travel log, at every hour it has had. Push a book out and you are driving there |

**Real:** gravity and orbits, where the planets are, air, drag and entry heat, bent light, slowed time, the star and galaxy catalogues. **Invented, and only these:** an engine that pushes 1 g for days, the wormhole maker, what lies past the singularity, and a station that always comes by just as a ship gets to orbit.

How it is built:

- **Physics is pure** (`flight.ts`, `bodies.ts`, `ground.ts`, `kerr.ts`, `plunge.ts`, `nova.ts`, `fourth.ts`): SI units, no DOM, no drawing, tested with `node --test`. The autopilot flies by the same rules as the player.
- **The eye is always at (0, 0, 0)** and everything is placed about it, so float32 never sees a number it cannot hold.
- **Ground is built in workers** (`tileworker.ts`): squares on the six faces of a cube blown up to a ball, each split in four as the ship nears it, down to stones.
- **PAFE keeps its own levels** for the drive, a launch and space.

Data: planets' maps from [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0) and NASA; stars from [HYG 4.1](https://www.astronexus.com/hyg/) (CC BY-SA 4.0); other stars' planets from the NASA Exoplanet Archive; galaxies from the 2MASS Redshift Survey; orbits from JPL. Every file's source is in [`art-src/space/README.md`](art-src/space/README.md).

---

## Brands in the World

| Brand | In the world |
|---|---|
| paperboxd | Bookstore cafés with a variant per place (a stone café on the coast, a farmhouse, a mountain lodge, a desert diner), bookstores in the countryside, hoardings, signs before each café |
| stickynotes | Map pins in the extension's four highlighter colours (yellow, pink, blue, green); click a road to pin it, click a pin to drive there |
| thelocalcode | Posters composed from the studio's own assets and words |

Hoardings come in two formats (a roadside 48-sheet and a highway unipole). A new product is a registry entry in `src/brands.ts` plus its creatives.

---

## Art Pipeline

1. **Concepts in Figma.** About six candidates per place (GPT Image 2.5 through the Figma MCP); the user picks. Masters in `art-src/concepts/`.
2. **Studio shots.** One clean shot per object: isolated, three-quarter view, plain grey, no text.
3. **Image-to-3D.** Tripo H3.1 in Figma Weave (68 Weave credits a detailed model; agent runs need a Weave account with free runs or a paid plan), Tripo's API (`art-src/cars/tripo.py`, credits bought on platform.tripo3d.ai), or TRELLIS.2 on Hugging Face (`art-src/cafes/trellis2.py`, about two a day on the free quota, `HF_TOKEN` in `.env`).
4. **For the web.** `python3 art-src/cars/process.py [folder ...]` cuts textures to 2048/1024 px JPEG and packs cafés, props and the cities' models with gltfpack (meshopt, some simplified) into `public/`.
5. **In the game.** Each model is measured once (scale, glass, decks, axles) and gets an entry in `props.ts`, `car.ts` (`GARAGE`) or `city.ts`; the procedural version stays as the fallback.

Ground and rock are procedural; signs and roads stay procedural so they follow the world's curves.

---

## Controls and URL Parameters

| Key | Does |
|---|---|
| W S, ↑ ↓ | Throttle, brake / reverse (Space brakes too) |
| A D, ← → | Steer |
| Shift | Nitro |
| Q | Autodrive on or off (any drive key takes over) |
| F | Refuel, held beside a pump |
| M | Map (Esc closes) |
| B | Garage (← → browse, Enter drives) |
| P | Chase mode on or off |
| C | Chase or hood camera |
| E | Radio |
| R | Back on the wheels |
| Mouse | A panel along the bottom: the hour, the weather and the season (◂ ▸), endless fuel and sound |
| H, Esc | The controls card |

A gamepad drives too (stick to steer, triggers for throttle and brake, A for nitro).

In space:

| Key | Does |
|---|---|
| W S | Engine, forward and back |
| A D, ↑ ↓, ← → | Turn, nose down and up, roll |
| R F | Rise and sink |
| Shift | Boost, 4 g |
| Space | Hold still |
| Q | Autopilot: into orbit, land, dock, go home, whichever the line at the bottom offers |
| M | Star map |
| H | Open a wormhole to the place chosen, or to the star the nose is on |
| N | By a star of more than eight Suns: run its clock on to its end |
| 1 2 | On the station: which ship to fly |
| , . | The clock slower, faster |
| C | Camera |
| E, V | Music, all sound |
| Drag, wheel | Look around, nearer and farther |
| Esc | The card of keys |

| Parameter | Does |
|---|---|
| `?play` | Straight to the drive |
| `?sudoku` (any game's id) | Straight to that game |
| `?at=x,z,yaw` | Start there |
| `?place=coast\|country\|mountains\|desert\|city` (`&from=x,z`) | Start on the nearest road of that kind |
| `?place=launch` | Start by the rocket |
| `?space=mars` (a world's id, the station's `chakra`, or any name on the star map: `kaal`, `betelgeuse`, `andromeda`; `shelves`) | Start out there |
| `?t=17.5` | Start at that hour |
| `?weather=clear\|cloudy\|fog\|rain\|snow`, `?season=spring\|summer\|autumn\|winter` | Start in it |
| `?car=coupe\|roadster\|interceptor\|armoured` | Drive that car (also `champagne\|green\|silver\|red`, the procedural roadster) |
| `?chase=easy\|normal\|hard` | Chase mode on |
| `?q=low\|medium\|high`, `?shadows=0`, `?webgl` | Quality, no shadows, WebGL2 |
| `?zen`, `?fuel=0.3`, `?auto`, `?cruise=30` | Endless fuel, start low, start in autodrive, autodrive's speed in m/s |
| `?seed=2` | Another world |
| `?debug` | fps, draw calls, triangles, tiles, position, and PAFE's line (GPU ms, busy share, knob values); slow frames in `puzzlecafe.slow`, PAFE's per-second log in `puzzlecafe.fidelity.log` |
| `?headroom=0.55`, `?pafe=fixed`, `?fps=30\|max` | PAFE: another GPU target, every knob held, a 30 fps cap or none (see [`pafe/`](pafe/README.md)) |

---

## Performance and PAFE

The target is 60 fps on Medium. Measured on an M4 MacBook Air in Chrome at 1920×1080 @2x (Medium draws 2880×1620):

| Where | fps | Notes |
|---|---|---|
| The coast at golden hour | 60 | ~1.5M triangles, ~250 draws; 86 fps with the frame cap off |
| A sunset drive in chase mode | 59.8 | |
| A city's riverside expressway at night | 60 | ~3.5M triangles, ~260 draws, ~3 ms of JavaScript a frame |
| Autodrive through a city's streets at night | 60 | no frame over 25 ms in 60 s |

What keeps it there is PAFE, the adaptive fidelity engine in [`pafe/`](pafe/README.md). It measures the GPU's own time every frame and keeps its 95th percentile at 70% of the frame budget, trading the render scale (the whole chain), the shadow map and the bloom, least visible loss first; it paces frames to an even 60 on 120 Hz screens and remembers where each device settled. Proven on the fanless M4 Air in two passes through the countryside at golden hour: the same picture for 10–15% less GPU than fixed settings at its default, ahead of the governor it replaced, and the smoothest policy in every run (99.9–100% of frames on time). The method, the tables and what is not measured yet are in its README.

![Picture quality against GPU work: PAFE against fixed settings and the old governor](pafe/charts/quality-vs-gpu.svg)

Also: shaders compiled behind the front page, tiles placed under a per-frame budget, and one shader per kind of instanced thing.

---

## Accounts and the Backend (coming)

Phase 7 brings accounts (Google, or a link by email), so streaks follow a player across devices and signed-in players get an archive of every past day. A Go service in its own repo, [`puzzlecafe-backend`](https://github.com/hridyeshh/puzzlecafe-backend) (chi, pgx and sqlc, Postgres, on Railway), reached through a Vercel rewrite of `/api/*`, so the session is a first-party cookie and there is no CORS. Visitors keep playing as now: the browser keeps their log and never calls the backend. The plan: `docs/superpowers/plans/2026-11-28-accounts-backend.md`.

---

## Development Setup

Requirements: Node 25 (the tests run TypeScript directly), Chrome or another browser with WebGPU (WebGL2 works as a fallback).

```bash
npm install
npm run dev        # Vite on http://localhost:5173 (?play&debug skips the landing and shows the overlay)
npm run build      # tsc, then vite build into dist/
npm run lint       # oxlint
npm test           # node --test
```

Dependencies are pinned to releases at least two weeks old. `.env` holds `HF_TOKEN` and `TRIPO_API_KEY` for the art scripts only; the game needs no secrets. The backend lives in its own repo and the site runs without it.

---

## Testing

`npm test` runs 37 `node --test` suites, with no browser and no framework. The ones worth knowing:

| Suite | Covers |
|---|---|
| `src/world/world.test.ts` | One seed, one world; seams between chunks; the spawn on the coast road, no road in the sea; roads on the terrain; POIs on land and clear of junctions; villages; mountain passes at road grades; the cities (level ground, country roads ending on their rings, streets and buildings clear of their water) |
| `src/physics.test.ts` | Colliders match the chunk heights; a parked car holds on a 22% slope; throttle, steering, brake and reverse |
| `src/autodrive.test.ts` | Slowing for a side road it takes, keeping going past one it skips |
| `src/chase.test.ts` | A chase on real terrain: the police come and bust a stopped car; out of sight long enough, it escapes |
| `src/world/tracks.test.ts` | The race tracks: where they sit and their layouts |
| `src/noise.test.ts` | The noise the world is built from |
| `src/sudokugrid.test.ts` | Sudoku's generator and solver |
| `src/progress.test.ts` | The play log: days, streaks and the week |
| `pafe/core.test.ts` | PAFE's engine against a simulated device |
| `src/space/flight.test.ts`, `chakra.test.ts` | The autopilot from the pad to the station, the Moon and home; landing on and leaving every kind of world; hand flying, being lost and put back |
| `src/space/bodies.test.ts`, `ground.test.ts` | Where the planets are; every solid world's ground the same each time, with no steps in it |
| `src/space/kerr.test.ts`, `plunge.test.ts`, `nova.test.ts`, `wormhole.test.ts`, `galaxies.test.ts`, `fourth.test.ts` | The black hole, the fall, a star's end, wormholes, the galaxies, the shelves |

The look and the frame rate are checked in Chrome with `?debug`: comparison frames at fixed `?at=` spots and times against the concepts, and soak runs that log every frame over 25 ms with where its time went. PAFE's benchmark (knob profiles, soaks and BD-GPU scoring) is in `pafe/scripts/`.

---

## Known Limits

- **Cornering.** At speed the car can't take a turn without slowing almost to a stop; better brakes and drifting (race-car and F1-like handling) are next (`PLAN.md`).
- **Only sudoku** is playable among the calm games so far; the rest come one at a time.
- **PAFE is proven on one device** (the M4 Air, Medium); its README lists what is not measured yet.
- **Space** has been tried on one machine only, and nobody has listened to its sound yet.
- **Phones** get the puzzles; no real phone has been tried yet, only Chrome's emulation.
- **The cities are a first pass.** The buildings behind their main streets are boxes, and their stories are still to come.
- **Generated 3D runs are rationed.** Weave's agent runs need an account with free runs or a paid plan; the free Hugging Face quota allows about two models a day. Four garage cars, three cafés, a bookstore and a lamp boat wait in the queue (see `PLAN.md`).
- **A hard chase** with five police cars and the helicopter can dip to 51–55 fps for a few seconds at 1920×1080 @2x.

---

## Troubleshooting

| Problem | Try |
|---|---|
| "needs WebGPU or WebGL 2" | A recent Chrome, Edge or Safari; `?webgl` forces the WebGL2 path |
| Stutter | `?debug`: PAFE's line shows GPU ms and the render scale; a scale stuck near 0.5 means the GPU is behind (try `?q=low` or a smaller window); `puzzlecafe.slow` lists slow frames and what took the time |
| The car is stuck or upside down | R |
| Lost | M, then a travel button or one of your pins |
| No sound | Sound starts on the first key or click; V toggles it |

---

## Documentation

| File | Contents |
|---|---|
| [`PLAN.md`](PLAN.md) | Product, decisions, every phase and step with its status and measurements, next steps |
| [`pafe/README.md`](pafe/README.md) | PAFE: how the frame-rate engine works, its proof and charts, how to measure it |
| [`CLAUDE.md`](CLAUDE.md) | Notes for coding agents: read `PLAN.md` first, keep `src/world/` pure, art through Figma (CC0 textures for ground, grass, trees and roads) |
| `docs/superpowers/` | Design specs and implementation plans: the front page, accounts and the backend, Topic of the day |
| `art-src/` | Masters and the scripts that turn them into what is in `public/` |
| [`art-src/space/README.md`](art-src/space/README.md) | Where every picture and number in space comes from, and its terms |

---

## Contact

contact@paperboxd.in
