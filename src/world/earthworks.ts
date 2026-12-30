// Where a road does not have the land laid flat about it: hills close over it (a tunnel) and valleys open under it (a
// viaduct). Everywhere else chunk.ts fades the hills and mountains out toward a road, so that it runs along a valley; on
// these stretches, up to some 600 m of a country road, they stand as they would without it, as far as the other roads
// and what is built near by let them: those keep their ground as it was. On the mountain passes, galleries: a roof over
// the road against falling rock, open to the valley. Pure: decided road by road from the seed. Here too are the tunnels'
// portals and linings; the viaducts' arches are the river bridges' (chunk.ts).
import { CUTTING, FAR, FLAT, type Footprint, REACH } from './chunk.ts';
import { type Fields, newSample, smoothstep } from './fields.ts';
import { hash, rand } from './hash.ts';
import { MS } from './nodes.ts';
import { ROAD_HALF, type Road } from './roads.ts';
import type { Words } from './things.ts';

const CHANCE = 0.72; // of the asphalt roads that could have one, how many do
const HOLD = 200; // m from a road past which it has no say in the land (a little over chunk.ts's FAR)
const RAMP = 100; // m along the road over which the land comes to stand as it would
const [LEAST, MOST] = [230, 620]; // m, such a stretch
const ANCHOR = 9; // more points of the road at either end of it, where nothing is changed
const SOFT = 60; // m of the road that have a say in how wild the land beside a point of it is
const OVER = 9.6; // m of hill over the road where a tunnel starts
const HIGH = 85; // m a mountain stands over a road at the most: more would make its foot a cliff
const DEEP = 11; // m a valley is deep, at the least, under a road carried over it; over less it runs on a bank
const NAMES = ['Kesarghat', 'Nagdhara', 'Chandrasila', 'Suryadwar', 'Meghdwar', 'Himdwar', 'Patharkot', 'Kaladwar', 'Shilaghat', 'Nilparbat', 'Jharnakot', 'Kuhudhar', 'Garudkot', 'Tarakhund', 'Rudrakot', 'Somghat', 'Ratanjot', 'Kiranghat', 'Bhojdwar', 'Devshila', 'Sarangdhar', 'Phulghat', 'Amarkot', 'Dhundwar', 'Trikutghat', 'Dhauladwar', 'Manidhar', 'Vajradwar', 'Neelkund', 'Gaurighat', 'Ambakot', 'Kapildhar', 'Harshila', 'Girnarkot', 'Malinikund', 'Sonadwar', 'Barfakot'];

/** A stretch of road the land closes over and opens under: its points, with some more at either end. */
export interface Works {
  id: number; // the road's
  first: number; // which of the road's points its first is
  half: number;
  x: number[];
  z: number[];
  h: number[];
  nx: number[];
  nz: number[];
  s: number[]; // m along it
  wild: number[]; // 0–1: how far the land stands as it would without the road
  roads: number[]; // points (x, z, x, z, ...) of the other roads about it
  spots: Spot[]; // and what else keeps its ground
  bores: [from: number, to: number][]; // the tunnels, from portal to portal, m along
  opens: [from: number, to: number][]; // the viaducts
  sheds: Shed[];
  box: [number, number, number, number]; // all it changes is in here
  name: string;
}
/** A gallery on a mountainside, m along; `side`: the mountain is on the road's n side (1) or the other (-1). */
export type Shed = [from: number, to: number, side: number];
const BACK = 19; // m from the middle of the road to where a gallery's roof runs into the mountain
/** Ground that keeps its shape: within r m of (x, z). */
export type Spot = [x: number, z: number, r: number];

/** What a stretch makes of the land at a place. */
export interface Lay {
  wild: number;
  hills: number; // 0–1: how high the hills may stand there, for the other roads and what is built
  peaks: number; // and the mountains
  s: number; // m along it
  d: number; // m from it, as chunk.ts counts (a wide road's edge counts as a narrow one's); Infinity where it does not matter
  bore: boolean; // where a tunnel runs
  open: boolean; // where a viaduct does
  inside: number; // m in from the nearer portal
  roof: number; // m over the road the hill may stand there: it is cut back over a portal
}
export const newLay = (): Lay => ({ wild: 0, hills: 0, peaks: 0, s: 0, d: Infinity, bore: false, open: false, inside: 0, roof: Infinity });

