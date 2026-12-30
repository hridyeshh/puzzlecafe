// Villages: clusters of houses on the hills behind the coast and in the countryside, off the roads, as in the concept
// art. Pure: decided from the seed, the fields, the roads and POIs around them (through `area`) and the terrain.
import { type Area, CHUNK } from './chunk.ts';
import { type Fields, newSample, smoothstep } from './fields.ts';
import { hash, rand } from './hash.ts';
import type { Near } from './roads.ts';

/** A house: its middle, the way its front faces (local +z), its size in metres (walls h high) and a 0–1 tint. */
export interface House {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  h: number;
  tint: number;
}

export interface Village {
  x: number;
  z: number;
  r: number; // m from the middle to beyond its last house
  houses: House[];
  fair: Fair | null;
}

/** The ground beside a village where its fair stands (fairview.ts), open at night; its front faces the road. */
export interface Fair {
  x: number;
  z: number;
  yaw: number;
}
export const FAIR = 24; // m from its middle to its edge
const FAIRS = 0.7; // of the villages have one

const CELL = 2200; // m: at most one village in each cell
const CHANCE = 0.55;
const REACH = 240; // m: no village reaches further than this from its middle
const CLEAR = 18; // m from a road's centreline to the edge of a house, past the land the road levels

export type Villages = ReturnType<typeof makeVillages>;

