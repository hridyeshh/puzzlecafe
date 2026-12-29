// The world: pure functions of a seed. Areas around chunks are cached; chunks are built on demand.
import { APPROACH, type Blocks, FOOT, makeBlocks } from './blocks.ts';
import type { City } from './cities.ts';
import { type Area, CHUNK, type Grid, buildChunk, farAt, latticeDist, sampleGrid, shape, trees } from './chunk.ts';
import { CORN_HALF, makeCornfields } from './corn.ts';
import { COAST_C, type Sample, makeFields, newSample } from './fields.ts';
import { placePois } from './pois.ts';
import { makeVillages } from './villages.ts';
import { LANE, type Near, ROAD_HALF, RoadIndex, makeRoads, traceCoast } from './roads.ts';

const MARGIN = 200; // m of roads and junctions loaded around a chunk
const POI_MARGIN = 140; // m around a chunk within which its area places POIs

export type World = ReturnType<typeof makeWorld>;

export function makeWorld(seed: number) {
  const fields = makeFields(seed);
  const roads = makeRoads(fields);
  const areas = new Map<string, Area>();

  /** Roads, junctions and POIs around chunk (cx, cz). */
  function area(cx: number, cz: number): Area {
    const key = `${cx},${cz}`;
    const cached = areas.get(key);
    if (cached) return cached;
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    const found = roads.area(x0 - MARGIN, z0 - MARGIN, x0 + CHUNK + MARGIN, z0 + CHUNK + MARGIN);
    const index = new RoadIndex(found.roads);
    const box = [x0 - POI_MARGIN, z0 - POI_MARGIN, x0 + CHUNK + POI_MARGIN, z0 + CHUNK + POI_MARGIN] as const;
    const made = { ...found, index, pois: placePois(fields, found.roads, found.junctions, index, ...box) };
    if (areas.size >= 256) areas.delete(areas.keys().next().value!);
    areas.set(key, made);
    return made;
  }

  const sample: Sample = newSample();
  const near: Near = { d: 0, h: 0 };
  /** Terrain height at x, z; equal to the chunk meshes at their vertices. */
  function heightAt(x: number, z: number): number {
    const a = area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    const far = farAt(x, z, (gx, gz) => latticeDist(a.index, gx, gz));
    const pads = a.pois.filter((p) => p.pad > 0);
    return shape(fields.sample(x, z, sample), a.index.near(x, z, near), far, pads, x, z);
  }

  /** What a car stands on at x, z: a road's surface on it (on a bridge that is not the ground), else the ground. */
  function standAt(x: number, z: number): number {
    const { d, h } = area(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).index.near(x, z, near);
    return d < ROAD_HALF ? h : heightAt(x, z);
  }

  const villages = makeVillages(fields, area, heightAt);
  const corn = makeCornfields(seed, fields, (x, z) => area(Math.floor(x / CHUNK), Math.floor(z / CHUNK)).index);
  /** Cornfields reaching into chunk (cx, cz) and 20 m around, as footprints nothing else grows on. */
  const fields0 = (cx: number, cz: number) =>
    corn.inBox(cx * CHUNK - 20, cz * CHUNK - 20, (cx + 1) * CHUNK + 20, (cz + 1) * CHUNK + 20).map((c) => ({ x: c.x, z: c.z, w: 2 * CORN_HALF, d: 2 * CORN_HALF }));
  // Each city's buildings, spires and towers, made the first time a tile near it asks.
  const built0 = new Map<City, Blocks>(
    fields.cities.map((c, n) => [c, makeBlocks(seed + n * 7919, c, () => roads.grid(c.x - c.ring - APPROACH, c.z - c.ring - APPROACH, c.x + c.ring + APPROACH, c.z + c.ring + APPROACH).roads)]),
  );
  /** The buildings of city `c`. */
  const buildings = (c: City) => built0.get(c)!;
  /** Those of the city, if any, that chunk-sized box [x0, x1) × [z0, z1) may touch. */
  const blocksIn = (x0: number, z0: number, x1: number, z1: number) => {
    const c = fields.cityAt((x0 + x1) / 2, (z0 + z1) / 2, APPROACH + CHUNK);
    return c ? buildings(c) : null;
  };
  /** Houses whose middles are in chunk (cx, cz), widened by `margin` m. */
  const houses = (cx: number, cz: number, margin = 0) =>
    villages.houses(cx * CHUNK - margin, cz * CHUNK - margin, (cx + 1) * CHUNK + margin, (cz + 1) * CHUNK + margin);
  /** What plants keep clear of in chunk (cx, cz) and 20 m around: houses, the city's buildings and its mandirs. */
  const built = (cx: number, cz: number) => {
    const box = [cx * CHUNK - 20, cz * CHUNK - 20, (cx + 1) * CHUNK + 20, (cz + 1) * CHUNK + 20] as const;
    const b = blocksIn(...box);
    const shrines = (b?.props(...box) ?? []).filter((p) => p.kind in FOOT).map((p) => ({ x: p.x, z: p.z, w: 2 * FOOT[p.kind] * p.s, d: 2 * FOOT[p.kind] * p.s }));
    // A landmark's own footprint, as a square whose half-diagonal is its radius.
    const marks = (b?.landmarks() ?? [])
      .filter((l) => l.x > box[0] - l.r && l.x < box[2] + l.r && l.z > box[1] - l.r && l.z < box[3] + l.r)
      .map((l) => ({ x: l.x, z: l.z, w: l.r * Math.SQRT2, d: l.r * Math.SQRT2 }));
    return [...villages.houses(...box), ...(b?.blocks(...box) ?? []), ...shrines, ...marks, ...fields0(cx, cz)];
  };

  /** The right lane of the coast road nearest the origin, heading with the sea on the right. */
  function spawn(): { x: number; z: number; yaw: number } {
    for (let ring = 0; ring < 40; ring++) {
      for (let cx = -ring; cx <= ring; cx++) {
        for (let cz = -ring; cz <= ring; cz++) {
          if (Math.max(Math.abs(cx), Math.abs(cz)) !== ring) continue;
          let lo = Infinity;
          let hi = -Infinity;
          for (let a = 0; a <= 4; a++) {
            for (let b = 0; b <= 4; b++) {
              const c = fields.continent(cx * CHUNK + a * 64, cz * CHUNK + b * 64);
              lo = Math.min(lo, c);
              hi = Math.max(hi, c);
            }
          }
          if (lo > COAST_C || hi < COAST_C) continue;
          const mx = (cx + 0.5) * CHUNK;
          const mz = (cz + 0.5) * CHUNK;
          let best: [number, number, number, number] | null = null;
          let bestD = CHUNK / 2;
          for (const r of area(cx, cz).roads) {
            if (!r.coast) continue;
            for (let k = 0; k < r.x.length; k++) {
              const d = Math.max(Math.abs(r.x[k] - mx), Math.abs(r.z[k] - mz));
              if (d < bestD) {
                bestD = d;
                best = [r.x[k], r.z[k], r.nx[k], r.nz[k]];
              }
            }
          }
          if (best) {
            const [x, z, nx, nz] = best;
            // n points inland: heading (-nz, nx) keeps the sea on the right, and the right lane is on the sea side
            return { x: x - nx * LANE, z: z - nz * LANE, yaw: Math.atan2(-nz, nx) };
          }
        }
      }
    }
    return { x: 0, z: 0, yaw: 0 };
  }

  /** Roads and POIs over a large rectangle for the map, the coast traced every `step` metres. */
  function mapData(x0: number, z0: number, x1: number, z1: number, step: number) {
    const inland = roads.grid(x0, z0, x1, z1);
    const all = traceCoast(fields, x0, z0, x1, z1, step).concat(inland.roads);
    return { roads: all, pois: placePois(fields, all, inland.junctions, new RoadIndex(all), x0, z0, x1, z1) };
  }

  return {
    seed,
    fields,
    area,
    heightAt,
    standAt,
    spawn,
    mapData,
    villages,
    houses,
    buildings,
    /** The road between two neighbouring grid nodes, as points (see roads.ts). */
    roadBetween: roads.between,
    /** City buildings whose middles are in chunk (cx, cz). */
    blocks: (cx: number, cz: number) => blocksIn(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK)?.blocks(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK) ?? [],
    /** The city's props (rooftop tanks, signs, crowns, mandirs) whose middles are in chunk (cx, cz). */
    props: (cx: number, cz: number) => blocksIn(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK)?.props(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK) ?? [],
    chunk: (cx: number, cz: number) => buildChunk(fields, area(cx, cz), cx, cz, built(cx, cz)), // plants keep clear of buildings
    /** The trees of chunk (cx, cz) for a distant tile on its `grid` (at `res`); with `roads` they keep off roads and POIs. */
    trees: (cx: number, cz: number, grid: Grid, res: number, roads: boolean) => trees(fields, cx, cz, grid, res, roads ? area(cx, cz).pois : [], roads ? built(cx, cz) : fields0(cx, cz)),
    /** The cornfields reaching into chunk (cx, cz). */
    cornIn: (cx: number, cz: number) => corn.inBox(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK),
    /** The cornfield whose middle is nearest world (x, z), within `r` m; else null. */
    cornfield: (x: number, z: number, r: number) => corn.near(x, z, r),
    /** The farms (the cornfields, by name) whose middles are in box [x0, x1) × [z0, z1), for the map. */
    farms: (x0: number, z0: number, x1: number, z1: number) => corn.farmsIn(x0, z0, x1, z1),
    /** Chunk (cx, cz) sampled at `res` cells a side for distant tiles; roads carve it only when `roads` is set. */
    grid: (cx: number, cz: number, res: number, roads: boolean) => sampleGrid(fields, roads ? area(cx, cz) : null, cx, cz, res),
  };
}