const off = new Float64Array(512);
/** What `w` makes of the land at (x, z), into `out`. */
export function layAt(w: Works, x: number, z: number, out: Lay): Lay {
  out.wild = out.s = out.inside = 0;
  out.d = Infinity;
  out.bore = out.open = false;
  if (!w.wild.length || x < w.box[0] || z < w.box[1] || x > w.box[2] || z > w.box[3]) return out; // a gallery leaves the land alone
  const n = w.x.length;
  // Most of its box is far from all of it: a look at every eighth point tells.
  let rough = Infinity;
  for (let k = 0; k < n; k += 8) rough = Math.min(rough, (w.x[k] - x) ** 2 + (w.z[k] - z) ** 2);
  if (rough > (HOLD + 1.5 * (w.s[Math.min(8, n - 1)] - w.s[0])) ** 2) return out;
  let least = Infinity;
  let at = 0;
  for (let k = 0; k < n; k++) {
    const [dx, dz] = [w.x[k] - x, w.z[k] - z];
    const d = (off[k] = Math.sqrt(dx * dx + dz * dz));
    if (d < least) [least, at] = [d, k];
  }
  if (least > HOLD) return out;
  // Not the nearest point's alone: inside a bend the nearest jumps from one arm of it to the other.
  let sum = 0;
  let all = 0;
  for (let k = 0; k < n; k++) {
    const g = 1 - (off[k] - least) / SOFT;
    if (g <= 0) continue;
    all += g * g;
    sum += g * g * w.wild[k];
  }
  if (sum === 0) return out;
  let near = HOLD * HOLD;
  for (let k = 0; k < w.roads.length; k += 2) {
    const [dx, dz] = [w.roads[k] - x, w.roads[k + 1] - z];
    near = Math.min(near, dx * dx + dz * dz);
  }
  near = Math.sqrt(near);
  for (const [sx, sz, r] of w.spots) near = Math.min(near, Math.hypot(sx - x, sz - z) - r);
  out.wild = sum / all;
  out.hills = smoothstep(FLAT, REACH, near);
  out.peaks = smoothstep(FLAT, FAR, near) ** 2;
  if (least > 30) return out;
  let best = Infinity;
  for (let k = Math.max(0, at - 1); k <= Math.min(n - 2, at); k++) {
    const [ex, ez] = [w.x[k + 1] - w.x[k], w.z[k + 1] - w.z[k]];
    const t = Math.min(1, Math.max(0, ((x - w.x[k]) * ex + (z - w.z[k]) * ez) / (ex * ex + ez * ez || 1)));
    const d = Math.hypot(w.x[k] + ex * t - x, w.z[k] + ez * t - z);
    if (d < best) [best, out.s] = [d, w.s[k] + (w.s[k + 1] - w.s[k]) * t];
  }
  out.d = best - (w.half - ROAD_HALF);
  for (const [from, to] of w.bores) {
    if (out.s < from || out.s > to) continue;
    out.bore = true;
    out.inside = Math.min(out.s - from, to - out.s);
    const beside = Math.max(0, out.d - FLAT - CUTTING - 1); // the cut opens out to the sides
    out.roof = crownOf(w.half) + 1.7 + 0.3 * Math.min(out.inside, 4.5) + 1.1 * Math.max(0, out.inside - 4.5) + 1.3 * beside;
  }
  out.open = w.opens.some(([from, to]) => out.s >= from && out.s <= to);
  return out;
}

const lays: Lay[] = [];
/** What each of `works` that has a say at (x, z) makes of the land there: good until the next call. */
export function laysAt(works: Works[], x: number, z: number): Lay[] {
  let n = 0;
  for (const w of works) if (layAt(w, x, z, (lays[n] ??= newLay())).wild > 0) n++;
  return n ? lays.slice(0, n) : NONE;
}
const NONE: Lay[] = [];

export type Earthworks = ReturnType<typeof makeEarthworks>;
/** A road, by its id, and what is built on it, if anything. */
export type Dug = [id: number, w: Works | null];

/**
 * `others(x0, z0, x1, z1, shore)`: the roads touching a box, with the coast's if `shore`. `kept(x0, z0, x1, z1)`: what
 * stands in and about a box whose ground must stay as it was: stops, villages, landmarks, cornfields, the railway.
 */
