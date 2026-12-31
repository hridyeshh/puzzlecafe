# puzzlecafe

An endless, calm driving game in the browser. It has slowroads.io's peace (endless roads, time of day, seasons,
weather) with richer graphics and distinct places: a coast, mountains, countryside, a desert highway, a dystopian
city. The places are fictional but feel real, and the user's products live in them the way brands live in the real
world: hoardings by the road, paperboxd bookstore cafés and bookstores, stickynotes and thelocalcode. Texture, not ads.

The front page is a table of calm daily puzzles (the user, 2026-11-28: "this website will be about calm games, like
sudoku, crossword and etc. keeping the open world car game that has the smoothness and the graphics that i want"):
option 4, "scene with floating cards", built 2026-11-28 (6.5): the drive and sudoku today, the other puzzles as each
is built. The bike game is gone.
The site and its puzzles are for web and phones; the open-world drive is desktop only, and no games are built inside
the drive (the user, 2026-11-28); space, reached by rocket from the drive, is the one exception (the user, 2026-12-30:
Phase 13).

Single player. Roads are empty: no traffic and no traffic lights (only the opt-in chase mode's police).
Lanes, road signs and petrol pumps are in.
The drive is desktop only (was: desktop first, phones where they can; changed 2026-11-28).

## Decisions (2026-10-26)
- **The world is a pure function of (seed, x, z).** Biome, height, roads and POIs are computed on demand, never
  stored. One seed always builds the same world. Generation code imports no DOM or renderer and never calls
  `Math.random`, so it runs in workers and in `node --test`. This gives an endless world, a map of anywhere without
  loading it, "nearest pump" search and spawning in any place.
- **A road network, not one road.** An infinite jittered-grid graph (highway tier on ~2 km cells, a denser local tier
  in towns). Junctions let the player choose. Terrain is carved to the roads; road grades are limited.
- **Places** come from low-frequency climate noise (coast, mountains, countryside, desert) plus settlements at hashed
  points (towns, the dystopian megacity), named on the map. `landmarks.ts` pins hand-built set pieces at fixed
  coordinates; that is how places get polished over time.
- **Brands are a data registry**: name, colours, logo, posters, venue types. A new project is a new entry. Placement
  follows the real world (highway approaches, junctions, pumps, city walls), with capped density, no repeats within
  N km, and scenic viewpoints left clean.
- **Vertical slice first**: one place with everything before more places.
- **Mobile is a quality tier and an input scheme**, not a second game. The car reads `{ steer, throttle, brake }` from
  keyboard, gamepad or touch. Phones are cruise-first: autodrive steers, the player taps junction arrows or taps to
  pull into a pump. Devices too weak for the game get the landing page and a video.
- **Stack**: Vite + TypeScript; three.js `WebGPURenderer` + TSL with its WebGL2 fallback; Rapier
  (`@dimforge/rapier3d-compat`) for the vehicle and terrain colliders; DOM + Canvas 2D for HUD and map; localStorage
  and the URL hash for saves and share links. The backend (Phase 7.1, 2026-11-29: `../puzzlecafe-backend` on Railway)
  keeps accounts and daily results; the drive and visitors still need none.
- **Art style**: stylized realism. Real light and atmosphere, simple geometry.
- **Art direction (approved 2026-10-26)**: the six coast concepts in the Figma art bible are the visual target, all
  kept. They are one world in different states: golden hour (C1), bright midday (C3), overcast mist (C4), blue hour
  and night (C5); gouache (C2) and faceted (C6) are rendering-style references. "If we are building the way it looks
  in those generated images, we are going good." The user loved every car in them (classic coupes, a convertible):
  a garage of those cars comes in phase 2.
- **Smooth like slowroads.io (the user, 2026-11-28)**: "we should build the game in such a way that it feels smooth".
  A rule for every change, not a phase: frames evenly paced at 60 fps on the user's fanless M4 Air on its 4K display
  at Medium, through a long soak, without dynamic resolution sinking (a hot laptop is the failure, so sustained GPU
  work is the budget). Where the concepts' look and smoothness conflict, smoothness wins unless the user says otherwise.
  The loop times motion by each frame's vsync timestamp (2026-11-28); fixed-step physics is interpolated for drawing.
- **The look: natural and textured, like slowroads.io (the user, 2026-11-28)**: after a side-by-side ("our graphics looks
  so bad in front of slowroad"), the target moves from the painterly concepts to slowroads' look, keeping our golden
  hour light, cafés and brands. The gap is texture detail and plant density, not polygons: our ground is flat vertex
  colour (bare grey triangles on slopes), plants are sparse low-poly blobs, colours washed out yellow-green, the road a
  clean wide CG highway, stripes in the clouds near the horizon. Textures come from free CC0 libraries (Poly Haven,
  ambientCG; note each one's source in `art-src/`); brand art still goes through Figma. Every step must keep the draw
  budget (see the smoothness rule). In order, to start in a new session:
  1. Ground textures (grass, dry grass, sand, rock, asphalt) blended by the existing biome attributes; triplanar rock
     on cliffs; no extra draws. Done 2026-11-28: nine 1K CC0 maps in `public/ground/` (3.7 MB; sources in
     `art-src/ground/README.md`): ambientCG Grass004, Poly Haven grass_ground (dry grass), coast_sand_01 (beaches,
     desert, verges: a new per-vertex `soil` weight), tiger_rock (triplanar, sharp weights) and asphalt_02 (city
     paving), each with its normal map but the asphalt. A colour map is divided by its own mean, measured on load, so
     the biome colours, golden patches and seasons still set the hue and far tiles look as before; noise adds clumps of
     green and dry ~15 m across. Each repeats every 4 or 8 m, which divides a chunk, so the origin's jumps need no
     offset. Cost: reading all fourteen maps everywhere took the ground from 1.9 to 3.6 ms a frame at 2880×1620; now
     each is read only where it shows (branches, with derivatives taken first), so the ground costs what the old
     noise did on the coast (2.2 and 1.1 ms against 2.4, measured inside one page by hiding the terrain) and ~0.6 ms
     more in a valley of cliffs (1.3–1.6 against 0.9). Draws unchanged; WebGPU and WebGL2 both checked.
  2. Dense grass around the car: alpha-cut textured clumps, one instanced draw that follows the camera. Done 2026-11-28
     (`src/grass.ts`): 128² tufts on a 0.75 m world grid in a window 26 m ahead of the camera (a cell keeps its slot,
     i and j mod 128, so moving on rewrites only new cells), fading out 32–52 m away, fewer and bigger beyond 12 m,
     thick and thin in patches. Each takes the height, colour, slope and cold of its ground from the full-detail tile
     there (`streaming.ground`, the tile's own triangles; redone when a tile lands, `tiles.landed`), and grows only
     where the ground shader draws grass: not on sand, gravel verges, rock, paving, snow, a city's river bank or a pad.
     Coloured like the ground (its patches, mottle, the season), dark at the root, swaying. Solid blades (12 a tuft),
     not cut-out cards: cards cost far more (a cut-out stops Apple's GPUs culling hidden fragments, and a field seen
     along the ground stacks many). Cost at 4320×2430, capped and GPU-bound, toggled inside one page: 0–0.6 ms.
  3. Textured trees in place of the blobs: forest lines on hills, impostors far off, batched across tiles. Done
     2026-11-28 (`src/plants.ts`): crowns, pine boughs and scrub are cards cut from `public/plants/foliage.png`
     (`art-src/plants/foliage.mjs`, CC0 Poly Haven leaves, fir, bark; red detail, green mask, the palette and seasons
     still set the colour), lit as one ball per crown; trunks in bark; a dark core inside each crown. Batched across
     tiles (`createFlora`): the 3×3 tiles round the car draw a solid and a card mesh per kind (casting shadows); the
     rest at full detail draw their trees as billboards (and rocks, cacti); the far tiles bring their trees from the
     worker (`world.trees`: the same cells and choices as near, on the coarse grid) as billboards out to the fog, one
     draw: a crown, or a cone roughened by a fir branch for conifers. Draws: country 179 → 147, a village 225 → 152.
     Plants' cost at 4320×2430 (capped, in-page): 2.7 ms in pine country. Left: no placement change for "forest
     lines" (the woods field already lines the hills once far trees show); the cards are alpha-cut, so watch the cost
     in dense woods.
  4. Grade and air: richer greens, blue aerial haze into the distance, softer shadows. Done 2026-11-28. Air
     (`daylight.ts`): by day the fog's colour is the painted horizon itself (greyed under cloud as the sky is), so far
     hills meet the sky behind them (it was the environment's paler horizon); on the way there light scatters in
     exponentially with distance (`AIR`, 0.00035/m: 30% at 1 km), and as the painted horizon is a strong blue before
     tone mapping, hills a kilometre off go blue: (124, 135, 98) → (101, 140, 153), C3's (102, 131, 159). Dusk haze,
     mist and rain stay exp² fogs; golden hour looks as before. Greens: the ground palette in `terrain.ts` (`GRASS`
     from a pale olive to a rich green, `DRY` and `MEADOW` with it): sunlit grass (110, 124, 84) → (83, 116, 74); the
     dense grass takes the ground's colour and the seasons multiply it as before. Shadows: `shadow.radius` 3, the PCF's
     five taps spread wider, so edges are soft. The grade (`cdl` in `main.ts`) is unchanged: the painted sky is the
     chain inverted through it, so changing it would move the sky. Cost at 4320×2430 (capped, in-page, paired rounds):
     the new fog 0.1 ms over the old (all of the fog ~1.4 ms), the wider shadow taps nothing; draws unchanged; WebGPU
     and WebGL2 both checked.
  5. Road: asphalt texture, worn edges, grass verges; narrower lanes in the countryside.
  6. Fix the cloud bands at the horizon and the faceted rock.
- **Fuel is gentle**: an empty tank limps at 20 km/h; a zen setting makes fuel infinite.
- **Drive side**: right-hand traffic by default. One constant; the user has not picked a side.
- **Floating origin**: world positions are float64 in JS; rendering and physics use positions relative to an origin
  that jumps with the car, so float32 never sees large numbers.
- Dependencies are pinned to releases at least two weeks old.

## Brands in the world (confirmed 2026-10-26)
| Brand | In the world |
|---|---|
| paperboxd | Bookstore cafés with a variant per place (beach shack, mountain lodge, brutalist city café, desert diner), bookstores in towns, hoardings. Cafés are rest stops: park for a cinematic pause, change time or weather, save the spot. |
| stickynotes | Map pins are sticky notes in the four highlighter colours (bookmark roads you love); murals. |
| thelocalcode | A studio in towns; "branding by thelocalcode" on fictional shop signs; hoardings. |
| Future projects | A registry entry and its creatives; placed automatically. |

Formats: roadside 48-sheet, highway unipole, city wall or mural, LED screens (dystopia, animated), neon at night.
Later, optionally: parking near a venue shows a small card with a link. Never pop-ups.

## Art pipeline
- Art bible first: about six concept candidates per place through Figma (GPT Image 2.5); the user picks, as with the
  stickynotes icon (`../stickynotes/PLAN.md`, Icons).
- Brand creatives (posters, murals, signage, neon, menu boards) are made in Figma from the brand assets in the sibling
  repos, processed like `../thelocalcode/scripts/process-art.py`, then compressed to KTX2.
- Ground and rock PBR textures and HDRI skies: Poly Haven and ambientCG (CC0).
- 3D: Figma Weave image-to-3D (Tripo H3.1, through the Figma MCP's `weave_run_model`: 53 credits standard, 68
  detailed); a clean studio shot of the object made in the art bible goes in, a GLB comes out (see 2.6). Each
  Weave account gets two free model runs from the agent and then needs a paid plan, whatever credits it still holds
  (the second account's 14 are stuck behind that). Free route until 2026-12: Microsoft's TRELLIS.2 Space on Hugging
  Face, driven with `gradio_client` and `HF_TOKEN`; it now books 360 s of GPU, more than a free HF account may (PRO only).
  Running the model by hand in Weave's own editor is not held to the two agent runs. Else CC0 packs (Quaternius,
  Kenney) and procedural buildings.
- The attached Adobe MCP is Experience Cloud only (orgs, sandboxes, data views); it has no image tools.

## Phases

### Phase 0: foundation and art direction (done 2026-10-26)
- [x] Vite, TypeScript, oxlint, `node --test`; this file and `CLAUDE.md`
- [x] `WebGPURenderer` with its WebGL2 fallback (`?webgl` forces WebGL2)
- [x] Seeded terrain (`src/world.ts`) streamed as 256 m chunks around the car, each with a Rapier heightfield
- [x] Rapier car; chase and hood cameras (C); keyboard and gamepad; R puts the car back on its wheels; the car holds
      still when parked
- [x] Floating origin: the world shifts back under the car once it is 1 km out
- [x] `?debug` overlay: backend, fps, draw calls, chunks, speed, position
- [x] Six coast candidates in the Figma file "puzzlecafe — art bible"
      (https://www.figma.com/design/7HTX3fKh1XKvLDCA8odcdH), C1 to C6 left to right: golden hour, gouache, bright
      midday, overcast, blue hour, faceted low-poly
- [x] Figma Weave has image-to-3D: Tripo H3.1 (~53 credits, can scale to metres), Hunyuan 3D V3 (~80), Meshy V6 (~96)

Exit: the car feels good on hills; 60 fps on an M1-class laptop; the user picks the art direction.

Verified 2026-10-26: tests pass; in Chrome on this Mac (headless, 1280×720) WebGPU and WebGL2 both hold 60 fps with
about 1M triangles and 49 to 63 chunks; a 45 s drive crossed the 1 km rebase with no seam.

Approved by the user 2026-10-26: the driving and the controls feel great; all six concepts kept (see Decisions).

Notes for phase 1:
- The build is one 5.2 MB file, mostly Rapier's compat build inlining its wasm as base64. Lazy-load the game behind
  the landing page; consider `@dimforge/rapier3d` with a separate .wasm file.
- The car spawns on the flattest point within 200 m of the origin; phase 1 spawns it on a road.
- The Claude in Chrome extension and the Playwright MCP bridge were not connected, so browser checks ran through
  `playwright-core` from `../thelocalcode` driving the system Chrome.

### Phase 1: vertical slice, "Coastal Drive" (done 2026-10-26, except the demo link)
The whole vision in one place. Exit: 30 minutes of autodrive with no gaps or hitches; 60 fps on Medium; all three
brands seen in the first five minutes; it boots on one recent phone at Low (a smoke test only); a demo link to share.

Exit status (2026-10-26):
- 30 min autodrive: done. A 30-minute soak of the production build (1440×900 @2x, under `caffeinate`) drove 37.4 km
  from 08:00 to 23:00 with no gaps and no errors: 60 fps median and at the 1st percentile; 62 of 107,941 frames over
  25 ms and 10 over 50 ms (worst 187 ms, with no JS work behind it, while builds ran alongside). Lane keeping: median
  2.0 m from the centreline (the right lane's middle), 95% within 1.5–2.5 m. Tools: `?debug` keeps every frame over
  25 ms with where its time went (`puzzlecafe.slow`, `puzzlecafe.totals`).
- The hitches the user felt while driving, found with that log and CPU profiles, and fixed:
  - The environment re-bake made a new PMREM texture every ~7 s near sunset, which recompiled every lit material
    (250–370 ms). It now re-bakes into the same target.
  - three.js builds shaders once per InstancedMesh (its cache key holds the uuid), so each new chunk's plants
    stalled 50–120 ms. Plants are now plain meshes with an InstancedBufferGeometry and per-instance attributes, all
    sharing one shader.
  - A rebase moved thousands of colliders one by one (~69 ms). Each tile's colliders now hang off one fixed body.
  - First sight of a café, station, wall or plant compiled its shader. A warm-up compiled them behind the landing; since
    2026-12-31 they are made as they come into view (`src/shaders.ts`, Phase 13 step 10).
  - Starting the AudioContext blocked ~130 ms on the first key. It is created at load and resumed on the first key.
- The map lag: tiles are drawn by two workers into cached bitmaps (`src/mapworker.ts`), so panning and zooming only
  move pictures; the 3D scene is not rendered while the map covers it; POI road clearance uses the bucketed index
  (exact under 32 m, checked identical on three seeds), so map data for a screen at 24 m/px went from 1.2 s to 0.1 s.
  Zoom 3–48 m/px about the pointer; a coarser tile stands in while a finer one loads; badges become dots, then hide.
- 60 fps on Medium: yes, in Chrome at 1440×900 @2x (like a Retina laptop).
- All three brands in the first five minutes: within 250 m in 4.1 minutes (paperboxd at once, a hoarding by the spawn,
  and a café at 2 min; stickynotes 1.4 min; thelocalcode 4.1 min). Passing within 40 m of each takes 6.4 minutes.
- Phone at Low: boots and autodrives in a 390×844 emulation. Not tried on a real phone.
- Demo link: deployed by the user 2026-11-29 to Vercel (thefaber's team, project `puzzlecafe`) at https://puzzlecafe.in; `.vercelignore` keeps `.env`, `art-src/`, `docs/` and `dist/` out of the upload. The user found the drive laggy there; the host only serves files (the player's GPU draws every frame), so compare `?play&debug&q=medium` there and on localhost on a cool laptop before changing anything.

Steps (each is ticked here when done, so a new session can resume):
- [x] 1.1 World: fields, roads, carving, POIs; tests (determinism, seams, road height = terrain at the road centre, no
      roads in the sea, POIs on land and clear of junctions); the car spawns on the coast road. Done 2026-10-26:
      `src/world/{hash,fields,roads,pois,chunk,world}.ts`, 8 tests pass, a chunk builds in ~8 ms.
- [x] 1.2 Terrain colours, road ribbons with markings, junction discs. Done 2026-10-26: the ribbon geometry is built
      in `chunk.ts` (worker-ready); the paint is TSL in `main.ts`; 60 fps in Chrome with ~50 draw calls.
- [x] 1.3 Ocean. Done 2026-10-26: `src/ocean.ts` (Gerstner waves, depth colour and shore foam from the depth
      buffer); the sky is rendered into `scene.environment` (PMREM) for reflections. Still to do in 1.4: tone mapping
      looks hazy (AgX; try ACES and richer vertex colours). Still to do in 1.6: a car that ends up in the sea goes back
      to the nearest road.
- [x] 1.4 Day and night: clock, stars, night lights, headlights, bloom. Done 2026-10-26: `src/daylight.ts` (sun and
      moon, sky, fog, ambient, a night dome with stars, environment re-baked as the sun moves) exports a `night`
      uniform that glowing materials read. ACES tone mapping; exposure falls as the sun climbs; bloom via
      `RenderPipeline`. The clock starts at 16:30 (`?t=` picks), one game hour per two real minutes, T skips an hour.
      Checked at 12:30, 17:36 and 20:50.
- [x] 1.5 Brands: registry, Figma posters, two hoarding formats, paperboxd café, petrol station. Done 2026-10-26:
      `src/brands.ts` (registry: id, name, posters, weight); six posters generated in the Figma art bible (nodes
      8:2 to 13:2), masters in `art-src/posters/`, 2:1 web crops in `public/brands/`; `src/props.ts` builds the
      48-sheet and unipole hoardings, the café (bookshelf window and lit sign from canvas textures, the real logo)
      and the station from primitives, once, cloned per POI, with collider boxes. A chunk is now one group.
      `?at=x,z,yaw` starts anywhere.
- [x] 1.6 Autodrive. Done 2026-10-26: `src/autodrive.ts`, pure pursuit on the right lane (2 m off the centreline),
      80 km/h cruise, slows for bends (3 m/s² sideways) and to 9 m/s for sharp turns. At a road's end it picks a way
      (no U-turns); on the coast road it turns into an inland road 30% of the time. Choices are remembered per
      junction. Q toggles; any drive key takes over. A car in the sea goes back to the nearest road's right lane.
      Checked: 2 minutes held the lane (1.6–2.5 m from the centre); `src/autodrive.test.ts` covers the side-road
      choice.
- [x] 1.7 Fuel, refuelling, HUD. Done 2026-10-26: a tank lasts ~45 km (more on the throttle); empty limps at
      20 km/h; Z (or `?zen`) is endless fuel; `?fuel=0.3` starts low. Stop beside a pump island and hold F (+25%/s).
      `src/hud.ts` (speed, fuel bar, clock, a hint line, a controls card shown for 12 s, H toggles), styled with
      tokens in `index.html`. Checked: parked at a pump at 30%, F filled it to 100%.
- [x] 1.8 Map (M). Done 2026-10-26: `src/map.ts`, Canvas 2D: land and sea from continentalness, roads (the coast
      road on top), paperboxd cafés (pb) and stations (F), the car; drag pans, the wheel zooms (3–24 m/px), Esc
      closes; opens in ~70 ms. `world.mapData()` traces the coast coarser for big views; POIs anchor where the true
      contour crosses each line (bisection), so the map and the world agree at any tracing step.
- [x] 1.9 Trees, bushes, rocks (instanced). Done 2026-10-26: `chunk.ts` places one candidate per 7 m world-aligned
      cell (none on roads, pads, beaches or the sea; a `woods` field makes forests inland; scrub on the coast; rocks
      on steep ground); `src/plants.ts` merges vertex-coloured primitives per kind, instanced per chunk, with trunk and
      rock colliders; shown within two chunks of the car. ~150 plants per chunk, up to ~550 in woods; 60 fps.
- [x] 1.10 Workers, and LOD with skirts for far terrain. Done 2026-10-26: `src/worker.ts` (pool of up to 4) builds
      tiles with the pure world code (`src/tile.ts`, `src/terrain.ts`, `world.grid()`); `src/streaming.ts` turns
      them into meshes, props, plants and colliders, nearest first, at most 3 a frame. LODs: 2 m within 2 chunks
      (roads, props, plants, colliders), 8 m road-carved out to 5, 16 m out to 9 (~2.4 km); fog 350–2400 m. Only
      coarse tiles have skirts. Playable 1.2 s after load; 60 fps with ~220 draw calls and ~1M triangles over 380
      tiles; worst frame ~19 ms while streaming. Lessons: terrain casts no shadows (a low sun's hill shadows ended at
      the shadow map's edge); asphalt is 0x4a4c50 (darker read as a black hole at golden hour); junction patches are
      ROAD_HALF + 2; coast loops under 150 m are dropped. `?shadows=0` turns shadows off; `?debug` exposes
      `globalThis.puzzlecafe` (scene, origin, world).
- [x] 1.11 Audio: engine, waves. Done 2026-10-26: `src/audio.ts`, all synthesised with Web Audio (engine
      oscillators through five simulated gears, filtered by throttle; wind and tyre noise with speed; brown-noise
      surf swelling at 0.09 Hz, loud on the beach road and gone ~1 km inland). Starts on the first key or click;
      V mutes. Tiles now go in under a 6 ms per-frame budget instead of a count.
- [x] 1.12 Landing page, lazy-loaded game, Low/Medium/High presets, phone smoke test. Done 2026-10-26:
      `index.html` is the landing page (the C1 concept as hero, `public/art/coast.jpg`, master in
      `art-src/concepts/`); `src/landing.ts` loads the game only on Start (landing ~6 KB plus the image; the game
      1.94 MB gzipped). `?play` skips the landing. `?q=low|medium|high` (pixel ratio 1/1.5/2, shadows off/2048/4096,
      tiles out to 6/9/9 chunks); medium by default, low on devices with no mouse or trackpad, which also start in
      autodrive and hide the keyboard card. Checked in Chrome's phone emulation (390×844, touch): boots at Low,
      drives itself at 60 fps, HUD fits.

Design (worked out 2026-10-26; the constants are starting points to tune):
- Code layout: `src/world/` is pure (hash, fields, roads, pois, chunk, world); `src/main.ts` renders; `src/physics.ts`
  is Rapier.
- Fields (`fields.ts`), pure functions of seed and x, z:
  - Continentalness C: domain-warped noise (warp 700 m at a 3 km scale; noise at 8 km × 0.75 plus 2.6 km × 0.25;
    +0.12 bias). Sea where C < 0.
  - Cliffiness q = smoothstep(-0.15, 0.35, noise at 3.2 km).
  - Smooth height, which roads sit on: C·400 below sea level; on land C·150 + 30·smoothstep(0.002, 0.014, C)·q plus a
    9 m swell at 1.7 km faded in by smoothstep(0, 0.06, C). Road grades stay under ~8%.
  - Detail (hills): 5-octave fbm at 700 m, amplitude (4 + 34·smoothstep(0.06, 0.4, C))·smoothstep(0, 0.04, C).
- Roads (`roads.ts`):
  - Coast road: the C = 0.05 contour (about 100 m inland), traced by marching squares on an 8 m world-aligned grid, so
    any area traces on its own and neighbours agree. Saddles resolve by the cell-centre average. Across-road normal is
    ∇C/|∇C| (points inland), analytic, so ribbons meet exactly at chunk borders.
  - Inland roads: a jittered grid of nodes every 1024 m (jitter ±30%), nodes only where C > 0.08. Edges to the +x and
    +z neighbours exist with p 0.72; a node with fewer than two base edges forces more by hash, decided from base
    edges only so both ends agree. Edges are uniform Catmull-Rom curves through the neighbouring nodes' raw positions,
    sampled every ~8 m. Edges toward the sea extend straight past the sea-side node and are cut where they reach
    C = 0.05: T-junctions on the coast road.
  - Junctions: grid nodes that are not straight-through, and the coast T-junctions. Discs; lane markings fade there.
  - Road height is the smooth height at each road vertex.
- Terrain height (`chunk.ts`): with d the distance to the nearest road and R the nearest road point,
  h = lerp(roadH(R), smooth(P), k1) + detail(P)·k2, k1 = smoothstep(7, 21, d) flattens the cross-section,
  k2 = smoothstep(7, 147, d) fades hills in. k2 uses distances on a world-aligned 16 m lattice, bilinearly
  interpolated (same in chunks and in `heightAt`); k1 uses exact distances from 32 m segment buckets. Pads for cafés
  and stations flatten to the road height, but only outside the road's flat strip, so road heights never move.
  Inland (C > 0.12) the land never dips below 1 m, so no inland lakes.
- POIs (`pois.ts`): where the coast road crosses the lines x = k·640 m or z = k·640 m (hash per crossing): 18% café on
  the seaward side (landward if the cliff is too close), 18% petrol station landward, 40% hoarding. Grid edges: a
  station at the middle with p 0.2; hoardings at a quarter and three quarters with p 0.5. None within 60 m of a
  junction. Cafés and stations sit 34 m from the centreline (cafés 18 m since 2026-10-27), front to the road; hoardings 16 m (11 m), turned 20° toward
  oncoming traffic (right-hand). Areas are chunk ± 200 m; POIs are accepted within chunk ± 140 m, so junction checks
  always see every junction within 60 m and neighbouring chunks agree.
- Spawn: chunks in rings around the origin until one straddles C = 0.05; the car starts in the right lane of its
  coast road with the sea on the right.
- Rendering:
  - Road ribbons per chunk (a chunk owns segments whose midpoint is inside it) at +6 cm with polygon offset. u is
    scaled so each piece holds a whole number of 12 m dash periods, so dashes line up across chunks. Dashed centre
    line, solid edge lines; markings fade near junctions. Junction discs are plain asphalt.
  - Terrain vertex colours: sand (low, near the sea), grass, dry grass, rock by slope, gravel shoulders by road
    distance.
  - Ocean: a camera-following plane at y = 0, Gerstner waves in TSL, colour by water depth from
    `viewportLinearDepth` minus `linearDepth()`, fresnel to the sky, shore foam.
  - Day and night: a game clock drives the sun (SkyMesh), sun and hemisphere light, fog colour, stars, café windows
    and poster glow, headlights; bloom via `RenderPipeline` and `bloom()` from `three/addons/tsl/display/BloomNode.js`.
  - Verified r186 exports: `RenderPipeline`, `bloom(node, strength, radius, threshold)`, `viewportLinearDepth`,
    `linearDepth`, `fwidth`, `mx_noise_float`, `vertexColor`, `positionWorld`, `time`.

### Phase 2: the look, then more places (in progress: every listed gap closed 2026-10-31, the user judges the frames; the new cars of 2.13 come one a day)
The user, 2026-10-26, after driving Phase 1: "the graphics are not yet how it looks in those generated images on
figma". So the coast is brought up to the concept art first (C1 golden hour is the hero shot, `art-src/concepts/
coast-c1.jpg`; C3 midday, C4 overcast and C5 blue hour are in the Figma art bible), and new places come after, built
to the same standard. Each step is checked side by side with the concept at the same time of day: the C1 framing is
`?at=-3535,-207,-1.83&t=17.6` (a cliff stretch of the coast road heading west, sea on the right).

Steps (first passes landed 2026-10-26; comparison frames from `?at=` spots, see the scratch scripts' notes below):
- [x] 2.1 Atmosphere: fog takes the colour of the sky behind it (the baked environment, blurred and capped so the sun
      cannot white it out); haze thicker at dawn and dusk and total at the tiles' edge; clouds (fractal noise on a
      dome, fair-weather, lit by the sun, pink in twilight); the clock runs at about half speed around sunrise and
      sunset; the sky (turbidity 2, rayleigh 2.5) dims as the sun climbs and the visible sky is repainted blue by day
      (pale low, deep high), since this sky model whites out at noon; twilight is a violet dome with a warm band
      toward the set sun, and blue hour is lit by the sky; after tone mapping, a CDL grade and a vignette.
- [x] 2.2 Ground: olive grass, golden dry patches, mottling and grain, strata on steep rock, wet sand at the waterline,
      anchored to the world. The strata, which read as stripes on sea cliffs, became rock judged per triangle with gullies
      and a bump (2026-10-30, Next steps). (Junction patches: smaller, 2026-10-27.)
- [x] 2.3 Plants: Mediterranean coast (scrub on ~27% of 7 m cells, olives, cypresses, the odd pine); lumpy faceted
      shapes that darken toward the base; wind sway in the shared shader (shadows sway too).
- [x] 2.4 Roadside: dry-stone walls (blocks ~1 × 0.45 m, 0.9 m high) on the sea side of the coast road where the
      ground drops 2 m within 12 m of the edge, with colliders, open at junctions, cafés and stations; asphalt grain,
      wheel tracks, worn paint; bushes now grow up to the shoulder (6.5 m from the centre; trees and rocks 11 m).
      Road signs, made with the chunk in the worker (`signs()` in `chunk.ts`, faces in `props.ts`, pole colliders):
      "café 100 m →" with the paperboxd logo and "FUEL 100 m →" 90 m before each café and station on the driver's
      right both ways, the blue coast-road sign of the concepts every ~600 m of coast road, chevrons on the outside of
      bends turning over 17° within ±24 m (none on today's gentle roads; they are for mountain switchbacks). Faces
      catch the headlights at night.
- [x] 2.5 Café and station dressing: the café after the concept art (`props.ts`: pale stone front, a deep glass room of
      bookshelves and pendant lamps, dark fascia letters that glow at night, a raised terrace with eight tables,
      parasols, planters, string lights, lamp posts; merged per material, ~12 draws). The station: a white canopy
      with a teal band and a lit underside, pumps with crowns, screens and hoses, a shop with a glass front of book
      shelves, a FUEL totem with price rows, kerbs, planters; pump islands stay where `atPump` looks.
- [x] 2.6 The garage. Done 2026-10-26 for two cars: the champagne roadster (C1, C3, C5) and the green rear-engined
      coupe (C4). Each starts as a clean studio shot of the concept car made in the art bible (nodes 15:2 to 18:2,
      masters in `art-src/cars/*.jpg`; fictional, no badges), then Tripo H3.1 image-to-3D in Figma Weave (detailed, 68
      credits a car): ~56k triangles, PBR, interior, 4096 px textures (`art-src/cars/*.glb`). `python3
      art-src/cars/process.py` cuts the textures to 2048/1024 px JPEG (9.6 → 2.6 MB) into `public/cars/` with
      thumbnails. `loadCar` (`src/car.ts`) scales each to its real length, turns it to +z, cuts its four wheels out of
      the mesh (triangles inside each tyre's cylinder; axles and radii measured once, in `GARAGE`) onto pivots that
      roll and steer, and makes red and amber lamp texels glow at night. The landing page has a car picker (kept in
      localStorage, `?car=roadster|coupe`); the procedural roadster stays as the fallback and for
      `?car=champagne|green|silver|red`. The fastback (C2) and the white 70s coupe (C6) have reference shots ready
      (`fastback.jpg`, `gt.jpg`) but no model: the Weave account is out of credits.
- [x] 2.7 Sea: surf lines rolling onto beaches; turquoise over sand deepening to blue offshore; ripples in the normals
      (not the surface) break the sun into glitter near the car and fade by 260 m, where they would alias into moiré.
- [x] 2.10 Brand posters in each product's own style. The user, 2026-10-26: "thelocalcode posters are very bad, make
      them using the art style and design style we followed in thelocalcode codebase too, that is one of my best
      design work". Done 2026-10-26: composed from thelocalcode's own assets, tokens and words rather than generated:
      (1) the Mac with the real stickynotes site on its screen, the poking hand, "Built like a product, not a
      template."; (2) the Tangle idea, five vendors' cables against "With us, it's one straight line." from "you" to a
      lit bulb. Fraunces, Bricolage Grotesque, ink outlines, hard shadows, cream. `node
      art-src/posters/thelocalcode.mjs` remakes them (masters in `art-src/posters/`, 1024×512 in `public/brands/`).
      Also: plants keep 22 m clear of hoardings so no tree hides a board; the big board's post stands behind it.
- [x] 2.8 Ground cover: tufts of dry grass (two-sided blades, golden tips), yellow broom and lavender (near the sea) on
      a 3 m grid within 45 m of roads, clear of sand, rock and props; ~720 per chunk through the shared instanced
      plant shader, no shadows. With it: 60 fps, ~2.2M triangles, ~276 draws (1440×900 @2x, Medium).
- [x] 2.9 More places. Done (2.9a, 2026-10-26):
      - Places come from two climate fields at the scale of a long drive (`fields.ts`): mountain ranges (30 km
        noise) and deserts (34 km), each tens of km across. They lift continentalness, so each is one landmass, and
        the Mediterranean coast and its islands lie between them; countryside is the land in between (C ≥ 0.18).
        Spawn stays on the coast ("Cypress Bay"); countryside 1.4 km, mountains 2.2 km, desert 11 km from it.
      - Mountains: the land rises 260 m over many km (a wider span of the same field, so roads climb gently), and
        ridged peaks up to 250 m stand on top, fading out over the whole ~200 m the world knows of roads (squared),
        so each road runs up a valley; conifers to the tree line (~420 m), meadow grass, more rock, snow from
        ~430 m on slopes it can lie on, lavender for alpine flowers. Desert: flatter hills, dunes, sand and red
        rock, no trees, sparse dry grass.
      - Inland roads ease their heights over ±150 m (ends pinned, so junctions still meet); inland of C 0.2 the land
        rises at 60 m per unit of C instead of 150. Road grades: median 3.7%; short ramps up to ~25% remain where
        inland roads leave the coast.
      - Region names (`world/places.ts`): ~9 km jittered cells named by the kind of country at their centre
        ("Lavender Coast", "Willow Vale", "Granite Peaks", "Ochre Mesa"); the name fades in at the top of the screen
        on entering a region; the map shows names when zoomed out, colours the land by kind (snow, desert) and
        hill-shades it.
      - Travel: the map has Coast, Countryside, Mountains and Desert buttons; each starts the drive again on the
        nearest road of that kind (`findPlace`, ~25 ms) at the same hour. `?place=coast|country|mountains|desert`
        (with `&from=x,z`) does the same, and the landing page links to all three inland kinds.
      - Cafés inland too: halfway along a grid road, 10% of the time (stations 12%), each in the style of its
        country (the worker tags it with the biome): the coast's stone café, a brick farmhouse with a red tiled
        pitched roof, a timber mountain lodge with a slate roof, an adobe desert diner. Same terrace, books and sign.
      - Desert: flat-topped mesas up to ~55 m (red rock on their sides, from the slope rule) and saguaro cacti.
      - Weather (`src/weather.ts`): clear, cloudy, fog, rain or snow, a new spell every ~7 min drawn for the place
        (rarely rain in the desert, snow instead of rain above 300 m in the mountains), fading over ~30 s; N steps to
        the next, `?weather=` starts in one. Shared uniforms: cloud cover (thicker, greyer clouds; the sky turns a
        soft grey; the sun dims and its shadows fade; skylight fills in), mist (haze), wet (rain streaks; the road
        darkens and shines; a rain hiss), snow (soft round flakes) and snow lying on level ground, building while it
        snows and melting after. Drops fall through a 50 m box that wraps around the camera, so they stay put in the
        world; none within ~2 m of the camera.
      - Seasons (in `weather.ts`): spring, summer, autumn, winter, one a game day (a year in ~3.5 hours of driving),
        each blending into the next over its last third; G skips ahead, `?season=` starts in one, and a new season
        is announced like a region. The ground takes the season's tint (fresh green, golden, golden-brown, grey); leafy
        parts of plants (a per-vertex weight: broadleaf canopies, scrub, broom, grass; not conifers, cypresses, olives,
        rocks or cacti) turn orange to red in autumn, each plant its own, and dull brown in winter; in winter snow lies
        on level ground where it is cold, a per-vertex weight from the terrain (inland, not desert), so the coast and
        the desert stay clear; roads stay ploughed.
      - stickynotes map pins (`map.ts`): sticky notes in the stickynotes extension's four highlighter colours (yellow
        `#f2d14b`, pink `#ef8fb7`, blue `#86b6ea`, green `#93cf8c`), picked from swatches beside the travel buttons.
        Click the map to pin the nearest road (right lane, facing along it: `roadNear` in `places.ts`, which
        `findPlace` now uses too); click a pin to drive there; right-click or ctrl-click takes it off. Pins and the
        chosen colour are kept in localStorage (`puzzlecafe.pins`, `puzzlecafe.ink`); without it they last the visit.
        Travelling (pins or buttons) keeps the hour and the season.
      - Road tiers (`roads.ts`): every third grid line is a highway (~3 km cells; ~40% of inland road): always
        built, nodes barely jittered across it so it runs nearly straight, 3.5 m lanes with 2.5 m shoulders (half
        width 6.2 m, edge lines inset at the lane edge). The rest are local roads: half width 3.3 m, too narrow for
        edge lines, centre dashes only. The coast road is unchanged (4 m). Each `Road` and `Junction` carries `half`;
        `RoadIndex` distances are measured from the asphalt edge plus ROAD_HALF, so carving, verges, plant and POI
        clearance scale with width; junction patches fit their widest road; `laneOf(r)` centres the car in narrow
        lanes (autodrive, pins, rescue). The map draws highways wider in warm yellow.
      - Guardrails (`chunk.ts` `barriers()`): steel W-beam guardrails on posts every 4 m along inland roads where the
        ground drops 3 m within 12 m of the edge (either side; ends dip into the ground; colliders), stone walls on the
        coast road as before (2 m). Built along whole roads and kept per owned segment, so runs and stone courses carry
        across chunk edges. About 3% of countryside and 4–5% of mountain roadsides; chunk builds stay ~11 ms.
      - Mountain passes (2.9b, 2026-10-26, `world/passes.ts`; the grid's topology moved to `world/nodes.ts` so the
        land and the roads share it). Some local mountain edges climb over a ridge in hairpins and come down the
        other side the same way: 4 or 6 legs a face, 110 m long and 44 m apart, hairpins of 22 m radius, 8.5% along
        the road, a 60 m crest 61 or 91 m up. At most one pass meets a node (nodes pair up in 2×2 blocks), so passes
        never cross; edges whose land is steep (over 10% in 50 m, or 4% end to end) get none. The pass levels the land
        under it to a plane from its entry to its exit and raises the ridge on that, twisted between legs (a triangle
        wave along the axis) so each leg lies along the hillside: roads follow the land up as everywhere else, with
        no embankments. 35 passes within 14 km of the spawn on seed 1; the nearest is ~3.9 km away
        (`?play&at=2400.3,2532.9,0.364`, heading for it). Hairpins are sampled every 3 m, so `ease` now takes the
        mean from the heights' integral (whole vertices sliding in and out of the window made 0.5 m steps); grades
        over the pass hold at 8–9%. Guardrails appear on the downhill side of every leg and chevrons at every
        hairpin (the bend finder now puts them mid-arc); half the passes have a café (a lodge) on the crest.
        Autodrive goes over at up to 45 km/h and looks closer there (it cut hairpins by ~1.7 m; now within 0.8 m).
        Chunks with a pass build in ~18 ms against ~17 ms for other mountain chunks; 60 fps on the pass.
- [x] 2.11 The garage, in the game (the user, 2026-10-31: "make the coupe the default car and add a key that take you to
      the garage where all the cars are parked and you can choose then"). Done 2026-10-31: the landing page's car picker
      is gone (it picks the chase mode now); the coupé is the default; B opens `src/garage.ts`, a concrete hall where
      every `GARAGE` car stands in a bay under strip lights (its own scene, loaded on first open, the drive paused); ← →
      browse, Enter drives the one in front (its model swapped onto the same body, the headlight kept so nothing
      recompiles; kept in localStorage), Esc or B goes back.
- [x] 2.12 Nitro (the user: "a key like shift that increases the shift like how nitro does in need for speed"). Done
      2026-10-31: hold Shift (a pad's A) with the throttle down: 2.6 times the engine (to ~230 km/h), a tank of ~4 s that
      refills over ~20 s (a cyan bar under the speed), blue flames from the tail, the view widening to 74°, a rush of air.
- [ ] 2.13 More cars (the user, 2026-10-31: "a car that looks like batmobile, and similar car options", then "make them
      all"). Six studio shots, all picked, in the Figma file "puzzlecafe — garage candidates"
      (https://www.figma.com/design/4naK8Fajixccu2iijE0pSX, left to right), masters in `art-src/cars/`: interceptor (a
      long jet-age night interceptor with a turbine nose and fins: the Batmobile's spirit without its emblem or exact
      shape, which belong to DC), armored (a wide armored rally interceptor), stealth (a faceted stealth-jet coupe),
      scanner (an 80s black wedge with a red scanner strip), blower (a 70s black muscle coupe with a supercharger), hyper
      (a matte black retro-futurist hypercar). Each becomes a GLB through TRELLIS.2 (`art-src/cafes/trellis2.py`, 100k
      faces at least), then `process.py`, then a `GARAGE` entry measured like the others (TRELLIS output is front +z,
      not Tripo's +x: `nose: 'z'`; front and rear wheels may differ: `radius: [front, rear]`, smaller ones riding
      lower). Done 2026-10-31: the Interceptor (5.4 m, big rear wheels; 70 s on TRELLIS) and the Armoured (4.6 m, off-road
      tyres; 105 s), both in the garage and driven. Then the free quota's daily run limit stopped it: stealth, scanner,
      blower and hyper wait, two a day; HF PRO (40 min a day) or a paid Weave plan would do them at once.
      The user, 2026-10-31: the new cars "aren't rendered that well". TRELLIS models are softer than Tripo's (lumpy
      tyres, mottled texture, no normal map); `loadCar` now smooths their normals and gives them an even gloss instead of
      their noisy roughness and metal maps, which helps but does not match the coupé. To redo them (and make the other
      four): Tripo H3.1 detailed, as the coupé was, through Weave on a paid account or Tripo's own API with the user's
      key; else TRELLIS at its best settings (resolution 1536, 300k faces, 4096 px textures). The user chose Tripo:
      `art-src/cars/tripo.py` (Tripo API v3, `v3.1-20260211`, detailed geometry and textures; `TRIPO_API_KEY` in
      `.env`; `--balance` shows the credits). The key works but its API balance was 0 on 2026-10-31: API credits are
      bought on platform.tripo3d.ai, apart from the web app's free ones. Then: all six cars through it, `process.py`,
      measured `GARAGE` entries (Tripo's nose is +x, the default).
      Also fixed that day (the user: "i just heard sirens, there were no police cars"): the first police car spawned
      ~185 m behind and needed ~22 s to catch a car at 125 km/h, never at nitro speed, while its siren carried 350 m.
      Police now spawn 110–170 m away at the player's speed, use nitro while over 60 m behind, sirens carry 250 m and
      fade faster, and a chase in which nobody ever sees the player ends after 45 s. At 125–145 km/h they are in sight
      ~7 s after the chase starts and alongside in ~20 s.
      Lag the user felt in a hard chase on nitro, 2026-10-31: it came while my headless test browsers (1440×900 @2x)
      shared the GPU. Measured alone, a hard chase fleeing at up to 176 km/h with nitro bursts held 58.7 fps (13 frames
      over 25 ms in 60 s, none over 50; the slow ones waiting on the GPU, ~1–6 ms of JS); full detail always under the
      car. Left: ~4 frames of ~35 ms when the first police car comes into view. `?cruise=` (m/s) sets autodrive's
      speed for soak tests at speed.
      The user then still felt it on their machine, with nitro. A Chrome trace here shows ~3 ms of JS a frame and no
      long GC or GPU tasks, so theirs is GPU-bound, and nitro made it worse: widening the view from 60° to 74° drew
      ~1.7 times the scene. Now the boost widens it to 66° (~1.25 times), and the renderer has dynamic resolution
      (`adapt` in main.ts): when the average frame runs over ~19 ms it draws fewer pixels, down to half, and draws more
      again after ~4 s of room; `?debug` shows it as `res`.
      The user, still, 2026-10-31: "the graphics are still lagging sometimes". Their machine is a fanless MacBook Air (M4)
      on a 4K display at 120 Hz (1920×1080 points, so 2880×1620 drawn at Medium). The game drew a frame on every refresh
      and the GPU managed ~72–80 fps there, so frames came 8 and 17 ms apart in turn: in a real Chrome window on that
      display, 329 gaps of 8 ms, 294 of 17 and 11 over 20 in 8 s. That reads as stutter, and it kept the GPU flat out. Fixed:
      - The loop draws at most one frame per 10 ms of rAF time: 120 Hz draws every other refresh (measured: 479 frames in
        8 s, every one 16.7 ms apart), 144 Hz at 72 fps, 90 Hz and below every refresh. (Chrome's uncapped test mode,
        `--disable-frame-rate-limit`, stalls ~16 ms on a skipped frame; benchmarks feed the loop times that pass.)
      - MSAA is 2 samples at a pixel ratio over 1, 4 at 1×: 86 fps against 71 unthrottled at 2880×1620 (no MSAA gains
        nothing over 2).
      - The cloud dome is a hemisphere: the transparent sea did not hide the shading below the horizon.
      - Dynamic resolution stays off a scale that proved too slow for a minute (in a hard chase it swung back into slow
        frames every few seconds). A resolution step costs no visible frame.
      Measured at 1920×1080 @2x: a sunset drive with chase mode on, 59.8 fps; a hard chase, 60 fps and no frame over
      25 ms, though that chase stayed at heat 2 or below. Earlier hard chases with five police cars and the helicopter
      hit 51–55 fps for a few seconds. The garage cars are 55–100k triangles each, and three.js's own draw-call work grew
      to 8–13 ms then.

Exit: next to C1, C3 and C5 at the same time of day, a viewer reads it as the same place; each new place is
recognisable from one screenshot and transitions are seamless; 60 fps on Medium.

Exit check, 2026-10-26 (frames at the C1 framing at 17:33, 12:30 and 18:27, the café, and `?place=` for each inland
kind, 1440×900 @2x, Medium; seed 1):
- 60 fps on Medium: yes, in every frame (the countryside's worst frame 25 ms); 1.0–2.1M triangles, 180–235 draws.
- Each new place from one screenshot: yes. Countryside (pines, snowy range behind), mountains (a conifer valley under
  rock walls), desert (dunes and saguaros) and the passes read at a glance.
- The same place as C1, C3 and C5: not yet. Light and time of day match (the low sun and haze at C1, the violet blue
  hour and glowing tail lights at C5, the car now that of the concepts), but the frames miss what makes the
  concepts: the café and hoarding right by the road, stone walls, dense planting up to the road, cliffs and a coast
  road high above the sea, villages on the hills, the deep blue midday sky with cumulus (ours is pale), and, at the
  C1 spot, a large junction patch fills the foreground. Phase 2 stays open on these.

Exit check, 2026-10-31, after closing those gaps (Next steps has each; the sheet is beside a café on a cliff stretch,
`?play&at=-251,619,-0.56&weather=clear` at `t=17.55`, `12.5`, `18.45`, against C1, C3 and C5, now in
`art-src/concepts/`):
- Light, sky, clouds, sea and palette match: the C3 sky within a few levels of its colours, heaped cumulus, a deep blue
  sea that is turquoise over sand, golden-olive ground, the C1 low sun and the C5 violet blue hour with lit windows.
- Still different, for the user to judge: the composition. The concepts' café shows its long glass front and lit sign
  beside the road; ours turns the coast model's blank side wall to oncoming traffic. Roadside planting is sparser, no
  hoarding or village is in that frame, and the beach under the cliff is not seen from the road.
- 60 fps on Medium: 59.6 by day and 58.8 at night (30 s of autodrive from the spawn, 1440×900 @2x, 2 and 8 frames over
  25 ms, none over 50); 57.6 on a night run past a village, ~3.7M triangles drawn, mostly plants. Runs taken while
  Brave used over 100% CPU fell to 36–50 fps, so re-measure on a quiet machine.

### Chase mode (built 2026-10-31; the user judges the rush)
The user: "add a chase mode, like police cars be chasing you and you can choose difficulty, it will give it an
adrenaline rush ... You can turn it off too but let's add police cars and helicopters that are chasing me the way it
happens in gta." Opt-in, so the calm drive stays the default.
- `src/chase.ts` (pure of three.js, so `src/chase.test.ts` runs a chase on real terrain): the rules and the AI.
  Police cars are Rapier vehicles like the player's (`createCar` now takes `power` and `grip`). Far off they drive the
  roads (autodrive now takes a target: at each junction the way that points at it, and a cruise speed); within 70 m, or
  with the player behind them, they drive straight at it across whatever is in the way; oncoming ones slow to turn round;
  stuck ones back out; ones 450 m behind, flipped or in the sea drop out and others come. They spawn 140–220 m away on a
  road (behind, then ahead, by turns), already moving, only where the ground is loaded.
- Rules: a chase starts 5 s after the mode goes on and 40 s after the last one ended (the defaults picked for the open
  questions: no patrol car to speed past yet). The police see along Rapier rays (hills, buildings, walls block; cars do
  not); heat (1–5 stars) rises every 30 s they see you, bringing more cars and then the helicopter; out of everyone's
  sight for the level's time (half as long again with the helicopter up) escapes; stopped with a police car within 8 m
  busts you, held 3 s, then back on the road. The HUD shows the stars (a red and blue underline while seen, blinking
  while they search) and the chase's time; the hint line says what to do; titles announce Police, Busted, Escaped after
  m:ss. Everywhere there are roads.
- Difficulty (`LEVELS`): units per heat (easy 1–3, normal 1–4, hard 2–6), engine 0.9/1.05/1.2, grip 1.5/1.7/1.9, how
  much faster than you they drive and what they do touching you (back off, hold, shove), the helicopter at heat 4/3/2 and
  28/36/44 m/s (a car flat out is ~47), sight 110/140/170 m, escape 7/10/14 s, bust 2–4 s.
- `src/police.ts`: each police car is one of the garage's cars at random (the user, 2026-10-31: "for the police cars,
  use any one random car that we have"), in its own paint with a red and blue light bar on the highest point over its
  middle; the garage models load when chase mode first goes on and are compiled out of sight under the road before
  they are needed. Until then a stand-in: the roadster's body in black and white with a hardtop, white POLICE doors, a
  push bar and a light bar, merged by material into 8 draws a car and cloned; a navy helicopter with a white
  boom, turning rotors, nose down and banked as it flies, 30 m up on a 55 m circle; at night a searchlight (the only
  real light, made at load) with a faint beam. Siren (a wail, a yelp up close) and the rotor's chop in `audio.ts`.
- Switches: Chase mode Off/Easy/Normal/Hard on the landing page (kept), `?chase=`, and P in the game.
- Checked 2026-10-31 in headless Chrome (1280×720, WebGPU): 60 fps through a hard chase with three police cars and the
  helicopter (worst frame 23 ms); the test busts a stopped car in ~18 s and escapes 10 s after leaving sight.

Exit: a chase on normal holds 60 fps on Medium and the user calls it an adrenaline rush.

### Cornfields and the drone (built 2026-12-03; the drone's model waits on Weave; the user judges the chase)
The user: "that easter egg of having a huge cornfield like in interstellar where cooper drove to catch that drone ...
at a few places, not just one single location, and whenever i am near it the drone ... will lure me into catching it
by flying away from in front of me".
- `src/world/corn.ts` (pure): at most one field per 3 km square of farmland (inland, not mountains or desert, 1.5 km
  from a city, 600 m from a track), 400 m square with a country road down its middle, rows along the road. Seed 1: 57
  fields in 80 × 80 km, the nearest 4.3 km from the spawn (`?play&at=-4335,1503,1.48` drives into one). Trees, bushes
  and rocks keep clear; the tile workers send the fields with each tile (a cold lookup cost 8–34 ms on the main thread).
- `src/corn.ts`: the corn around the camera like the grass (one instanced draw, solid leaves, a 100 m window in the
  field's own rows, plants 0.5 m apart in rows 0.9 m apart, 2.5 m tall, six leaves, ear and tassel, every one drawn
  out to 50 m); the ground shader paints soil between the rows near the camera and the field's tops beyond (`cornAt`).
  The corn parts for the car and holds it back (60% throttle off the road).
- Already grown (2026-12-03, the user: plants grew up out of the ground in front of the car, which scaled them in
  between 50 and 38 m): no plant scales or thins with distance now. Past 50 m the same plants stand along the field's
  edges and both sides of its road (planted once per field, so the window hands over without a seam), and behind them
  the shell, a 2 m grid at the corn's tops a step in from where the corn stops, sunk under the ground within 40–46 m of
  the camera; both read the full-detail tiles a few thousand points a frame. Measured (3840×2160, Medium, parked in
  the corn, scale held at 1): the near plants 0.87 ms of GPU, the shell and edges 0.15 ms.
- Map (2026-12-03): each field is a farm, named like an old English village (`Holmby Farm`; one order of the 144 names
  per seed over 12 × 12 cells, so a name repeats 35 km off at the nearest), the name alone in italic from 12 m a pixel
  in, and a click on it routes or jumps there. The map says nothing of the drone.
- `src/drone.ts` (pure, `drone.test.ts`): within 450 m of a field's middle it turns up 70 m ahead, low, flying away into
  the field; it waits up high when the car is 150 m behind, darts at 24 m/s (or 80% of the car's speed) within 40 m,
  weaves to points away from and ahead of the car; 3 s within 10 m under it catches it and it comes down in the corn;
  900 m away it goes (and comes back next time). Catching it takes about 90 km/h and following its turns.
  `src/droneview.ts`: a stand-in (white pod, 9.6 m solar wing, twin booms, pusher prop, nav lights) until the Weave model.
- Measured 2026-12-03 (headless, 3840×2160, Medium): the corn costs 1.5 ms of GPU parked in it looking down the rows,
  0.5 ms of that its shadows, now off. Two-minute drives through the field with PAFE on, with the corn and with it
  hidden: GPU median 8.7 / 8.8 ms, 99.8% of frames on time, and PAFE shed to scale 0.9 in both (Brave was at 83% CPU),
  so the corn is not what moved it.
- Poles: city lamps, power poles, cable and bunting posts and solar canopy posts had no colliders (only road signs
  did); `posts()` in `blocks.ts` gives them cylinders. Tested at 230 km/h (`physics.test.ts`); no CCD needed: even a
  road sign's 12 cm post stops the car.
- Left: the drone's model through Weave (concepts, the user picks, image-to-3D), its sound, the corn's look judged by
  the user.

### Phase 3: cities (all seven in the world, first pass, 2026-11-10: the user judges each; Prakashi's first pass landed 2026-10-31)
Cities after India's, each with its own twist, under fictional names so nothing clashes later (the GTA way: Los Santos
is clearly LA but free to be its own thing). Stylised, not photoreal; each with a distinct mood, not just a skyline,
and a reason to visit. The first is the user's own seed, a dystopian Kashi.
- Candidates (Sanskrit or old-name roots; check each against existing games and brands before it is final):
  1. **Prakashi** (Kashi): a dystopian river city of light. Ghats step into a black river of floating lamps; temple
     spires in scaffolding and cable; the sky holds abstract light-forms (turning mandalas, glowing yantras), never
     deities, which keeps the eerie mood without depicting anyone's gods. A state broadcast that a pirate voice keeps
     hijacking. Lanes down to the ghats; a riverside expressway on stilts; night first.
  2. **Indrapuri** (Delhi): a hopeful green capital. Vertical-forest apartment towers, ring roads and big roundabouts,
     old domes under green, solar canopies over the highways; golden mornings.
  3. **Saptadweep** (Mumbai, "seven islands"): a monsoon city half under water. Canals between towers, a sea link
     and train viaducts on stilts, almost always rain, neon on wet roads; the city of raised highways.
  4. **Gulabgarh** (Jaipur): a pink sandstone solar desert city. Mirror fields round a solar tower, wind towers,
     stepwells as reservoirs, fort walls on the ridges, long straight desert roads.
  5. **Sutanuti** (Kolkata): foggy retro-futurism. Trams on overhead wires, colonial fronts with neon Bangla signs, a
     giant cantilever bridge in fog; dusk all day.
  6. **Udyanapuri** (Bengaluru, "garden city"): the traffic jam has moved into the sky (drone lanes overhead), which is
     why the roads below are empty; glass campuses under rain trees, lakes, flyovers.
  7. **Himmarg** (Ladakh, "snow road"): passes strung with prayer flags, monasteries on crags, frozen lakes; the engine
     loses power with altitude (thin air you feel).
- A city kit: modular building pieces plus a theme per city (palette, fog, sky, landmark set) placed procedurally, so a
  new city is mostly art and config, not engine code. Holograms are cheap here: additive blending and the bloom we have.
- Each city's story plays in the background, and the player can stop listening. It is part of the world, not a
  narrator: a city radio, a broadcast tower, the sky projections speaking (in Prakashi a state broadcast with someone
  hijacking it to tell the real version). Fragments are tied to places, not time ({city, region, fragment,
  prerequisites}, triggered by geofences on the client), kept as heard in localStorage, replayable from a journal, so
  muting loses nothing. Audio streams per fragment, preloading those nearby; full, ducked under music, or off; captions
  and transcripts (most people play muted; deaf players too). Voices: TTS to prototype, actors for the final story.
  With good spatial audio this goes some way to a game blind players can enjoy.
- Agreed with the user, 2026-10-31: Prakashi first, the names as they are, free roam (no missions).

Steps:
- [x] 3.1 Art direction: six Prakashi concepts in the Figma file "puzzlecafe — Prakashi"
      (https://www.figma.com/design/K7wJnoaMB7TDkdZmNNYPY3, nodes 1:2, 1:3, 1:4, 3:2, 4:2, 4:3; masters
      `art-src/concepts/prakashi-c1..c6.jpg`): C1 night on the riverside expressway on stilts, the ghats and spires on the
      left, a turning yantra over the river; C2 blue hour from the river; C3 a lane down to the ghats; C4 monsoon night;
      C5 smoggy dawn; C6 the C1 view faceted, low-poly. For the user to pick, as with the coast's six.
- [x] 3.2 The city in the world (`world/cities.ts`, `world/blocks.ts`; pure, tested; its size, placement and edge changed in
      3.8). One Prakashi per seed: the first
      spot ringing out from the origin, 5 to 30 km out, where it fits on land clear of the coast road, not in the
      mountains or desert, within ±60 m of level. Seed 1: (-14093, -5136), 15 km from the spawn, level 102 m. A 1.3 km ring
      road closes it; inside, continentalness as roads see it (`fields.open`) is as if the sea, so inland roads end on the
      ring in T-junctions as on the coast road, and grid nodes keep 300 m clear. The land levels to the city over 450 m
      beyond the ring, with no hills inside. The river is a crescent: an arc of 2.2 km radius about a point outside the
      city, 280 m wide, 1.85 km long between barrages 250 m inside the ring (no bridges needed), the water 11 m below the
      city and 4 m deep; on the city's bank, ghats in 14 broad steps over 36 m; on the far bank, sand rising over 90 m.
      Streets (in `roads.ts`, `city` roads): avenues in arcs along the river 150 m apart, the first 70 m behind the ghats;
      lanes out from the river every ~130 m; all split at every crossing so autodrive picks a way at each (it drives the
      city at 60 fps). Countryside cafés, stations and hoardings stay off them. Buildings: ~12,000 in rows out from the
      river, 13 × 15 m cells, clear of the streets by 2.5 m of pavement: palaces of five to nine floors along the ghats,
      two to six floors further out, now and then a tower of 10–17; six temple spires on the riverfront and broadcast
      towers. No plants or villages in or against the city. `?place=city` and the map's Prakashi button start on the
      riverfront avenue.
- [x] 3.3 The city drawn, first pass (`city.ts`): buildings instanced per tile at every detail (one box and one shader:
      sandstone, ochre, rose, white, concrete and soot walls; windows, ~60% lit at night, a few flickering or cold;
      shops; a neon strip under some roofs); solid near the car. Set pieces in the city's own frame: the black river (murky
      by day, ripples fading with distance); 3,200 floating lamps drifting on it, each with a reflection streak toward the
      eye; the ghats with oil lamps on the steps and a warm glow at night, a parapet along their top (solid), chhatris; the
      barrages, lit along the crest; spires in the Nagara style (fluted, tiered, an amalaka and finial, four spirelets)
      lit from below at night, in scaffolding with floodlights and cables; broadcast towers with loudspeakers, a red
      beacon and a screen showing the state broadcast that static breaks into; three light-forms in the sky (a yantra
      after the Sri Yantra over the river, a lotus and a wheel), turning slowly, their layers turning in their plane,
      unfogged so they show from kilometres off. Paved ground, sand toward the river. A violet smog in the haze and the
      night sky near the city. A car in the river is put back on the road. The map shows the city, its river and its
      name. 60 fps through the city at night at 1920×1080 @2x, no frame over 25 ms in 60 s of autodrive; ~0.8–1M
      triangles, ~200 draws.
- [x] 3.4 The riverside expressway on stilts (C1, C2, C4, C6). Done 2026-10-31, after the user: "it doesn't look like
      the images at all, but still work on it". A `deck` road (`roads.ts`; `RoadIndex` leaves decks out unless asked, so
      the land is not carved to it) 3 m above the city, 30 m out over the water from the ghats' foot, from near one
      barrage to the other; at each end a ramp swings inland over the ghats and comes down onto the riverfront avenue
      between two lanes (the avenue is split there, so autodrive takes it). Its asphalt comes with the tiles, and so do
      guardrails both sides (the ground falls away under it). `city.ts`: the surface as a Rapier trimesh, a concrete slab,
      piers down to the riverbed or the ground every ~32 m, sodium lamps with maroon banners (a gold ring and bar) on the
      river side every ~36 m. `?place=city` and the map's button now start on it, a quarter of the way along, with the
      river on the right and the ghats on the left as in C1 (`cityStart` gives the deck's height to set the car down on).
      With it: the whole riverfront along the river is the palace model (~140, in runs of twelve so each run culls and
      casts shadows on its own; the palace simplified to 12%); the first rows of the old city keep to sandstone, ochre,
      rose and cream with no neon; spires 60–100 m tall (the model's foot sized to the spire, its height stretched); the
      yantra hangs over the river ~900 m ahead of the start, 260 m up, always facing the camera, in thinner, bluer lines.
      60 fps at 1920×1080 @2x on the expressway at night (~3.5M triangles, ~260 draws, ~3 ms of JavaScript).
      Done since: reflections in the river (3.6), street lamps (3.12). Still to do: the buildings behind the riverfront
      are boxes.
- [x] 3.5 Generated 3D for the city kit, first two. Studio shots made 2026-10-31 in the Prakashi file (nodes 5:2–5:4;
      masters in `art-src/prakashi/`): the shikhara (stone only: the scaffolding stays procedural), a ghat palace, a lamp
      boat. The shikhara and the palace went through Tripo H3.1 (detailed, 68 credits each) in Figma Weave on the user's
      workspace for yt.hridyesh23@gmail.com (14 credits left), then `python3 art-src/cars/process.py prakashi` (now takes
      folders; simplified to 60% and 22%: 1.6 and 1.7 MB in `public/prakashi/`). `loadCityModels` (`city.ts`) centres
      each, stands it on the ground at 1 unit tall, and gives it a node material that glows warm at night, more toward
      its foot. The six spires are the model scaled to their heights, with the scaffolding rebuilt round the model's own
      outline (its widest vertex in 50 bands); about a third of the riverfront row along the river (`blocks.ts` `palaces`,
      ~40) is the palace, 18–20 m tall, instanced, solid. If the models do not load, the procedural spires and boxes
      stand in. 60 fps on the far bank and in the streets at 1920×1080 @2x, ~2.4–2.5M triangles.
- [ ] 3.5b The lamp boat's model (its shot is ready; waits on the 3D quota) and more palace variants. Boats: done
      2026-11-10, procedural: ~70 moored along the ghats' foot, some with canopies, each with a lantern.
- [x] 3.6 Done 2026-11-10 (`city.ts`, `world/story.ts`, `story.ts`): the palaces' windows glow on the water along the
      ghats and the yantra's reflection is a blue streak toward the eye; chimneys with beacons, tanks and sheds on the far
      bank; the story as subtitles (below).
- [x] 3.10 The other six cities, first pass (2026-11-10). `world/cities.ts` `THEMES`: one entry per city (land, size,
      river, deck, towers, crowns, shrines, roofs, weather, green); `placeCities` puts one of each per seed, on its kind
      of land, kilometres apart (seed 1: Prakashi 21 km, Indrapuri 33, Saptadweep 36, Gulabgarh 13, Sutanuti 14,
      Udyanapuri 36, Himmarg 7 from the spawn). `fields.cities` and `cityAt` replace `fields.city`; streets work with
      no river too (avenues in arcs, lanes ring to ring). `city.ts` `LOOKS`: walls, neon, glass, paving, water and haze
      per city, set as uniforms for the nearest (`setCityLook`); set pieces are built when a city comes within 6.5 km
      and let go far behind (`lookAround` in `main.ts`). New props (`blocks.ts`): domes, roof gardens, drone pads, wind
      towers, prayer flags, chortens, tombs, masts, billboard screens, washing lines. Landmarks, each in an open square:
      Indrapuri's old domed tomb, Gulabgarh's solar tower in its mirror field and a pink dome, Udyanapuri's glasshouse
      and its lanes of drones overhead, Himmarg's monastery under prayer flags; Saptadweep's sea link with pylons and
      cables; Sutanuti's cantilever bridge. Saptadweep keeps to rain, Sutanuti to fog, Himmarg to snow; the garden
      cities have lawns and street trees; above ~250 m the engine loses up to a third of its power (thin air).
      `?place=<city>`, the map's panel and the landing page go to each. 60 fps in every one (1280×720, WebGPU and
      WebGL2). Still to do: concept art and the user's picks per city.
- [x] 3.11 The cities' stories, as subtitles (the user, 2026-11-10: "no need of audio story, a subtitle kind of story is
      better"). `world/story.ts`: four or five fragments a city, each tied to a place (arriving, the middle, the water, a
      landmark, the outskirts); `story.ts` shows them a line at a time (K off/on), keeps what was read in localStorage,
      and J opens a journal to read them again. No voice.
- [x] 3.12 The cities polished (the user, 2026-11-11: "polish the cities which is left"): what each city's line above
      still promised, and Prakashi's leftovers.
      - Every city: a street lamp every 44 m along its streets, by turns on either side, each with a pool of light on
        the road at night in the city's own lamp colour (`LAMP`, `POOL` props; near tiles only). The roads in, out to
        `APPROACH` (500 m) beyond the ring: power poles with wires, low houses beside the road (blocks marked `out`:
        they stand on the land's own ground), and on some roads a dhaba (solid, like the shrines: `FOOT`). Cafés,
        stations and hoardings keep off those stretches (`pois.ts`).
      - Waters off the river (`world/cities.ts` `waters`, decided from the street plan alone; the land makes their
        basins, buildings and landmarks keep clear, a car that sinks is put back on the road: `sunk`). Saptadweep:
        canals beside every other lane out from the riverfront avenue, each avenue crossing on its own causeway (city
        streets are now held at the city's level), guardrails along them, neon glinting on the ripples at night.
        Udyanapuri: three lakes in its outskirts, between two lanes each, ~420 m long. Himmarg: a frozen lake that
        holds the car. Gulabgarh: a stepwell, twelve steps down four sides to a square of water, a kiosk at each corner.
      - Prakashi, Sutanuti and a few in Saptadweep: utility poles and a tangle of wires across the narrow streets, with
        pennants and a lantern (`CABLE`); Himmarg: prayer flags across them (`BUNTING`).
      - Indrapuri: solar canopies over its wide streets (`CANOPY`) and planters along its balconies (the building
        shader's `greenAmount`, in Udyanapuri too). Gulabgarh: a city wall on a circle at 0.6 of the ring, pink, with
        merlons, open at every street between two round bastions (`blocks.ts` `wall()`); no neon. Saptadweep and
        Udyanapuri: a railway on frames astride a wide avenue with a five-car train running up and down it. Sutanuti: a
        tram line along the top of the ghats, poles and wire, three two-car trams shuttling together (never on a road:
        roads stay empty). Udyanapuri's drones are bigger and brighter; the garden cities' open land grows fewer trees
        (5.2M triangles by a lake came down).
      - Tested (`world.test.ts`): waters inside the ring, wet, clear of streets and buildings, `sunk` right for each
        (ice holds); every street level; lamps off the asphalt; spans where the theme has them; the wall clear of
        streets and buildings; approach houses outside the ring and off the roads; poles' wires 10–60 m; no POI among
        them. Looked at in Chrome (1280×720): every feature renders, 60 fps in each; a city's set pieces are let go
        after leaving it (checked from Saptadweep to the spawn).
      - Not done, of the lines above: Indrapuri's big roundabouts (autodrive would need to learn them); flyovers one
        can drive on (the railway viaducts stand in); Sutanuti's dusk all day; Himmarg's monastery on a crag (it
        stands on the level).
- [x] 3.7 The bridge (the user, 2026-10-31: "i am not able to drive at the bridge in prakashi"). Fixed 2026-10-31: the
      barrages' wall (crest 4 m over the city) stood across both of the expressway's ramps, which came down through it at
      ~2.2 m; autodrive hit it at 84 km/h. The ramps now keep the deck's height until they have passed over a barrage
      (`fall` in `roads.ts`), the crest is 1 m over the city (`DAM` in `cities.ts`: too high to drive onto), and no crest
      lamps stand under the ramps. Tested (the slab clears the crest) and driven end to end at 105 km/h.
- [x] 3.8 A bigger city that starts as other places do (the user, 2026-10-31: "prakashi feels so seperated out, it should
      start naturally how any other area or region is being started", then "make it a bigger city like bigger city"). It
      was a disc: a ring road, a crisp circle of paving and a wall of buildings right inside it. First pass 2026-10-31, for
      the user to judge:
      - Size: the biggest ring that fits within 40 km, of 1800, 1500 or 1300 m (spots about 2 km apart on circles 1 km
        apart). Seed 1: a 1800 m ring at (12309, 17014), 21 km from the spawn, level 83 m, the river 2.4 km long, the
        near bank a third of the ring from the middle. The land comes back over 900 m beyond the ring (was 450); a city
        must still fit, as land and level enough, out to 450 m beyond it.
      - `urban` (`cities.ts`, 0–1): full in the middle and along the ghats, thinning out over the outer 40% of the radius
        to open land before the ring, along an edge that wanders in and out (three harmonics); nothing across the river.
        Buildings keep to it, smaller and lower out there (3,000/km² in the middle, ~800 at 1.2–1.5 km, ~50 at the edge);
        the avenues give out in the open land and only the lanes run on to the ring; the ground is paved only where it is
        built up (a per-vertex `town` attribute, patched with noise), and the map likewise; trees and scrub grow in the
        outskirts (broadleaf round a city, not the upland pines) but not in its middle; inside the ring the far bank is an
        open floodplain of grass and scrub, so the skyline shows across the river.
- [x] 3.9 Buildings after Cowboy Bebop, in Kashi, with its mandirs (the user, 2026-10-31: "i wanna take inspiration from
      cowboy bebop anime ... i want those kind of buildings in kashi with the mandirs"). From the research: a neo-noir space
      western whose cities come from New York and Hong Kong (the film's Mars mixes Manhattan, Hong Kong, Tokyo, Cairo and
      Paris), worn retro technology, Art Deco, and the jazz written first. Six concepts in a new Figma draft, "puzzlecafe —
      Prakashi Bebop" (https://www.figma.com/design/EOuPwn0k4sIYg8EElTiv8O, nodes 1:2–1:7, left to right; masters
      `art-src/concepts/prakashi-bebop-c1..c6.jpg`; the first Prakashi file is not editable from the MCP's account): C1 dusk
      from the expressway, C2 a neon lane at night with a mandir, C3 rooftops at sunset (black tanks, water towers,
      scaffolded shikharas), C4 Deco towers crowned with shikharas at blue hour, C5 the city starting from the fields, C6
      flat and graphic. For the user to pick. First pass in the game 2026-10-31, from what the six share:
      - Downtown, a little inland of the middle: Art Deco towers in three setbacks, 14–43 floors, each crowned with a
        temple spire (61 on seed 1), some with a wooden water tower on the first setback.
      - Roofs: stair rooms, black water tanks on most, old wooden water towers on legs, aerials with a red light, dishes.
        Neon blade signs out over the streets, made-up letters under a headline as in Devanagari, amber, red, teal or pink,
        blazing at night. ~265 mandirs in the old city (plinth, porch, a spire with four spirelets, a saffron flag), lit
        from below at night and solid.
      - Walls: arched windows with sills, grime streaking down from the roofs; brick and an indigo wash in the palette.
      - Props are instanced per tile like the plants (`propMeshes` in `city.ts`): roof clutter and signs only within two
        chunks, crowns and mandirs at every distance. The 165 palaces (3.3M triangles) get a coarse copy beyond 450 m
        (meshoptimizer's sloppy simplifier, 8%).
      - Seed 1: 13.4k buildings, 61 towers, 17.8k tanks, 1.1k signs. Measured at 1920×1080 @2x while Brave used 120–190%
        CPU (the coast itself ran 50–55 fps then): the expressway at night 51–59 fps, downtown 60 once its tiles are in.
        Re-measure on a quiet machine.
      - Done since (3.10, 3.12): laundry, billboard screens, cables across the lanes, houses, dhabas and power lines
        along the roads in. Still to do: the user's pick of the six.

Exit: driving the first city holds 60 fps on Medium.

### Phase 4: quality tiers and mobile (first pass 2026-11-10; TAA and vegetation impostors not done; no real phone tried)
A first-run benchmark picks the preset; dynamic resolution. High tier: ambient occlusion, TAA, clouds, vegetation
impostors. Mobile: touch pedals with tilt or drag steering, the cruise-first UI, a rotate-your-phone prompt, a PWA
install for fullscreen on iPhone, a memory budget for iOS Safari, an optional 30 fps cap.

Exit: High beats slowroads side by side; a mid-range phone holds 30 fps on Low.

Done 2026-11-10: Auto/Low/Medium/High on the landing page (kept); a first-drive benchmark that steps a tier down when
frames run slow at 70% resolution (and to 30 fps on a slow phone; `?fps=30`); High adds ambient occlusion (GTAO at half
resolution, with FXAA in place of MSAA, which it cannot read); `touch.ts`: a steering pad, brake, gas and nitro, and
arrows that pick autodrive's next turn (`[` and `]` on a keyboard); phones start in autodrive with endless fuel, keep
fewer tiles and map tiles, and get a turn-your-phone prompt; `manifest.webmanifest`, icons and the iOS meta for a
full-screen install. Checked in Chrome's phone emulation only (844×390). Left: TAA, vegetation impostors, a real phone.

Nitro, lag and heat (the user, 2026-11-11: "the game lags and my macbook gets warm when i use nitro"; looked at
2026-11-12 on the same fanless M4 Air):
- Cool, the laptop has about twice the GPU it needs at Medium (night in Prakashi on a 13 MP canvas, 2.8 times Medium's
  pixels on the 4K display: 19 ms a frame). Heat-soaked it collapses: the same view fell to 38 fps, and after minutes of
  flat-out 4K runs to 4.7. So the lag is the laptop throttling, and the cure is less sustained work.
- The first version of the first-drive benchmark (2026-11-10, a few hours) could save High on its own after 20 smooth
  seconds, and the user played on it. High on this laptop is 4K plus ambient occlusion: the dynamic resolution sinks to
  its 50% floor, so it draws fewer pixels than Medium and keeps the GPU flat out. Whether their browser held it is not
  known; now only `low` and `medium` are taken from `puzzlecafe.qauto`, so Auto can never be High.
- A bug: with Shift held and the tank empty, the boost fired every other frame (the tank refilled a hair, fired, and
  emptied), so the car kept half a boost for as long as Shift was down and the view's width twitched. Now a tank run
  dry gives nothing until Shift is let go (`spent` in `main.ts`). Checked: 4 s of boost, the view back at 60° and
  steady, the tank refilling while Shift is still held, a second boost after letting go.
- Bloom runs at a quarter of the screen's resolution (was half) and not at all from 09:00 to 15:30, when it has no
  strength: 2.1 ms a frame at half, 1.0 at a quarter, of 19.3 (that 13 MP canvas). About a tenth of the GPU's work.
- Dynamic resolution: a scale found too slow stays off limits for longer each time it happens again (a minute, then
  two, up to ten), so a hot laptop is not pushed back to full resolution every minute.
- Open country: no difference between cruise and nitro in frame rate or the browser's CPU (61 fps, ~50% of one core
  for the page and the GPU process together).
- Measuring on this laptop: page loads cannot be compared with each other, because its temperature moves the result
  more than any setting (one configuration gave 26.5 ms on a first run and under 16.7 on a fifth; an early figure of
  8 ms for bloom was the laptop cooling between runs). Compare inside one page, alternating the setting every few
  seconds with `?fixres` on a canvas big enough to be GPU-bound, and let it cool between pages. WebGPU timestamp
  queries are no use here: three sums each pass's span, and on Apple's GPU the spans overlap (120 "ms" a frame at
  60 fps). `?debug` shows this thread's ms a frame (`puzzlecafe.perf.js`); `?bloom=` and `?msaa=` set those two.
- Not done: MSAA's cost by that method (an early, heat-confounded figure said 6 ms of 24 at 4K in a city); a look in a
  real window on the 4K display at 120 Hz; a long soak to see when the laptop starts to throttle at Medium.

Smoothness pass, 2026-11-28 (the user: "do whatever you need to do to make it feel good graphics and smoothness ...
you can remove anything other than" paperboxd cafés, bookstores and petrol pumps). Measured in headless Chrome at
2880×1620 (Medium on the 4K display) on this M4 Air:
- What limits it is not the GPU's pixels but CPU work per object and per draw. Uncapped, Chrome's GPU process sat at
  101% of a core and the page at 73%, while drawing a third of the pixels (DPR 1 against 1.5) saved ~0.35 ms of 11, and
  shadows, plants, the ground shader and bloom ~0 each. three.js recomposed ~1,000 objects' matrices every frame and
  culled, sorted and bound each draw; the GPU process translates every draw. So the cure is fewer objects and draws.
  Useless as gauges here: `onSubmittedWorkDone` (~10 ms whatever was drawn) and ioreg's GPU utilisation (the GPU
  clocks down with less work, so the % stays ~70).
- Done: tiles never recompose matrices (`matrixAutoUpdate` off after placing, refreshed on a rebase); Medium reaches
  7 chunks, not 9 (225 tiles, not 361; the fog comes in with it, ~1.9 km); village houses and city rooftop props only
  out to the middle detail and the nearest tiles respectively, the farthest tiles keep only towers of 30 m and up;
  only the tiles under and around the car cast shadows (the shadow camera reaches 200 m toward the sun, and a tile's
  merged meshes are tile sized, so farther ones were drawn into the shadow map whole); streaming no longer splits every
  tile's key each frame; the loop times motion by the frame's vsync timestamp.
- Result, old against new: draws at C1 255 → 217, in the city 425 → 291 (3.05M → 2.74M triangles). Autodrive at
  108 km/h for 30 s, frames over 25 ms: coast 14 → 1, city 68 → 1 (the old city run held 57 fps, 5 frames over 50 ms,
  worst 77, its resolution sinking to 58%; the new 60 fps at 100%). The look is unchanged in the comparison frames bar
  a few spires on far towers.
- Measuring: `?fps=max` in a Chrome started with `--disable-frame-rate-limit --disable-gpu-vsync` (and `--mute-audio`);
  compare old and new back to back from a git worktree on a second port, alternating the order, since heat moves every
  figure. Draw and triangle counts are exact; autodrive soaks (`?auto&cruise=30`, then `puzzlecafe.totals` and `slow`)
  say what is felt.
- Next, if still felt on the real display: terrain is the largest group of draws (~70 visible, a tile each, the far ones
  512 triangles a draw), then plants (~50, a kind per tile) and the city's buildings; merging far tiles or plants
  across tiles would cut those.

### PAFE: the adaptive fidelity engine (built 2026-11-29; proven the same day; the whole-chain scale and a second proof the same day: PAFE leads the old governor)
The user, 2026-11-29: an engine that keeps the game smooth and cool on any device at high graphics, to become its own
repo with documentation once it has proven itself. The headroom trade is approved: the GPU's 95th-percentile work aims
at 70% of the frame budget (a slightly softer picture for a cooler laptop). Stage 1 (instrumenting) is done; the engine
is built, wired in and measured (the proof below):
- `pafe/core.ts`, pure (node --test). Once a second it sheds on the overloaded resource only, least quality lost
  per ms first, until the predicted work lands under the target. It holds in a deadband, adds back the best
  quality-per-ms step after 20 s of room, and undoes and bans a step that overloads. It learns each knob's real cost on
  this device. The frame rate halves only when frames are actually missed with every knob at its floor. Each device's
  settled levels carry over to its next visit. It does not judge the second right after a change, which pays for the
  new render targets (without that, the first soak shed five more scale steps, 0.95→0.7, in the second after its first
  shed).
- `pafe/three.ts`: the GPU timer and RCAS. three adds up its passes' timestamps, but they overlap on Apple GPUs (a
  night frame's 15 passes summed to 101 ms with the GPU busy for 9.4), so the timer takes their union. RCAS sharpened the
  upscale inside the output pass, at strength 0.5 at most; it is unwired since the render scale became the whole
  chain's (nothing inside the chain is upscaled), and kept for an upscale that is (stage 6).
- `pafe/fidelity.ts`: the knobs (render scale 0.5–1 over the whole chain, i.e. the renderer's pixel ratio; shadow map
  1024–4096; bloom at an eighth or a quarter) with the profile's measured costs and qualities, frame pacing from the
  measured refresh, half rate while parked, `?pafe=off` (the old governor, for side-by-side soaks; see the second
  proof), `?pafe=fixed`, `?headroom=`, and `?debug` telemetry. `adapt()`, `FRAME_GAP`, `?bloom=` and `?fixres` are gone.
- Profile (`pafe/scripts/profile.mjs`; the first in `pafe/bench/profile-scene-pass.json`; Medium at 2880×1620). Native GPU ms: 9.3 on the coast
  at midday, 13.6 in the country at golden hour, 9.2 in a city at night. Half resolution saves ~5 ms at SSIM 0.95, and
  the first step to 0.95 alone costs 0.018. Shadows 4096→1024 save ≤0.6 ms at SSIM 0.999. Bloom ¼→⅛ saves ~1.5 ms at
  SSIM 1 by day, 0.984 at night. Timings swing ±2 ms with the GPU's clocks. RCAS at strength 0.5 beats none and 0.87 at
  mid scales. Qualities are kept to 4 places: at 3, scale 0.9 and 0.95 tied (0.982), and the engine never climbs a step
  that gains nothing, so it could not get back above 0.9.
- The proof, 2026-11-29 (`pafe/scripts/soak.mjs`, `pafe/scripts/score.mjs`): BD-GPU, the GPU work (busy share) saved at
  equal SSIM against fixed render scales, the way codecs are compared, with frames on time as the gate. Medium at
  2880×1620, a seeded autodrive in the country from golden hour (17:30 to 20:00 of game time), 300 s per policy, 240 s
  of cooling before each. The clean pass, all seven in one quiet run (`node pafe/scripts/score.mjs pafe/bench/rep2/soak-*.json`):

  | policy | SSIM | GPU busy | GPU ms | frames on time | seconds with a hitch | mean scale |
  |---|---|---|---|---|---|---|
  | native | 1.0000 | 62.7% | 10.50 | 99.7% | 4.9% | 1.00 |
  | scale 0.85 | 0.9816 | 61.8% | 10.32 | 99.9% | 3.1% | 0.85 |
  | scale 0.7 | 0.9746 | 54.5% | 9.11 | 99.8% | 3.1% | 0.70 |
  | old governor | 0.9937 | 65.1% | 10.88 | 99.8% | 1.9% | 0.96 |
  | PAFE, headroom 0.85 | 0.9928 | 62.0% | 10.34 | 100.0% | 1.1% | 0.90 |
  | PAFE, headroom 0.7 | 0.9832 | 54.0% | 9.00 | 100.0% | 0.4% | 0.79 |
  | PAFE, headroom 0.55 | 0.9666 | 44.5% | 7.42 | 100.0% | 0.0% | 0.58 |

  - BD-GPU: −9.6% (SSIM 0.9746–0.9928). The other two scorings agree: −10.9% for the first pass (the engine before
    the hold above), −9.2% for the first pass's fixed runs against the engine after it (`pafe/bench/rep1/`; the engine before
    it in `pafe/bench/rep1/before-hold/`). Single points swing more (headroom 0.7: −1.7% to −12.8%), because one run per
    policy is good to about ±5% in GPU busy: native read 67.8% and 62.7% in two passes, scale 0.85 read 60.6, 61.4 and
    61.8% in three.
  - The gate: PAFE had 99.9–100.0% of frames on time in all six of its runs, never behind anything. On a quiet machine
    everything managed 99.7% or more. In the first pass, run while the machine was busier (CPU ms ~1.5 higher across
    the board), native and scale 0.85 fell to 98.0–98.4% with a hitch in 26–29% of seconds, and PAFE stayed at 99.9%
    (2–4%): the headroom pays when something else wants the machine.
  - The old governor only sheds when frames come late. On a quiet machine it barely moved (scale 0.96), no better than
    native. In the busy pass it shed to 0.68 and reached SSIM 0.9885 at 50.8% busy, about 10% less GPU than PAFE's curve
    at that quality. That is because it scales the whole canvas (`setPixelRatio`), so bloom and the output pass shrink
    too; PAFE's scale knob shrinks the scene pass only. At the same instants the canvas at 0.68 and the scene pass at
    0.7 scored the same SSIM (0.975–0.982), at 44–52% busy against 54–67%. The post chain at full output resolution is
    the biggest cost PAFE cannot reach.
  - Verdict: PAFE beats fixed settings by about 10% GPU at equal quality, and is the smoothest policy in every run. It
    does not yet beat the old governor's whole-canvas scaling when that one sheds, so `?pafe=off` stays.
- The whole-chain scale knob, 2026-11-29 (second profile, `pafe/bench/profile.json`): the render scale now sets the
  renderer's pixel ratio, so bloom and the output pass shrink with the scene and the browser upscales the canvas; RCAS
  has nothing left to sharpen. Profiled beside the scene-pass scale it saved more at every level, and RCAS was why:
  switched on in the output pass, it cost what the smaller scene pass saved (at 0.9 the scene pass saved nothing).

  | render scale | scene pass: ms saved | SSIM lost | whole chain: ms saved | SSIM lost |
  |---|---|---|---|---|
  | 0.9 | −1.36 | 0.0188 | 1.98 | 0.0222 |
  | 0.8 | 0.59 | 0.0225 | 3.45 | 0.0255 |
  | 0.7 | 1.56 | 0.0272 | 4.38 | 0.0300 |
  | 0.6 | 3.24 | 0.0352 | 4.54 | 0.0379 |
  | 0.5 | 4.32 | 0.0513 | 4.48 | 0.0559 |

  At ~4.4 ms saved the whole chain loses 0.030 SSIM and the scene pass 0.051, so the whole chain replaced it (keeping
  the id `scale`). Its costs and every quality are this profile's; the shadow and bloom costs stay the first profile's,
  because in this one they fell under the GPU clock's noise and put 4096 below 2048 (the first had the steps at ~1:4,
  like their texel counts; a cost that falls as quality rises would make High promote 4096 for free and never shed it).
- The second proof, 2026-11-29: two passes in alternating order on a quiet Mac, each scored by itself (`pafe/bench/rep3/`,
  `pafe/bench/rep4/`); the fixed curve now scales the whole chain too. A first try was dropped: the iOS Simulator had been
  running PaperBoxd for four days at ~60% CPU (CPU ms 7–15 against 3.5, native 90% on time); its two runs are in
  `pafe/bench/rep3-busy/`. Check `ps -Ao pcpu,comm -r | head` before a pass.

  | policy | rep3 SSIM | GPU busy | on time | hitch s | rep4 SSIM | GPU busy | on time | hitch s |
  |---|---|---|---|---|---|---|---|---|
  | native | 1.0000 | 67.6% | 97.3% | 19.1% | 1.0000 | 64.0% | 99.7% | 3.5% |
  | scale 0.85 | 0.9793 | 50.0% | 100.0% | 0.0% | 0.9790 | 52.3% | 100.0% | 0.0% |
  | scale 0.7 | 0.9736 | 49.9% | 100.0% | 0.0% | 0.9737 | 50.2% | 100.0% | 0.0% |
  | old governor | 0.9979 | 62.0% | 99.7% | 3.1% | 0.9921 | 57.5% | 99.0% | 10.7% |
  | PAFE, headroom 0.85 | 0.9964 | 57.1% | 100.0% | 1.1% | 0.9928 | 58.1% | 99.9% | 1.9% |
  | PAFE, headroom 0.7 | 0.9967 | 54.8% | 100.0% | 0.0% | 0.9893 | 51.8% | 100.0% | 0.8% |
  | PAFE, headroom 0.55 | 0.9644 | 47.0% | 100.0% | 0.0% | 0.9416 | 45.7% | 100.0% | 0.0% |

  - BD-GPU against fixed settings: −3.0% (rep3) and −5.7% (rep4), down from −9.6% because the fixed curve got the
    whole-chain scale too. At the default headroom (0.7) PAFE needs 14.9% and 10.4% less GPU than fixed settings of
    its quality.
  - Against the old governor. rep3: it barely shed (mean scale 0.98, SSIM 0.9979, above the engine's curve, so no
    direct reading); PAFE at the default headroom gave 0.0012 less SSIM for 7.2 points less GPU busy (−14.9% against
    fixed settings of its quality, the governor −5.4%). rep4: it shed to 0.92 (17 changes) and the engine at its
    quality needs 1.0% less GPU, inside one run's noise. PAFE was smoother in both: 99.9–100% of frames on time
    against 99.7% and 99.0%, seconds with a hitch 0–1.9% against 3.1% and 10.7%.
  - Verdict: PAFE now leads the old governor, clearly on smoothness in both passes, on GPU clearly in rep3 and
    narrowly in rep4. Deleting `?pafe=off` waits on the user (the auto-mode classifier stopped it, and rep4's GPU
    margin is within noise); the original governor is `adapt()` in the committed `main.ts`.
  - Caveat: GPU busy is not watts. Lighter settings clock the GPU down, so they read about the same (scale 0.85 and
    0.7 both ~50% busy) and busy share understates every saving there. Watts need `sudo powermetrics --samplers
    gpu_power` (the user's sudo).
- The echo, 2026-12-29 (`pafe/echo.ts`; the user: "can we enhance pafe to handle these graphics even better, something
  that is out of the box thing that makes our laptops and machines cooler even with the better graphics"): every other
  frame is not drawn but made from the last one, moved to where the camera and the car are now by its own depth: one
  full-screen pass (1.0–1.2 ms) in place of the shadow map, mirror, scene and bloom (10.9–12.5 ms). Nothing waits for a
  later frame, so it adds no delay. Measured driving (`pafe/scripts/echo.mjs`, `pafe/bench/echo.json`; table in
  `pafe/README.md`): GPU busy 69% → 39% on the coast, 65% → 37% in the rainforest, 83% → 41% in Prakashi at night, frames
  on time as good or better; SSIM of an echoed frame against the same one drawn 0.84–0.97, of just repeating the last one
  0.40–0.91. Drawn in full: police or a drone close by, cuts, fast spins, WebGL 2. `?echo=off` draws them all. The
  engine counts the rest it gives (`rested`, `core.ts`): a drawn frame may take 85% of its time instead of 70%, else it shed
  to 0.7 resolution with the GPU a third busy. The proofs above predate it. Not measured: watts, and frames as a real
  screen shows them (all of this is headless Chrome).
- Next: `?pafe=off` (the user's call), watts for the proof, then PAFE as its own repo with documentation. Deferred:
  temporal upscaling (stage 6, where RCAS comes back), the fleet prior (needs the backend and players), draw distance
  as a CPU knob.

### Phase 5: ship (first pass 2026-11-10; KTX2, the deploy and other browsers are left)
Waypoint GPS (A* on the road graph), continue-your-drive saves, share links, radio and ambience, a KTX2 and Meshopt
asset pipeline, landing page polish with a trailer, deploy, testing across browsers and GPUs.

Done 2026-11-10: the GPS (`world/route.ts`: A* over the road grid; an arrow and the distance by the clock; autodrive
follows it; kept across visits); the drive is saved every 5 s and the landing page offers Continue (`?continue`); L
copies a link to here; the radio (E: three synthesised stations) and ambience (crickets at night, a city's hum); the
landing page plays five short clips recorded from the game (`public/trailer/`) and links to every city. The map screen
was redone the same day (the user: "improve the design and the interface of the map screen"): a panel of cities, the
nearest of each kind of country and your pins with distances; click the map for a card (Route here, Jump here, Pin it);
zoom and back-to-the-car buttons, pinch, keys, a scale; the route drawn along the roads; the drive waits while the map
is up unless autodrive is on. Left: KTX2 textures (no encoder on this machine), the deploy (the user's), Firefox and
Safari, and a look at the map's drawer on a real phone.

### Phase 6: the game parlour and calm games (started 2026-11-17; the bike game removed 2026-11-28)
The user, 2026-11-17: "let's finish it off with the last set of games that i want in it. 1. A bike game like road
rash, but better graphics and nitro and a better road rash 2. sudoku", and the front page "should not be about the car
driving only": a vintage 3D arcade machine in a game parlour, game floppy disks below to pick from; the disk flies into
the machine, the game loads in it, the camera zooms in, and the options that game needs are asked after picking a disk.
- [ ] 6.1 The parlour, prototype for the user to judge: https://claude.ai/artifact/295sU51KNBPWCgi3oCW6qR (three.js
      0.147 from a CDN, one HTML page; source in the session scratchpad, to be rebuilt in `src/` once approved). Art in the
      Figma file "puzzlecafe — arcade parlour" (https://www.figma.com/design/yIzqK8hMuzUP95f0nU1uxz, nodes 1:2–1:6, left
      to right): cabinets walnut, neon black and beige computer; rooms neon arcade and an Indian neighbourhood parlour;
      masters in `art-src/arcade/`. The user picked the walnut cabinet. A first model through TRELLIS.2 on Hugging Face
      (`cabinet-walnut.glb`) was too soft ("the main machine is poor, i need it to be real like how the macintosh is real
      in the localcode website"; that Mac is a photo, not 3D), so it was redone with Tripo H3.1 (detailed, PBR, 68 credits)
      in Weave on the user's second Figma account (82 credits left there): `art-src/arcade/cabinet-walnut-tripo.glb`, 1.9M
      triangles, 4096 px colour, metal/roughness and normal maps, front +x. For the page: gltfpack 1.3.0 to 10% (193k
      triangles, quantized), textures 2048/1024 px JPEG. The screen and the marquee (Tripo lettered it "pozzlecafe") are
      canvas panels laid over the model, placed by casting rays at its front (fractions of its width and height, lifted
      clear of the CRT's bulge). Disks: Open Road (the drive), Knuckle Run (the bike game, a working title),
      Sudoku; each asks its own options on the CRT (the drive: start place, chase mode, graphics).
      Approved by the user 2026-11-17 ("this works. build it").
- [x] 6.4 The parlour is the front page. Done 2026-11-17: `index.html` (`#parlour`, styles scoped to it) and
      `src/landing.ts` (three/webgpu, the same build as the game, so one copy of three.js; the cabinet from
      `public/arcade/cabinet.glb`: `python3 art-src/cars/process.py arcade`, 64.5 → 1.7 MB, `SIMPLIFY` 10%; rooms in
      `public/arcade/`). A disk's Start writes its options to the URL (`?play&place=…&chase=…`, kept choices in
      localStorage as before) and imports the game without a reload; the CRT shows it loading and the parlour goes when
      it is up. `?play` (the map's travel links) and `?sudoku` skip the parlour (`?race` went with the bike game). The trailer clips and
      `public/art/coast.jpg` are no longer used. Superseded 2026-11-28 by the front page of 6.5: the parlour's markup,
      its 3D code and `public/arcade/` are gone (the masters stay in `art-src/arcade/`).
      The user, 2026-11-17: "keep parlour room": the neon room and the Room switch are gone (its master stays in
      `art-src/arcade/room-neon.jpg`).
- [x] 6.2 Sudoku. Done 2026-11-17: `src/sudokugrid.ts` (pure: a bitmask solver that picks the most constrained cell, a
      seeded generator that takes cells away in symmetric pairs while the solution stays unique; clues left easy 40,
      medium 32, hard 27, expert 23; today's puzzle from the local date and level) with `sudokugrid.test.ts`;
      `src/sudoku.ts` (the board on the CRT: notes, mistakes shown or not, undo, the nine-placed numbers greyed, a clock,
      progress kept per puzzle; keys 1–9, arrows, N, Z, Backspace, Esc back to the parlour).
- [x] 6.3 The bike game, Knuckle Run: first pass 2026-11-17 (described in commit `8e20f4d`'s PLAN.md), removed
      2026-11-28 (the user: "remove the bike game and the code of it, i don't want it"): `bike.ts`, `race.ts` and its
      test, the sport bike (`public/bikes/`, the shots in `art-src/bikes/`), its disk, `?race`, paperboxd places in its
      look (`raceLook`, `STYLES.race`) and `createCar`'s `half`.
- [x] 6.5 Race tracks, designed and planned 2026-11-17, built since (`world/tracks.ts`, `track.ts`, the lap timer in
      `main.ts`, the map's Tracks). Since 2026-11-28 they are for the drive alone: Knuckle Run's race on them is gone,
      and their paddock café and bookstore take their country's style. The user, 2026-11-17: "the graphics to be better
      and also the bikes should feel a lil bit real and also it should have a race track properly ... add a whole new
      racing track to the open world and anybody can drive even in the car driving game but when it comes to bike one,
      it will choose a random track". Three projects, in this order: tracks, then bike feel, then graphics. Tracks:
      design `docs/superpowers/specs/2026-11-17-race-tracks-design.md` (approved: three hand-designed circuits a world,
      coast, desert, mountains, placed and levelled like cities, 3 laps, lap timer in the car game, a random track for
      Knuckle Run; the road races and their roadside cafés are removed, paperboxd moves to the paddocks); plan
      `docs/superpowers/plans/2026-11-17-race-tracks.md` (8 tasks). Next: build it, then design the bike feel, then
      the graphics.
      Other game ideas the user asked for (none chosen): a paperboxd book run (deliveries against the clock), a ghost
      time trial on the tracks, a getaway from the police, find-the-spot from a picture; on the CRT: daily picture
      puzzles (nonograms), stickynotes pairs, thelocalcode logic-gate puzzles, a poster slide puzzle; a crossword (the
      user, 2026-11-28, naming the calm games the site is for).
      Your own music while driving (the user, 2026-11-28: "can we give an option to connect their spotify or apple
      music while driving?"), not started, the user's call. Spotify is closed to a site like this: since 2025-05-15
      extended quota goes only to registered businesses with 250k monthly users, and development mode (since
      2026-02) is for personal projects: five allowlisted users, the owner on Premium. Apple Music can work: MusicKit
      JS in the page, a developer token signed with a key from the Apple Developer Program ($99 a year), listeners
      with an Apple Music subscription. Today the radio starts off, so music playing in another tab or app plays
      under the drive.
- [x] 6.5 All the calm games, before any backend (the user, 2026-11-28: "build all the games first, we will build
      backend after all the games"). Every game on the chosen list built by 2026-12-02 (the last three below). Next session. The list is not fixed yet; candidates raised 2026-11-28: killer
      sudoku (reuses `sudokugrid.ts`), kakuro, nonogram, bridges, a loop puzzle, the crossword (a 5×5 mini daily), word
      ladder, letter wheel, word search, solitaire, mahjong solitaire, memory pairs. Each is a daily puzzle from the
      date, pure and tested like `sudokugrid.ts`, on web and phones. The front page is chosen from the four directions
      on https://claude.ai/artifact/PPtHncogGpqPnrgrwS6wEY (not chosen yet). The user, 2026-11-28: the landing page
      like Cofounder's site on Mobbin (pixel-art scene, glass nav, off-white two-tone sections), and after sign-in
      B's layout without its brutalist look, calmed with A. Drafted (landing and signed-in home, desktop and phone) on
      https://claude.ai/artifact/BSrKd1hVPj1k6eWQpo7bSx, the user's second account; the hero is an SVG stand-in until
      Figma art. Sign-in itself is Phase 7; until then "signed in" is progress kept in the browser. Waiting on the
      user's verdict; the user asked for five better directions from Mobbin, landing and signed-in home; three were
      built on the canvas's "Options 1 · 2 · 4" page (today band, illustrated cards, scene with floating cards).
      Chosen 2026-11-28: option 4, scene with floating cards (`O4Landing`, `O4Home` on the canvas): the pixel scene
      full-bleed, a white pill nav with coloured dots, a big centred serif line (Instrument Serif), today's three
      big cards rising out of the scene, the other games as small cards, an Open Road banner, pixel grass at the
      foot; signed in, the greeting over the scene, solved cards fade back, the next one rises.
      [x] Built 2026-11-28 in place of the parlour: design `docs/superpowers/specs/2026-11-28-front-page-design.md`,
      plan `docs/superpowers/plans/2026-11-28-front-page.md`. `index.html` (`#home`, the drive's `<dialog id="drive">`,
      a loading veil, `.puzzle` for every game's page) and `src/landing.ts` (one `GAMES` list; `LOAD` maps a game to
      its module, and a game without one shows "Soon"); no three.js on the front page (~5 KB of script gzipped plus
      the 9 KB scene). "Signed in" is `src/progress.ts`: one log in localStorage, `puzzlecafe.days`
      (`{ 'YYYY-MM-DD': { game: { s, done?, level? } } }`), written by each daily game and read for the greeting, the
      card states (new, started, solved, soon; the next one lifted), the streak and Your week (last seven days, each
      linking to that day's sudoku); tested in `progress.test.ts`. Sign in, its section and the account button wait
      for Phase 7. Open Road is a banner that opens the dialog (start place, chase, graphics, kept as before) on a
      computer, and a note on phones. Sudoku is reskinned to the page (`start(params)`; `?sudoku&level=…`,
      `&date=YYYY-MM-DD` for a past day, `=random`). The scene is still the canvas's SVG stand-in
      (`public/art/scene.svg`): the final pixel art goes through Figma, candidates for the user to pick. Checked in
      headless Chrome at 1440×900 and 390×844, first visit and returning; the dialog reaches the drive and `?play`
      goes straight in with no flash of the page. The user judges it.
      Games chosen 2026-11-28 ("go with your proposed set, add solitaire"): Killer Sudoku, Nonogram, Bridges, Word
      Ladder, Loop, Kakuro, Solitaire, then The Mini last (its clues are hand-written). Nonogram pictures come from a
      CC0 pixel-icon pack (Kenney 1-Bit Pack, licence to confirm) filtered by a solver for unique solutions, plus
      about twenty of our own (cup, coupe, paperboxd book, sticky note); 10×10 weekdays, 15×15 weekends; the date
      picks from the library, nothing is generated daily.
      [x] Killer Sudoku, Word Ladder, Nonogram and Bridges, built 2026-12-02 (the user: "start killer sudoku and
      finish 1. Word ladder 2. monogram 3. bridges"); each lights up its card through `LOAD` in `landing.ts`, takes
      `?date=` for a past day, and logs to `progress.ts`. Checked: `npm test` (73), tsc, oxlint, build, and in headless
      Chrome each game opened at 1440 and 390 px and solved through the page (no console errors), the front page then
      showing them solved. Loop, Kakuro, Solitaire and The Mini are next (The Mini became Crossword; Loop, Kakuro and Solitaire done 2026-12-02: every game on the list is built).
      - Crossword (was "The Mini", renamed: that is the New York Times' name) built 2026-12-02: `crossword.ts`, pure
        `crosswordgrid.ts` (numbering, the day's pick; tested), library `crosswords.ts` (19 grids, one a day in turn,
        about three weeks before a repeat). Grids filled offline from ENABLE words among the 10,000 commonest
        (google-10000-english), the clues hand-written. Phones type through a hidden input holding one space (so
        backspace fires); a second tap or Space turns direction; Check, Reveal square, Clear. Its card joins today's
        row (cards now `minmax(240px, 1fr)`: four across on a desktop). Checked in headless Chrome at 390 px: typed,
        solved, won, no console errors. More grids: rerun the filler (not kept in the repo) and write clues.
      - Loop (the puzzle usually called Slitherlink) built 2026-12-02: `loop.ts`, pure `loopgrid.ts` (tested). 7×7: a
        random region grown square by square (one piece, no holes, no squares meeting only at a corner) whose edge is
        the line; every square's count, then counts taken away in a random order while the solver (edges on, off or
        open; a dot takes 0 or 2; a closed line leaving any edge outside fails) finds exactly one answer, down to 25
        of 49 so it stays gentle. 30 days in 60 ms. Tap a side: line, cross, empty (each side's tap zone is the
        diamond to the two squares' middles, 45 px across at 390 px); numbers grey when met, red when over; Undo
        (a Clear comes back in one step), Clear. Checked in headless Chrome at 1280 and 390 px: cycled, undone,
        cleared, solved, logged, no console errors, no sideways scroll.
      - Kakuro built 2026-12-02: `kakuro.ts`, pure `kakurogrid.ts` (tested). 7×7 on weekdays, 8×8 at the weekend (the
        top row and left column black). A pattern mirrored through the centre (lone squares blacked out, runs of at
        most 5, all in one piece, 55% white or more), filled with random digits, none twice in a run; where the solver
        (each run's digits from the sets that make its sum, fewest candidates first) finds a second answer, one square
        where the two differ gets another digit and it looks again. 30 days in 0.3 s. Sums in the black squares
        (across above the diagonal, down below), the selected squares' sums lit and spelled out under the board; a
        sum goes grey when its run is full and adds up, red when it can't. Pad of 1–9 and erase (five across on a
        phone, 67×52 px keys), Notes, Undo, Check (marks wrong squares). Squares 50 px at 390 px (46 px for 8×8: the
        board takes 10 px of the page's margin each side). Checked in headless Chrome at 1280 and 390 px (and a
        Saturday at 390): a wrong digit checked and undone, notes, solved, no console errors, no sideways scroll.
      - Solitaire built 2026-12-02: `solitaire.ts`, pure `solitairegrid.ts` (tested). Klondike, draw one, endless
        passes through the stock. The day's deal is shuffled from the date and rerolled until the solver wins it (about
        70% do within its 5,000 positions; 30 days in 0.5 s). The solver treats every stock and waste card as open
        (with draw one and endless passes any of them can be drawn round to), plays safe cards home without branching,
        and tries home moves, runs that turn a card over, waste to piles, then emptying a pile for a waiting king; the
        test replays each answer through the real rules, draws included. Tap a card: home if it can go, else the next
        pile it fits (an empty one only for a king that leaves something behind), else it shakes; drag works with a
        mouse and a finger (`touch-action: none` on face-up cards only, so the page still scrolls). Undo; once every
        card is face up and the stock is spent, the rest go home by themselves. Our own card faces (rank and suit top
        left, a big suit bottom right, a green striped back). Face-up cards step 44 px down a pile, so each one's
        strip is a 44 px target; cards 46×65 px at 390 px. Checked in headless Chrome at 1280 and 390 px: drew and
        undid, a stuck card shook, then won through the page (43 taps, 22 drags, touch drags on the phone, 142 draws),
        no console errors, no sideways scroll; the front page shows Loop, Kakuro and Solitaire as new, not soon.
      - Archive, floats and late plays, 2026-12-03 (the user: a floating animation per game on the front-page cards;
        "you can play any game any day", past days only for those signed in; a calendar per game like the Wordle
        Archive; "late played won't affect the streak at all, it is just considered playing or if they finished then
        finished"). Each card has three things from its game bobbing round the icon (sudoku digits, killer cages,
        ladder and crossword letters, bridges islands, nonogram pixels popping, loop rings turning, kakuro clues,
        solitaire cards swaying; `FLOATS` in `landing.ts`, `.fl` in `index.html`, still under reduced motion). Every
        game's bar has a calendar button and a win shows "Play the archive": `?archive&game=<id>` (`showCalendar`), the
        month since `LAUNCH` (2026-12-01, `progress.ts`), each day solved (its tile colour and a star), started (half
        filled) or not played, today ringed, days to come as dots; signed out it asks to sign in. A past day
        (`?<game>&date=`) signed out opens the front page's sign-in, then the game. `record()` marks an entry first
        written after its day `late`; `streak()` counts only days solved on time (the calendars and "solved this month"
        count all). The backend keeps `late` (migration 000004, `late = results.late AND EXCLUDED.late`, tested on the
        local database; **not deployed**); until then `sync()` keeps the browser's `late` flags over an answer without
        them. Checked in headless Chrome at 390 and 1280 px: floats on all nine cards, a signed-out past day asks to sign
        in, a signed-in 1 December loop solved late shows in its calendar with no streak, no console errors of ours.
      - Killer: `killer()` and `killerSolve()` in `sudokugrid.ts` (tested there); `sudoku.ts` plays both (`?killer`):
        dashed cages, the sum in each cage's first cell, the selected cell's cage lit, its own level and saves. A full
        grid is cut into cages (easy 2–3 cells, medium 2–4, hard 2–5, expert 2–6; lone cells join a neighbour);
        where two answers still fit, a given goes where they differ (2–5 on average). The solver uses hidden singles,
        the digits every way of making a cage's sum needs, and the rule of 45 (a row, column or box's cells outside
        its whole cages are one more cage); a cut it can't settle in 4,000 steps is cut again. 100 days a level:
        easy max 15 ms, medium 43, hard 246, expert 569 (p50 61).
      - Word Ladder: `ladderwords.ts` + `words4.ts` (every four-letter word in ENABLE, public domain, for moves; our
        own 1,217 everyday words, all in ENABLE, for the ends, the shown way and hints). Two everyday words 4 steps
        apart on weekdays, 5 at the weekend, with no shorter way even through rare words (so par is true). Hints
        climb one rung of a shortest way. `ladder.ts`: tiles, the changed letter lit, rails either side.
      - Nonogram: `nonogramgrid.ts` (clues, a line solver, the day's pick) + `nonogrampics.ts`. Kenney's licence
        confirmed CC0 (copy and sheet in `art-src/nonogram/`). Its 10×10 tiles are letters and digits, so weekdays
        are our own 28 drawings (cup, car, book, sticky note, teapot…; the solved line names them); weekends are 46
        Kenney 15×15 tiles picked by eye from 103 that a line solver finishes and that have few lone cells. Each list
        plays through in a fixed shuffled order (28 weekdays ≈ 5½ weeks, 46 weekends ≈ 23 weeks before a repeat);
        more pictures go at the end of the lists. `nonogram.ts`: drag to fill along a line, Cross mode or right click,
        clues grey when met, the picture on mint when solved.
      - Bridges: `bridgesgrid.ts` (9 × 9, about 18 islands grown out from one plus a few loops, kept when the solver,
        bounds narrowing plus a join check, finds exactly one answer; median 0.2 ms). `bridges.ts` (SVG): tap the
        water between two islands or drag from one, 0/1/2; a bridge that would cross shows the one in the way.
      - 2026-12-02 (the user): Word Ladder joins today's three in Nonogram's place (Nonogram to the shelf). How to
        play (`howto.ts`): the first time a game opens in a browser (`puzzlecafe.howto.<game>`), its rules in two or
        three small pictures drawn in the boards' look, then again from a ? at the bar's right; the clock waits and the
        game's keys stay behind it while it is open. All five games; Open Road keeps its own help.
      - `puzzlepage.ts`: what the three new pages share (day, bar, clock, save, log, Esc); sudoku keeps its own.
      [x] 404 page, 2026-12-02 (the user: "a car upside down or something like that, that matches our vibe"):
      `public/404.html` (Vercel serves it for any missing path), the front page's look over a gouache painting of a
      car on its roof by the coast; R or "Flip back to today" flips the scene so the car lands on its wheels ("There
      we go"), then home; links to today's puzzles; on phones the painting is a band under the words. Two candidates,
      Figma generate_image in the Open Road file (YC8IZ74DNa0p1bF5S8p4tU, nodes 3:2 a meadow morning, 3:3 b road ends,
      golden hour), masters in `art-src/404/`, `public/art/404-{a,b}.webp`; a is in, `?b` previews b. Waiting on the
      user's pick, then the other file and the `?b` line go.
      [x] Logo and favicon (the user, 2026-11-28: "use mobbin mcp and our design principles and generate a logo for it
      that will also be it's favicon"), GPT Image 2.5 in the Figma file "puzzlecafe — logo"
      (https://www.figma.com/design/JlWq9e5tY9OooEfcXhcx3y); files and prompts in `art-src/logo/`. Round 1, cute
      characters the stickynotes way (`ip-as-logo`), turned down: "something crafty or artsy not a doll kind of thing,
      it can be a puzzle". Round 2: one jigsaw piece in six crafts (cut paper, linocut, risograph, gouache,
      embroidery, a cup-shaped piece). Picked 2026-11-29: `round2/1-paper.png`, an orange cut-paper piece on sky
      blue, cut to `public/favicon.ico` (16/32/48) and `public/icons/icon-{180,192,512}.png` in place of the car
      photo; `index.html` links the favicon.

### Phase 7: accounts, the Go backend and Topic of the day (7.1 live; 7.2 and 7.3 backends built 2026-11-29, puzzlecafe's pages and stickynotes' consent page 2026-12-02; puzzlecafe's backend deployed 2026-12-02)
Design: `docs/superpowers/specs/2026-11-28-topic-of-the-day-design.md` (draft; the user asked to save it and build
the games first, so it is not yet approved). In short: puzzlecafe gets its own accounts (email link or Google) and a
Go backend built like `../Stickynotes/stickynotes-backend` (replacing "No backend" above), which saves puzzle results so
signed-in players can replay past days. Topic of the day: readers pick genres at signup; each genre gets one ~600-word
topic a day (a fun fact as the hook, the story, why it matters, read-more and sources), written by Gemini (free tier
first) from sources that allow reuse, fact-checked by a second pass, published with no human review. A visitor sees one
random topic a day, a signed-in reader one from their genres in turn; links expire at the end of the reader's day; the
whole topic goes out in a morning email. "Make notes" (site and email, only on the day) sends the topic to stickynotes,
which summarises it once and adds it to one notebook per user, "Fun fact · Topic of the day"; connecting stickynotes is
optional (approach A; one thefaber sign-on later). Order: 7.1 backend, accounts and puzzle results; 7.2 Topic of the
day and the email; 7.3 the stickynotes connection (stickynotes needs notebooks, a permission step and a notes job).
Open for the user: the launch genres, the sending domain (waits on the name), the email hour (proposed 07:00 local).
- [x] 7.1 Planned 2026-11-28: `docs/superpowers/plans/2026-11-28-accounts-backend.md` (10 tasks). The Go service
      lives in its own repo, `puzzlecafe-backend`, beside this one as `stickynotes-backend` is (the user, 2026-11-29:
      "following our process"; the user creates the repo; the plan's `backend/` is that repo's root, and its Railway
      root is `/`); one opaque session cookie through a Vercel rewrite of `/api/*` (no CORS, no JWT);
      Google or an emailed link (Resend), the email being the account; results in the shape of `progress.ts`'s log,
      synced from the browser (a solved day never un-solves); an archive page for signed-in players. Genres move to
      7.2 with the topics. Its backend tasks (1–4) touch only `backend/`; its site tasks wait on the front page. Needs
      the user: a puzzlecafe Google OAuth client, a sending domain before it goes live (a thefaber.in subdomain would
      do), Railway (the site is on Vercel at puzzlecafe.in since 2026-11-29, so the sending domain can be puzzlecafe.in).
      2026-11-29: Tasks 1–4 (backend only) written in `../puzzlecafe-backend` (module
      `github.com/hridyeshh/puzzlecafe-backend`, files at the repo root); built and tested the same day: `go mod tidy`
      (adds `go.sum`), `make test` passes against Postgres 17 (TestHealth, TestSessions, TestEmailLinks, TestResults,
      the Google `aud` tests, `config`, `clean`), `go vet` clean, sqlc in sync. The user made the Google OAuth client
      (Web; ID `1091060907261-uee3ttlqgr8b8eajuk7p19iqbgk4p67i.apps.googleusercontent.com`, for `src/account.ts` and
      Railway's `GOOGLE_CLIENT_IDS`); puzzlecafe uses no client secret, and the one pasted into a chat should be reset.
      Railway, 2026-11-29: project `puzzlecafe-backend`
      (https://railway.com/project/45920fa7-7b38-4f8c-96ed-959b58bbf787) with Postgres and a service `api` from the
      GitHub repo, domain `https://api-production-3681da78.up.railway.app` (for `vercel.json`); variables
      `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `SITE_URL=https://www.puzzlecafe.in` (the apex 308s to www),
      `GOOGLE_CLIENT_IDS`, `RESEND_API_KEY`, `EMAIL_FROM=puzzlecafe <storyteller@puzzlecafe.in>` (the user's choice;
      `puzzlecafe.in` was already verified in Resend, region ap-northeast-1, so no DNS work) and `PORT=8080`. After the
      user pushed `go.sum` the deploy is green: `/health` ok, a cross-site POST refused with 403. No Redis: nothing
      uses it (rate limits are in memory on one instance). The Resend key was pasted into a chat: swap it for a
      sending-only key set in Railway's dashboard. Task 8 written for Google's consent screen: `public/privacy.html`
      ("What we keep", contact storyteller@puzzlecafe.in, linked from the footer; checked at 390 px), not yet
      deployed (the site deploys by `vercel --prod`); live since, and the user published the Google app the same day.
      Tasks 5–7 and 9 built 2026-11-29 with fewer files than planned: `src/account.ts` (every API call; the hint
      `puzzlecafe.account` holds `{ email, name }`, so the page skips `/me`: a 401 from the sync clears it),
      `progress.ts` (`writeLog`, `changedDays`, `record` never un-solves), `vite.config.ts` (proxy to :8080),
      `vercel.json` (rewrite to the Railway domain), the sign-in and account dialogs, the nav's Sign in or initial,
      the keep panel and the archive (`?archive=YYYY-MM`) all in `landing.ts` and `index.html` (no `games.ts` or
      `archive.ts`: the archive reads `GAMES` where it lives). `watch()` listens on `document` (a synthetic,
      non-bubbling `visibilitychange` never reached `window`). Checked: `npm test` (65), tsc, oxlint, build, and 17
      browser flows against the local backend (visitor makes no call, email link, used link, second browser sees the
      streak, a hidden tab syncs, archive, sign-out, delete, both dialogs at 390 px; Google's button renders on
      localhost). Local dev: `.env` in the backend (gitignored, with the Resend key so links are really emailed), `make
      dev`, then `npm run dev`; restart `make dev` after editing `.env`. The user signed in locally by email. Task 10
      done 2026-11-29: the site deployed (`vercel --prod`) with the rewrite; on www `/api/v1/me` answers 401 from
      Railway, a cross-site POST 403, and the cleared `session` cookie comes back with `Path=/api; HttpOnly; Secure;
      SameSite=Lax`. Not checked: `X-Forwarded-For` as "client, Vercel" (per-address limits only slow abuse; the
      per-email cap is the real one) and SPF/DKIM/DMARC on a live email's headers.
- [x] 7.1 polish 2026-11-29, from the Phase 7 design canvas (https://claude.ai/artifact/DB4sKAdP5Uaj2crYCKo7dm; the user
      picked A on every page, and no "until midnight" pill anywhere): the sign-in dialog has the scene as a band, a close
      button, what you keep, a bottom sheet on a phone, and once sent the address, Open Gmail (gmail addresses) and
      "send it again" held for a minute; the sign-in email is a text-only letter, light with a dark look
      (`internal/auth/email.go`). Open Road, the star game, moved above the other games (`#star`), bigger; its new
      painted cover is the gouache coast the user picked of three (`public/art/road.webp`, sources in `art-src/open-road/`).
      The front page's hero is now a painting in the same gouache style (the user picked the morning one of two:
      `public/art/hero.webp`, sources in `art-src/hero/`); the sign-in band and the footer's grass strip keep the pixel
      scene (the user). The footer became a box: the name and a line, then Play, puzzlecafe and Also by thefaber
      columns. Checked in headless Chrome at 1440 and 390 px. The user deploys (Claude never deploys to prod): the backend went live 2026-11-29; the site waits on
      `vercel --prod`.
- [x] 7.2 backend built 2026-11-29 (the user: "finish the backend"; the draft spec's open calls taken as proposed:
      six launch genres, History, Space, Science, Nature, Technology, Art and culture; the email at 07:00 local, which
      the reader can change). `internal/topics` in `../puzzlecafe-backend`, migration 2. One source for every genre,
      Wikipedia: each genre's candidates are the articles its vital-articles lists link to (700–1,500 each, through
      redirects, as those pages moved to "Level 4/…" in 2026); a day's article comes in an order fixed by the date,
      never one used before (`topics.article` is unique). Gemini writes the topic from the article's text (to its "See
      also", at most 24k characters) in the house shape: the fun fact as the title, a lead, three or four story
      paragraphs, why it matters, a caption; then a second pass lists any claim the article doesn't back, and any is a
      refusal (the next article is tried). Shape checks too: 350–950 words, no links in the text. The picture is the
      article's page image only when Commons says public domain, CC0 or CC BY(-SA), with its credit; links only to the
      pages fetched; the CC BY-SA line on every topic. The job runs in the API process every 5 minutes, three topics a
      run, writing from the oldest day that is still today somewhere to a day past the newest (so Gemini's bad mornings
      leave days in hand; this replaces the spec's evergreen pool). Pull a topic: `UPDATE topics SET pulled = true …`
      (never shown, never rewritten); correct one: UPDATE its content. API: `GET /genres`; `GET /topic?day=&genre=`
      (the reader's local day; 410 once it is over everywhere, the site's "this was the topic for …"; without a genre
      a signed-in reader's genres take turns by the date, a visitor gets one at random for the site to keep);
      `PATCH /me` {genres, timeZone (checked against Postgres's list), morningEmail, emailHour}, and `GET /me` shows
      them with `stickynotes`. The morning email (opt-in): option A's letter with the picture, sent within two hours
      of the reader's hour, claimed in one statement so a day is never sent twice, one-click unsubscribe
      (List-Unsubscribe headers; the link opens a page with a button, so mail scanners change nothing), "Report a
      mistake" (mailto), the postal address. Links are signed with `SIGNING_KEY`. Checked: `make test` (TestTopics:
      18 topics written through a stub Wikipedia and Gemini, refused drafts never published, the busy model skipped,
      settings, the email once, its links, unsubscribe), `go vet`; the Wikipedia and Commons parsing against the live
      APIs (Venus gets NASA's public-domain Mariner 10 picture); the new build served on :8081. Not run: a real Gemini
      key (none here; puzzlecafe needs its own, never stickynotes'). `make test` emptied the local live days' topics
      until 2026-12-03; it now runs on its own database, `puzzlecafe_test`.
- [x] 7.3 backends built 2026-11-29. The topic page URL is the contract: `/?topic=<genre>&day=<YYYY-MM-DD>` (stickynotes
      files the notes under it). puzzlecafe: `GET /stickynotes/connect` gives stickynotes' consent page with a signed
      state (30 min); the browser comes back to `/?stickynotes_code=…&state=…` and the site posts both to `POST
      /stickynotes/connect`, which trades the code for a grant server to server with `STICKYNOTES_CLIENT_SECRET`;
      `DELETE /stickynotes`; `POST /notes` {day, genre} signed in, or {token} from the email (no sign-in, until the
      reader's day ends): 200 {saved}, 409 NOT_CONNECTED (connect, then ask again), 410 when the day is over.
      stickynotes (`../stickynotes/stickynotes-backend`, migration 5, `internal/connections`): `POST
      /connections/puzzlecafe/code` {state} for the consent page → {redirect} (always `PUZZLECAFE_SITE_URL`), and with
      puzzlecafe's secret `…/token`, `…/notes`, `…/revoke`; `GET /connections` and `DELETE /connections/{client}` for
      its account page. Notes: summarised once per page by stickynotes' Gemini (kept in `shared_summaries` for every
      reader; without Gemini the lead is saved), filed as one source per topic with a note per point under one topic
      per user, "Fun fact · Topic of the day"; saving again is "already saved". A wrong secret is 403, never 401
      (puzzlecafe drops a grant on 401). Checked: both suites (TestConnections: two users, one summary, order kept,
      disconnect from either side). Not done: a puzzlecafe account deleted leaves its grant on stickynotes (useless
      without puzzlecafe's row; the user can remove it there).
- [x] 7.2/7.3 site work on puzzlecafe, built 2026-12-02 (uncommitted, not deployed), the canvas's A pages:
      `src/topic.ts` (the reading column, phone too; an old link's page on a 410 with today's topic; "on its way" on a
      404 or offline; the front page's strip under today's cards, hidden until a topic loads,
      so the site can ship before the 7.2 backend; Make notes and the connect sheet, `#connect` in `index.html`), the
      calls in `account.ts`, routes in `landing.ts`: `?topic[=genre][&day=]`, `?notes=<token>` (the email's; its day and
      genre are read from the token), `?stickynotes_code=&state=` (the topic waiting in `puzzlecafe.notes` gets its
      notes once connected), `?settings` (the account dialog gains genres, the morning email and its hour, and
      stickynotes' Disconnect). A visitor's random genre is kept for the day (`puzzlecafe.topic`); the time zone is sent
      once per change after sign-in (`puzzlecafe.tz`). Signed out, Make notes opens sign-in and carries on after a
      Google sign-in (an emailed link lands on the front page). The stickynotes icon is `public/art/stickynotes.png`
      (from `../stickynotes`). Checked: tsc, oxlint, 65 tests, build; 26 headless flows against a mocked API (strip,
      kept genre, escaping and non-https links dropped, sign-in from Make notes, 409 → sheet → consent → back → saved,
      the email token and "already saved", 410 and 404 pages, settings) and 6 against the local backend with a seeded
      topic (real 200/410/404/409/503; the DB took the genres, `Asia/Calcutta` and the hour).
      2026-12-02: Connect opens stickynotes' consent page in a new tab (opened inside the click, so popup blockers let
      it through; blocked, the same tab goes); that tab comes back to `?stickynotes_code=` and makes the notes. With no
      consent link (a local backend has no `STICKYNOTES_CLIENT_SECRET`) the sheet says so instead of sending the reader
      to stickynotes' sign-in with no way back. The round trip only completes on the live site: stickynotes always
      returns to `PUZZLECAFE_SITE_URL` (www.puzzlecafe.in).
      2026-12-02: Settings. Signed in, the nav's button is a gear (front page and the topic page) opening the account
      dialog, now titled Settings: genres, morning email, stickynotes Connect or Disconnect, sign out, delete. Connect
      from Settings opens the consent page in a new tab (`consent()` in `topic.ts`, shared with the sheet); back with no
      topic waiting, the front page opens Settings with "stickynotes is connected". Checked headless against a mocked
      API: gear, genres saved, connect tab, the return, disconnect, the topic page's gear, signed out (no gear).
      2026-12-02 (the user: niche topics, music, films, old art, museums, sports, tech, finance): 13 genres in
      `puzzlecafe-backend/internal/topics/topics.go` (the database allows 16). New: Film and TV, Music, Museums,
      Sports, Money and business, Video games, Food and drink; Technology and Art now come from Wikipedia's good-article
      lists (niche, long, well sourced) instead of vital articles. Each new genre has an angle the writer is told
      (film: how it was made; museums: how the museum works…). News left out: a topic comes from one Wikipedia article
      and is checked against it, and breaking news isn't settled there. Built and vetted; DB tests not run (Docker
      was off); not deployed. History, Science, Nature still use the broad vital-articles lists.
      The nav trimmed the same day (the user: "ai slop, we don't need that much data"): the logo, the streak and the
      account only; the topic page the logo alone. Archive stays under Your week and in the footer.
- [x] 7.3 on stickynotes' site, built 2026-12-02 (uncommitted, `../stickynotes/stickynotes`, its PLAN.md has the
      details): the consent page (signed out it goes through sign-in and back, making the account if needed; Allow in
      the accent) and Connected apps in its Settings (Disconnect). Seen working end to end against both local backends
      with a shared secret: puzzlecafe's Connect → consent → Allow → `?stickynotes_code=` → connected → listed in
      stickynotes' Settings → disconnected there.
- puzzlecafe's backend (7.2/7.3, `3331dc6`) deployed by the user 2026-12-02; it crashed at start until `SIGNING_KEY`
  was set on Railway (config refuses to run without one off localhost), then green (`/health`, `/genres`).
  The shared secret is on both Railway services (checked equal by hash) and stickynotes' backend with connections was
  deployed 2026-12-02. A Gemini key for puzzlecafe given 2026-12-02 (checked: lists the models, `gemini-3.5-flash-lite`
  answers). Left, from the user: setting it on Railway, `POSTAL_ADDRESS`, and deploying stickynotes' site and
  puzzlecafe's site (the topic pages).
- [x] 2026-12-02 (uncommitted, not deployed), after a friend's Windows laptop lagged in the drive:
  - Device reports: 30 s into a drive `src/main.ts` sends one anonymous report (GPU, user agent, cores, memory, screen,
    tier, fps, frame p95/p99, late frames, GPU/CPU ms, PAFE's knobs) to `POST /api/v1/device-report`
    (`internal/devices`, migration 000003: no user, no IP, no cookie, 4 KB, 4 a minute, rows past 90 days cleared on
    each insert); none under Global Privacy Control. `public/privacy.html` says so ("When you drive"). Read them with
    the query in `migrations/000003_device_reports.up.sql`. `?debug` shows the same machine lines.
  - Settings didn't save on the live site: Chrome reports `Asia/Calcutta`, the live Postgres (Debian tzdata without
    tzdata-legacy) doesn't know it, so the time zone stayed empty and every morning-email save was refused ("needs a
    timeZone"). Fixed both ends: the backend maps CLDR's legacy names to IANA's (`legacyZones`), and the settings save
    sends `timeZone`. `TestTopics` had failed at its topic-job count since the museums and finance genres: its stub
    named their articles "List of … good N", which `worth()` skips; the stub now drops that prefix. `make test` green.
- [x] 2026-12-02 (uncommitted, not deployed), the user's list:
  - Three more genres (16, the database's cap): Astrophysics (`cosmos`: unsolved problems in physics and astronomy),
    Maths and puzzles (`maths`: Millennium Prize problems, unsolved maths and computer science such as P vs NP,
    mathematical puzzles, recreational maths), AI and computing (`ai`: AGI, the history and outline of AI).
  - Every topic has a picture: an article without a usable Commons image is skipped like a thin one (tested: a
    "Plain" stub article without one never becomes a topic; removing the check fails the test).
  - The morning email: right after the topic, "Now, today's Word Ladder" with a Play button (`/?ladder`) and "All
    today's puzzles"; the old Play box under the sources is gone. Text version too.
  - Settings opened slowly (two round trips to Railway before drawing): the settings are fetched at page load and
    kept from each save, the genre list once per page (`genres()` in `account.ts`).
  - "Can't tick the morning email, no email came": the live backend refused every save (400, the time zone) since
    the `Asia/Calcutta` fix isn't deployed yet; the checkbox itself works (checked at 1280 and 390 px).
- [x] 2026-12-03 (uncommitted, not deployed), the user's list:
  - A day's table: Your week's days opened that day's sudoku; now each opens `?day=YYYY-MM-DD` (`showDay` in
    `landing.ts`, `.table` in `index.html`), every game as a square cover standing on a shelf, three to a shelf, after
    Mobbin's Shopify Editions shelf in our look (tile colours, pixel icons, floats; white planks drawn as gradients so
    a row reads as one board). Each name below says that day's state (solved in green, time so far, or not played); a
    hover lifts the cover off the shelf with Play/Continue/View. "N of 9 solved" in the bar. A past day signed out
    asks to sign in on the way into the game (the existing route). Checked at 1280 and 390 px, no console errors.
  - Onboarding (the user: sign in, then "their username which we will use with the good morning", then topics; from
    Mobbin: Cosmos's one question a screen and topic chips, Greg's "what should we call you"). A new account goes on
    in the sign-in dialog: step 2 "What should we call you?" (Google's first name to start with), the greeting
    previewed live on the dialog's band; step 3 the genres as chips (+, then ✓), "Start playing". However the dialog
    closes, the page then greets by name; signed in counts as returning even before a first play. Settings has
    "What we call you". Backend: sign-in answers `created` for a new account (`created_at = now()` in `UpsertUser`),
    PATCH /me takes `name` (trimmed, ≤ 40 characters, no control characters; Google never overwrites it); tested in
    `TestSessions`, `make test` green. Driven headless against a mocked API at 1280 and 390 px. **The backend must be
    deployed before (or with) the site**: an old backend ignores `name`, so Settings' name wouldn't save.
  - Every game needs sign-in (the user: "to play any game a user must be signed in"), Open Road included. One guard
    in `landing.ts`'s routing (`?<game>`, `?<game>&date=`, `?play`): signed out, the front page with sign-in, then a
    reload into the game. On the front page a game's link or the road button opens sign-in in place and goes on into
    the game afterwards (a new account through onboarding first). Replaces the past-days-only rule. Checked headless:
    cards, shelf, footer, direct links, a past day, `?play` and the road button all ask; signed in they open.
    Signed out, the front page and a day's table show no results (`shown()` in `landing.ts`): this browser's log stays
    and goes up to the account at sign-in, as before (the user saw a stale "Solved" while signed out).
  - Cards: the "next to play" lift is gone (the user: "why is sudoku up"), and every card's button sits under its
    words at the card's foot, so a long one-word name ("Crossword") no longer pushes it out.
  - Phones (≤ 600 px; the user: "big floating cubes one at a time, not looking good"): today's games are rows on one
    white sheet (Mobbin: BitePal's daily challenges): a 60 px tile icon, name and note, the button on the right; "Also
    on the table" the same, 48 px icons, no floats. CSS only (`index.html`); wider screens unchanged. Checked at 390 and
    360 px, signed in and out, no sideways scroll. The games' own pages were already checked at 390 px when built.
  - Font: the user asked for a better one than Instrument Serif for the headings; of five shown (Instrument Serif,
    Fraunces soft, Newsreader, Young Serif, Gloock) the user picked Fraunces with its SOFT axis at 100 (thefaber uses
    Fraunces too). Google Fonts serves it with SOFT fixed, so no `font-variation-settings`; swapped in `index.html`,
    `public/404.html` and `public/privacy.html`. It runs wider: card titles 34 → 30 px. Body stays Instrument Sans.
  - Topic of the day changed before the day ended (the user: "one account gets one"). The backend picked a reader's
    genre afresh on every request from the day's topics written so far, so it moved as the job wrote more (locally
    today's were written 02:16–03:03 IST, after a `make test` wipe at 01:48), and with any genre change. Now
    `reader_topics` (migration 000005) keeps the first genre given for (account, day), for the site and the morning
    email alike; only a pulled topic gives way. `make test` now uses its own database, so it no longer rewrites the
    dev topics. Localhost and the live site still differ by design: separate databases, each job writing its own
    drafts, separate account rows. `TestTopics` checks a genre change keeps the day's topic (fails without the keep).
    Backend only; deploy it to take effect (the migration runs on start).

### Phase 8: the render chain (started 2026-12-29)
The user, 2026-12-29: "let's make our car game more realistic … procedural instancing -> pbr textures -> planar
reflecitons -> emissive bloom -> volumetric light -> colour grading". In that order. Before it, Medium at 2880×1620
cost the GPU 9.2 ms at the mountain pass, 9.0 on the coast at golden hour and 7.7 in Prakashi at night, of which
shadows were 1.8–2.6 ms (trees 400 m off drawn into a 60 m shadow box); PAFE aims at 11.7 ms.
- [x] 8.1 Procedural instancing. Done 2026-12-29: plants are batched by how far each is, not by tile (`createFlora`):
  within 120 m the plant itself (nearest first; only those within 78 m go into the shadow map), past that a picture of
  it (`takePictures`: each kind from 8 sides, colour and normals, 192 px a side, taken at load), two triangles a tree,
  the one dissolving into the other. Woods stand in stands with clearings and a wandering tree line (`woodland`, shared
  by the trees and the ground's `wood` mask), trees 8–15 m tall; a new fir (crossed whole-fir cards inside, boughs out
  from it; the atlas's bough is now thick with needles, `art-src/plants`). `src/cover.ts`: ferns, broad leaves, stones,
  drifts of daisies and poppies, reeds, on an 80 m window of cells round the camera, one draw a kind. The ground's
  per-vertex masks are packed four to an attribute (`lie`, `grown`). GPU at the pass 9.2 → 7.8 ms, 8.6 in a thick wood.
- [x] 8.2 PBR textures. Done 2026-12-29: twelve CC0 sets (grass, straw, sand, rock, asphalt, leaf litter, moss, scree,
  river pebbles, mud, snow, banded rock; `art-src/ground/README.md`), each packed into one image (shade x occlusion,
  normal, roughness) and read as layers of one texture array (`src/groundmaps.ts`, 4.2 MB of AVIF). The ground shader
  works out which layers lie at a pixel and reads only the two that weigh most, the one standing prouder showing through,
  so most pixels read one texture for colour, relief and roughness together; far off it reads them larger. Forest floor,
  scree under crags, gravel shoulders, field soil, banded desert cliffs, snow on the peaks. The road: real asphalt,
  cracked along some lengths, worn paint, an edge that crumbles into the same gravel, standing water in the rain.
  Boulders and walls read the rock layer; broom, lavender and cacti remodelled; far plants lost their dark rims (a
  picture's colour is divided by its coverage). GPU at the coast 9.0 → 8.8 ms, twelve layers for the price of five:
  choosing layers cost 1.8 ms until whole groups were skipped where they cannot lie.
- [x] 8.3 Planar reflections. Done 2026-12-29 (`src/mirror.ts`): the scene once more from under the surface, at 0.36 of
  the resolution (0.22 for a wet road, which blurs it), for one level at a time: the nearest water that shows (an occlusion
  query says so) or, in the rain, the road. Grass, roads and low cover are left out (`MIRRORED` layer), the last frame's
  shadows do, and a tiling ripple texture breaks it up. The sea, the city's rivers, rivers and lakes and wet roads read it
  (`reflecting`). About 2 ms by water, 3.5 on a wet road in thick forest.
- [x] 8.4 Emissive bloom. Done 2026-12-29: what blooms is what shines by its own light (its share travels in the frame's
  alpha) and the very brightest of the rest (the sun, its glitter), so pale walls and clouds no longer glow and a dim
  lantern does.
- [x] 8.5 Volumetric light. Done 2026-12-29 (`src/shafts.ts`): 14 steps through the sun's own shadow map along each view
  ray at a quarter of the resolution: shafts between trunks at a low sun, in mist and in the rainforest's steam, and the
  headlights' beams at night, in rain and in fog. Off when there is nothing to see.
- [x] 8.6 Colour grading. Done 2026-12-29 (`src/grade.ts`): an ASC CDL that eases between looks by place (desert,
  rainforest, mountains, city), hour (golden, blue) and weather (grey, white). They stay close to the old grade, because
  the painted day sky is that grade inverted.

GPU ms of a drawn frame at Medium, 2880×1620, knobs held, before Phase 8 → after Phases 8 and 9 (the mirror included where
there is water): coast at golden hour 8.9 → 11.9, Prakashi at night 7.8 → 13.4 (4 of it the city mirrored in its river); the pass 9.3, a broadleaf wood 9.7, the
rainforest 10.5, a highway bridge 11.3, the glacier lake 11.5, Prakashi in the rain 12.8, the rainforest in the rain 14.1
(over PAFE's 11.7, so it gives up some resolution there). Every other frame costs 1.2 (the echo, under PAFE), so driving
live the GPU is busy less than before all this: 59% → 39% of the time on the coast, 53% → 41% in Prakashi at night, with
99.9–100% of frames on time. Checked on WebGL 2 too (no echo there).

### Phase 9: the natural world (started 2026-12-29)
The user, 2026-12-29: "We need rivers, glaciars, real world elements other than that too, a proper rainforest and all
these as a part of map not in a circle or a square".
- [x] 9.1 Rivers and lakes, with bridges. Done 2026-12-29 (`src/world/rivers.ts`): water runs from the points of a grid
  between the road grid's nodes to the lowest of eight neighbours, so it crosses roads away from junctions and always ends
  in the sea or a lake; what a point drains (rainforest much, desert little) says how wide its river is. Courses meander,
  valleys are cut into the smooth height roads sit on (so roads dip into them at road grades), lakes have bays and some
  rivers rise in a tarn. Roads cross on arched stone bridges with parapets (`chunk.ts`, their decks are colliders) and lakes
  on causeways. By the coast a river comes down with the land: it passes under the coast road and falls over the cliff.
  Mended 2026-12-30: a side road's lane met a parapet at a junction on a bridge, and on slanted crossings the ground fell
  away under one lane; every bridge near the start now carries a car both ways.
  Within 8 km of the start: 48 bridges, no junction or building in the water. A car under water for 1.6 s is put back on
  the road. Shores have pebbles, mud and beds of reeds.
- [x] 9.2 Glaciers. Done 2026-12-29: the same valleys high in the ranges, ice 17–30 m thick with crevasses, a broken blue
  front, rubble stripes, a lake at its foot and the river out of it. No junction or highway stands in the ice.
- [x] 9.3 Rainforest. Done 2026-12-29: a kind of country of its own (`biomeAt`), with ragged edges, where it is wet and warm:
  giants on buttress roots hung with creepers, a lower storey, palms, tree ferns and bananas up to the road's shoulder,
  a green mossy floor. Nearest: 3 km from the start.
- [x] 9.4 The rest. Done 2026-12-29: waterfalls (up to 28 m, with spray), desert canyons, tarns, reed beds, moraines.
  Not built: meadows and wetlands as places of their own.
- [x] 9.5 All of it on the map, in the weather, the sounds and the region names. Done 2026-12-29: the map draws rivers,
  lakes, ice and forest; Travel has rainforest, river, lake, waterfall and glacier (`findSight`: the nearest road by one,
  and for falls and glaciers one they can be seen from; `?place=` takes them too); more rain and fog, steam, its own grade, cicadas and birds in the rainforest;
  running water by rivers and falls. Sounds were never listened to, only wired up.

Roads after the rivers (within 8 km, steps steeper than 12%): coast 0 → 3, passes 0 → 0, highways 1070 → 1477 of 20,064,
country roads 2069 → 2531 of 32,647; the steepest (42%) was there before. Checks: `src/world/rivers.test.ts`.

### Phase 10: reasons to drive (order agreed 2026-12-29; all built 2026-12-30, awaiting review)
Scenery alone does not make people drive, so this adds life to the world and somewhere to go. In this order:
- [x] 10.1 Birds by place and hour. Heard: 15 CC0 recordings (`public/sounds`, sources in `art-src/sounds/README.md`), a
  dawn chorus in the woods, gulls by the sea, koels and peacocks on the farmland, owls at night, and in the rainforest
  instead of the whistles; `calls` in `birds.ts` says how often each calls where. Seen: gulls wheeling over the shore,
  egrets on lakes and rivers, flocks on the road (pigeons, crows, doves, parakeets by country) that lift off as the car
  comes. Not yet listened to: the clips were chosen by spectrogram.
- [x] 10.2 Planes overhead: one or two high up with a trail by day and blinking lights by night; now and then one low
  across the road, wheels down. Its model is the classic 1960s jet the user picked of three (Figma "puzzlecafe —
  plane"), made 2026-12-30 with Tripo H3.1 in Weave (68 credits; `art-src/planes`, 58k triangles, 1.1 MB packed), 40 m
  long. `loadJet` evens up its wings: the model's −x one is swept less.
- [x] 10.3 Today's drive: one destination a day for everyone, beside the daily puzzles, 5 to 11 km from its start by road;
  arriving earns a stamp in a travel log (on the map), and so do waterfalls, passes, cities and cafés found on the way.
- [x] 10.4 One airport, 3.5 km outside Indrapuri at (33369, -5908) on seed 1, its runway open to the car. Planes land on
  it, taxi round and take off again; they go round if the car is on the runway and wait for it on the taxiway. A start
  (`?place=airport`), a row on the map and a stamp of its own. Its buildings are simple shapes.
- [x] 10.5 Rare surprises, each a stamp: balloons over the desert from about 5 to 9; a train that comes up from behind on
  the viaduct beside one highway and races the car for 3 km; a fair beside some villages, lit and turning at night.

Notes on 10.1 and 10.2:
- Split as the drone is: `birds.ts` and `planes.ts` are pure and tested (`birds.test.ts`), `birdview.ts` and
  `planeview.ts` draw them, all birds in one instanced draw. Birds and planes together cost about 0.1 ms of a 13 ms
  frame, which is within the noise (M4 Air, Medium, 2026-12-30).
- Birds are drawn at twice their size: at its own a pigeon 30 m off is nine pixels, lost against the hillside.
- The echo holds whatever moves by itself still for a frame, so frames are drawn in full while a flock is in the air
  within 60 m or the landing plane is within 900 m.
- High planes lie on a dome inside the clouds' (the camera sees 5 km), low and ahead: the chase camera sees only about 22°
  above the horizon. The landing one crosses 200 m in front of the car, 64–89 m over the road.
- A landing needs clear land on a 3° slope, so it is common over desert and rainforest, rarer in the country and by the
  coast, and never happens in the mountains or over a city.
- Recordings: CC0 only. Not Freesound: its robots.txt bans automated search. This Mac has no ffmpeg; `afconvert` makes AAC.

Notes on 10.3 to 10.5:
- `today.ts` works the drive out from the day alone, on seed 1 only. The travel log (`travel.ts`) is kept in the browser,
  not the account. Stamps count only after 1 km driven, so jumping to a place does not earn one.
- The GPS (`directions` in `route.ts`) now leads along the roads' own points from the car's road to the destination's, and
  inside a race track or the airport by its own roads. Older bugs mended on the way: autodrive refused turns a little
  sharper than 90° and sped up in the middle of a bend; it now also gets itself unstuck. The title messages' style
  (`#place`), lost in 8e20f4d, is back: they had been drawn off the bottom of the screen since.
- A race track and the airport are both a `Site`: a levelled disc with a ring road that inland roads end on (`siteRoads`).
- The railway (`railway.ts`) takes the longest unbroken highway within 12 grid lines of the middle: 39 km at x = −5.7 km on
  seed 1, no steeper than 4.5%, over every road it meets. Cafés and hoardings on its side of that road are gone.
- Placing a village takes up to 66 ms, so fairs come with the tiles from the workers. The viaduct, a fair and the airport
  each measured within 0.2 ms of an 8 ms frame (M4 Air, 2026-12-30).
- The train, its horn and the fair's organ are synthesised in `audio.ts`. Not yet listened to.

### Phase 11: islands, sea tunnels and skyways (built 2026-12-30, awaiting review)
The user, 2026-12-30: "We should add islands, underwater tunner drives flyovers that are so futuristic that they are
reaching around the skyscrapers. and like taking inspiration from different wonders, beaches, roads, highways of our earth."
- [x] 11.1 Three islands off the coast (`world/isles.ts`), each with a ring road, a bridge and a tunnel, so each is a round
  trip: Motidweep (Maldives and Bora Bora: palms, a lagoon, huts on stilts; a long causeway after the Overseas Highway),
  Agnidweep (Hawaii and Stromboli: rainforest round a black cone with a lava lake; a leaping bridge after Norway's Atlantic
  Road) and Stambha (the Algarve and the Twelve Apostles: sea stacks and arches; a red suspension bridge after the Golden Gate).
- [x] 11.2 Tunnels on the seabed, 17 m down and 1.4 to 1.9 km long, glass-roofed (after the Faroes' and Norway's): reef,
  kelp, shoals, a whale, light rippling from above (`deep.ts`).
- [x] 11.3 Skyways in Saptadweep and Udyanapuri (`world/skyway.ts`): off an avenue, two turns up round a twisting glass
  tower, 58 m over the streets, through the middle of a building (after Osaka's Gate Tower), and down round another tower
  (after Chongqing's and Shanghai's spirals).
- [x] 11.4 On the map (names, dashed tunnels, a list to route or jump to), in the travel log (island, tunnel, skyway), among
  the front page's starts, and in the GPS, which finds its way over the sea and round a ring road.
  `?place=motidweep|agnidweep|stambha|tunnel|skyway`.

Notes:
- A road in the air is `span`, one on the seabed `tube` (`roads.ts`). Where roads lie over each other, what looks for the road
  under a car is given the car's height (`standAt`, `roadBy`, `closest`, autodrive).
- `isles.test.ts` drives a car over every bridge, tunnel and skyway both ways, between the walls and piers as drawn.
- The GPS and autodrive learnt the coast road, which is not on the grid.
- The islands cost about 1 ms of GPU or less from the shore (M4 Air, Medium, 720p; noisy). The reef, glass and ribs are
  drawn only from in the tunnel.
- Placed by seed. Seed 1, the shared world, has all six links; on some other seeds an island gets no road.
- Everything is shaped in code; no models. The bridges, towers and huts could each be replaced by a picked one.

### Phase 12: a lived-in country (built 2026-12-30, awaiting review)
From two reviews the user brought, 2026-12-30 ("consider these two reviews and let's build this"): the world should feel
like a place that was there before the player and goes on after them. Roads stay empty; nothing is a mission.
- [x] 12.1 Roadside life: ten kinds of stop beside the cafés and stations (`pois.ts`, `world/things.ts`): dhabas with string
  lights and lorries, tea stalls, bus shelters, shrines (chortens in the mountains, chhatris in the desert), markets,
  overlooks with a stickynotes board, lorry lay-bys, check posts, drive-in cinemas, great banyans. Kilometre stones that
  count down to the next city, power lines, a gate over each road into a city.
- [x] 12.2 Village life: a water tower, well, hand pumps, haystacks, a cattle shed and its cows, washing, swings, street
  lamps, name boards on the road, lanes and yards trodden bare; paperboxd's book-drop at some.
- [x] 12.3 Landmarks (`world/landmarks.ts`, shapes in `landmarkpieces.ts`), one in most 2.6 km squares, seen from the road
  and drawn to the fog: hill forts, lighthouses with turning beams, wind farms, observatories, radio telescopes, cliff
  monasteries, solar towers in their mirrors, brick kilns, closed mills, abandoned hill stations (a hotel, a stopped big
  wheel, two street lamps still lit), palaces on lakes by a causeway, temples in the rainforest, square stepwells, masts.
- [x] 12.4 Roads: avenues of banyan and flame trees over the road; lit, named tunnels through hills and viaducts over
  valleys (`world/earthworks.ts`); open-sided rock galleries on the passes; village lanes of red earth and of cut stones;
  dust and spray from the tyres (`trail.ts`), a sound for each surface and an echo in tunnels.
- [x] 12.5 Country and weather: farmland round the villages and on the plains (wheat, mustard, paddy, ploughed land,
  stubble, cane, pulses) with tractors, scarecrows, tube wells and haystacks; tea on the green foothills, its estates as
  landmarks; mist in the valleys at dawn, in the evening and after rain; dust on a desert's wind; hot roads that shimmer;
  salt flats (`world/salt.ts`), named and on the map: a crust in plates, brine that mirrors the sky (all over after rain),
  salt works, flamingos that fly up in front of the car; a cold desert in the dry mountains (after Ladakh and Spiti:
  bare violet and ochre slopes, chortens, mani walls); mangroves on muddy shores; a fishing coast (boats drawn up, nets,
  racks of drying fish, cheena nets) and dhows, trawlers and freighters under way, lit at night (`seapieces.ts`);
  butterflies by day and fireflies on summer nights (`flies.ts`); rivers that run low and stony in the dry season and
  brown and full in the rains.
- [x] 12.6 Cities, three (`world/cities.ts`, `late` in their themes; what stands about them in `world/towns.ts`, its shapes
  in `townpieces.ts`), each with its own houses, five or four stories and a card on the front page's list:
  - Kayalpuram, the harbour of spices (after Kochi): a lagoon with an open quay, cheena nets, houseboats, a ferry, spice
    stalls, a basilica, and a port with cranes and containers across the water.
  - Kurinji, the city in the tea (after Shillong and Munnar): pines in the streets, lakes with swan boats and a bandstand,
    a church whose clock is slow, a tea factory.
  - Lavanpur, the white city on the salt (after Kutch): round huts, embroidered gates, a clock palace, camels and a camp of
    tents and fires out on the salt.
- [x] 12.7 The journal (J, or its button in the map's travel log): every place found, by day, with a line on each
  (`journal.ts`), above what the cities have told you; a click shows the place on the map, where a gold star stands over
  each. Landmarks and salt flats are found now too, from the road beside them. The drive waits while it is open, unless
  autodrive has the car.
- [x] 12.8 The world's most beautiful landscapes, each by the existing city whose country suits it (the user, 2026-12-30,
  while 12.5 was being built: "Add all these as a part of the existing cities where it fits", with U.S. News' gallery "The
  51 Most Beautiful Landscapes in the World"). 52 places (`WONDERS` in `world/wonders.ts`; their ground, water and pieces
  in `world/wonderland.ts`), named in the world's own manner, 0.3 to 5 km from their city's ring, seen from the road:
  - Gulabgarh (desert): Haathi Buttes (Monument Valley), Gulab Canyon (Grand Canyon), Sandhya Rock (Uluru), Lal Tibba
    (Sossusvlei), Chandni Wadi (Wadi Rum), Chhatri Stones (Bisti Badlands), Sona Parvat (Mount Toubkal).
  - Himmarg (snow mountains): Mahashikhar (Denali), Neelam Jheel (Lake Louise), Trikona (K2 and the Trango Towers), Teen
    Behnein (Grand Teton), Teen Stambh (Torres del Paine), Phoolon ki Ghati (Valley of Flowers), Himkalash (Mount
    Rainier), Vyas Shila (Pulpit Rock), Naag Shikhar (Mount Pilatus), Panna Taal (Lake Tahoe), Rajat Taal (Queenstown),
    Barf Khadi (Glacier Bay).
  - Sutanuti (fog, a cold coast): Sanyasi Rock (Skellig Michael), Daitya Setu (Giant's Causeway), Naag Tat (Rhossili Bay),
    Kaal Shringa (Vestrahorn), Mukut Parvat (Kirkjufell), Devdar Dweep (Mount Desert Island), Nav Bhoomi (Terra Nova),
    Teen Ghati (Three Gorges).
  - Saptadweep (monsoon): Naag Khadi (Ha Long Bay), Keel Rock (James Bond Island), Megh Stambh (Zhangjiajie), Megh Garjan
    (Victoria Falls), Harita River (Li River), Yugal Shikhar (the Pitons), Jal Kanth (Milford Sound), Geru Canyon (Waimea
    Canyon), Godhika Dweep (Komodo), Hansti Dhara (Laughing Waters), Jharna Marg (Road to Hana).
  - Prakashi (ghats): Shwetpuri (Santorini), Shwet Ghat (Scala dei Turchi), Neel Lagoon (Ölüdeniz).
  - Udyanapuri (gardens): Sopan Taal (Plitvice), Jamuni Khet (the Luberon), Indradhanush Kund (Yellowstone).
  - Indrapuri (sea, airport): Lehar Atoll (Laamu), Pravaal Reef (Great Barrier Reef), Shankh Tat (Whitehaven), Aaram Tat
    (Grace Bay), Rangoli Atoll (Rangiroa), Sui Dweep (Funafuti), Resham Caye (Silk Caye), Tara Giri (Mauna Kea).
  - Already here: Salar de Uyuni (12.5's salt flats, Flamingo Rann the nearest to Gulabgarh) and the Hawai'i Volcanoes
    (Agnidweep).
  The page itself would not open to the tools; the list is Yahoo's copy of its 2018 edition and the names that searches
  confirm on the July 2026 one. At most one entry (said to be in Brazil) may be missing: ask the user.

Notes:
- Everything put down is a `Thing`: a kind, a place, a way it faces, a size and a number of its own. A kind is one shape
  built from flat-coloured solids (`shape.ts`), one material draws them all, and each kind is one draw however many tiles
  it stands in (`things.ts`). A new kind is a function in `pieces.ts` and a word in `KINDS`.
- Lamps are not lights: the light they throw is worked out as a shape is made (`Shape.lamp`) and laid on the ground as a
  pool. Beacons, a lighthouse's beams and smoke are one draw each. Shapes are made in `shapeworker.ts` as the game loads.
- A landmark levels its own ground (`Level`) at every detail; villages are chosen before it and never move for it. Placing
  one takes some 40 ms, so the workers do it and tell the main thread with each tile (`told`).
- Nothing the world had before has moved: cities, roads, cafés, villages, farms and six days of Today's drive compared
  on seed 1, 28 km square.
- Cost on the M4 Air at Medium (2880×1620): 0.1 to 0.2 ms of a 6 to 9 ms frame at a dhaba, a village at night, an avenue,
  a fort, a wind farm and a hill station (12.1 to 12.3); tiles take 30 ms to build (24 before). All of 12.1 to 12.5 so far
  against the commit before it, same spots, turn about: +0.5 ms by farmland and on a village lane, +0.3 at a tunnel's mouth,
  −0.9 in a tunnel, −0.4 in a gallery; farmland and mist by themselves nothing that could be measured; +0.35 ms of script.
- Works: where a tunnel or viaduct is chosen the land beside the road does not fade as it does elsewhere, so the road goes
  through the hill or over the valley. Choosing takes ~17 ms a road, so the workers do it and tell the main thread.
- Farmland (`world/farmland.ts`) is one code a grid point: the crop, its shade, and by its sign which way its rows run. The
  ground shader draws the rows (`ROWS` in `terrain.ts`, the fourth part of a tile's colour; its negative values are free,
  meant for salt) and `grass.ts` the blades on them.
- The ground is drawn in the mirror's pass too, so its material must never read the mirror (WebGPU refuses the frame):
  flooded paddies reflect the sky alone.
- Mist lies on a valley's floor and thins upward (`lying` in `daylight.ts`); `layOf` and `airs` in `main.ts` say where and
  when, and set the dust and the shimmer.
- Salt flats: the one thing that changed the old world. Heights within 1.4 km of a flat come to its level: 135 of 5411
  roads near seed 1's start stand at other heights (on the same courses, less steep than before), and 8 of Phase 12's own
  landmarks beside them moved. Everything else is where it was (compared 2026-12-30, seed 1, 28 km square).
- The new cities are placed after the tracks, the airport and the railway (a second pass of `placeCities`): the seven old
  ones, their streets and houses, the tracks, islands, railway and farms are where they were, and all that went or came
  lies within 3 km of a new one (seed 1). Today's drive picks among ten cities now, so its city days changed (5 of the 28
  from 2026-12-31).
- A new city costs what an old one does: 6.0 to 6.5 ms a frame at Medium against Prakashi's 6.3 to 7.0, turn about.
- A landscape's ground may lie at most 20 m over the road before it (`RISE` in `wonders.ts`): from farther down one saw
  only the bank it stood on.
- Old flaws found on the way and fixed, all there before Phase 12:
  - Ground farther than some 90 m was white noise instead of texture (unset derivatives in `surface()`, `streaming.ts`: a
    TSL variable first used inside a branch is set only there). The fix gives back 0.2 ms.
  - On WebGL2 far trees never showed: three makes a target's mipmaps before it resolves its samples (`plants.ts`).
  - Some 60 roads of seed 1 ran on past a node by the sea, found no coast ahead and ended nowhere, a few in a wall of 120%
    and more. How a road goes on from such a node is now in one place (`onward` in `nodes.ts`), for the roads and for the
    landscapes that look for a place beside them: it ends at the node if other roads meet there, else bends to the coast.
- Landscapes (12.8) stand in the road-free middles of the grid's squares, in the sea or on the shore; found from the grid's
  nodes alone, so every thread knows them from the start and no road, river, village or field moves.
- Checked 2026-12-30: works, lanes, crops and tyre dust on WebGL2 and in rain, autumn and snow; phones only as a small
  touch screen at Low on the Mac. What that turned up, all fixed: snow now lies on lanes but for their wheel tracks, and no
  slush lies where no snow does; nothing grows up through a gallery's pavement; and the walls (next line).
- A car scraping along a rail, wall or parapet used to stop dead at the joints between its pieces (166 of 341 test runs;
  now 0 of 324). Their colliders are the two upright faces alone, welded, one mesh a run (`addWalls` in `physics.ts`, for
  every row of wall in the game). Rows of boxes catch a car at each end; Rapier's internal-edge flag does not cure that
  while the pieces have tops or ends.
- Cost of all of Phase 12 against the commit before it, same spots, turn about (Medium, before the far ground's fix gave
  back 0.2 ms): +0.1 ms in the cold desert, +0.8 by the ships, +0.9 on a salt flat, +1.0 at Haathi Buttes and Megh Garjan,
  +1.3 to 1.6 at the start, +1.8 at Neelam Jheel. Autodrive with PAFE and echo live holds 60 fps at night in the woods
  and in Kurinji. The land's plan (cities, tracks, landscapes) takes some 290 ms to work out on each thread (170 before).
- Checked 2026-12-30, on WebGL2 too: the three cities by day and night, rivers, cold desert, mangroves, boats, flies, far
  woods and ground; the map; 154 tests.
- Not checked: the new sounds by ear; a real phone.
- Everything is shaped in code, for the user to judge; any piece could be replaced by a picked model.

### Phase 13: space (approved 2026-12-30, built 2026-12-31, awaiting review)

From Open Road by rocket to the planets, the stars, a black hole and back. Real: gravity, orbits, where the planets are
today, air and entry heat, bent light, slowed time, the star and galaxy catalogues. Invented, only these: an engine that
pushes 1 g for days, the wormhole maker, what lies past the singularity, and a station that always comes by just as a ship
gets to orbit (`meet` in `bodies.ts`; a real one would take hours to catch). This drops the rule of 2026-11-28 that no other
game lives inside the drive. Computers only. Everything is in `src/space/`, loaded when a rocket is boarded; the drive waits.

Try it: `?play&place=launch` (stop on the yellow box, F), or straight out there with `?play&space=mars` (any id in `bodies.ts`,
the station's `chakra` too,
or any name on the star map: `space=kaal`, `space=crab`, `space=betelgeuse`, `space=andromeda`; `space=shelves` for the end).

1. Proof (done 2026-12-30, not kept): timed on the M4 Air at 2880×1620: the air 3.7 to 6.8 ms, the black hole 6.0 to 6.3 ms,
   against PAFE's 11.7. The library named in the plan, `@takram/three-atmosphere`, does only the Earth by its own README, so
   the air is ours (`air.ts`): no new dependency.
2. Launch and return (2026-12-31): the launch site (`src/world/launch.ts`, `src/launchview.ts`), 3.4 km from the start,
   on the coast north of the first road; the count, the climb into the cloud and the way home (`src/voyage.ts`); flight
   (`flight.ts`, pure and tested): one Newtonian ship, air with drag and heat, an autopilot that goes up, across, round and down.
3. The solar system: 38 worlds (`bodies.ts`), where they are today, each with its own air and ground (`globe.ts`, `ground.ts`). Saturn's
   rings are ice you can fly among (`rings.ts`), and one moonlet stands in for the propellers Cassini saw there.
4. Wormholes (2026-12-31): a tank that fills in three minutes, faster near a star; M is the star map (`starmap.ts`, `atlas.ts`),
   H opens one to the place chosen, or to the star the nose is on. The other side is seen in its mouth before you go through
   (`wormhole.ts`, after James and others 2015). 119,625 stars, 6,445 planets known round them; a star with none known gets
   some from its number, and its note says so (`systems.ts`).
5. The black hole (2026-12-31): Kaal, 100 million Suns, in the heart of Andromeda; its light is followed ray by ray through
   Kerr's space (`hole.ts`; `kerr.ts` is the same in plain numbers, tested), outside and inside. W and S go down and up a turn
   at a time to the last stable orbit, where an hour is seven years at home; hold W there to let go (`plunge.ts`). Three real
   ones too (Sagittarius A*, Cygnus X-1, Gaia BH1): the light ones tear the ship apart first, as they would.
6. The shelves (2026-12-31): past the end of the fall, the travel log as books in four directions (`fourth.ts`, pure and tested;
   `tesseract.ts` draws it): Q and E go along a shelf's hours, Space pushes the book out, and the drive begins again on that
   road at that hour of that season.
7. The rest of the sky (2026-12-31): 43,535 galaxies where 2MRS measured them, each to be entered (`galaxies.ts`, pure and tested;
   `whirl.ts` works out once what each looks like from where the ship is). A wormhole comes out by a star over its disc; its own
   stars and the black hole in its middle are on the map's second tab, and the third shows the walls and rooms the galaxies near
   us make. Three pulsars (the Crab, Vela, B1919+21), by hand like the black holes. At a star of more than eight Suns N runs its
   clock on to its end (`nova.ts`, pure and tested; `burst.ts` draws the wreck and the beams): the ship watches from a quarter of
   a light year, then goes in to what is left; a wormhole from there comes back to now. Nothing large on the screen flickers
   faster than about twice a second: a pulsar that turns faster is drawn as the two cones its beams go round.
8. Finish (2026-12-31): all sound is made as it plays, no files (`sound.ts`): the engine through the hull, the
   air by its real pressure, a pulsar at its real rate, a tick for every day that goes by at home at the last orbit, and an organ
   that plays our own chords. E turns the music off and on, V all sound; every key is on the card (Esc). Trips are stamped in
   the travel log.

   Measured on the M4 Air at 2880×1620, Medium: seven minutes at Mars, mostly low over it, then Kaal and the Crab, 60 fps with no
   late frame at full scale, the GPU at 7 to 10 ms a frame (95 of 100 frames under 11.5; PAFE's limit is 11.7). A wormhole takes the
   scale to 0.75 while it is open; the first one of a visit drops about eight frames as the black hole's shader is made. The
   whole way (launch, orbit, Kaal, the fall, the shelves, a road again) was played by keys in one go, about five minutes; the
   launch, the landing and one of each kind of place were also seen on WebGL 2. Not heard by anyone yet, nor tried on another machine.

9. The station (2026-12-31). Of three looks for the ship (Figma "puzzlecafe — ship", GMpFtDJ8XCkogu8ffplWME) the user kept all
   three: the wheel, Chakra, is a station, and the other two, Hamsa and Garuda, stand on it. It is 136 m across and 420 km up.
   The wheel turns once in 16.3 seconds, which makes weight as at home on its floor; the hub and the deck on it stand still, so
   that a ship can land. A launch goes there: the booster, orbit, the station coming up out of the dark, and down on to the deck
   by itself (or by hand; a slow touch pushes the ship off, a fast one breaks it). There 1 and 2 choose the ship, W or R lifts
   off, Q goes home, M anywhere else. The pad at home shows the ship last flown. Numbers in `chakra.ts` (pure, tested with
   `flight.ts` in `chakra.test.ts`), the picture in `station.ts`. Both ships fly the same.

10. Fixes after the checks (2026-12-31).
    - High: the booster had no flame (a `fragmentNode` writes one target, and High draws the drive into two). Smoke, dust and
      near rain wrote over the normals that ambient occlusion reads, which left hard-edged dark boxes on the pad and black
      raindrops; they blend now.
    - WebGL 2: the Earth from the station was flecked and banded. Depth there goes from −1 to 1, so one step at 420 km was some
      60 km; worlds and rings now write their own (`reversed` in `globe.ts`). Its GPU timer read twice too much, and PAFE held it
      at 30 fps and half scale; without that timer it holds 60 at full scale (1440×810).
    - Space stayed at half scale for 25 s after a launch's smoke. PAFE now keeps separate levels for the drive, a launch and
      space. By the player's way on a 3840×2160 screen, 60 fps in space: Medium at 2880×1620 (was 1440×810), High at 2304×1296
      (was 1920×1080).
    - The loading screen stays until frames come: `?space=` on High froze for 13 s after it.
    - Loading. The loading screen waited for every shader in the game, some 165, and `compileAsync` made them for the canvas, not
      for the pass the drive is drawn in, so all were made twice. It now waits for what the first view shows; the rest are made
      as things come into view (`src/shaders.ts`), one at a time with rests between, and a thing whose shader is not there yet is
      left out of the picture until it is: a few frames, far off as a rule. The warm-up is gone, and a new kind of thing needs no
      sample in it. By the rocket on WebGL 2 (Medium, 1440×810, M4): 45 → 10.5 s the first time (macOS keeps the compiled
      shaders), 10 to 14 → 3.5 to 5 s later; High at twice the pixels 13 to 14 → 4 to 6 s later. WebGPU the first time: 31.5 →
      6.5 to 9 s. PAFE is not shown the frames that shaders took time of (`shaders.busy`): it would take them for a slow
      processor and halve the frame rate.
    - The climb. During the count space's first picture is drawn under the drive's, with everything on the way up in it, until
      nothing is missing from it. The count holds at seven until then: about 3 s the first time, a second or so later. On WebGL 2
      the climb stopped for up to 4.1 s the first time and 0.4 s later; from ignition on there are no stops now, on Medium and
      High, there and on WebGPU, nor with the processor slowed 2.5 times (it lost 1.4 s of the climb there).
    - Found on the way: things of a plain material kept the mist and the darkness there were when they were first drawn
      (`daylight.ts`: its uniforms go out with every drawing now); smoke hung still over the landing pad after coming home;
      another car from the garage remade every shader, a stop of 0.7 s (three makes them anew when the lights change order).
    - Traps: a light added, taken away or moved to another place among the scene's children remakes every shader. Something
      additive that is dark must have an alpha of 0 too, or what is behind it blooms.
    - Left: the first time ever on WebGL 2, single stops of 0.1 to 0.2 s as new kinds of things come into view, and in the count
      (Metal finishes a shader when it is first drawn with). On High FXAA rubs out nearly all the stars at night, as it did
      before.

Asked for by the user on 2026-12-31, in the order they are being built:

11. [ ] The ship's car, for every solid world: roll it out where the ship has landed, drive it, fly it on thrusters, come back and
    leave. All its physics is real (each world's gravity, grip from the weight on the wheels, springs, that world's air, heat,
    dust that falls in clean arcs where there is no air; fast enough on a tiny moon and it is in orbit); only its engine is the
    ship's invented one. Of three looks (Figma "puzzlecafe — space car", QgOpwedaWECqHRZlNQciIf; `art-src/space/car/`) the user
    picked the wedge; Tripo H3.1 detailed in Weave made the model (68 credits, 14 left). To be tried on the Moon, Mars, Titan, a
    tiny moon and the Earth.
12. [ ] A larger Akashganga Launch Centre ("bigger in area ... more offices and research labs and everything that is there in a real
    like isro or nasa").
13. [ ] The Earth and space as one place, "critical": from the pad to orbit with no cut, no loading screen and no jump. The ground and
    the site stay in sight and shrink; cloud goes by the ship; the sky darkens and the stars come out with height; the Earth's
    curve and blue edge appear bit by bit; Chakra comes up and can be docked at. The same the other way: the Earth grows, the
    air heats the ship, clouds and land come up, down on the pad and back in the car. Kept through it: the world's seed, the
    car's place, the hour, weather and season, map pins and finds; the ship's place and speed, the worlds' places, the station.
    Position and velocity carry over exactly; detail by height; no stalls for shaders or files; PAFE goes on working.
14. [ ] A planetary journal, "high": a dark, quiet atlas. Sections: the solar system (planets, moons and asteroids visited, first and
    last visit, how often, time spent exploring, where landed), stars (class, distance, known planets, first found), galaxies
    (name, catalogue number, distance, first explored). A world's page: kind, what is known of it, its picture, found or not,
    first and last visit, visits, landing places, time on the ground, gravity, air, conditions, saved places. An overview of the
    system with its orbits, a list with filters and sorting (date found, kind, visits), a history by date, saved landing places.
    Worlds not yet visited show as undiscovered. Visits and landings are written down by themselves; a landing place can be
    marked, and gone back to, from the journal. Kept in the browser, no account needed, one entry a place by its catalogue id,
    apart from the terrain; syncing through accounts comes later.
15. [ ] Put off by the user on 2026-12-31 ("keep the current one, we will work on it later"): new panels, buttons and map, "artsy not
    bland". Three looks were made and shown, each as the map, the space readouts and the drive: painted (gouache), miniature, cut
    paper (https://claude.ai/artifact/SjnzcammMn9u5P6HUMAuBQ). None is picked. Until then everything new keeps today's look.

What it moved on the ground: the launch site stands where the farm nearest the start was, and Durgapur Wind Farm is where Chitra
Array was.

Data and credits (`art-src/space/README.md` has each file's source): planets' maps from Solar System Scope (CC BY 4.0) and
NASA/USGS; stars from HYG 4.1 (CC BY-SA 4.0); planets of other stars from the NASA Exoplanet Archive; galaxies from 2MRS.
The first two must be named on the site.

### Not planned
Photo mode, interiors, multiplayer, shared sticky notes. No traffic and no traffic lights, by
decision (the chase mode's police are the one exception, and only when it is on).

## Next steps
- Driving physics (the user, 2026-11-29): at speed the car can't take a turn without slowing almost to a stop. Wanted:
  better brakes and drifting, toward race-car and F1 handling (trail braking, a tyre slip curve with a progressive limit,
  weight transfer, handbrake and power-oversteer drifts, downforce that grows grip with speed for an F1-like car). To
  plan in its own session: measure first (cornering speed on a given radius, stopping distance from 100 km/h), keep
  autodrive and the physics tests working. Measured 2026-11-29 (tests in `physics.test.ts`): the tyres are not the
  limit (a 40 m circle held to 88 km/h, 1.51 g); the keys are: their speed cut (`keyedSteer`, ×1/(1+(v/12)²) on top of
  the car's own `steerLock`) leaves a held key at 100 km/h 0.85 g, a 91 m radius (7 m at 30 km/h, 45 m at 80, 173 m
  at 130). Brakes give 0.62 g: 62.6 m from 100 km/h. Rapier's friction never lets go (sideslip ≤ 2°: at the cap the
  car scrubs), so no drift is possible. Built 2026-11-29 (not yet felt by the user): Rapier keeps the springs (per-wheel
  load, so weight moves under braking and cornering); its tyre friction is off and each tyre's force is ours: a slip
  curve peaking at 7° and easing to 81% sliding (`tyre`), drive and brakes in one friction circle per wheel, brakes
  like ABS by axle (by wheel, the loaded outer wheels braked hardest and straightened the car), rear-wheel drive,
  Space (pad B) the handbrake, downforce 4.3·v² N, a lock that follows the grip (`steerLock`, shared with autodrive;
  the keys' speed cut is gone). The centre of mass went down to 0.35 m: at the new grip the car rolled over. Now:
  23 m from 100 km/h, a held key 1.7 g at 90 km/h, a 40 m circle 96 km/h, a 150 m circle 225 km/h on nitro (148
  without downforce); trail braking turns the nose in, the handbrake drifts. Power oversteer needs nitro: 60 kW
  cannot break the rears loose (a bigger engine is one constant, if wanted). Touch has no handbrake yet. Drift toned down the same day (the user: "drifting too much"): the rears grip 2% more, the
  rear axle brakes 70% of its share, the handbrake locks 60%. Braking into a bend on part of a key: 17° of sideslip
  → 5° (half brake 33° → 16°); a 0.3 s handbrake tap at 60 km/h 119° → 54°; nitro at the limit 71° → 65°. Rears 5%
  grippier calmed braked turns to 2–5° and all but ended trail braking, so not that.
  The paddock café stood on the access lane at Summit Ring: roads.ts lays the lane from the site's middle, track.ts
  assumed it square to the circuit (26° apart there). Both now take `accessLane`; the café and bookstore stand 65 m
  in and 30 m off the lane (`paddock`, tested clear of every road).
- PAFE (its section above Phase 5): the whole-chain scale and the second proof done 2026-11-29: PAFE leads the old
  governor (smoother in both passes; GPU clearly in one, within noise in the other), BD-GPU −3.0% and −5.7% against
  fixed settings (−10 to −15% at the default headroom), frames on time 99.9–100%. Next: the user decides on deleting
  `?pafe=off`; watts (`sudo powermetrics`); then its own repo.
- The backend (7.1) is live, 2026-11-29: accounts by Google or emailed link, results synced, the archive. The 7.2
  and 7.3 backends are built, puzzlecafe's deployed 2026-12-02; puzzlecafe's topic pages and stickynotes' consent page
  and connected apps built 2026-12-02 (not deployed). Phase 7 waits on the user's keys and deploys (7.3's last item).
  Then the calm games (6.5), one at a time, each lighting up its card on the front page (built 2026-11-28): Killer
  Sudoku, Nonogram, Bridges, Word Ladder, Crossword, Loop, Kakuro and Solitaire done 2026-12-02: the list is built. Then Topic of
  the day (7.2).
  The front page's final scene art (Figma candidates) when the user wants it.
- The look (Decisions, "The look: natural and textured"): steps 1–4 done 2026-11-28; next, step 5 (road).
  Measuring note: Chrome uncapped (`--disable-frame-rate-limit`, `?fps=max`) gave 18–135 ms for grass that costs under
  1 ms; capped at a 2× device scale (4320×2430, GPU-bound) with the meshes toggled inside one page gives steady figures.
  Back-to-back runs heat the fanless Air (frames drift 18 → 30 ms): switch the cases in short paired rounds and let it
  cool a few minutes first.
- The drive's controls, 2026-11-28 (the user: drop the journal, `[ ]` and other clutter from the card; time and seasons
  from a panel like slowroads' instead of keys; "slowroads feels smoother when I am driving"). The controls card lists
  12 keys (drive, steer, nitro, autodrive, refuel, map, garage, chase, camera, radio, back on the wheels, the card) and
  "Mouse: time, weather, season". The panel (`createPanel` in `hud.ts`, `#panel` in `index.html`) slides up along the
  bottom while the mouse moves and goes 3 s after it stops unless the pointer is on it: ◂ ▸ for time (an hour a step),
  weather and season, and buttons for endless fuel, sound and a link to here. T, N and G are gone; J, K, `[ ]`, Z, V
  and L still work, unlisted. Smoothness: in headless Chrome autodrive runs at an even 16.7 ms a frame with no
  measurable camera jitter, so the difference is in driving by keys: they went straight to full lock (15° at 80 km/h,
  far past the tyres' grip), so a tap twitched the car into a slide and the camera swung with the car's raw yaw. Now
  the keys' steering eases in and out (~0.15 s) and asks for less lock with speed (`keyed / (1 + (v / 12)²)`, a fifth
  at 80 km/h), and the camera follows a heading eased from the car's (~0.3 s), its target kept above the ground so it
  rises ahead of bumps instead of jumping. Autodrive, gamepad and touch steer as before. Not yet felt by the user; a
  headless key-tap test could not drive the car (Playwright's keys did not reach it).
- Friendlier controls, 2026-11-29 (the user: a friend flipped the car and could not remember the key). A car on its
  roof or side (up vector y < 0.3) and below 2 m/s shows "Upside down: press R to flip back (or wait)" after 0.5 s and
  rights itself at 3 s (phones too). The controls card no longer goes: 12 s after the first key (it used to count from
  load, so a slow load used it up unseen) it shrinks to one line, "H Esc controls", bottom right; Esc opens it when
  the map is shut. Checked headless (car flipped through `puzzlecafe.car.body`).
- Cars, checked 2026-11-28 (the user: cars like slowroads' "if that brings smoothness and clear graphics"): the coupe
  (GLB) is 55k triangles, 5 draws (and 5 shadow draws), a 2048 colour map and three 1024 maps, and costs ~0.7 ms at
  4320×2430 (noisy, a hot machine), so a simpler car could save at most that. Simple is not cheap by itself: the old
  procedural car (`createCarModel`, 2k triangles) costs more in the same run (37 draws, clearcoat paint; ~2.8 ms). At
  road distance the coupe reads crisp. So no switch for smoothness. Lead, not yet measured cleanly: two spot lights are
  in the scene all day at intensity 0 (the headlight, and chase's helicopter searchlight, added even with chase off),
  and three.js lights every lit material with each whatever its intensity; worth an A/B (the searchlight only during a
  chase; both light sets compiled up front and the headlight dropped by day).
- Fixed 2026-10-27, the car "flying and then suddenly falling" (the user): `modelCafe` read the model's bounding box
  after `applyMatrix4` had remeasured it in metres, in place, so the terrace collider came out 15 times too big: an
  invisible slab 178 × 1.1 × 162 m over the spawn, which the car drove along and then dropped off. Same slip put the
  garage cars' headlight at the wrong spot. Also found with it: each tile's fixed body took mass from its props' and
  trunks' colliders (density 1), and Rapier's vehicle reads the ground body's own mass for grip, so the ground was
  slippery wherever a tile had props: parked cars rolled back down ramps, and grip varied tile to tile. Tile colliders
  are now massless (`addFixed` in `physics.ts`; the slope test covers it at 22% on a tile with props). Autodrive's lane
  keeping tightened with it (median 2.03 m, 95% within 2.05 m). The car is now set down 0.9 m up, not 1.2.
  `?debug` exposes `camera`, `car` and `physics` too.
- Fixed 2026-11-01, reverse too weak to back off a tree on a downhill (the user: "it goes very slowly, the back should be
  strong enough too"): reverse pushed 2,500 N against the engine's 6,000, and on a 22% slope gravity alone pulls ~2,530 N,
  so the car slid instead. Reverse now has the engine's force (scaled by `power`, as the police cars' engines are), still
  capped at 8 m/s; a test backs the car 6 m or more up a 22% slope in 3 s.
- Commit the passes, the garage, the station, these fixes, the 2026-10-30 look work, the 2026-10-31 frame pacing fix and
  Prakashi (everything before them is in `a7b4422`); `art-src/cars/*.glb` and `art-src/cafes/*.glb` are 8–9 MB masters.
- Phase 2, the gaps to the concepts (see its exit check). First passes landed 2026-10-27, each to be judged against the
  concepts by the user:
  - [x] Cafés and hoardings close to the road: cafés 18 m from the centreline (34 before), so the terrace ends 3 m past
        the asphalt as in C1; hoardings 11 m (16); both pushed out by a wider road's extra half width. A POI's own road
        must now be its nearest and the back half of its pad clear of others (`pois.ts`); café and fuel signs find the
        road through the shared `SETBACK`. Same number of POIs (24 cafés, 25 stations in a 10 km square on seed 1).
  - [x] Smaller junction patches: `half + 0.5` (was `+ 2`), so no disc bulges past the far edge of a T.
  - [x] Planting up to the road: a band of shrubs 3 to 9 m off the asphalt on the 3 m ground-cover grid, thickest by
        the sea, none in desert or mountains (no colliders).
  - [x] Road lamps: street lamps (sign kind `SIGN_LAMP`) every 30 m out to ~105 m either side of each café and station,
        on its side, arms over the road, lenses lit at night; ~8 per POI, one merged steel mesh plus a lens each
        (~+45 draws near a café). No real light pool on the road yet.
  - [x] Cliffs and a coast road high above the sea. Done 2026-10-30 (`baseAt` in `fields.ts`): the coast road stands
        above the land's slope by a sea cliff (`CLIFF` 46 m times the cliffs field, now at a 6 km scale) plus the swell
        where it is up. The land rises to it from a beach (the first 12% of the shore-to-road distance, `BEACH`) as
        u^1.6, steepest just below the road, so beyond the wall the ground falls away; behind the road a hillside rises
        60% more over about a kilometre (`HILLSIDE`). Where the shore is close the rise is capped at 1.5 m per metre of
        that distance past the road's 12 m strip (`CLIFF_SLOPE`, `SHOULDER`): the old cliff rose in the first quarter
        of it, a 69° wall at the spawn that read as a striped concrete dam. The distance, COAST_C / |∇C|, comes from a
        cached 32 m lattice. Coast road heights: median 17 m, p75 51, p90 59; its grades p99 7.4%, max 10% (were 9.2,
        11.7). The road's strip meets the land over 7 m (`BLEND`, was 14), so the slope starts at the wall. Cafés and
        hoardings take the sea side only where the land there is within 4 m of the road (`pois.ts`).
        Rock: the ground shader also judges steepness per triangle (from screen-space derivatives), so a cliff one tall
        triangle wide in a far tile is rock lit by its own facet, not a blend of the grass above and the sand below;
        gullies from noise over the ground plan (it runs straight down a face), blotches, and a procedural bump near
        the camera. They replace the level strata (the 2.2 note: stripes). Warmer limestone; red rock in the desert
        through a per-vertex `arid` attribute. Maquis clings to coastal slopes up to ~58°, plants sink into slopes, and
        boulders sit in the surf.
  - [x] The midday sky's deep blue and cumulus. Done 2026-10-30 against C3 (found in an old scratch folder; C3 and C5 are
        now in `art-src/concepts/`). The visible day sky is painted with C3's measured colours, (146, 186, 224) at the
        horizon to (64, 132, 226) overhead, given as the scene colours that ACES, the sRGB encoding and the CDL grade
        turn into exactly those (`SKY` in `daylight.ts`, the chain inverted once, divided by the exposure): ours now
        lands within a few levels. The sun's disc stays; clear weather no longer greys it. Cumulus: bigger heaps down to
        the horizon, cauliflower edges, grey cores, the side toward the sun lit. The sea reflects the environment tinted
        toward that blue by day (`seaEnvironment`, back to plain by sunset, so the gold still glitters) and its long
        waves stop tilting far out, so it reads deep blue, not a pale striped pool. Summer grass is a darker olive with
        golden dry patches over most of it.
  - [x] Villages on the hills. Done 2026-10-30: `world/villages.ts` puts at most one in each 2.2 km cell (55%), on the
        coast's or the country's hills (of six spots, the one standing highest over the land 140 m around, nearer the
        sea the better), 70 m or more from roads. 16 to 44 houses within 24 + 1.9 per house metres, along the contours
        with the front downhill, clear of roads (18 m plus the footprint), POIs and each other, on slopes up to 0.5;
        one to three floors, taller in the middle. `houses.ts` is one instanced shape and shader, like the plants:
        plaster in five tints, a stone plinth for slopes, a low terracotta gable roof, windows with green or blue
        shutters, some lit at night. Every tile carries its houses at every level of detail (on its own grid's ground at
        the footprint's high corner), so villages show on far hills; near ones have colliders and plants keep clear.
        14 villages in a 20 km square around the spawn, 5 to 15 ms each, once per worker. Tested: the same every time,
        on land, clear of roads, nothing growing through them.
  - [x] Junctions, fixed 2026-10-30 (seen 2026-10-27: where arms leave a junction close together, e.g.
        `?play&at=-2559,-215,0`, `2686,-510`, they overlapped at different heights and the terrain buried one ribbon in
        2 m steps). The cause: `ease` pinned a road's ends to the land's raw height and blended toward the average
        linearly, so arms left a junction at the land's raw slope (p90 14%, max 41% within 40 m) and overlapping ribbons
        differed by up to 3 m (34 of 100 junctions over 1 m). Now each end keeps the junction's height for 20 m (at a T,
        the coast road's height beside each point, by Newton steps onto the contour), then eases onto the average over
        140 m. Junctions over 1 m apart: none (the worst 0.6 m, on a 9% coast road, under the patch); grades within
        40 m: p90 3.3%, max 13.5%; inland roads' steepest 46% → 33%.
- Generated 3D for the rest of the world (the user, 2026-10-26: cafés, stations, pumps, bookstores, signs, roads and
  trees "that accurate too"). Image-to-3D suits the four café variants, the station and its pumps, a bookstore, and a
  few hero trees near the road at a low face limit (the plants stay procedural further out, for wind, seasons and
  instancing); signs and roads stay procedural (crisp graphics; ribbons that follow the world's curves). Test café
  done 2026-10-26, the coast one: a studio shot with a blank fascia (`art-src/cafes/coast.jpg`; Figma file
  `lLdW6FA4HpbEjm0StKe8bz` node 1:2, as the second account cannot edit the art bible), then TRELLIS.2 on Hugging Face
  (`art-src/cafes/trellis2.py`, ~150 s, `HF_TOKEN` in `.env`; Weave refused, as agent runs need a paid plan): 143k
  triangles, one 2048 px PBR texture. `loadModels` (`props.ts`, awaited before the first tiles) swaps it in for the
  procedural coast café, measured once in `MODELS` (15 m a unit, from table height): the black glass panes are cut
  out for rooms of books and pendant lamps behind glass, the open middle bay's modelled room glows at night, the
  procedural sign sits on the fascia (its letters glow at night, no longer the whole board), two collider boxes.
  Softer than the Tripo cars up close (blobby plants, wobbly chairs) but it holds at road distance. The side window
  on its left wall stays black.
  Station and pump done 2026-10-27 (Trellis 2 in Weave, 30 credits each, on a third account): the station model
  (forecourt, canopy on four columns, shop whose glass shows lit shelves; the canopy's underside and the shop glow at
  night) measured in `STATION` at 20 m a unit, its islands now at ±4.6 m (`ISLAND_X`, which `atPump` reads), two
  pumps per island (`PUMP`, 1.8 m), the procedural FUEL totem; the shell is made non-metal (its map mirrored the dim
  horizon). `process.py` now packs cafés and props with gltfpack 1.3.0 (meshopt, quantized, float UVs; the loader
  unpacks them), and simplifies the pump to 25%: café 7.4 → 2.4 MB, station 1.5 MB, pump 0.9 MB.
  Bookstores are a new POI kind (`pois.ts`): halfway along countryside inland roads (roll 0.22–0.3, so cafés and
  stations did not move), 24 m back from the road, a 12 m pad, no road sign, a green "bk" badge on the map. Until
  their model is made they are the farmhouse café named "paperboxd books".
  Farmhouse done 2026-10-30 (TRELLIS.2 on Hugging Face, one clean run in 194 s): brick, a terracotta roof, three
  glass bays under a white beam, a timber deck; `MODELS.country` at 12 m a unit (tables 0.061 units over the deck), a
  room of books behind each of its three black panes, 2.5 MB packed. Every countryside café is now that farmhouse.
  Still to make, one a day on the free Hugging Face quota (generating and extracting each reserve 120 s of a ~210 s
  day; a failed call still spends it): the lodge and the desert diner (`art-src/cafes/{mountains,desert}.jpg`) and
  the bookstore (`art-src/props/bookstore.jpg`); each needs a `MODELS`-style entry, measured as these were.
- 3D queue, about two a day on the free Hugging Face quota (the user's call to buy more): the four cars left of 2.13
  (stealth, scanner, blower, hyper), then the lodge, the desert diner and the bookstore, then Prakashi's lamp boat
  (3.5b). The fastback (C2) and the white 70s coupe (C6) shots wait too.
- The user deploys the demo later (Vercel, like their other sites).
- Checking the look: comparison frames come from `?play&at=-251,619,-0.56&weather=clear&t=17.55` (C1), `t=12.5` (C3),
  `t=18.45` (C5), beside a café on a cliff stretch (the old `-3535,-207` spot is now a junction on low ground); a
  village from the coast road at `?play&at=1448,-885,-1.51`; the farmhouse at `?play&at=2623,-2060,-0.94`. Hitches: `?debug`, then read
  `puzzlecafe.slow` (each slow frame with its parts: drive, physics, world, camera, light, tiles, render).
