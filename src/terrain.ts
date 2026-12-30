// Terrain tile vertices from a sampled grid: positions, normals and colours, and a skirt that hides LOD cracks.
// Pure (no three.js), so workers build it.
import { CHUNK, type Grid, RED, coldOf } from './world/chunk.ts';
import { LAVENDER, PADDY, TEA, cropOf, shadeOf } from './world/farmland.ts';
import { smoothstep } from './world/fields.ts';
import { ROAD_HALF } from './world/roads.ts';
import { PAINTS } from './world/wonderland.ts';

const SKIRT = 12; // m a tile's skirt hangs below its edge
// linear RGB
const SAND = [0.47, 0.4, 0.28];
const GRASS = [0.11, 0.19, 0.04]; // a rich green (was a pale olive that read washed out)
const DRY = [0.3, 0.28, 0.09]; // golden olive, late summer
export const ROCK = [0.36, 0.31, 0.25]; // warm limestone
export const GRAVEL = [0.215, 0.185, 0.15];
const MEADOW = [0.1, 0.18, 0.055]; // mountain grass
const SNOW = [0.8, 0.83, 0.88];
const DESERT = [0.6, 0.44, 0.27];
const BASALT = [0.045, 0.04, 0.042];
export const RED_ROCK = [0.48, 0.26, 0.16];
const JUNGLE = [0.05, 0.125, 0.03]; // a rainforest's floor
const FIRN = [0.7, 0.8, 0.88]; // a glacier's ice, and the rubble it carries
const MORAINE = [0.2, 0.195, 0.19];
const EARTH = [0.27, 0.2, 0.125]; // trodden bare: a yard, a path; red in the rainforest, stony in the mountains
export const LATERITE = [0.29, 0.125, 0.06];
// What the plots are sown with, by number (world/farmland.ts).
const CROPS = [[0, 0, 0], [0.42, 0.29, 0.075], [0.4, 0.35, 0.03], [0.12, 0.27, 0.04], [0.15, 0.09, 0.05], [0.38, 0.29, 0.14], [0.13, 0.22, 0.05], [0.07, 0.15, 0.035], [0.05, 0.15, 0.03], [0.27, 0.15, 0.46]];
/** How the ground shader draws a plot's rows: 0 no plot, then along, across, far apart and along the slope (tea, lavender), and a young paddy's, in water. */
export const ROWS = [0, 0.3, 0.5, 0.75, 1];
/** Which of those plot `code` has: half the paddies are young. */
export const rowsOf = (code: number) => (code === 0 ? 0 : cropOf(code) === TEA || cropOf(code) === LAVENDER ? 3 : cropOf(code) === PADDY && shadeOf(code) < 2 ? 4 : code < 0 ? 2 : 1);

export interface TileMesh {
  position: Float32Array; // relative to the tile centre
  normal: Float32Array;
  color: Float32Array; // and, fourth, which way the rows of a crop run (ROWS); below 0 a salt flat, −0.5 at its edge and −1 well on it
  /** Four 0–255 per vertex: COLD, ARID, TOWN and SOIL. */
  lie: Uint8Array;
  /** Four more: WOOD, VERGE, STRAND and ICE. */
  grown: Uint8Array;
  /** Four more: a landscape's rock (the square roots of its colour), and how far: to a half where the ground is steep, to 1 where it is not either. */
  hewn: Uint8Array;
  plot: Int8Array; // the plot each grid vertex is in, by its code (world/farmland.ts)
}
export const COLD = 0; // where winter's snow can lie (inland, not desert)
export const ARID = 1; // desert, whose rock is red
export const TOWN = 2; // how built up a city is, where it is paved
export const SOIL = 3; // sand (a beach, the desert) rather than grass
export const WOOD = 0; // under trees: litter and moss rather than grass
export const VERGE = 1; // a road's gravel shoulder
export const STRAND = 2; // by a river or a lake: a half at its edge, more out in it, less up on its shore (chunk.ts)
export const ICE = 3; // glacier

/** Grid vertices around a tile's edge, in order: 4·res of them. The skirt hangs from these. */
function perimeter(res: number): number[] {
  const m = res + 1;
  const out: number[] = [];
  for (let j = 0; j < res; j++) out.push(j);
  for (let i = 0; i < res; i++) out.push(i * m + res);
  for (let j = res; j > 0; j--) out.push(res * m + j);
  for (let i = res; i > 0; i--) out.push(i * m);
  return out;
}

/**
 * Vertices for a tile sampled at `res` cells a side (arrays with a one-sample border, (res + 3)² each).
 * Coarse tiles get a skirt; full-detail tiles don't, because they cast shadows and only meet seamless neighbours or
 * coarse ones whose skirts already cover the crack.
 */