export function makeEarthworks(f: Fields, others: (x0: number, z0: number, x1: number, z1: number, shore: boolean) => Road[], kept: (x0: number, z0: number, x1: number, z1: number) => Spot[]) {
  const seed = f.seed;
  const s = newSample();
  const lay = newLay();

  /** A mountain pass's galleries, one on each face of it, over a straight between two hairpins. */
  function galleries(r: Road): Works | null {
    const n = r.x.length;
    const along = [0];
    for (let k = 1; k < n; k++) along.push(along[k - 1] + Math.hypot(r.x[k] - r.x[k - 1], r.z[k] - r.z[k - 1]));
    const straight = (k: number) => k > 1 && k + 2 < n && r.nx[k - 1] * r.nx[k + 1] + r.nz[k - 1] * r.nz[k + 1] > 0.9995;
    const under = (k: number, side: number) => straight(k) && f.smooth(r.x[k] + r.nx[k] * side * BACK, r.z[k] + r.nz[k] * side * BACK) - r.h[k] > 6.1;
    const found: [number, number, number][] = [];
    for (let k = 0; k < n; k++) {
      const side = under(k, 1) ? 1 : under(k, -1) ? -1 : 0;
      if (!side) continue;
      const from = k;
      while (under(k + 1, side)) k++;
      if (along[k] - along[from] >= 40) found.push([from, k, side]);
    }
    if (found.length < 2) return null;
    const half = found.length >> 1;
    const pick = [found[hash(seed, r.id, 3, 190) % half], found[half + (hash(seed, r.id, 4, 190) % (found.length - half))]];
    const [first, last] = [pick[0][0] - 1, pick[1][1] + 1];
    const part = (v: number[]) => v.slice(first, last + 1);
    const [x, z] = [part(r.x), part(r.z)];
    return {
      id: r.id, first, half: r.half, x, z, h: part(r.h), nx: part(r.nx), nz: part(r.nz), s: part(along).map((v) => v - along[first]),
      wild: [], roads: [], spots: [], bores: [], opens: [],
      sheds: pick.map(([a, b, side]) => [along[a] - along[first], along[b] - along[first], side]),
      box: [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)], name: '',
    };
  }

  function decide(r: Road): Works | null {
    if (r.pass) return galleries(r);
    const n = r.x.length;
    if (r.coast || r.made || r.city || r.track || r.deck || r.tube || n < 2 * ANCHOR + LEAST / MS || rand(seed, r.id, 0, 190) >= CHANCE) return null;
    // How far the land would stand over the road if it were left as it is, inland and well away from water.
    let shore = false;
    const rough = r.x.map((x, k) => {
      f.sample(x, r.z[k], s);
      if (s.c < 0.3) shore = true;
      return s.c < 0.14 || s.ice > 0 ? 0 : s.detail + s.peak;
    });
    if (Math.max(...rough) < 1.5 * OVER && Math.min(...rough) > -DEEP) return null;
    const box = [Math.min(...r.x) - 2 * HOLD, Math.min(...r.z) - 2 * HOLD, Math.max(...r.x) + 2 * HOLD, Math.max(...r.z) + 2 * HOLD] as const;
    const roads: number[] = [];
    for (const o of others(...box, shore)) {
      if (o === r || o.id === r.id) continue;
      for (let k = 0; k < o.x.length; k++) if (o.x[k] > box[0] && o.x[k] < box[2] && o.z[k] > box[1] && o.z[k] < box[3]) roads.push(o.x[k], o.z[k]);
    }
    const apart = r.x.map((x, k) => {
      let d = Infinity;
      for (let j = 0; j < roads.length; j += 2) d = Math.min(d, (roads[j] - x) ** 2 + (roads[j + 1] - r.z[k]) ** 2);
      return Math.sqrt(d);
    });
    // The longest run of it that could be left so.
    const free = (k: number) => rough[k] !== 0 && apart[k] > 45 && (k % 3 !== 0 || (f.water(r.x[k], r.z[k]) > 90 && !f.cityAt(r.x[k], r.z[k], 640) && !f.trackAt(r.x[k], r.z[k], 400)));
    let [a, b] = [0, -1];
    for (let k = ANCHOR; k < n - ANCHOR; k++) {
      if (!free(k)) continue;
      const from = k;
      while (k + 1 < n - ANCHOR && free(k + 1)) k++;
      if (k - from > b - a) [a, b] = [from, k];
    }
    const along = [0];
    for (let k = 1; k < n; k++) along.push(along[k - 1] + Math.hypot(r.x[k] - r.x[k - 1], r.z[k] - r.z[k - 1]));
    if (b < 0 || along[b] - along[a] < LEAST) return null;
    // Of a long run, a part: the first that comes to something, from a place by chance.
    const points = Math.min(b - a, Math.floor(MOST / MS));
    const places = 1 + Math.floor((b - a - points) / 5);
    const start = hash(seed, r.id, 1, 190) % places;
    let spots: Spot[] | null = null;
    for (let p = 0; p < places; p++) {
      const at = a + ((start + p) % places) * 5;
      if (!lineUp(r, rough, along, roads, [], at, at + points)) continue;
      const w = lineUp(r, rough, along, roads, (spots ??= kept(...box)), at, at + points); // what stands about it takes some finding
      if (w) return w;
    }
    return null;
  }

  /** What comes of leaving the land as it is from point `a` of road `r` to point `b`; null if nothing worth it. */
  function lineUp(r: Road, rough: number[], along: number[], roads: number[], spots: Spot[], a: number, b: number): Works | null {
    const [first, last] = [a - ANCHOR, b + ANCHOR];
    const part = (v: number[]) => v.slice(first, last + 1);
    const full = Math.min(1, HIGH / Math.max(1, ...rough.slice(a, b + 1)));
    const [x, z] = [part(r.x), part(r.z)];
    const box: Works['box'] = [Math.min(...x) - HOLD, Math.min(...z) - HOLD, Math.max(...x) + HOLD, Math.max(...z) + HOLD];
    const about = (px: number, pz: number, far: number) => px > box[0] - far && px < box[2] + far && pz > box[1] - far && pz < box[3] + far;
    const w: Works = {
      id: r.id, first, half: r.half, x, z, h: part(r.h), nx: part(r.nx), nz: part(r.nz),
      s: part(along).map((v) => v - along[first]),
      wild: part(along).map((v) => full * smoothstep(along[a], along[a] + RAMP, v) * smoothstep(along[b], along[b] - RAMP, v)),
      roads: roads.filter((_, k) => about(roads[k & ~1], roads[k | 1], HOLD)),
      spots: spots.filter(([sx, sz, r]) => about(sx, sz, HOLD + r)),
      bores: [], opens: [], sheds: [], box,
      name: NAMES[(((hash(seed, 0, 2, 190) % NAMES.length) + 6 * Math.floor(x[ANCHOR] / 900) + Math.floor(z[ANCHOR] / 900)) % NAMES.length + NAMES.length) % NAMES.length], // no two alike within 5 km
    };
    const n = x.length;
    /** How far the land there stands over what it is now, by the road, where it is about none of it. */
    const more = (px: number, pz: number) => {
      f.sample(px, pz, s);
      const { wild, hills, peaks } = layAt(w, px, pz, lay);
      return wild > 0 ? wild * (s.detail * hills + s.peak * peaks) : 0;
    };
    // The land over the road at each point, on it and to either side; and how far it falls away under it.
    const wide = r.half - ROAD_HALF;
    const over = x.map((_, k) => [0, -8 - wide, 8 + wide, -13 - wide, 13 + wide].map((d) => more(x[k] + w.nx[k] * d, z[k] + w.nz[k] * d) + s.smooth - w.h[k]));
    const dip = x.map((px, k) => more(px, z[k]));
    const runs = (is: (k: number) => boolean) => {
      const out: [number, number][] = [];
      for (let k = 0; k < n; k++) {
        if (!is(k)) continue;
        const from = k;
        while (k + 1 < n && is(k + 1)) k++;
        out.push([from, k]);
      }
      return out;
    };
    // Tunnels, two in a row made one where the hill between them is not much lower.
    const bores = runs((k) => over[k][0] >= OVER && Math.min(over[k][1], over[k][2]) >= 8)
      .reduce<[number, number][]>((out, [from, to]) => {
        const before = out[out.length - 1];
        if (before && over.slice(before[1], from + 1).every((o) => o[0] > 9 && Math.min(o[1], o[2]) > 7.6)) before[1] = to;
        else out.push([from, to]);
        return out;
      }, [])
      .filter(([from, to]) => w.s[to] - w.s[from] >= 64);
    if (bores.some(([from, to], k) => w.s[to] - w.s[from] > 480 || (k > 0 && w.s[from] - w.s[bores[k - 1][1]] < 40))) return null;
    const under = (k: number) => bores.some(([from, to]) => k >= from && k <= to);
    if (over.some((o, k) => !under(k) && (o[0] > 14 || Math.max(o[3], o[4]) > 21))) return null; // a cutting that deep would be a slot
    const opens = runs((k) => dip[k] < -0.3 && over[k][0] < 1).filter(([from, to]) => Math.min(...dip.slice(from, to + 1)) <= -DEEP && w.s[to] - w.s[from] >= 32);
    if (!bores.length && !opens.length) return null;
    w.bores = bores.map(([from, to]) => [w.s[from], w.s[to]]);
    w.opens = opens.map(([from, to]) => [w.s[Math.max(0, from - 1)], w.s[Math.min(n - 1, to + 1)]]);
    return w;
  }

  const made = new Map<number, Works | null>();
  const of = (r: Road): Works | null => {
    let w = made.get(r.id);
    if (w === undefined) made.set(r.id, (w = decide(r)));
    return w;
  };
  return {
    of,
    /** What is built on any of `roads`. */
    on: (roads: Road[]): Works[] => roads.map(of).filter((w) => w !== null),
    /** Is point `k` of road `r` on such a stretch? */
    at(r: Road, k: number): boolean {
      const w = of(r);
      return !!w && k >= w.first && k < w.first + w.x.length;
    },
    /** What is built on `roads`, to be told to a world on another thread, which then need not work it out (`learn`). */
    told: (roads: Road[]): Dug[] => roads.map((r) => [r.id, of(r)]),
    learn(dug: Dug[]) {
      for (const [id, w] of dug) if (!made.has(id)) made.set(id, w);
    },
    /** Is (x, z) under a gallery's roof? */
    sheltered(x: number, z: number): boolean {
      for (const w of made.values()) {
        if (!w?.sheds.length || x < w.box[0] - 9 || z < w.box[1] - 9 || x > w.box[2] + 9 || z > w.box[3] + 9) continue;
        for (let k = 0; k + 1 < w.x.length; k++) {
          if (!shedAt(w, w.s[k])) continue;
          const [ex, ez] = [w.x[k + 1] - w.x[k], w.z[k + 1] - w.z[k]];
          const t = ((x - w.x[k]) * ex + (z - w.z[k]) * ez) / (ex * ex + ez * ez);
          if (t >= 0 && t <= 1 && Math.hypot(w.x[k] + ex * t - x, w.z[k] + ez * t - z) < w.half + 1) return true;
        }
      }
      return false;
    },
    /** What the known tunnels make of (x, z), into `out`: `bore` if one runs there. */
    within(x: number, z: number, out: Lay): Lay {
      out.bore = false;
      for (const w of made.values()) if (w?.bores.length && layAt(w, x, z, out).bore) break;
      return out;
    },
  };
}

