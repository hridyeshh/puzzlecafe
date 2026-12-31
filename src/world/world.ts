// The world: pure functions of a seed. Areas around chunks are cached; chunks are built on demand.
import { APPROACH, type Blocks, FOOT, makeBlocks } from './blocks.ts';
import type { City } from './cities.ts';
import { type Area, CHUNK, type Grid, type Level, RES, buildChunk, farAt, latticeDist, sampleGrid, shape, tread, trees } from './chunk.ts';
import { CORN_HALF, inField, makeCornfields } from './corn.ts';
import { type Spot, type Works, laysAt, makeEarthworks } from './earthworks.ts';
import { makeFarmland } from './farmland.ts';
import { COAST_C, type Sample, makeFields, newSample } from './fields.ts';
import { type Poi, placePois } from './pois.ts';
import { makeRailway, railIndex } from './railway.ts';
import { makeThings } from './things.ts';
import { makeLandmarks } from './landmarks.ts';
import { FAIR, makeVillages } from './villages.ts';
import { LANE, type Near, ROAD_HALF, RoadIndex, makeRoads, traceCoast } from './roads.ts';

const MARGIN = 200; // m of roads and junctions loaded around a chunk
const POI_MARGIN = 140; // m around a chunk within which its area places POIs

export type World = ReturnType<typeof makeWorld>;

const joined = (a: Float32Array, b: number[]) => (b.length ? Float32Array.of(...a, ...b) : a);

