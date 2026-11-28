# Ground textures

CC0 (public domain), from Poly Haven and ambientCG, at 1K. Re-encoded with
`sips -s format jpeg -s formatOptions 78 -Z 1024` (colour) and `formatOptions 85 -Z 512` (normal maps; the rock's at
1024) into `public/ground/`. The ground shader in `src/streaming.ts` reads them.

| File | Source | Real size | Tiles every |
|---|---|---|---|
| `grass.jpg`, `grass_n.jpg` | ambientCG Grass004 (Color, NormalGL): https://ambientcg.com/view?id=Grass004 | 1.4 m | 4 m |
| `dry.jpg`, `dry_n.jpg` | Poly Haven grass_ground (diff, nor_gl): https://polyhaven.com/a/grass_ground | 2.5 m | 4 m |
| `sand.jpg`, `sand_n.jpg` | Poly Haven coast_sand_01: https://polyhaven.com/a/coast_sand_01 | 15 m | 8 m |
| `rock.jpg`, `rock_n.jpg` | Poly Haven tiger_rock: https://polyhaven.com/a/tiger_rock | 2.55 m | 8 m |
| `asphalt.jpg` | Poly Haven asphalt_02 (diff only): https://polyhaven.com/a/asphalt_02 | 3 m | 4 m |

Tile sizes are powers of two so they divide a chunk (256 m): the floating origin jumps by whole chunks, and the
textures line up across a jump with no offset. Keep any new one to 1, 2, 4, 8, 16 … m.