/** The gallery `w` has over the road from s m along on, if any. */
export const shedAt = (w: Works, s: number) => w.sheds.find(([from, to]) => s >= from && s < to);
/** Where nothing grows for a gallery. */
export const roofs = (w: Works): Footprint[] =>
  w.x.flatMap((x, k) => {
    const side = shedAt(w, w.s[k])?.[2];
    return side ? [2, 14].map((d) => ({ x: x + w.nx[k] * side * d, z: w.z[k] + w.nz[k] * side * d, w: 12, d: 12 })) : [];
  });

// ---------- a tunnel's portals and its lining

/** Unit vector from point k of a stretch to the one before or after it. */
function toward(w: Works, k: number, way: number): [number, number, number] {
  const [dx, dz] = [w.x[k + way] - w.x[k], w.z[k + way] - w.z[k]];
  const l = Math.hypot(dx, dz);
  return [dx / l, (w.h[k + way] - w.h[k]) / l, dz / l];
}
/** The names over its portals, to those driving in. */
export const boards = (w: Works): Words[] =>
  w.bores.flatMap(([from, to], n) =>
    [[from, 1], [to, -1]].flatMap(([m, way]) => {
      const k = w.s.indexOf(m);
      const into = toward(w, k, way);
      const on = { x: w.x[k] - into[0] * (COLLAR + 0.36), z: w.z[k] - into[2] * (COLLAR + 0.36), yaw: Math.atan2(-into[0], -into[2]), ink: 'black' as const };
      const y = w.h[k] + crownOf(w.half) + 1.16;
      return [
        { ...on, text: `${w.name.toUpperCase()} TUNNEL${w.bores.length > 1 ? ` ${n + 1}` : ''}`, y: y + 0.62, size: 0.5, room: 7 },
        { ...on, text: `${Math.round((to - from) / 5) * 5} M`, y, size: 0.32, room: 5 },
      ];
    }),
  );

