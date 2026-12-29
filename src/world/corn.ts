// Cornfields: here and there out in the farmland, a square of tall corn with a country road down its middle, and a
// drone haunting each one (drone.ts). Pure, like the rest of the world: the same seed grows the same fields.
import type { Fields } from './fields.ts';
import { mulberry32, rand } from './hash.ts';
import type { RoadIndex } from './roads.ts';

export const CORN_HALF = 200; // m from a field's middle to each of its sides
const CELL = 3000; // m: at most one field in each square of this side
const SNAP = 250; // m a field's spot may be from a road, which it moves onto
// On the map each field is a farm, named like an old English village: Ashford Farm, Bramley Farm, Thornton Farm.
const FIRST = ['Ash', 'Birch', 'Brook', 'Bram', 'Elm', 'Fair', 'Fern', 'Hart', 'Holm', 'Lark', 'Mill', 'Oak', 'Rook', 'Stan', 'Thorn', 'Wick'];
const LAST = ['by', 'combe', 'field', 'ford', 'ley', 'stead', 'ton', 'well', 'wood'];
const SPREAD = 12; // cells: each 12 × 12 of them names its farms with the 16 × 9 names once each, so a name repeats 36 km off

/** A field: its middle (on the road) and the road's heading there, which its rows run along. */
export interface Cornfield {
  x: number;
  z: number;
  yaw: number;
}

/** Where (x, z) is in field `f`'s own frame: m along its rows (the road) and across them. */
export function fieldFrame(f: Cornfield, x: number, z: number): [number, number] {
  const [dx, dz, s, c] = [x - f.x, z - f.z, Math.sin(f.yaw), Math.cos(f.yaw)];
  return [dx * s + dz * c, dx * c - dz * s];
}

/** The world point `along` m down field `f`'s rows and `across` m across them. */
export function fromField(f: Cornfield, along: number, across: number): [number, number] {
  const [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)];
  return [f.x + along * s + across * c, f.z + along * c - across * s];
}

/** Is (x, z) inside field `f`, `margin` m in from its edge (negative: out past it)? */
export const inField = (f: Cornfield, x: number, z: number, margin = 0) => {
  const [u, v] = fieldFrame(f, x, z);
  return Math.max(Math.abs(u), Math.abs(v)) < CORN_HALF - margin;
};

/** The fields of a world; `roads(x, z)` is the road index around a point. */
export function makeCornfields(seed: number, f: Fields, roads: (x: number, z: number) => RoadIndex) {
  const cells = new Map<number, Cornfield | null>();
  // The farm names in an order of the seed's own, laid over the cells SPREAD × SPREAD at a time.
  const names = [...Array(FIRST.length * LAST.length).keys()].map((n) => `${FIRST[n % FIRST.length]}${LAST[Math.floor(n / FIRST.length)]} Farm`);
  const shuffle = mulberry32(seed + 1204);
  for (let k = names.length - 1; k > 0; k--) {
    const m = Math.floor(shuffle() * (k + 1));
    [names[k], names[m]] = [names[m], names[k]];
  }
  const wrap = (n: number) => ((n % SPREAD) + SPREAD) % SPREAD;
  /** The field of grid cell (i, j), if it has one: on farmland (inland, not mountains or desert), well away from a
   * city or a track, on a road. */
  function of(i: number, j: number): Cornfield | null {
    const key = (i + 32768) * 65536 + (j + 32768);
    if (cells.has(key)) return cells.get(key)!;
    let field: Cornfield | null = null;
    const x = (i + 0.25 + 0.5 * rand(seed, i, j, 1202)) * CELL;
    const z = (j + 0.25 + 0.5 * rand(seed, i, j, 1203)) * CELL;
    if (rand(seed, i, j, 1201) < 0.75 && f.continent(x, z) > 0.25 && f.alpine(x, z) < 0.05 && f.arid(x, z) < 0.1 && f.jungle(x, z) < 0.1 && !f.cityAt(x, z, 1500) && !f.trackAt(x, z, 600)) {
      const p = roads(x, z).closest(x, z);
      if (p && Math.hypot(p.x - x, p.z - z) < SNAP && f.water(p.x, p.z) > CORN_HALF * 1.5 + 20) field = { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz) };
    }
    if (cells.size >= 4096) cells.delete(cells.keys().next().value!);
    cells.set(key, field);
    return field;
  }
  /** The fields reaching into box [x0, x1) × [z0, z1). */
  function inBox(x0: number, z0: number, x1: number, z1: number): Cornfield[] {
    const out: Cornfield[] = [];
    const reach = CORN_HALF * Math.SQRT2;
    for (let i = Math.floor((x0 - CELL / 4) / CELL); i <= Math.floor((x1 + CELL / 4) / CELL); i++) {
      for (let j = Math.floor((z0 - CELL / 4) / CELL); j <= Math.floor((z1 + CELL / 4) / CELL); j++) {
        const c = of(i, j);
        if (c && c.x > x0 - reach && c.x < x1 + reach && c.z > z0 - reach && c.z < z1 + reach) out.push(c);
      }
    }
    return out;
  }
  return {
    inBox,
    /** The fields whose middles are in box [x0, x1) × [z0, z1), named as farms, for the map. A name stays with its
     * grid cell (a field never leaves its cell), so moving a road a little never renames a farm. */
    farmsIn(x0: number, z0: number, x1: number, z1: number) {
      return inBox(x0, z0, x1, z1)
        .filter((c) => c.x >= x0 && c.x < x1 && c.z >= z0 && c.z < z1)
        .map((c) => ({ name: names[wrap(Math.floor(c.x / CELL)) * SPREAD + wrap(Math.floor(c.z / CELL))], x: c.x, z: c.z }));
    },
    /** The field whose middle is nearest (x, z), within `r` m; else null. */
    near(x: number, z: number, r: number): Cornfield | null {
      let best: Cornfield | null = null;
      let d = r;
      for (const c of inBox(x - r, z - r, x + r, z + r)) {
        const dc = Math.hypot(c.x - x, c.z - z);
        if (dc < d) [best, d] = [c, dc];
      }
      return best;
    },
  };
}