export function terrainMesh({ heights, cont, roadDist, under, alpine, arid, town, wood, strand, ice, silt, jungle, worn, salt, plot, own }: Grid, res: number, skirt: boolean): TileMesh {
  const n = res + 3;
  const m = res + 1;
  const step = CHUNK / res;
  const edge = skirt ? perimeter(res) : [];
  const count = m * m + edge.length;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 4);
  const plots = new Int8Array(m * m);
  const lie = new Uint8Array(count * 4);
  const grown = new Uint8Array(count * 4);
  const hewn = new Uint8Array(count * 4);
  const c = [0, 0, 0];
  const toward = (to: number[], t: number) => {
    for (let i = 0; i < 3; i++) c[i] += (to[i] - c[i]) * t;
  };
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      const v = (i * m + j) * 3;
      const at = (i + 1) * n + j + 1;
      const dx = (heights[at + n] - heights[at - n]) / (2 * step);
      const dz = (heights[at + 1] - heights[at - 1]) / (2 * step);
      const ny = 1 / Math.hypot(dx, 1, dz);
      const h = heights[at];
      position[v] = i * step - CHUNK / 2;
      position[v + 1] = h;
      position[v + 2] = j * step - CHUNK / 2;
      normal[v] = -dx * ny;
      normal[v + 1] = ny;
      normal[v + 2] = -dz * ny;
      // Grass drying out uphill, mountain meadows, desert sand, sand by the sea, rock on steep ground (more of it in
      // the mountains, red in the desert), snow up high where it can lie, gravel along the road edges.
      const a = alpine[at];
      const d = arid[at];
      const steep = 1 - ny;
      c[0] = GRASS[0];
      c[1] = GRASS[1];
      c[2] = GRASS[2];
      toward(DRY, smoothstep(50, 130, h) * (1 - a));
      toward(MEADOW, a);
      toward(DESERT, d);
      toward(BASALT, silt[at] * d); // no glacier is in a desert
      toward(JUNGLE, jungle[at]);
      const beach = (1 - smoothstep(1.5, 4, h)) * (1 - smoothstep(0.03, 0.06, cont[at]));
      const red = worn[at] >= RED;
      const trod = (worn[at] % RED) * (red ? 1 - under[at] : 1);
      const verge = (1 - smoothstep(ROAD_HALF + 0.2, ROAD_HALF + 2.4, roadDist[at])) * (1 - under[at]) * (red ? 1 - trod : 1); // none under a bridge
      toward(SAND, beach);
      toward(d > 0.5 ? RED_ROCK : ROCK, smoothstep(0.12 - 0.05 * a, 0.25 - 0.08 * a, steep));
      toward(SNOW, smoothstep(400, 470, h) * (1 - smoothstep(0.3, 0.5, steep)));
      const tint = own ? own.tint[at] : 0;
      const paint = tint > 0 ? PAINTS[own!.paint[at]] : null;
      if (paint) toward(paint.ground, tint);
      const bare = trod * (1 - verge);
      if (bare > 0) for (let i = 0; i < 3; i++) c[i] += (EARTH[i] + (LATERITE[i] - EARTH[i]) * (red ? 1 : jungle[at]) + (GRAVEL[i] - EARTH[i]) * a - c[i]) * bare * (1 - 0.6 * d);
      toward(GRAVEL, verge);
      const code = (plots[v / 3] = plot[at]);
      if (code) for (let i = 0; i < 3; i++) c[i] = CROPS[cropOf(code)][i] * (0.84 + 0.11 * shadeOf(code));
      toward(FIRN, ice[at]);
      toward(MORAINE, ice[at] * silt[at]);
      const q = (v / 3) * 4;
      lie[q + COLD] = 255 * coldOf(d, cont[at]);
      lie[q + ARID] = 255 * d;
      lie[q + TOWN] = 255 * town[at];
      lie[q + SOIL] = 255 * Math.max(paint ? Math.max(beach, d) * (1 - tint) + paint.soil * tint : Math.max(beach, d), bare);
      if (paint) {
        for (let i = 0; i < 3; i++) hewn[q + i] = 255 * Math.sqrt(paint.rock[i]);
        hewn[q + 3] = 127.5 * (tint + own!.bald[at]) * (1 - Math.max(verge, bare));
      }
      grown[q + WOOD] = 255 * Math.min(1, wood[at] / 0.6) * (1 - verge);
      grown[q + VERGE] = 255 * verge;
      grown[q + STRAND] = 255 * strand[at] * (1 - ice[at]);
      grown[q + ICE] = 255 * ice[at];
      color.set(c, q);
      color[q + 3] = salt[at] < 12 ? -Math.min(1, 0.5 - salt[at] / 24) : ROWS[rowsOf(code)];
    }
  }
  // The skirt: each edge vertex again, hanging below.
  edge.forEach((g, k) => {
    const v = (m * m + k) * 3;
    position.set(position.subarray(g * 3, g * 3 + 3), v);
    position[v + 1] -= SKIRT;
    normal.set(normal.subarray(g * 3, g * 3 + 3), v);
    for (const a of [lie, grown, hewn, color]) a.copyWithin((m * m + k) * 4, g * 4, g * 4 + 4);
  });
  return { position, normal, color, lie, grown, hewn, plot: plots };
}

/** Triangles for a tile at `res`: the grid, but for the cells left `out`, then any skirt from both sides so it shows from anywhere. */
export function terrainIndex(res: number, skirt: boolean, out0?: Uint8Array): Uint32Array {
  const m = res + 1;
  const edge = skirt ? perimeter(res) : [];
  const out: number[] = [];
  for (let i = 0; i < res; i++) {
    for (let j = 0; j < res; j++) {
      if (out0?.[i * res + j]) continue;
      const a = i * m + j;
      const b = a + m;
      out.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  edge.forEach((g, k) => {
    const next = (k + 1) % edge.length;
    const s = m * m + k;
    const s2 = m * m + next;
    out.push(g, edge[next], s, edge[next], s2, s, g, s, edge[next], edge[next], s, s2);
  });
  return Uint32Array.from(out);
}
