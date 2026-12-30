// The one railway: a viaduct beside the longest unbroken stretch of highway near the start, so that a train can be raced
// from the road (train.ts). It passes over the roads it meets. Pure: the seed decides it, and it changes no land.
import type { Fields } from './fields.ts';
import { GRID, nodePoint } from './nodes.ts';

const OFF = 15; // m from the highway's middle to the railway's
const DECK = 8.4; // m the rails are over the road, about
const REACH = 12; // grid lines from the middle of the map it may be on
const FAR = 40; // grid squares along a line it may go
const GRADE = 0.045;
const ROUND = 8; // points either way
export const STEP = 10; // m between points

export interface Railway {
  x: number[];
  z: number[];
  h: number[]; // of the rails
  length: number; // m; its points are STEP apart
}

/** The highway it runs beside: grid line `m`, along z (`dir` 1) or x, over `n` squares on from square `from`. */
export interface RailLine {
  dir: number;
  m: number;
  from: number;
  n: number;
}
/** The longest run of highway over `land` whose nodes, but for the last, are `clear`; null if none is long enough. (A
 * highway stands wherever its nodes do: nodes.ts.) */
export function railLine(seed: number, land: (x: number, z: number) => boolean, clear: (x: number, z: number) => boolean): RailLine | null {
  let best = { n: 8, dir: 0, m: 0, from: 0 }; // at least this long
  for (let m = -REACH; m <= REACH; m += 3) {
    for (const dir of [0, 1]) {
      const node = (k: number) => (dir ? nodePoint(seed, m, k) : nodePoint(seed, k, m));
      let run = 0;
      for (let k = -FAR; k <= FAR; k++) {
        run = land(...node(k)) && land(...node(k + 1)) && clear(...node(k)) ? run + 1 : 0;
        if (run > best.n) best = { n: run, dir, m, from: k - run + 1 };
      }
    }
  }
  return best.n === 8 ? null : best;
}
/** m from (x, z) to the line, about. */
export function offLine(l: RailLine, x: number, z: number): number {
  const [along, across] = l.dir ? [z, x] : [x, z];
  const past = Math.max((l.from + 0.5) * GRID - along, along - (l.from + l.n + 0.5) * GRID, 0);
  return Math.hypot(past, across - (l.m + 0.5) * GRID);
}

/** `between`: the road between two neighbouring grid nodes, as points (roads.ts). */
export function makeRailway(f: Fields, between: (ax: number, az: number, bx: number, bz: number) => [number, number][]): Railway | null {
  const { nodeAt } = f.nodes;
  const best = f.rail;
  if (!best) return null;
  const node = (k: number) => (best.dir ? nodeAt(best.m, k) : nodeAt(k, best.m));
  const road: [number, number][] = [];
  for (let k = best.from; k < best.from + best.n; k++) {
    const points = between(...node(k), ...node(k + 1));
    road.push(...(k > best.from ? points.slice(1) : points));
  }
  const r: Railway = { x: [], z: [], h: [], length: 0 };
  let due = 0; // m on along the road to the next point
  for (let k = 0; k + 1 < road.length; k++) {
    const [[ax, az], [bx, bz]] = [road[k], road[k + 1]];
    const l = Math.hypot(bx - ax, bz - az);
    // Its direction from a little way back to a little way on, so that the railway beside it bends smoothly.
    const [p, q] = [road[Math.max(0, k - 3)], road[Math.min(road.length - 1, k + 4)]];
    const pq = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (; due < l; due += STEP) {
      const [x, z] = [ax + ((bx - ax) * due) / l, az + ((bz - az) * due) / l];
      r.x.push(x - ((q[1] - p[1]) / pq) * OFF);
      r.z.push(z + ((q[0] - p[0]) / pq) * OFF);
      r.h.push(f.smooth(x, z) + DECK); // the height the road sits on
    }
    due -= l;
  }
  r.length = (r.x.length - 1) * STEP;
  // No steeper than GRADE, held up over the dips; then its corners rounded. Never nearer the road than it was, but for a
  // little at the top of a hill.
  const last = r.h.length - 1;
  for (let k = 1; k <= last; k++) r.h[k] = Math.max(r.h[k], r.h[k - 1] - GRADE * STEP);
  for (let k = last - 1; k >= 0; k--) r.h[k] = Math.max(r.h[k], r.h[k + 1] - GRADE * STEP);
  r.h = r.h.map((_, k) => {
    const part = r.h.slice(Math.max(0, k - ROUND), k + ROUND + 1);
    return part.reduce((a, b) => a + b, 0) / part.length;
  });
  return r;
}

/** Where `m` along the railway is: x, y (the rails) and z, and the way it goes there. */
export function railAt(r: Railway, m: number): { x: number; y: number; z: number; yaw: number; pitch: number } {
  const k = Math.max(0, Math.min(r.x.length - 2, Math.floor(m / STEP)));
  const t = m / STEP - k;
  const [dx, dz, dh] = [r.x[k + 1] - r.x[k], r.z[k + 1] - r.z[k], r.h[k + 1] - r.h[k]];
  return { x: r.x[k] + dx * t, y: r.h[k] + dh * t, z: r.z[k] + dz * t, yaw: Math.atan2(dx, dz), pitch: Math.atan2(dh, STEP) };
}

/** Finds the railway near a point quickly: its points bucketed on a grid. */
export function railIndex(r: Railway) {
  const cells = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / GRID)},${Math.floor(z / GRID)}`;
  r.x.forEach((x, k) => {
    const at = key(x, r.z[k]);
    const list = cells.get(at);
    if (list) list.push(k);
    else cells.set(at, [k]);
  });
  return {
    /** Its points in box [x0, x1] × [z0, z1]. */
    inBox(x0: number, z0: number, x1: number, z1: number): number[] {
      const out: number[] = [];
      for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++)
        for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++)
          for (const k of cells.get(`${i},${j}`) ?? []) if (r.x[k] >= x0 && r.x[k] <= x1 && r.z[k] >= z0 && r.z[k] <= z1) out.push(k);
      return out;
    },
    /** The point nearest world (x, z) within `reach` m, and how far it is; null if none. */
    near(x: number, z: number, reach: number): { k: number; d: number } | null {
      let best: { k: number; d: number } | null = null;
      for (const k of this.inBox(x - reach, z - reach, x + reach, z + reach)) {
        const d = Math.hypot(r.x[k] - x, r.z[k] - z);
        if (d <= (best?.d ?? reach)) best = { k, d };
      }
      return best;
    },
  };
}
