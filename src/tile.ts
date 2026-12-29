// A tile is one chunk at one level of detail, built off the main thread from the pure world code.
import { type TileMesh, terrainMesh } from './terrain.ts';
import { CHUNK, type Grid, RES, type RoadMesh, type WallMesh, colliderHeights } from './world/chunk.ts';
import { APPROACH } from './world/blocks.ts';
import type { Cornfield } from './world/corn.ts';
import { biomeAt } from './world/places.ts';
import type { Poi } from './world/pois.ts';
import type { WaterMesh } from './world/rivers.ts';
import type { Fair } from './world/villages.ts';
import type { World } from './world/world.ts';

/** Cells a side per level of detail, and how many chunks out from the car each level reaches. */
export const LODS = [
  { res: RES, reach: 2 }, // 2 m: roads, props, plants, colliders
  { res: 32, reach: 5 }, // 8 m, carved for roads
  { res: 16, reach: 9 }, // 16 m, out to ~2.4 km
];

export interface Tile {
  cx: number;
  cz: number;
  lod: number;
  mesh: TileMesh;
  collider: Float32Array | null; // heightfield, full detail only
  ribbon: RoadMesh | null;
  plants: Float32Array | null; // x, y, z (from the tile centre), scale, yaw, kind; on distant tiles only the trees
  wall: WallMesh | null;
  rail: WallMesh | null;
  decks: { vertices: Float32Array; index: Uint32Array } | null; // bridges' road surface, for a collider
  water: WaterMesh | null; // its rivers and lakes, at every detail
  signs: Float32Array | null; // x, y, z, yaw, kind per road sign
  houses: Float32Array; // x, y, z (from the tile centre), yaw, w, h, d, tint per village house; out to the middle detail
  blocks: Float32Array; // x, y, z (from the tile centre), yaw, w, h, d, style per city building's box; at every detail
  props: Float32Array; // x, y, z (from the tile centre), yaw, size, kind per city prop; full detail only
  pois: (Poi & { base: number; variant: string })[]; // base: the ground its prop stands on; variant: a café's style
  corn: Cornfield[]; // the cornfields reaching into it, at every detail (found here, off the main thread)
  fairs: Fair[]; // the village fairs whose middles are in it, the same
}

/**
 * The houses standing in chunk (cx, cz) as records for houses.ts, each on the ground of `grid` (sampled at `res`) at the
 * highest corner of its footprint, so on a slope its plinth shows below rather than its door sinking into the hill.
 */
function houseRecords(world: World, grid: Grid, cx: number, cz: number, res: number): Float32Array {
  const step = CHUNK / res;
  const n = res + 3;
  const ground = (x: number, z: number) => {
    const u = Math.min(n - 1.001, Math.max(0, (x - cx * CHUNK) / step + 1));
    const v = Math.min(n - 1.001, Math.max(0, (z - cz * CHUNK) / step + 1));
    const [a, b] = [Math.floor(u), Math.floor(v)];
    const [fu, fv] = [u - a, v - b];
    const h = grid.heights;
    const k = a * n + b;
    return (h[k] * (1 - fu) + h[k + n] * fu) * (1 - fv) + (h[k + 1] * (1 - fu) + h[k + n + 1] * fu) * fv;
  };
  const out: number[] = [];
  for (const h of world.houses(cx, cz)) {
    const [c, s] = [Math.cos(h.yaw), Math.sin(h.yaw)];
    let y = -Infinity;
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [lx, lz] = [(dx * h.w) / 2, (dz * h.d) / 2];
      y = Math.max(y, ground(h.x + lx * c + lz * s, h.z - lx * s + lz * c));
    }
    out.push(h.x - (cx + 0.5) * CHUNK, y, h.z - (cz + 0.5) * CHUNK, h.yaw, h.w, h.h, h.d, h.tint);
  }
  return Float32Array.from(out);
}