export const LAMPS = 12; // m between a tunnel's lamps, set in the foot of the vault on both sides
export const COLLAR = 2.9; // m a portal's masonry reaches either way of where the tunnel starts: past any gap a 2 m grid leaves there
const SPRING = 2.7; // m up its walls the vault starts
const KERB = 0.18; // m high
const STONES = 0.5; // a portal's are twice the size of a roadside wall's
/** Half the width of a tunnel for a road `half` m from its middle to its edge, and the height of its crown over the road. */
export const wideOf = (half: number) => half + 1.5;
export const crownOf = (half: number) => 5 + 0.3 * wideOf(half);
/** Its outline from the foot of one wall over the vault to the foot of the other: m across, m up. */
export function outline(half: number): [number, number][] {
  const [w, rise] = [wideOf(half), crownOf(half) - SPRING];
  const out: [number, number][] = [[w, 0]];
  for (let k = 0; k <= 12; k++) out.push([w * Math.cos((Math.PI * k) / 12), SPRING + rise * Math.sin((Math.PI * k) / 12)]);
  out.push([-w, 0]);
  return out;
}

/** The parts of a lining, as its shader tells them (tunnelview.ts); OUTSIDE is a gallery's own, which its lamps do not reach. */
export const [FLOOR, KERBS, WALLS, OUTSIDE] = [0, 1, 2, 3];
/** A lining's faces: where each corner is in the tunnel (m along, across and up it, and in from the nearer portal), and its normal there (across, up) with its part and half the tunnel's width. */
export interface Lining {
  position: Float32Array;
  normal: Float32Array;
  at: Float32Array;
  face: Float32Array;
}

interface Faces {
  boxes: number[];
  quad(q: number[][], u: number[], v: number[]): void;
}
type Decks = { vertices: number[]; index: number[] };

