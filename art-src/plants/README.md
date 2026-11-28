# Plant textures

`node art-src/plants/foliage.mjs` composes `public/plants/foliage.png` (1024², opaque PNG: red is luminance detail,
128 = its mean; green is the cut-out mask) from CC0 (public domain) Poly Haven maps at 1K. The plants
(`src/plants.ts`: crowns, boughs, scrub, bark, far billboards) read it; the game's palette sets the colour. The two
grass tufts are spare: the ground grass (`src/grass.ts`) is solid blades, as cut-out cards cost too much there.

| Cell (x, y, w, h) | What | Source |
|---|---|---|
| 0, 0, 512, 512 | broadleaf cluster: leafy twigs stamped round the middle | Tree Small 02 (leaves diff, alpha): https://polyhaven.com/a/tree_small_02 |
| 512, 0, 512, 512 | fir branch, stem at the bottom middle | Fir Tree 01 (twig diff, alpha): https://polyhaven.com/a/fir_tree_01 |
| 0, 512, 512, 256 | grass tuft, roots 4 px above the cell's foot | Grass Medium 01 (diff, alpha): https://polyhaven.com/a/grass_medium_01 |
| 512, 512, 512, 256 | a second grass tuft | Grass Medium 01 |
| 0, 768, 256, 256 | bark | Pine Tree 01 (bark diff): https://polyhaven.com/a/pine_tree_01 |
| 256, 768, 256, 256 | plain (detail 1, solid): parts that are only painted | — |
| 512, 768, 512, 256 | scrub: a low mound of small leaves | Tree Small 02 |