/** The city buildings standing in chunk (cx, cz) as records for city.ts, on the city's level ground. */
function blockRecords(world: World, cx: number, cz: number, tall = 0): Float32Array {
  const level = world.fields.cityAt((cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK, APPROACH + CHUNK)?.level ?? 0;
  // What stands outside the ring (houses on the roads in) stands on the land there, not the city's level.
  return Float32Array.from(world.blocks(cx, cz).filter((b) => b.h >= tall).flatMap((b) => [b.x - (cx + 0.5) * CHUNK, (b.out ? world.heightAt(b.x, b.z) : level) + b.y, b.z - (cz + 0.5) * CHUNK, b.yaw, b.w, b.h, b.d, b.style]));
}

/** The city's props in chunk (cx, cz) as records for city.ts. */
function propRecords(world: World, cx: number, cz: number): Float32Array {
  const level = world.fields.cityAt((cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK, APPROACH + CHUNK)?.level ?? 0;
  return Float32Array.from(world.props(cx, cz).flatMap((p) => [p.x - (cx + 0.5) * CHUNK, (p.out ? world.heightAt(p.x, p.z) : level) + p.y, p.z - (cz + 0.5) * CHUNK, p.yaw, p.s, p.kind]));
}

export function buildTile(world: World, cx: number, cz: number, lod: number): Tile {
  if (lod === 0) {
    const d = world.chunk(cx, cz);
    // Cafés take the style of the country they stand in: a coast café, a farmhouse, a mountain or rainforest lodge, a desert diner.
    const pois = d.pois.map((p) => ({
      ...p,
      base: p.kind === 'hoarding' ? world.heightAt(p.x, p.z) : p.h,
      variant: p.kind === 'cafe' ? biomeAt(world.fields, p.x, p.z) : '',
    }));
    return {
      cx,
      cz,
      lod,
      mesh: terrainMesh(d, RES, false),
      collider: colliderHeights(d.heights),
      ribbon: d.ribbon,
      plants: d.plants,
      wall: d.wall,
      rail: d.rail,
      decks: d.decks.index.length > 0 ? d.decks : null,
      water: world.fields.rivers.surface(cx * CHUNK, cz * CHUNK, CHUNK, 3),
      signs: d.signs,
      pois,
      houses: houseRecords(world, d, cx, cz, RES),
      blocks: blockRecords(world, cx, cz),
      props: propRecords(world, cx, cz),
      corn: world.cornIn(cx, cz),
    fairs: world.villages.fairs(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK),
    };
  }
  const { res } = LODS[lod];
  const g = world.grid(cx, cz, res, lod === 1);
  const mesh = terrainMesh(g, res, true);
  return {
    cx,
    cz,
    lod,
    mesh,
    collider: null,
    ribbon: null,
    plants: world.trees(cx, cz, g, res, lod === 1), // its trees, drawn as billboards
    wall: null,
    rail: null,
    decks: null,
    water: world.fields.rivers.surface(cx * CHUNK, cz * CHUNK, CHUNK, CHUNK / res),
    signs: null,
    pois: [],
    houses: lod === 1 ? houseRecords(world, g, cx, cz, res) : new Float32Array(), // none on the farthest tiles: the fog has them
    blocks: blockRecords(world, cx, cz, lod === 1 ? 0 : 30), // the farthest: only the towers, for the skyline
    props: new Float32Array(), // only on the nearest tiles: each kind a draw, for details that far off
    corn: world.cornIn(cx, cz),
    fairs: world.villages.fairs(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK),
  };
}

/** The buffers in a tile, to transfer to the main thread rather than copy. */
export function transfers(t: Tile): ArrayBuffer[] {
  const { ribbon, wall, rail } = t;
  const arrays = [t.mesh.position, t.mesh.normal, t.mesh.color, t.mesh.lie, t.mesh.grown, t.collider, t.plants, ribbon?.position, ribbon?.uv, ribbon?.mark, ribbon?.half, ribbon?.index, wall?.position, wall?.normal, wall?.uv, wall?.boxes, rail?.position, rail?.normal, rail?.uv, rail?.boxes, t.signs, t.houses, t.blocks, t.props, t.decks?.vertices, t.decks?.index, t.water?.position, t.water?.flow, t.water?.run, t.water?.index];
  return arrays.filter((a) => a !== null && a !== undefined).map((a) => a.buffer as ArrayBuffer);
}