/** Collects the linings, portals (in `wall`'s masonry) and colliders of the tunnels a chunk `owns` a part of. */
export function liner(ox: number, oz: number) {
  const pos: number[] = [];
  const nor: number[] = [];
  const at: number[] = [];
  const face: number[] = [];
  type Section = { x: number; y: number; z: number; nx: number; nz: number; s: number };
  type Corner = { p: number[]; n: number[]; at: number[]; face: number[] };
  const point = (c: Section, d: number, y: number) => [c.x + c.nx * d - ox, c.y + y, c.z + c.nz * d - oz];
  /** One face, turned so that its front is what is seen from where its first corner's normal points. */
  function add(c: Corner[]) {
    const [A, B, C] = c.map((v) => v.p);
    const [e, g] = [[B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]];
    const n = c[0].n;
    const turned = (e[1] * g[2] - e[2] * g[1]) * n[0] + (e[2] * g[0] - e[0] * g[2]) * n[1] + (e[0] * g[1] - e[1] * g[0]) * n[2] < 0;
    for (const i of turned ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
      pos.push(...c[i].p);
      nor.push(...c[i].n);
      at.push(...c[i].at);
      face.push(...c[i].face);
    }
  }
  /** Faces of a lining W m wide either way of the middle and `deep` m in from the daylight. */
  const facing = (W: number, deep: (c: Section) => number) =>
    /** One between two cross-sections, from (d0, y0) to (d1, y1) across, its normal (na, nu) across and up at either side. */
    (p: Section, q: Section, [d0, y0]: number[], [d1, y1]: number[], n0: number[], n1: number[], part: number, y2 = y0, y3 = y1) => {
      const corner = (c: Section, d: number, y: number, [na, nu]: number[]): Corner => ({ p: point(c, d, y), n: [c.nx * na, nu, c.nz * na], at: [c.s, d, y, deep(c)], face: [na, nu, part, W] });
      add([corner(p, d0, y0, n0), corner(q, d0, y2, n0), corner(q, d1, y3, n1), corner(p, d1, y1, n1)]);
    };

  /** A gallery: the mountain behind a wall on one side, columns toward the valley on the other. `ground`: the land's height. */
  function shed(w: Works, [from, to, side]: Shed, ground: (x: number, z: number) => number, owns: (x: number, z: number) => boolean, wall: Faces, decks: Decks) {
    const W = wideOf(w.half);
    const [low, high] = [4.85, 5.35]; // m up, the roof's underside over the valley's edge and by the wall
    const [edge, rail] = [-(w.half + 1.55) * side, -(w.half + 0.8) * side]; // m across: the roof's edge, the parapet's face
    const [lit, open] = [facing(W, () => 3), facing(W, () => 0)];
    const sections = w.x.flatMap((x, k): Section[] => (w.s[k] >= from && w.s[k] <= to ? [{ x, y: w.h[k], z: w.z[k], nx: w.nx[k], nz: w.nz[k], s: w.s[k] }] : []));
    const back = sections.map((c) => Math.max(5.8, ground(c.x + c.nx * side * BACK, c.z + c.nz * side * BACK) - c.y - 0.3)); // m up, where the roof runs into the mountain
    const across = [-side, 0]; // toward the valley
    for (let k = 0; k + 1 < sections.length; k++) {
      const [p, q] = [sections[k], sections[k + 1]];
      if (!owns((p.x + q.x) / 2, (p.z + q.z) / 2)) continue;
      const e = (w.half + 0.1) * side;
      lit(p, q, [-e, 0.06], [e, 0.06], [0, 1], [0, 1], FLOOR);
      for (const [d, f] of [[e, W * side], [-e, rail]]) {
        lit(p, q, [d, -0.3], [d, KERB], [-Math.sign(d), 0], [-Math.sign(d), 0], KERBS);
        lit(p, q, [d, KERB], [f, KERB], [0, 1], [0, 1], KERBS);
      }
      lit(p, q, [W * side, KERB], [W * side, high], across, across, WALLS);
      lit(p, q, [edge, low], [W * side, high], [0, -1], [0, -1], WALLS);
      open(p, q, [edge, low], [edge, low + 0.95], across, across, OUTSIDE);
      open(p, q, [edge, low + 0.95], [BACK * side, back[k]], [0, 1], [0, 1], OUTSIDE, low + 0.95, back[k + 1]);
      const outer = rail - 0.35 * side;
      lit(p, q, [rail, KERB], [rail, 0.85], [side, 0], [side, 0], WALLS);
      open(p, q, [rail, 0.85], [outer, 0.85], [0, 1], [0, 1], OUTSIDE);
      open(p, q, [outer, -2.5], [outer, 0.85], across, across, OUTSIDE);
      const [yaw, len] = [Math.atan2(q.x - p.x, q.z - p.z), Math.hypot(q.x - p.x, q.z - p.z) / 2 + 0.2];
      for (const [d, up] of [[(W + 0.3) * side, 1.6], [rail - 0.3 * side, 0]]) wall.boxes.push(...point({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2, nx: p.nx, nz: p.nz, s: 0 }, d, up), yaw, len, up + 0.85, q.y - p.y);
      const v = decks.vertices.length / 3; // what comes down the mountain comes to rest on it
      for (const c of [point(p, edge, low + 0.95), point(q, edge, low + 0.95), point(q, BACK * side, back[k + 1]), point(p, BACK * side, back[k])]) decks.vertices.push(...c);
      decks.index.push(v, v + 1, v + 2, v, v + 2, v + 3);
      // The columns, clear of the lamps.
      const [tx, tz] = [(q.x - p.x) / (2 * len - 0.4), (q.z - p.z) / (2 * len - 0.4)];
      for (let s = Math.ceil(p.s / 4) * 4; s < q.s; s += 4) {
        const t = (s - p.s) / (q.s - p.s);
        const c: Section = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, nx: p.nx, nz: p.nz, s };
        const [a, b] = [-0.28, 0.28].map((m) => ({ ...c, x: c.x + tx * m, z: c.z + tz * m, s: s + m }));
        const [i, o] = [rail - 0.02 * side, rail - 0.62 * side];
        lit(a, b, [i, 0.85], [i, low + 0.05], [side, 0], [side, 0], WALLS);
        open(a, b, [o, -2.5], [o, low + 0.05], across, across, OUTSIDE);
        for (const [c, way] of [[a, -1], [b, 1]] as const) plate(c, [tx * way, 0, tz * way], [[i, -2.5], [o, -2.5], [o, low + 0.05], [i, low + 0.05]], WALLS, 1.5);
      }
    }
    // Its ends: a beam over the road, and the gap between its wall and the mountain filled.
    for (const [k, way] of [[0, -1], [sections.length - 1, 1]]) {
      const c = sections[k];
      if (!c || !owns(c.x, c.z)) continue;
      const [tx, tz] = [c.nz * way, -c.nx * way];
      const by = sections[k - way];
      const n = tx * (c.x - by.x) + tz * (c.z - by.z) > 0 ? [tx, 0, tz] : [-tx, 0, -tz];
      const roof = (d: number) => low + 0.95 + ((back[k] - low - 0.95) * Math.abs(d - edge)) / Math.abs(BACK * side - edge);
      plate(c, n, [[edge, low], [W * side, high], [W * side, roof(W * side)], [edge, low + 0.95]], OUTSIDE, 0);
      plate(c, n, [[W * side, -1], [BACK * side, -1], [BACK * side, back[k]], [W * side, roof(W * side)]], OUTSIDE, 0);
    }
    /** A face square to the road at `c`, its corners m across and up. */
    function plate(c: Section, n: number[], corners: number[][], part: number, deep: number) {
      add(corners.map(([d, y]) => ({ p: point(c, d, y), n, at: [d, d, y, deep], face: [1, 0, part, W] })));
    }
  }

  function bore(w: Works, owns: (x: number, z: number) => boolean, wall: Faces, decks: Decks) {
    const W = wideOf(w.half);
    const ring = outline(w.half);
    for (const [from, to] of w.bores) {
      const a = w.s.indexOf(from);
      const b = w.s.indexOf(to);
      // The cross-sections it is drawn between: the road's own points, and one more out at the mouth of either portal.
      const sections: Section[] = [];
      for (let k = a; k <= b; k++) sections.push({ x: w.x[k], y: w.h[k], z: w.z[k], nx: w.nx[k], nz: w.nz[k], s: w.s[k] });
      for (const [k, way] of [[a, -1], [b, 1]]) {
        const [dx, dy, dz] = toward(w, k, way);
        const mouth = { x: w.x[k] + dx * COLLAR, y: w.h[k] + dy * COLLAR, z: w.z[k] + dz * COLLAR, nx: w.nx[k], nz: w.nz[k], s: w.s[k] + way * COLLAR };
        if (way < 0) sections.unshift(mouth);
        else sections.push(mouth);
      }
      const put = facing(W, (c) => Math.min(c.s - from, to - c.s));
      const smooth = (i: number): number[] => {
        if (i <= 0) return [-1, 0];
        if (i >= ring.length - 1) return [1, 0];
        const [d, y] = ring[i];
        const [na, nu] = [-d / (W * W), -(y - SPRING) / (crownOf(w.half) - SPRING) ** 2];
        const l = Math.hypot(na, nu) || 1;
        return [na / l, nu / l];
      };
      for (let k = 0; k + 1 < sections.length; k++) {
        const [p, q] = [sections[k], sections[k + 1]];
        if (!owns((p.x + q.x) / 2, (p.z + q.z) / 2)) continue;
        for (let i = 0; i + 1 < ring.length; i++) put(p, q, ring[i], ring[i + 1], smooth(i), smooth(i + 1), WALLS);
        // The road: under the open road's own surface out at the mouth, and in its place inside.
        const mouth = k === 0 || k + 2 === sections.length;
        put(p, q, [-w.half - 0.1, mouth ? 0 : 0.06], [w.half + 0.1, mouth ? 0 : 0.06], [0, 1], [0, 1], FLOOR);
        for (const side of [-1, 1]) {
          const [e, f] = [side * (w.half + 0.1), side * W];
          put(p, q, [e, -0.3], [e, KERB], [-side, 0], [-side, 0], KERBS);
          put(p, q, [e, KERB], [f, KERB], [0, 1], [0, 1], KERBS);
          const [mx, mz] = [(p.x + q.x) / 2 + ((p.nx + q.nx) / 2) * side * (W + 0.3), (p.z + q.z) / 2 + ((p.nz + q.nz) / 2) * side * (W + 0.3)];
          wall.boxes.push(mx - ox, (p.y + q.y) / 2 + 1.6, mz - oz, Math.atan2(q.x - p.x, q.z - p.z), Math.hypot(q.x - p.x, q.z - p.z) / 2 + 0.2, 2, q.y - p.y);
        }
      }
      // The portals.
      for (const [k, way] of [[a, 1], [b, -1]]) {
        if (!owns(w.x[k], w.z[k])) continue;
        const into = toward(w, k, way); // into the tunnel
        const [cx, cy, cz, nx, nz] = [w.x[k], w.h[k], w.z[k], w.nx[k], w.nz[k]];
        const p = (t: number, d: number, y: number) => [cx + into[0] * t + nx * d, cy + into[1] * t + y, cz + into[2] * t + nz * d];
        // Its front, in upright strips: from the ground, or the arch, up to a coping a little over the hill behind it.
        const B = FLAT + CUTTING + 1.4 + w.half - ROAD_HALF;
        const arch = ring.slice(1, -1).map(([d, y]) => [d, y]).reverse(); // from -W to W
        const stops = [-B, -W - 1.5, ...arch.map(([d]) => d), W + 1.5, B];
        const high = crownOf(w.half) + 3.3;
        const top = stops.map((d) => high - (Math.abs(d) > W + 2 ? 1.2 : 0)); // its wings a step lower
        const foot = (i: number) => (Math.abs(stops[i]) <= W + 1e-6 ? arch.find(([d]) => d === stops[i])![1] : -2);
        const block = (d0: number, d1: number, y0: number, y1: number, high: number, e = 0) => { // of its masonry, `e` m proud of the front
          const u = [d0, d1, d1, d0].map((v) => v * STONES);
          const front = -COLLAR - e;
          wall.quad([p(front, d0, y0), p(front, d1, y1), p(front, d1, high), p(front, d0, high)], u, [y0, y1, high, high].map((v) => v * STONES));
          wall.quad([p(front, d0, high), p(front, d1, high), p(COLLAR, d1, high), p(COLLAR, d0, high)], u, [0, 0, 1, 1].map((v) => v * (2 * COLLAR + e) * STONES));
          for (const d of e ? [d0, d1] : []) wall.quad([p(front, d, y0), p(-COLLAR, d, y0), p(-COLLAR, d, high), p(front, d, high)], [0, e, e, 0], [y0, y0, high, high].map((v) => v * STONES));
        };
        for (let i = 0; i + 1 < stops.length; i++) {
          const [d0, d1] = [stops[i], stops[i + 1]];
          const [y0, y1] = Math.abs(d0 + d1) / 2 < W ? [foot(i), foot(i + 1)] : [-2, -2];
          const high = Math.min(top[i], top[i + 1]);
          block(d0, d1, y0, y1, high);
          const u = [d0, d1, d1, d0].map((v) => v * STONES);
          const back = Math.abs(d0 + d1) / 2 < W ? crownOf(w.half) + 0.3 : -1;
          wall.quad([p(COLLAR, d0, back), p(COLLAR, d1, back), p(COLLAR, d1, high), p(COLLAR, d0, high)], u, [back, back, high, high].map((v) => v * STONES));
          // The coping, standing a little proud of it.
          const [e, lo] = [0.25, 0.6];
          wall.quad([p(-COLLAR - e, d0, high - lo), p(-COLLAR - e, d1, high - lo), p(-COLLAR - e, d1, high + 0.12), p(-COLLAR - e, d0, high + 0.12)], [d0, d1, d1, d0], [0, 0, 0.72, 0.72]);
          wall.quad([p(-COLLAR - e, d0, high + 0.12), p(-COLLAR - e, d1, high + 0.12), p(-COLLAR + 0.5, d1, high + 0.12), p(-COLLAR + 0.5, d0, high + 0.12)], [d0, d1, d1, d0], [0, 0, 0.75, 0.75]);
          wall.quad([p(-COLLAR, d0, high - lo), p(-COLLAR, d1, high - lo), p(-COLLAR - e, d1, high - lo), p(-COLLAR - e, d0, high - lo)], [d0, d1, d1, d0], [0, 0, e, e]);
          const v = decks.vertices.length / 3; // the car can come this way over the hill
          for (const c of [p(-COLLAR, d0, high), p(-COLLAR, d1, high), p(COLLAR, d1, high), p(COLLAR, d0, high)]) decks.vertices.push(c[0] - ox, c[1], c[2] - oz);
          decks.index.push(v, v + 1, v + 2, v, v + 2, v + 3);
        }
        for (const side of [-1, 1]) block(side * (W + 0.95), side * (W + 2.25), -2, -2, high + 0.55, 0.5); // a buttress on either side of the arch
        for (const d of [-B, B]) {
          const t = top[0];
          wall.quad([p(-COLLAR, d, -2), p(COLLAR, d, -2), p(COLLAR, d, t), p(-COLLAR, d, t)], [0, 2 * COLLAR, 2 * COLLAR, 0].map((v) => v * STONES), [-2, -2, t, t].map((v) => v * STONES));
        }
        const [low, tall] = [crownOf(w.half) + 0.98, crownOf(w.half) + 2.42]; // the slab its name is on, plain: one spot of the stone
        wall.quad([p(-COLLAR - 0.32, -4, low), p(-COLLAR - 0.32, 4, low), p(-COLLAR - 0.32, 4, tall), p(-COLLAR - 0.32, -4, tall)], [0.3, 0.32, 0.32, 0.3], [0.3, 0.3, 0.32, 0.32]);
        wall.quad([p(-COLLAR - 0.32, -4, low), p(-COLLAR - 0.32, 4, low), p(-COLLAR, 4, low), p(-COLLAR, -4, low)], [0.3, 0.32, 0.32, 0.3], [0.3, 0.3, 0.32, 0.32]);
        // The arch's own stones, a ring standing proud round the opening.
        const out = ring.map(([d, y], i) => {
          const [na, nu] = smooth(i);
          return [d - na * 0.75, i === 0 || i === ring.length - 1 ? 0 : y - nu * 0.75];
        });
        let round = 0;
        for (let i = 0; i + 1 < ring.length; i++) {
          const l = Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]);
          const u = [round, round + l, round + l, round];
          const e = -COLLAR - 0.16;
          wall.quad([p(e, ...pair(ring[i])), p(e, ...pair(ring[i + 1])), p(e, ...pair(out[i + 1])), p(e, ...pair(out[i]))], u, [0, 0, 0.75, 0.75]);
          wall.quad([p(e, ...pair(out[i])), p(e, ...pair(out[i + 1])), p(-COLLAR, ...pair(out[i + 1])), p(-COLLAR, ...pair(out[i]))], u, [0, 0, 0.16, 0.16]);
          wall.quad([p(e, ...pair(ring[i])), p(e, ...pair(ring[i + 1])), p(-COLLAR + 0.02, ...pair(ring[i + 1])), p(-COLLAR + 0.02, ...pair(ring[i]))], u, [0, 0, 0.16, 0.16]);
          round += l;
        }
      }
    }
  }
  return {
    bore,
    shed,
    mesh: (): Lining | null => (pos.length ? { position: Float32Array.from(pos), normal: Float32Array.from(nor), at: Float32Array.from(at), face: Float32Array.from(face) } : null),
  };
}
const pair = (v: number[]): [number, number] => [v[0], v[1]];