/** `area(cx, cz)`: the roads and POIs around chunk (cx, cz); `heightAt`: the terrain. */
export function makeVillages(f: Fields, area: (cx: number, cz: number) => Area, heightAt: (x: number, z: number) => number) {
  const seed = f.seed;
  const near: Near = { d: 0, h: 0 };
  const areaAt = (x: number, z: number) => area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  const roadDist = (x: number, z: number) => areaAt(x, z).index.near(x, z, near).d;
  const sample = newSample();
  /** The land at x, z without the roads' levelling: enough to find a hill. */
  const land = (x: number, z: number) => {
    f.sample(x, z, sample);
    return sample.smooth + sample.detail + sample.peak;
  };

  /** Where the village of cell (i, j) stands, if it has one: quick to find out, unlike its houses. */
  function middle(i: number, j: number): [number, number] | null {
    if (rand(seed, i, j, 60) > CHANCE) return null;
    // The middle: of a few spots in the cell on the coast's or the country's hills, the one standing highest over the
    // land around it, nearer the sea the better (where the coast road sees it).
    let best: [number, number] | null = null;
    let top = -Infinity;
    for (let k = 0; k < 6; k++) {
      const x = (i + 0.15 + 0.7 * rand(seed, i, j, 61 + 2 * k)) * CELL;
      const z = (j + 0.15 + 0.7 * rand(seed, i, j, 62 + 2 * k)) * CELL;
      const c = f.continent(x, z);
      if (c < 0.07 || f.alpine(x, z) > 0.3 || f.arid(x, z) > 0.3) continue;
      if (f.cityAt(x, z, 400) || f.trackAt(x, z, 400) || f.water(x, z) < 90 || f.jungle(x, z) > 0.5) continue; // not up against a city or a track, nor in a river or the rainforest
      let around = 0;
      for (let a = 0; a < 4; a++) around += land(x + Math.cos(a * 1.57) * 140, z + Math.sin(a * 1.57) * 140) / 4;
      const score = land(x, z) - around + 25 * (1 - smoothstep(0.07, 0.3, c));
      if (score > top && roadDist(x, z) > 70) [top, best] = [score, [x, z]];
    }
    return best;
  }
  const middles = new Map<string, [number, number] | null>();
  function middleOf(i: number, j: number) {
    const key = `${i},${j}`;
    let m = middles.get(key);
    if (m === undefined) {
      if (middles.size >= 4096) middles.delete(middles.keys().next().value!);
      middles.set(key, (m = middle(i, j)));
    }
    return m;
  }

  function decide(i: number, j: number): Village | null {
    const best = middleOf(i, j);
    if (!best) return null;
    const [vx, vz] = best;
    const salt = hash(seed, i, j, 70);
    const count = 16 + (salt % 29);
    const spread = 24 + 1.9 * count; // m: houses some 20 m apart, tighter toward the middle
    const houses: House[] = [];
    for (let k = 0; houses.length < count && k < count * 6; k++) {
      const r = (s: number) => rand(seed, salt, k, s);
      const out = spread * Math.sqrt(r(1));
      const a = r(2) * Math.PI * 2;
      const x = vx + Math.cos(a) * out;
      const z = vz + Math.sin(a) * out;
      const w = 6 + r(3) * 5;
      const d = 5 + r(4) * 3;
      const foot = Math.hypot(w, d) / 2;
      if (houses.some((o) => Math.hypot(o.x - x, o.z - z) < 0.8 * (foot + Math.hypot(o.w, o.d) / 2) + 1)) continue;
      if (f.water(x, z) < 14 + foot || f.continent(x, z) < 0.04 || roadDist(x, z) < CLEAR + foot) continue;
      if (areaAt(x, z).pois.some((p) => Math.hypot(p.x - x, p.z - z) < (p.pad > 0 ? p.pad + 6 : 14) + foot)) continue;
      const gx = heightAt(x + 3, z) - heightAt(x - 3, z);
      const gz = heightAt(x, z + 3) - heightAt(x, z - 3);
      const slope = Math.hypot(gx, gz) / 6;
      if (slope > 0.5) continue;
      // Along the hillside, the front looking down it; on the level, square to the village's lanes.
      const yaw = slope > 0.06 ? Math.atan2(-gx, -gz) + (r(5) - 0.5) * 0.3 : Math.floor(r(5) * 4) * (Math.PI / 2) + (r(6) - 0.5) * 0.2;
      const middle = 1 - out / spread; // taller houses toward the middle
      const floors = 1 + (r(7) < 0.25 + 0.5 * middle ? 1 : 0) + (r(8) < 0.25 * middle ? 1 : 0);
      houses.push({ x, z, yaw, w, d, h: floors * 3 + 0.3, tint: r(9) });
    }
    return houses.length >= 6 ? { x: vx, z: vz, r: spread + 8, houses, fair: rand(seed, i, j, 90) < FAIRS ? ground(vx, vz, spread, houses, rand(seed, i, j, 91)) : null } : null;
  }

  /** The most level ground beside a road near the village at (vx, vz), clear of its houses; null if none is level enough. */
  function ground(vx: number, vz: number, spread: number, houses: House[], turn: number): Fair | null {
    let best: Fair | null = null;
    let steepest = 4.5; // m its edge may stand over or under its middle
    for (let k = 0; k < 48; k++) {
      const a = (turn + k / 16) * Math.PI * 2;
      const out = spread + FAIR + 12 + 45 * Math.floor(k / 16);
      const [x, z] = [vx + Math.cos(a) * out, vz + Math.sin(a) * out];
      const road = areaAt(x, z).index.closest(x, z);
      const d = roadDist(x, z);
      if (!road || d < FAIR + 9 || d > FAIR + 60 || f.water(x, z) < FAIR + 20 || f.continent(x, z) < 0.05) continue;
      if (f.cityAt(x, z, 100) || f.trackAt(x, z, 100) || areaAt(x, z).pois.some((p) => Math.hypot(p.x - x, p.z - z) < p.pad + FAIR + 8)) continue;
      if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < FAIR + Math.hypot(h.w, h.d) / 2 + 3)) continue;
      const h = heightAt(x, z);
      let steep = 0;
      for (let s = 0; s < 8; s++) steep = Math.max(steep, Math.abs(heightAt(x + Math.cos(s * 0.785) * FAIR, z + Math.sin(s * 0.785) * FAIR) - h));
      if (steep < steepest) [steepest, best] = [steep, { x, z, yaw: Math.atan2(road.x - x, road.z - z) }];
    }
    return best;
  }

  const cells = new Map<string, Village | null>();
  /** The village in cell (i, j), if there is one. */
  function at(i: number, j: number): Village | null {
    const key = `${i},${j}`;
    let v = cells.get(key);
    if (v === undefined) {
      v = decide(i, j);
      if (cells.size >= 1024) cells.delete(cells.keys().next().value!);
      cells.set(key, v);
    }
    return v;
  }

  return {
    at,
    /** Is there a village whose middle is within r m of (x, z)? */
    within(x: number, z: number, r: number): boolean {
      for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
        for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
          const m = middleOf(i, j);
          if (m && Math.hypot(m[0] - x, m[1] - z) < r) return true;
        }
      }
      return false;
    },
    /** The middles of those within a village's reach of a box, whose houses are not worked out for it. */
    middles(x0: number, z0: number, x1: number, z1: number): [number, number][] {
      const out: [number, number][] = [];
      for (let i = Math.floor((x0 - REACH) / CELL); i <= Math.floor((x1 + REACH) / CELL); i++) {
        for (let j = Math.floor((z0 - REACH) / CELL); j <= Math.floor((z1 + REACH) / CELL); j++) {
          const m = middleOf(i, j);
          if (m) out.push([m[0], m[1]]);
        }
      }
      return out;
    },
    /** The villages reaching into [x0, x1) × [z0, z1), or within `margin` m of it. */
    near(x0: number, z0: number, x1: number, z1: number, margin: number): Village[] {
      const out: Village[] = [];
      const far = REACH + margin;
      for (let i = Math.floor((x0 - far) / CELL); i <= Math.floor((x1 + far) / CELL); i++) {
        for (let j = Math.floor((z0 - far) / CELL); j <= Math.floor((z1 + far) / CELL); j++) {
          const v = at(i, j);
          if (v && v.x + v.r + margin > x0 && v.x - v.r - margin < x1 && v.z + v.r + margin > z0 && v.z - v.r - margin < z1) out.push(v);
        }
      }
      return out;
    },
    /** The fairs whose middles are in [x0, x1) × [z0, z1). */
    fairs(x0: number, z0: number, x1: number, z1: number): Fair[] {
      const out: Fair[] = [];
      const far = REACH + 60;
      for (let i = Math.floor((x0 - far) / CELL); i <= Math.floor((x1 + far) / CELL); i++) {
        for (let j = Math.floor((z0 - far) / CELL); j <= Math.floor((z1 + far) / CELL); j++) {
          const g = at(i, j)?.fair;
          if (g && g.x >= x0 && g.x < x1 && g.z >= z0 && g.z < z1) out.push(g);
        }
      }
      return out;
    },
    /** Houses whose middles are in [x0, x1) × [z0, z1). */
    houses(x0: number, z0: number, x1: number, z1: number): House[] {
      const out: House[] = [];
      for (let i = Math.floor((x0 - REACH) / CELL); i <= Math.floor((x1 + REACH) / CELL); i++) {
        for (let j = Math.floor((z0 - REACH) / CELL); j <= Math.floor((z1 + REACH) / CELL); j++) {
          // A village's middle lies inside its cell, so one whose cell is beyond REACH of the box cannot reach it.
          if ((i + 1) * CELL < x0 - REACH || i * CELL > x1 + REACH || (j + 1) * CELL < z0 - REACH || j * CELL > z1 + REACH) continue;
          const v = at(i, j);
          if (!v || v.x + v.r < x0 || v.x - v.r >= x1 || v.z + v.r < z0 || v.z - v.r >= z1) continue;
          for (const h of v.houses) if (h.x >= x0 && h.x < x1 && h.z >= z0 && h.z < z1) out.push(h);
        }
      }
      return out;
    },
  };
}
