# Ground textures

CC0 (public domain), from Poly Haven and ambientCG, at 1K. `pack.py` packs each set (colour, OpenGL normal, roughness,
ambient occlusion) into one image, `public/ground/<layer>.avif`, and prints the colours `src/groundmaps.ts` keeps. The
ground, the road, walls and boulders read them as one texture array (`src/groundmaps.ts`, `src/streaming.ts`,
`src/plants.ts`).

| Layer | Source | Real size | Tiles every |
|---|---|---|---|
| `grass` | ambientCG Grass004: https://ambientcg.com/view?id=Grass004 | 1.4 m | 4 m |
| `straw` | Poly Haven grass_ground: https://polyhaven.com/a/grass_ground | 2.5 m | 4 m |
| `sand` | Poly Haven coast_sand_01: https://polyhaven.com/a/coast_sand_01 | 15 m | 8 m |
| `rock` | Poly Haven rock_face_03: https://polyhaven.com/a/rock_face_03 | 2.7 m | 8 m, and 64 m |
| `asphalt` | Poly Haven asphalt_02: https://polyhaven.com/a/asphalt_02 | 3 m | 4 m |
| `litter` | Poly Haven leaves_forest_ground: https://polyhaven.com/a/leaves_forest_ground | 1.26 m | 4 m |
| `moss` | Poly Haven forrest_ground_01: https://polyhaven.com/a/forrest_ground_01 | 2 m | 4 m |
| `scree` | Poly Haven river_small_rocks: https://polyhaven.com/a/river_small_rocks | 2.9 m | 4 m |
| `pebbles` | Poly Haven ganges_river_pebbles: https://polyhaven.com/a/ganges_river_pebbles | 2.16 m | 4 m |
| `mud` | Poly Haven brown_mud_02: https://polyhaven.com/a/brown_mud_02 | 1.3 m | 4 m |
| `snow` | Poly Haven snow_02: https://polyhaven.com/a/snow_02 | 2 m | 8 m |
| `strata` | Poly Haven cliff_side: https://polyhaven.com/a/cliff_side | 1.83 m | 16 m, and 128 m |

To repack: put each set in its own folder, named as its source (`diff.jpg`, `nor.jpg`, `rough.jpg`, `ao.jpg`; ambientCG's
as they come), and run `python3 art-src/ground/pack.py <folder>` from the repo root.

Tile sizes are powers of two so they divide a chunk (256 m): the floating origin jumps by whole chunks, and the
textures line up across a jump with no offset. Keep any new one to 1, 2, 4, 8, 16 … m.

`public/ground/*.jpg` are the first version's maps (Grass004, grass_ground, coast_sand_01, tiger_rock, asphalt_02); nothing
reads them any more.