export function makeWorld(seed: number) {
  const fields = makeFields(seed);
  const roads = makeRoads(fields);
  const areas = new Map<string, Area>();

  const railway = makeRailway(fields, roads.between);
  const rails = railway && railIndex(railway);
  const underRail = (x: number, z: number, r: number) => !!rails?.near(x, z, r);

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
    const decks = found.roads.filter((r) => r.span);
    const spans = decks.length ? new RoadIndex(decks, true) : null;
    const made = { ...found, index, spans, pois: placePois(fields, found.roads, found.junctions, index, ...box, underRail) };
    if (areas.size >= 256) areas.delete(areas.keys().next().value!);
    areas.set(key, made);
    return made;
  }

  const sample: Sample = newSample();
  const near: Near = { d: 0, h: 0 };
  /** Terrain height at x, z, with this ground levelled in it and these works on its roads (for something `y` m up). */
  function land(x: number, z: number, levels: Level[], built: Works[] = [], y = Infinity): number {
    const a = area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    const far = farAt(x, z, (gx, gz) => latticeDist(a.index, gx, gz));
    const pads = a.pois.filter((p) => p.pad > 0);
    const lays = laysAt(built, x, z);
    const there = (dug: boolean) => shape(fields.sample(x, z, sample), a.index.near(x, z, near), far, pads, x, z, 0, levels, lays, dug);
    if (!lays.some((l) => l.bore)) return there(false);
    const hill = there(false);
    return y < hill - 3 ? there(true) : hill;
  }
  /** The same before any landmark levelled its ground. */
  const bare = (x: number, z: number) => land(x, z, []);
  /** Terrain height at x, z; equal to the chunk meshes at their vertices. For something `y` m up in a tunnel, its floor. */
  const heightAt = (x: number, z: number, y = Infinity) => land(x, z, landmarks.levels(x, z, x, z), works.on(areaAt(x, z).roads), y);

  /** What a car about `y` m up stands on at x, z: a road's surface on it (on a bridge that is not the ground), else the ground. */
  function standAt(x: number, z: number, y?: number): number {
    const { index, spans } = area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
    const { d, h } = index.near(x, z, near);
    const ground = d < ROAD_HALF ? h : heightAt(x, z, y);
    if (!spans || (d < ROAD_HALF && y === undefined)) return ground;
    const p = spans.closest(x, z, y)!;
    return Math.hypot(p.x - x, p.z - z) < p.half + 0.6 && (y === undefined || Math.abs(p.h - y) < Math.abs(ground - y)) ? p.h : ground;
  }

  /** What a car at x, z drives on: 0 asphalt, or what a country lane is made of (roads.ts); -1 off the roads. */
  function underfoot(x: number, z: number): number {
    const a = areaAt(x, z);
    if (a.index.near(x, z, near).d > ROAD_HALF) return -1;
    return a.roads.find((r) => r.made && r.x.some((rx, k) => Math.hypot(rx - x, r.z[k] - z) < r.half + 2))?.made ?? 0;
  }

  /** The road nearest a car `y` m up at x, z, on the ground or on a deck; from the open sea the search goes out to 3 km. */
  function roadBy(x: number, z: number, y: number) {
    const [cx, cz] = [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
    for (let ring = 0; ring <= 12; ring++) {
      const found = [];
      for (let i = -ring; i <= ring; i++) {
        for (let j = -ring; j <= ring; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          const { index, spans } = area(cx + i, cz + j);
          found.push(index.closest(x, z, y), spans?.closest(x, z, y));
        }
      }
      const far = (p: { x: number; z: number; h: number }) => Math.hypot(p.x - x, p.z - z) + Math.abs(p.h - y);
      const some = found.filter((p) => !!p);
      if (some.length) return some.reduce((a, b) => (far(b) < far(a) ? b : a));
    }
    return null;
  }

  const areaAt = (x: number, z: number) => area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  const villages = makeVillages(fields, area, bare);
  const corn = makeCornfields(seed, fields, (x, z) => areaAt(x, z).index);
  const landmarks = makeLandmarks(
    fields,
    bare,
    (x, z) => areaAt(x, z).index.near(x, z, near).d,
    (x, z, r) => !areaAt(x, z).pois.some((p) => Math.hypot(p.x - x, p.z - z) < p.pad + r + 12) && !underRail(x, z, r + 20) && !villages.within(x, z, r + 230) && !corn.near(x, z, r + CORN_HALF * 1.5),
    (x0, z0, x1, z1) => roads.grid(x0, z0, x1, z1).roads,
  );
  // Tunnels and viaducts, last: the land they change is not that about anything that stands already.
  const works = makeEarthworks(
    fields,
    (x0, z0, x1, z1, shore) => (shore ? roads.area(x0, z0, x1, z1) : roads.grid(x0, z0, x1, z1)).roads,
    (x0, z0, x1, z1) => {
      const stops = new Set<Poi>();
      for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor(x1 / CHUNK); cx++) {
        for (let cz = Math.floor(z0 / CHUNK); cz <= Math.floor(z1 / CHUNK); cz++) {
          for (const p of area(cx, cz).pois) if (Math.floor(p.x / CHUNK) === cx && Math.floor(p.z / CHUNK) === cz) stops.add(p);
        }
      }
      return [
        ...[...stops].map((p): Spot => [p.x, p.z, Math.max(p.pad, 8) + 12]),
        ...villages.middles(x0, z0, x1, z1).map(([x, z]): Spot => [x, z, 230]),
        ...landmarks.near(x0, z0, x1, z1).map((l): Spot => [l.x, l.z, l.r + 60]),
        ...corn.inBox(x0, z0, x1, z1).map((c): Spot => [c.x, c.z, CORN_HALF * Math.SQRT2 + 20]),
        ...(rails?.inBox(x0, z0, x1, z1) ?? []).map((k): Spot => [railway!.x[k], railway!.z[k], 12]),
      ];
    },
  );
  // The land they work round the villages and over the plains; not the cornfields', nor the railway's.
  const farmland = makeFarmland(fields, villages.middles, (x, z) => !!corn.near(x, z, CORN_HALF * Math.SQRT2 + 60) || underRail(x, z, 45));
  const inCorn = (x: number, z: number) => {
    const c = corn.near(x, z, CORN_HALF * Math.SQRT2 + 12);
    return !!c && inField(c, x, z, -8); // a crown's width clear
  };
  const things = makeThings(fields, area, villages, landmarks, works, farmland, heightAt, roadBy, (x, z, r) => !underRail(x, z, r), inCorn, (c) => buildings(c).landmarks());
  /** The railway's points and the fairs' grounds in and about a box, as footprints. */
  const cleared = (x0: number, z0: number, x1: number, z1: number) => [
    ...(rails?.inBox(x0, z0, x1, z1) ?? []).map((k) => ({ x: railway!.x[k], z: railway!.z[k], w: 8, d: 8 })),
    ...villages.fairs(x0 - FAIR, z0 - FAIR, x1 + FAIR, z1 + FAIR).map((g) => ({ x: g.x, z: g.z, w: FAIR * Math.SQRT2, d: FAIR * Math.SQRT2 })),
  ];
  /** Cornfields reaching into chunk (cx, cz) and 20 m around, the railway and the fairs, as footprints nothing else grows on. */
  const fields0 = (cx: number, cz: number) => [
    ...cleared(cx * CHUNK - 20, cz * CHUNK - 20, (cx + 1) * CHUNK + 20, (cz + 1) * CHUNK + 20),
    ...corn.inBox(cx * CHUNK - 20, cz * CHUNK - 20, (cx + 1) * CHUNK + 20, (cz + 1) * CHUNK + 20).map((c) => ({ x: c.x, z: c.z, w: 2 * CORN_HALF, d: 2 * CORN_HALF })),
  ];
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
    return [...villages.houses(...box), ...things.room(...box), ...(b?.blocks(...box) ?? []), ...shrines, ...marks, ...fields0(cx, cz)];
  };

  /** The ground levelled for landmarks in chunk (cx, cz) and 20 m around. */
  const levelled = (cx: number, cz: number) => landmarks.levels(cx * CHUNK - 20, cz * CHUNK - 20, (cx + 1) * CHUNK + 20, (cz + 1) * CHUNK + 20);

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
    return { roads: all, pois: placePois(fields, all, inland.junctions, new RoadIndex(all), x0, z0, x1, z1, underRail) };
  }

  return {
    seed,
    fields,
    area,
    heightAt,
    standAt,
    underfoot,
    roadBy,
    spawn,
    mapData,
    villages,
    things, // what people have put along the roads and about the villages
    landmarks, // what stands off the roads, to be seen from afar
    works, // where the roads go through hills and over valleys
    farmland, // what is sown where
    railway, // and where it is near a point
    rails,
    houses,
    buildings,
    /** The road between two neighbouring grid nodes, as points (see roads.ts). */
    roadBetween: roads.between,
    /** City buildings whose middles are in chunk (cx, cz). */
    blocks: (cx: number, cz: number) => blocksIn(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK)?.blocks(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK) ?? [],
    /** The city's props (rooftop tanks, signs, crowns, mandirs) whose middles are in chunk (cx, cz). */
    props: (cx: number, cz: number) => blocksIn(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK)?.props(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK) ?? [],
    chunk(cx: number, cz: number) {
      const d = buildChunk(fields, area(cx, cz), cx, cz, built(cx, cz), levelled(cx, cz), works.on(area(cx, cz).roads), farmland); // plants keep clear of buildings
      tread(d, cx, cz, RES, things.worn(cx, cz));
      d.plants = joined(d.plants, things.trees(cx, cz));
      return d;
    },
    /** The trees of chunk (cx, cz) for a distant tile on its `grid` (at `res`); with `roads` they keep off roads and POIs. */
    trees: (cx: number, cz: number, grid: Grid, res: number, roads: boolean) => joined(trees(fields, cx, cz, grid, res, roads ? area(cx, cz).pois : [], roads ? built(cx, cz) : fields0(cx, cz), farmland), roads ? things.trees(cx, cz) : []),
    /** The cornfields reaching into chunk (cx, cz). */
    cornIn: (cx: number, cz: number) => corn.inBox(cx * CHUNK, cz * CHUNK, (cx + 1) * CHUNK, (cz + 1) * CHUNK),
    /** The cornfield whose middle is nearest world (x, z), within `r` m; else null. */
    cornfield: (x: number, z: number, r: number) => corn.near(x, z, r),
    /** The farms (the cornfields, by name) whose middles are in box [x0, x1) × [z0, z1), for the map. */
    farms: (x0: number, z0: number, x1: number, z1: number) => corn.farmsIn(x0, z0, x1, z1),
    /** Chunk (cx, cz) sampled at `res` cells a side for distant tiles; roads carve it only when `roads` is set. */
    grid(cx: number, cz: number, res: number, roads: boolean) {
      const g = sampleGrid(fields, roads ? area(cx, cz) : null, cx, cz, res, levelled(cx, cz), roads ? works.on(area(cx, cz).roads) : [], farmland, roads ? built(cx, cz) : fields0(cx, cz));
      if (roads) tread(g, cx, cz, res, things.worn(cx, cz));
      return g;
    },
  };
}
