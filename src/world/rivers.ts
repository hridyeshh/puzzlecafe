// Rivers, lakes, waterfalls and glaciers. Water runs on the grid between the road grid's nodes: from each point to the
// lowest of its eight neighbours, so it crosses roads well away from their junctions and nearly square on, valleys join
// as valleys do, and it always ends in the sea or in a lake. What a point drains decides how wide its river is, and whether
// there is one. High in the mountains the same valleys hold glaciers.
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { hash, mulberry32, rand } from './hash.ts';
import { GRID, isHighway, nodePoint } from './nodes.ts';

const NEED = 4; // km² of rain a river needs behind it to show
const NEED_ICE = 1.6; // and a glacier
const ICY = 0.8; // how far up into a range (0–1) glaciers start
export const BANK = 3.4; // m a valley's floor stands over its water
const CUT = 9; // m the water lies below the lie of the land (which swells by as much either way), so it never stands over it
const WANDER = 20; // m the valleys are cut by here more, there less, so water finds a winding way down an even slope
const CANYON = 24; // m further down in the desert
const LIP = 2.5; // m either side of a waterfall's middle: it comes down over twice that
const STEP = 24; // m between a course's points
const LATTICE = 32; // m between the points the valleys are read at
const REACH = 700; // m from the water its valley may reach
const BUCKET = 64; // m a side of the squares that courses are looked up in
export const NEAR = 60; // m from the water's edge within which the distance to it is exact
export const DRY = 1e6; // the distance to water where there is none

/** The water, and the ice, at a point. */
export interface Flow {
  bank: number; // m from the water's edge, below 0 in it (exact within NEAR of it); DRY where there is none
  level: number; // that water's
  soft: number; // 0 a river, 1 a lake: how gently its shore shelves
  half: number; // half its width
  lax: number; // 0–1: how gently its banks slope here
  broad: number; // m from the edge of any water or ice, smooth: what the valley is shaped by
  rim: number; // the height the valley's floor lies at
  ice: number; // 0–1: glacier
  top: number; // and its surface
  silt: number; // 0–1: how much rubble lies on it; on dry land, a volcano's cinders
}
export const newFlow = (): Flow => ({ bank: DRY, level: 0, soft: 0, half: 0, lax: 0, broad: DRY, rim: 0, ice: 0, top: 0, silt: 0 });

/** A stretch of river or glacier as flat per-point arrays. */
export interface Course {
  ice: boolean;
  snout: boolean; // ice that ends here, melting
  x: number[];
  z: number[];
  half: number[]; // m from its middle to its edge
  level: number[]; // the water's surface; the ground under the ice
  rim: number[]; // the valley floor's height
  box: [number, number, number, number];
}
export interface Lake {
  x: number;
  z: number;
  r: number; // m, about
  cos: number; // which way it is long
  sin: number;
  level: number;
  rim: number;
}
/** Water for a tile: vertices from its middle, wound to face up. */
export interface WaterMesh {
  position: Float32Array;
  flow: Float32Array; // which way it runs (x, z), how fast (m/s), and m from the shore, below 0 in the water
  run: Float32Array; // m along the river and m across it from its middle; on a lake just x and z
  index: Uint32Array;
  level: number; // about
  falls: Float32Array; // FALLS numbers for each waterfall: its foot (x, y, z), half its width, its drop, and which way it falls (x, z)
}
export const FALLS = 7;
interface Node {
  x: number;
  z: number;
  d: number; // the lie of the land there; below 0: the sea
  shut: boolean; // in a city or on a track: no water runs here
}

/** The lie of the land, all pure functions of a place. */
export interface Lie {
  /** Smooth height without swell, cliffs or hills; below 0 in the sea. */
  drain(x: number, z: number): number;
  /** How high water may stand by the coast: no higher than the land, as it comes down to the sea. Infinity inland. */
  brink(x: number, z: number): number;
  /** km² of rain a km² here sheds (deserts little, rainforest much). */
  rain(x: number, z: number): number;
  arid(x: number, z: number): number;
  /** 0–1: how far up into a mountain range. */
  lift(x: number, z: number): number;
  shut(x: number, z: number): boolean;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const SIDES = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const; // round the clock: four on is back
const keyOf = (i: number, j: number) => (i + 1048576) * 2097152 + (j + 1048576);

export type Rivers = ReturnType<typeof makeRivers>;

export function makeRivers(seed: number, lie: Lie) {
  const noise = (salt: number) => new SimplexNoise({ random: mulberry32(hash(seed, salt)) });
  const [bendX, bendZ, shore, cracks, ways] = [21, 22, 23, 24, 25].map(noise);
  /**
   * Where a course that would run by (x, z) does: pushed aside this way and that, so it meanders, and off the junctions of
   * the road grid.
   */
  const bent = (x: number, z: number): [number, number] => {
    let bx = x + bendX.noise(x / 900, z / 900) * 120 + bendX.noise(x / 260 + 40, z / 260) * 38;
    let bz = z + bendZ.noise(x / 900, z / 900) * 120 + bendZ.noise(x / 260 + 40, z / 260) * 38;
    const [i, j] = [Math.floor(bx / GRID), Math.floor(bz / GRID)];
    const [nx, nz] = nodePoint(seed, i, j);
    const d = Math.hypot(bx - nx, bz - nz);
    if (d < CLEAR) {
      const k = (CLEAR * 0.55 + d * 0.45) / Math.max(d, 1);
      [bx, bz] = [nx + (bx - nx) * k, nz + (bz - nz) * k];
    }
    return [bx, bz];
  };
  const CLEAR = 150;

  const nodes = new Map<number, Node>();
  const node = (i: number, j: number): Node => {
    const key = keyOf(i, j);
    let n = nodes.get(key);
    if (!n) {
      const [x, z] = [(i + (rand(seed, i, j, 81) - 0.5) * 0.4) * GRID, (j + (rand(seed, i, j, 82) - 0.5) * 0.4) * GRID];
      const land = lie.drain(x, z);
      const cut = Math.min(WANDER, land / 2) * (1 - 0.7 * ways.noise(x / 4200, z / 4200) - 0.6 * ways.noise(x / 1700 + 70, z / 1700));
      n = { x, z, d: land < 0 ? land : Math.max(land - Math.max(cut, 0) - CANYON * lie.arid(x, z), 0.01), shut: lie.shut(x, z) }; // a canyon never cuts below the sea
      if (nodes.size >= 65536) nodes.clear();
      nodes.set(key, n);
    }
    return n;
  };
  const levelOf = (n: Node) => Math.max(n.d - CUT, 0) + 0.12;
  const nexts = new Map<number, number>();
  /** Which of its SIDES (i, j) runs off to; -1: nowhere (the sea, a lake, a city). */
  const next = (i: number, j: number): number => {
    const key = keyOf(i, j);
    let k = nexts.get(key);
    if (k === undefined) {
      const n = node(i, j);
      k = -1;
      let low = n.d;
      if (n.d >= 0 && !n.shut) {
        SIDES.forEach(([di, dj], s) => {
          // Corner to corner a square is crossed one way only, so no two rivers cross.
          if (di && dj && (hash(seed, i + Math.min(di, 0), j + Math.min(dj, 0), 86) & 1) !== (di === dj ? 1 : 0)) return;
          const o = node(i + di, j + dj);
          const d = di && dj ? n.d - (n.d - o.d) * 0.75 : o.d; // the longer way: its drop counts for less
          if (!o.shut && o.d < n.d && d < low) [low, k] = [d, s];
        });
      }
      if (nexts.size >= 65536) nexts.clear();
      nexts.set(key, k);
    }
    return k;
  };
  const sums = new Map<number, number>();
  /** km² of rain that comes through (i, j): its own square, and all that runs into it. */
  const drained = (i: number, j: number): number => {
    const key = keyOf(i, j);
    let sum = sums.get(key);
    if (sum === undefined) {
      const n = node(i, j);
      sum = n.shut || n.d < 0 ? 0 : lie.rain(n.x, n.z);
      SIDES.forEach(([di, dj], s) => {
        if (next(i + di, j + dj) === (s + 4) % 8) sum! += drained(i + di, j + dj); // it runs back this way
      });
      if (sums.size >= 65536) sums.clear();
      sums.set(key, sum);
    }
    return sum;
  };
  const icy = (i: number, j: number) => {
    const n = node(i, j);
    return n.d >= 0 && !n.shut && lie.lift(n.x, n.z) > ICY;
  };
  /** Does a glacier run from (i, j) to the next point? Not over a highway: those run unbroken. */
  const iceStep = (i: number, j: number): boolean => {
    const s = next(i, j);
    if (s < 0 || drained(i, j) < NEED_ICE || !icy(i, j)) return false;
    const [di, dj] = SIDES[s];
    if (!icy(i + di, j + dj)) return false;
    return crossed(i, j, s).every(([a, b, d]) => !isHighway(a, b, d));
  };
  /** The edges of the road grid (nodes.ts) that a step from (i, j) by side s crosses. */
  const crossed = (i: number, j: number, s: number): [number, number, number][] => {
    const [di, dj] = SIDES[s];
    const [a, b] = [Math.min(i, i + di), Math.min(j, j + dj)];
    if (!dj) return [[a, b - 1, 1]];
    if (!di) return [[a - 1, b, 0]];
    // Corner to corner, past the junction in the middle on the side of `past`: over the two roads that leave it there.
    const [px, pz] = past(a, b, di === dj);
    return [px > 0 ? [a, b, 0] : [a - 1, b, 0], pz > 0 ? [a, b, 1] : [a, b - 1, 1]];
  };
  /** Which side of the junction in square (a, b) a river crossing the square corner to corner (`fall`: low x and z to high) goes by. */
  const past = (a: number, b: number, fall: boolean): [number, number] => {
    const side = hash(seed, a, b, 87) & 1 ? 1 : -1;
    return fall ? [side, -side] : [side, side];
  };
  const shows = (i: number, j: number) => drained(i, j) >= NEED || iceStep(i, j);
  const riverHalf = (sum: number) => Math.min(25, 3.5 + 2.3 * Math.sqrt(sum));
  const iceHalf = (sum: number) => Math.min(165, 78 + 24 * Math.sqrt(sum));

  /** The stretches of water and ice round point (i, j): each comes in from the middle of a step and goes out by the middle
   * of the next, so what joins there joins running the same way. */
  function around(i: number, j: number): { courses: Course[]; lakes: Lake[] } {
    const n = node(i, j);
    const courses: Course[] = [];
    const lakes: Lake[] = [];
    const s = next(i, j);
    const sum = drained(i, j);
    const level = n.d < 0 ? 0.12 : levelOf(n);
    const inflows = SIDES.map(([di, dj], k) => [i + di, j + dj, k] as const).filter(([a, b, k]) => next(a, b) === (k + 4) % 8 && shows(a, b));
    if (inflows.length === 0 && !(s >= 0 && shows(i, j))) return { courses, lakes };
    const canyon = CANYON * lie.arid(n.x, n.z);
    const rimOf = (w: number) => w + BANK + canyon;
    /** The middle of the step from (a, b) by side k: x, z, level, and the unit way it runs. */
    const mid = (a: number, b: number, k: number) => {
      const [di, dj] = SIDES[k];
      const [p, q] = [node(a, b), node(a + di, b + dj)];
      const w = ((p.d < 0 ? 0.12 : levelOf(p)) + (q.d < 0 ? 0.12 : levelOf(q))) / 2;
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      let [x, z] = [(p.x + q.x) / 2, (p.z + q.z) / 2];
      if (di && dj) {
        const [ci, cj] = [Math.min(a, a + di), Math.min(b, b + dj)];
        const [px, pz] = past(ci, cj, di === dj);
        const [nx, nz] = nodePoint(seed, ci, cj);
        const off = iceStep(a, b) ? 175 : 130;
        [x, z] = [nx + px * off, nz + pz * off];
      }
      return [x, z, w, (q.x - p.x) / l, (q.z - p.z) / l];
    };
    /** The course from p by way of q to r (q null: straight), setting out and arriving as they run, over [t0, t1] of it,
     * `half` m wide either side. */
    const run = (p: number[], q: number[] | null, r: number[], half: [number, number], ice: boolean, t0 = 0, t1 = 1, fall = 0) => {
      const c: Course = { ice, snout: ice && t1 === SNOUT, x: [], z: [], half: [], level: [], rim: [], box: [0, 0, 0, 0] };
      const long = (q ? Math.hypot(q[0] - p[0], q[1] - p[1]) + Math.hypot(r[0] - q[0], r[1] - q[1]) : Math.hypot(r[0] - p[0], r[1] - p[1])) * (t1 - t0);
      const steps = Math.max(2, Math.ceil(long / STEP));
      const [la, lb] = q ? [Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.66, Math.hypot(r[0] - q[0], r[1] - q[1]) * 0.66] : [0, 0];
      const on = (k: number, t: number) => {
        if (!q) return lerp(p[k], r[k], t);
        if (k === 2) return (1 - t) ** 2 * p[2] + 2 * t * (1 - t) * q[2] + t * t * r[2];
        return (1 - t) ** 3 * p[k] + 3 * (1 - t) ** 2 * t * (p[k] + p[k + 3] * la) + 3 * (1 - t) * t * t * (r[k] - r[k + 3] * lb) + t ** 3 * r[k];
      };
      let ts = Array.from({ length: steps + 1 }, (_, k) => t0 + ((t1 - t0) * k) / steps);
      if (fall) ts = [...ts.filter((t) => Math.abs(t - FALL) * long > 9), FALL - LIP / long, FALL + LIP / long].sort((a, b) => a - b);
      for (const t of ts) {
        const [x, z] = [on(0, t), on(1, t)];
        const [bx, bz] = bent(x, z);
        c.x.push(bx);
        c.z.push(bz);
        const w = lerp(half[0], half[1], (t - t0) / (t1 - t0));
        // A river is here wider, there narrower; ice too, and it keeps off the junctions of the roads.
        const [nx, nz] = nodePoint(seed, Math.floor(bx / GRID), Math.floor(bz / GRID));
        c.half.push(ice ? Math.min(w * (1 + 0.22 * shore.noise(x / 420, z / 420)), Math.max(40, Math.hypot(bx - nx, bz - nz) - 40)) : w * (1 + 0.25 * shore.noise(x / 150, z / 150)));
        // A waterfall: the river holds back some of its drop, then takes it at one go; its valley steps down a little
        // farther on, so the fall stands at the head of a gorge.
        const held = (at: number) => (fall ? lerp(p[2], r[2], t < at ? 0.12 * t : lerp(0.12 * at + fall, 1, (t - at) / (1 - at))) : on(2, t));
        // By the coast it comes down with the land: under the coast road at the road's own height, and over the cliff beyond.
        const brink = lie.brink(bx, bz);
        c.level.push(Math.min(held(FALL), brink));
        c.rim.push(rimOf(held(FALL + 55 / long)));
      }
      c.box = [Math.min(...c.x), Math.min(...c.z), Math.max(...c.x), Math.max(...c.z)];
      courses.push(c);
    };
    const here = [n.x, n.z, level];
    const lake = (x: number, z: number, r: number, w: number): Lake => {
      const [bx, bz] = bent(x, z);
      const turn = rand(seed, i, j, 85) * Math.PI;
      return { x: bx, z: bz, r, cos: Math.cos(turn), sin: Math.sin(turn), level: w, rim: rimOf(w) };
    };
    if (s < 0) {
      if (n.d < 0) {
        // The mouth: on out into the sea, widening.
        for (const [a, b, k] of inflows) run(mid(a, b, (k + 4) % 8), null, here, [riverHalf(drained(a, b)), riverHalf(drained(a, b)) * 2.2], false);
        return { courses, lakes };
      }
      // Nowhere lower: a lake, and its rivers are down at its level by its shore.
      const r = Math.min(300, 80 + 34 * Math.sqrt(sum));
      lakes.push(lake(n.x, n.z, r, level));
      for (const [a, b, k] of inflows) {
        const from = mid(a, b, (k + 4) % 8);
        const t = Math.max(0.2, 1 - (r * 0.75) / Math.hypot(from[0] - n.x, from[1] - n.z));
        const half = riverHalf(drained(a, b));
        run(from, null, [lerp(from[0], n.x, t), lerp(from[1], n.z, t), level], [half, half * 1.3], false);
      }
      return { courses, lakes };
    }
    const out = mid(i, j, s);
    const freezes = iceStep(i, j);
    const wide = freezes ? iceHalf(sum) : riverHalf(sum);
    if (inflows.length === 0) {
      run(here, null, out, freezes ? [wide * 0.7, wide] : [2, wide], freezes);
      const tarn = rand(seed, i, j, 83);
      if (!freezes && tarn < 0.4) lakes.push(lake(n.x, n.z, 40 + 200 * tarn, level)); // some rise in a tarn, most from a spring
      return { courses, lakes };
    }
    for (const [a, b, k] of inflows) {
      const from = mid(a, b, (k + 4) % 8);
      const more = drained(a, b);
      if (!iceStep(a, b)) {
        // Falls: on some of the rivers that come down more than 14 m here.
        const drop = from[2] - out[2];
        const falls = drop > 14 && !freezes && rand(seed, i, j, 84) < 0.55;
        run(from, here, out, [riverHalf(more), wide], false, 0, 1, falls ? Math.min(0.7, 26 / drop) : 0);
      } else if (freezes) run(from, here, out, [iceHalf(more), wide], true);
      else {
        // The glacier's snout, a lake at its foot, and the river out of it.
        run(from, here, out, [iceHalf(more), iceHalf(more) * 0.62], true, 0, SNOUT);
        const t = SNOUT + 0.13;
        run(from, here, out, [wide * 0.8, wide], false, t, 1);
        const c = courses[courses.length - 1];
        lakes.push({ ...lake(0, 0, iceHalf(more) * 0.62, c.level[0]), x: c.x[0], z: c.z[0] });
      }
    }
    return { courses, lakes };
  }
  const FALL = 0.82; // of the way round a point, where its waterfall stands: in sight of the bridge below
  const SNOUT = 0.64;

  // ---------- looking them up: a GRID square holds the courses that reach it, in small buckets, and its valleys on a lattice

  const S = 10; // numbers a segment: ax, az, bx, bz, half a and b, level a and b, m along at a, and for ice 1 + m from b to its snout
  interface Square {
    x0: number;
    z0: number;
    segs: Float64Array;
    rims: number[]; // the valley floor at both ends of each
    lakes: Lake[];
    buckets: (number[] | undefined)[];
    broad: Float32Array; // NaN: not worked out yet (see valley)
    rim: Float32Array;
  }
  const PER = GRID / BUCKET;
  const M = GRID / LATTICE + 1;
  const squares = new Map<number, Square | null>();
  const parts = new Map<number, ReturnType<typeof around>>();
  const part = (i: number, j: number) => {
    const key = keyOf(i, j);
    let p = parts.get(key);
    if (!p) {
      p = around(i, j);
      if (parts.size >= 4096) parts.clear();
      parts.set(key, p);
    }
    return p;
  };
  /** Courses and lakes whose points may come within `margin` m of box [x0, x1] × [z0, z1]. */
  function near(x0: number, z0: number, x1: number, z1: number, margin = 0) {
    const courses: Course[] = [];
    const lakes: Lake[] = [];
    for (let i = Math.floor((x0 - margin) / GRID) - 1; i <= Math.ceil((x1 + margin) / GRID) + 1; i++) {
      for (let j = Math.floor((z0 - margin) / GRID) - 1; j <= Math.ceil((z1 + margin) / GRID) + 1; j++) {
        const p = part(i, j);
        for (const c of p.courses) if (c.box[0] < x1 + margin && c.box[2] > x0 - margin && c.box[1] < z1 + margin && c.box[3] > z0 - margin) courses.push(c);
        for (const l of p.lakes) if (l.x - 2 * l.r < x1 + margin && l.x + 2 * l.r > x0 - margin && l.z - 2 * l.r < z1 + margin && l.z + 2 * l.r > z0 - margin) lakes.push(l);
      }
    }
    return { courses, lakes };
  }
  /** m from lake l's shore, about, below 0 in it: long, with bays and points. */
  const fromLake = (l: Lake, x: number, z: number) => {
    const [dx, dz] = [x - l.x, z - l.z];
    const d = Math.hypot((dx * l.cos + dz * l.sin) / 1.32, (dz * l.cos - dx * l.sin) * 1.18);
    const k = 0.62 / l.r;
    return d - l.r * (1 + 0.42 * shore.noise(l.x * 0.01 + dx * k, l.z * 0.01 + dz * k) + 0.12 * shore.noise(dx * k * 2.7 + 9, dz * k * 2.7));
  };

  function build(ci: number, cj: number): Square | null {
    const [x0, z0] = [ci * GRID, cj * GRID];
    const { courses, lakes } = near(x0, z0, x0 + GRID, z0 + GRID, REACH + 170);
    if (courses.length === 0 && lakes.length === 0) return null;
    const list: number[] = [];
    const rims: number[] = [];
    for (const c of courses) {
      let left = 1e5;
      if (c.snout) for (let k = left = 0; k + 1 < c.x.length; k++) left += Math.hypot(c.x[k + 1] - c.x[k], c.z[k + 1] - c.z[k]);
      for (let k = 0, along = 0; k + 1 < c.x.length; k++) {
        left = Math.max(0, left - Math.hypot(c.x[k + 1] - c.x[k], c.z[k + 1] - c.z[k]));
        list.push(c.x[k], c.z[k], c.x[k + 1], c.z[k + 1], c.half[k], c.half[k + 1], c.level[k], c.level[k + 1], along, c.ice ? 1 + left : 0);
        rims.push(c.rim[k], c.rim[k + 1]);
        along += Math.hypot(c.x[k + 1] - c.x[k], c.z[k + 1] - c.z[k]);
      }
    }
    const segs = Float64Array.from(list);
    const buckets: (number[] | undefined)[] = [];
    for (let s = 0; s < segs.length; s += S) {
      const m = Math.max(segs[s + 4], segs[s + 5]) + NEAR;
      const lo = (k: number, o: number) => Math.max(0, Math.floor((Math.min(segs[s + k], segs[s + k + 2]) - m - o) / BUCKET));
      const hi = (k: number, o: number) => Math.min(PER - 1, Math.floor((Math.max(segs[s + k], segs[s + k + 2]) + m - o) / BUCKET));
      for (let a = lo(0, x0); a <= hi(0, x0); a++) for (let b = lo(1, z0); b <= hi(1, z0); b++) (buckets[a * PER + b] ??= []).push(s);
    }
    return { x0, z0, segs, rims, lakes, buckets, broad: new Float32Array(M * M).fill(NaN), rim: new Float32Array(M * M) };
  }
  /**
   * The valley at point k of a square's lattice: how far the nearest water is, and the floor's height, the nearer stretches
   * counting for more, so where two valleys meet the one passes into the other. Worked out when first asked for: a road
   * through a square needs few of its points, and all of them at once held the main thread up for 50 ms.
   */
  function valley(q: Square, k: number) {
    const { segs, rims } = q;
    const [x, z] = [q.x0 + Math.floor(k / M) * LATTICE, q.z0 + (k % M) * LATTICE];
    let [low, sum, weight] = [DRY, 0, 0];
    const add = (d: number, height: number) => {
      low = Math.min(low, d);
      if (d >= REACH) return;
      const w = (1 - Math.max(d, 0) / REACH) ** 2 / (Math.max(d, 0) + 14) ** 3;
      sum += w * height;
      weight += w;
    };
    for (let s = 0; s < segs.length; s += S) {
      const [dx, dz] = [segs[s + 2] - segs[s], segs[s + 3] - segs[s + 1]];
      const t = Math.min(1, Math.max(0, ((x - segs[s]) * dx + (z - segs[s + 1]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(segs[s] + dx * t - x, segs[s + 1] + dz * t - z) - lerp(segs[s + 4], segs[s + 5], t);
      add(d, lerp(rims[(s / S) * 2], rims[(s / S) * 2 + 1], t));
    }
    for (const l of q.lakes) add(fromLake(l, x, z), l.rim);
    q.broad[k] = Math.min(low, REACH);
    q.rim[k] = weight > 0 ? sum / weight : 0;
  }
  let lastKey = NaN;
  let last: Square | null = null;
  function square(x: number, z: number): Square | null {
    const [ci, cj] = [Math.floor(x / GRID), Math.floor(z / GRID)];
    const key = keyOf(ci, cj);
    if (key === lastKey) return last;
    let q = squares.get(key);
    if (q === undefined) {
      q = build(ci, cj);
      if (squares.size >= 256) squares.delete(squares.keys().next().value!);
      squares.set(key, q);
    }
    [lastKey, last] = [key, q];
    return q;
  }

  /**
   * The water's surface in the `size` m square at (x0, z0), relative to its middle, reaching `over` m into its banks.
   * Null where there is none.
   */
  function surface(x0: number, z0: number, size: number, over: number): WaterMesh | null {
    const { courses, lakes } = near(x0, z0, x0 + size, z0 + size, 40);
    const pos: number[] = [];
    const flow: number[] = [];
    const run: number[] = [];
    const idx: number[] = [];
    const falls: number[] = [];
    let [levels, count] = [0, 0];
    const [ox, oz] = [x0 + size / 2, z0 + size / 2];
    const put = (x: number, y: number, z: number, fx: number, fz: number, speed: number, off: number, along = x - x0, across = z - z0) => {
      pos.push(x - ox, y, z - oz);
      flow.push(fx, fz, speed, off);
      run.push(along, across);
      return pos.length / 3 - 1;
    };
    for (const c of courses) {
      if (c.ice) continue;
      const n = c.x.length;
      let [row, at] = [-1, -9]; // the last row of vertices, and the point it stands at
      const far = (k: number) => Math.hypot(c.x[k + 1] - c.x[k], c.z[k + 1] - c.z[k]) || 1;
      const along = [0];
      for (let k = 0; k + 1 < n; k++) along.push(along[k] + far(k));
      const drops = (k: number) => k >= 0 && k + 1 < n && c.level[k] - c.level[k + 1] > far(k); // a waterfall from point k
      /** A row of vertices at point k, `f` of the way on to the next, `y` high, running at `speed`. */
      const across = (k: number, speed: number, f = 0, y = c.level[k]) => {
        const [p, q] = [Math.max(0, k - 1), Math.min(n - 1, k + 1)];
        const l = Math.hypot(c.x[q] - c.x[p], c.z[q] - c.z[p]) || 1;
        const [tx, tz] = [(c.x[q] - c.x[p]) / l, (c.z[q] - c.z[p]) / l];
        const [x, z, half] = [lerp(c.x[k], c.x[q], f), lerp(c.z[k], c.z[q], f), lerp(c.half[k], c.half[q], f)];
        [row, at] = [pos.length / 3, k];
        for (const o of [-half - over, -half * 0.55, half * 0.55, half + over]) put(x - tz * o, y, z + tx * o, tx, tz, speed, Math.abs(o) - half, lerp(along[k], along[q], f), o);
      };
      const join = (a: number) => {
        for (let s = 0; s < 3; s++) idx.push(a + s, a + s + 1, row + s, a + s + 1, row + s + 1, row + s);
      };
      const speedAt = (k: number) => {
        if (drops(k - 1)) return 5; // it boils at the foot of a fall
        const [p, q] = [Math.max(0, k - 1), drops(k) ? k : Math.min(n - 1, k + 1)];
        return 0.5 + 9 * Math.sqrt(Math.max(0, (c.level[p] - c.level[q]) / (Math.hypot(c.x[q] - c.x[p], c.z[q] - c.z[p]) || 1)));
      };
      for (let k = 0; k + 1 < n; k++) {
        const [mx, mz] = [(c.x[k] + c.x[k + 1]) / 2, (c.z[k] + c.z[k + 1]) / 2];
        if (mx < x0 || mx >= x0 + size || mz < z0 || mz >= z0 + size) continue;
        if (lakes.some((l) => fromLake(l, mx, mz) < -6)) continue; // the lake's own water
        /** A waterfall over `long` of the stretch from `from` of the way along it: it leaves the lip level and comes down steeper and steeper. */
        const fall = (from: number, long: number, y: number, d: number) => {
          for (const f of [0.4, 0.65, 0.85, 1]) {
            const a = row;
            across(k, 20, from + long * f, y - d * f * f);
            join(a);
          }
          at = -9;
          const foot = from + long;
          falls.push(lerp(c.x[k], c.x[k + 1], foot) - ox, y - d, lerp(c.z[k], c.z[k + 1], foot) - oz, c.half[k], d, (c.x[k + 1] - c.x[k]) / far(k), (c.z[k + 1] - c.z[k]) / far(k));
        };
        const dry = (f: number) => lie.drain(lerp(c.x[k], c.x[k + 1], f), lerp(c.z[k], c.z[k + 1], f)) >= 0;
        if (c.level[k] > 2 && c.level[k + 1] < 0.2 && dry(0) && !dry(1)) {
          // Over a sea cliff: on to its edge, and from there into the sea.
          let [land, sea] = [0, 1];
          for (let n = 0; n < 9; n++) {
            const half = (land + sea) / 2;
            if (dry(half)) land = half;
            else sea = half;
          }
          const y = lerp(c.level[k], c.level[k + 1], land);
          if (at !== k) across(k, speedAt(k));
          const a = row;
          across(k, 12, land, y);
          join(a);
          fall(land, (2 * LIP) / far(k), y, y - c.level[k + 1]);
          continue;
        }
        if (lie.drain(mx, mz) < -1.5) continue; // the sea's own water
        if (drops(k)) {
          across(k, 20);
          fall(0, 1, c.level[k], c.level[k] - c.level[k + 1]);
          continue;
        }
        if (at !== k) across(k, speedAt(k));
        const a = row;
        across(k + 1, speedAt(k + 1));
        join(a);
        levels += c.level[k];
        count++;
      }
    }
    const cell = 32;
    for (const l of lakes) {
      const made = new Map<number, number>();
      for (let x = x0; x < x0 + size; x += cell) {
        for (let z = z0; z < z0 + size; z += cell) {
          const corners = [[x, z], [x, z + cell], [x + cell, z], [x + cell, z + cell]] as const;
          const off = corners.map(([a, b]) => fromLake(l, a, b));
          if (Math.min(...off) > cell) continue;
          const [a, b, c, d] = corners.map(([px, pz], k) => {
            const key = keyOf(px, pz);
            let v = made.get(key);
            if (v === undefined) made.set(key, (v = put(px, l.level, pz, 0, 0, 0.1, off[k])));
            return v;
          });
          idx.push(a, b, c, b, d, c);
          levels += l.level;
          count++;
        }
      }
    }
    return idx.length ? { position: Float32Array.from(pos), flow: Float32Array.from(flow), run: Float32Array.from(run), index: Uint32Array.from(idx), level: levels / Math.max(1, count), falls: Float32Array.from(falls) } : null;
  }

  return {
    near,
    surface,
    /** The rivers, lakes and glaciers at world (x, z). */
    at(x: number, z: number, out: Flow): Flow {
      out.bank = out.broad = DRY;
      out.ice = out.soft = out.half = out.level = out.silt = 0;
      const q = square(x, z);
      if (!q) return out;
      const [u, v] = [(x - q.x0) / LATTICE, (z - q.z0) / LATTICE];
      const [a, b] = [Math.min(M - 2, Math.floor(u)), Math.min(M - 2, Math.floor(v))];
      const [fu, fv, k] = [u - a, v - b, a * M + b];
      if (Number.isNaN(q.broad[k])) valley(q, k);
      if (Number.isNaN(q.broad[k + 1])) valley(q, k + 1);
      if (Number.isNaN(q.broad[k + M])) valley(q, k + M);
      if (Number.isNaN(q.broad[k + M + 1])) valley(q, k + M + 1);
      const mix4 = (f: Float32Array) => (f[k] * (1 - fu) + f[k + M] * fu) * (1 - fv) + (f[k + 1] * (1 - fu) + f[k + M + 1] * fu) * fv;
      out.broad = mix4(q.broad);
      if (out.broad >= REACH - 1) {
        out.broad = DRY;
        return out;
      }
      out.rim = mix4(q.rim);
      out.bank = Math.max(out.broad, NEAR);
      let core = 1; // how far from the ice's middle to its edge (0–1)
      const list = q.buckets[Math.min(PER - 1, Math.floor((x - q.x0) / BUCKET)) * PER + Math.min(PER - 1, Math.floor((z - q.z0) / BUCKET))];
      if (list) {
        const g = q.segs;
        let [best, along, across, floor, left] = [DRY, 0, 0, 0, 0];
        for (const s of list) {
          const [ax, az] = [g[s], g[s + 1]];
          const [dx, dz] = [g[s + 2] - ax, g[s + 3] - az];
          const l2 = dx * dx + dz * dz || 1;
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
          const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
          const half = g[s + 4] + (g[s + 5] - g[s + 4]) * t;
          if (g[s + 9]) {
            if (d / half >= core) continue;
            core = d / half;
            floor = lerp(g[s + 6], g[s + 7], t);
            along = g[s + 8] + Math.sqrt(l2) * t;
            left = g[s + 9] - 1 + Math.sqrt(l2) * (1 - t);
            across = ((x - ax) * dz - (z - az) * dx) / Math.sqrt(l2);
          } else if (d - half < best) {
            best = d - half;
            out.level = lerp(g[s + 6], g[s + 7], t);
            out.half = half;
          }
        }
        out.bank = Math.min(out.bank, best);
        if (core < 1) {
          // The ice stands thick in its valley and thins to its snout, steep at its edge; it splits across where it bends
          // over the ground, breaks into blocks at its front and sides, and carries rubble along it in stripes.
          const body = (1 - core * core) ** 0.42;
          const wave = along / 15 + across * across * 0.0009 + 1.6 * cracks.noise(x / 60, z / 60);
          const split = Math.max(0, 1 - Math.abs(wave - Math.round(wave)) * 5) * ease(-0.05, 0.4, cracks.noise(x / 210 + 9, z / 210)) * body;
          out.ice = ease(0, 0.12, body);
          const broken = Math.max(ease(210, 30, left), ease(0.6, 0.9, core)) * ease(0, 0.4, body);
          const blocks = Math.abs(cracks.noise(x / 17, z / 17)) + 0.5 * Math.abs(cracks.noise(x / 8 + 7, z / 8)); // sharp clefts between round tops
          out.top = floor + lerp(17, 30, ease(0, 420, left)) * body + 1.6 * cracks.noise(x / 34, z / 34 + 5) * body - 7 * split + (blocks * 11 - 5) * broken;
          out.silt = Math.max(ease(0.25, 0.62, cracks.noise(across / 26 + 3, along / 900)) * 0.75, ease(0.86, 0.98, core));
        }
      }
      if (out.bank < NEAR) out.lax = ease(-0.45, 0.55, shore.noise(x / 125 + 60, z / 125));
      for (const l of q.lakes) {
        if (Math.hypot(x - l.x, z - l.z) > l.r * 2 + NEAR) continue;
        const d = fromLake(l, x, z);
        if (d >= out.bank) continue;
        out.bank = d;
        out.level = l.level;
        out.half = l.r;
        out.soft = 1;
      }
      return out;
    },
    /** Is road edge (i, j, dir) (nodes.ts) under a glacier? */
    frozen(i: number, j: number, dir: number): boolean {
      for (let a = i; a <= i + 2; a++) {
        for (let b = j; b <= j + 2; b++) {
          if (iceStep(a, b) && crossed(a, b, next(a, b)).some(([p, q, d]) => p === i && q === j && d === dir)) return true;
        }
      }
      return false;
    },
  };
}

/** The bed under the water and the bank beside it, `b` m from its edge: what the land is cut down to. */
export function bedAt(f: Flow, b: number): number {
  if (b < 0) {
    if (f.soft) return f.level - 0.2 - Math.min(9, -b * 0.13);
    const t = Math.min(1, -b / Math.max(4, f.half));
    return f.level - 0.2 - (1.1 + f.half * 0.08) * (1 - (1 - t) ** 2);
  }
  // A strip of gravel, or a lake's beach, then the bank: here a cut one, there a slope; past 18 m it steepens until, NEAR
  // the water, it is higher than any land.
  const strip = f.soft ? 7 + 12 * f.lax : 2.5 + 7 * f.lax;
  return f.level - 0.2 + Math.min(b, strip) * (f.soft ? 0.09 : 0.2) + Math.max(b - strip, 0) * lerp(f.soft ? 0.8 : 1.5, 0.28, f.lax) + 0.07 * Math.max(b - 18, 0) ** 2;
}
