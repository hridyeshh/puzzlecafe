// Landmarks: what the eye goes to from a mile off and a car leaves the road for. Hill forts, lighthouses, wind and solar
// farms, observatories, radio telescopes, monasteries, tea estates, brick kilns, a dead mill, a hill station nobody lives in any more,
// palaces on lakes, temples in the rainforest, stepwells. Pure, like the rest of the world: at most one in each square of
// CELL, where the land suits it, clear of roads, cities, villages and fields. Its ground is levelled for it (chunk.ts).
import type { Footprint, Level, Worn } from './chunk.ts';
import type { Road } from './roads.ts';
import { teaCountry } from './farmland.ts';
import { type Fields, newSample } from './fields.ts';
import { hash, rand } from './hash.ts';
import { biomeAt } from './places.ts';
import type { Thing, Words } from './things.ts';

export const MARKS = ['fort', 'lighthouse', 'windfarm', 'observatory', 'telescopes', 'monastery', 'solar', 'kiln', 'mill', 'station', 'palace', 'temple', 'stepwell', 'mast', 'tea'] as const;
export type Mark = (typeof MARKS)[number];

export interface Landmark {
  kind: Mark;
  name: string; // '' for what is only there: a mast
  x: number;
  z: number;
  h: number; // the ground's height at its middle
  yaw: number; // the way its front (local +z) faces
  r: number; // m round it that are its own
  pick: number; // its own number, for its parts
  levels: Level[]; // the ground made level for it
  at: [number, number][]; // where its parts stand, if they stand apart
}

const CELL = 2600; // m: at most one in each square of this side
const INNER = 0.12; // of a side is kept clear at each edge, so a point's landmarks are those of its own square and its neighbours'
const CHANCE = 0.88;
const REACH = 520; // m: none reaches farther than this from its middle
const TRIES = 4; // spots looked into closely, of those that suit: the roads round each take 1 to 3 ms to lay
const LEVELLED = 450; // m: nor levels ground farther off than this (the palaces' causeways)

/** What suits each sort of country, the likeliest most often. */
const LIKES: Record<string, Mark[]> = {
  coast: ['lighthouse', 'lighthouse', 'windfarm', 'fort', 'mill', 'kiln'],
  country: ['windfarm', 'kiln', 'fort', 'mill', 'station', 'telescopes', 'kiln', 'windfarm', 'mast'],
  desert: ['fort', 'stepwell', 'solar', 'fort', 'telescopes', 'windfarm', 'stepwell'],
  mountains: ['monastery', 'station', 'mast', 'monastery', 'observatory', 'station', 'mast'],
  rainforest: ['temple', 'temple', 'mast'],
};

export type Landmarks = ReturnType<typeof makeLandmarks>;
/** A square of the grid and its landmark, if it has one. */
export type Told = [i: number, j: number, l: Landmark | null];

/**
 * `base`: the terrain's height without the landmarks' own levelling. `off(x, z)`: m to the nearest road, up to some 200.
 * `free(x, z, r)`: no stop, railway, village or cornfield within r m.
 */
export function makeLandmarks(f: Fields, base: (x: number, z: number) => number, off: (x: number, z: number) => number, free: (x: number, z: number, r: number) => boolean, along: (x0: number, z0: number, x1: number, z1: number) => Road[]) {
  const seed = f.seed;
  const tea = teaCountry(f);
  /** Is it in one of the landscapes (wonders.ts), or in the view of one from its road? */
  const scenic = (x: number, z: number, r: number) => !!f.wonders.at(x, z, r + 60) || f.wonders.before(x, z) > 0.05;
  /** Can a landmark r m round stand at (x, z)? What is quick to find out first: the roads round a place take some making. */
  const clear = (x: number, z: number, r: number, shore = 0.05) =>
    f.continent(x, z) > shore &&
    !f.cityAt(x, z, r + 420) &&
    !f.trackAt(x, z, r + 260) &&
    !f.isles.at(x, z, 500) &&
    !scenic(x, z, r) &&
    f.water(x, z) > r + 26 &&
    off(x, z) > r + 18 &&
    free(x, z, r);
  const sample = newSample();
  /** The land's height, its roads left out: what a spot is looked for on. */
  const raw = (x: number, z: number) => {
    f.sample(x, z, sample);
    return sample.smooth + sample.detail + sample.peak;
  };
  /** The mean height d m out all round (x, z), and its lowest and highest. */
  const ring = (x: number, z: number, d: number, height = base) => {
    let [mean, lo, hi] = [0, Infinity, -Infinity];
    for (let k = 0; k < 8; k++) {
      const h = height(x + Math.cos(k * 0.7854) * d, z + Math.sin(k * 0.7854) * d);
      [mean, lo, hi] = [mean + h / 8, Math.min(lo, h), Math.max(hi, h)];
    }
    return { mean, lo, hi };
  };
  const spot = (i: number, j: number, k: number): [number, number] => [(i + INNER + (1 - 2 * INNER) * rand(seed, i * 64 + k, j, 171)) * CELL, (j + INNER + (1 - 2 * INNER) * rand(seed, i * 64 + k, j, 172)) * CELL];
  const inside = (i: number, j: number, x: number, z: number) => x > (i + INNER) * CELL && x < (i + 1 - INNER) * CELL && z > (j + INNER) * CELL && z < (j + 1 - INNER) * CELL;

  /** The top of a hill in the square, r m of it clear: from a few spots uphill as far as it goes; the one that stands highest over the land about. */
  function top(i: number, j: number, r: number, least: number): [number, number] | null {
    const tops: { x: number; z: number; rise: number }[] = [];
    for (let k = 0; k < 5; k++) {
      let [x, z] = spot(i, j, k);
      let h = raw(x, z);
      for (const step of [90, 45, 20]) {
        for (let n = 0; n < 7; n++) {
          let next: [number, number, number] | null = null;
          for (let a = 0; a < 6; a++) {
            const [px, pz] = [x + Math.cos(a * 1.0472 + n) * step, z + Math.sin(a * 1.0472 + n) * step];
            const t = raw(px, pz);
            if (t > (next?.[2] ?? h)) next = [px, pz, t];
          }
          if (!next) break;
          [x, z, h] = next;
        }
      }
      const rise = h - ring(x, z, 240, raw).mean;
      if (rise > least && inside(i, j, x, z)) tops.push({ x, z, rise });
    }
    const best = tops.sort((p, q) => q.rise - p.rise).slice(0, TRIES).find((t) => clear(t.x, t.z, r));
    return best ? [best.x, best.z] : null;
  }
  /** The most level r m of ground in the square, its rim no more than `most` m up and down. */
  function flat(i: number, j: number, r: number, most: number, good: (x: number, z: number) => boolean = () => true): [number, number] | null {
    const spots: { x: number; z: number; steep: number }[] = [];
    for (let k = 5; k < 23; k++) {
      const [x, z] = spot(i, j, k);
      if (!good(x, z)) continue;
      const o = ring(x, z, r, raw);
      if (o.hi - o.lo < most) spots.push({ x, z, steep: o.hi - o.lo });
    }
    const best = spots.sort((p, q) => p.steep - q.steep).slice(0, TRIES).find((o) => clear(o.x, o.z, r));
    return best ? [best.x, best.z] : null;
  }
  /** The heading straight down the hill at (x, z), by how the land lies d m out. */
  const downhill = (x: number, z: number, d: number) => Math.atan2(base(x - d, z) - base(x + d, z), base(x, z - d) - base(x, z + d));

  type Found = Pick<Landmark, 'x' | 'z' | 'yaw' | 'r'> & Partial<Landmark>;
  const disc = (x: number, z: number, h: number, pad: number, skirt: number): Level => ({ x0: x, z0: z, x1: x, z1: z, h, pad, skirt });
  const place: Record<Mark, (i: number, j: number, pick: number) => Found | null> = {
    fort(i, j, pick) {
      const p = top(i, j, 52, 9);
      if (!p) return null;
      const h = Math.max(base(...p) - 4, ring(...p, 40).mean);
      return { x: p[0], z: p[1], yaw: downhill(...p, 200) + (pick - 0.5) * 0.4, r: 52, h, levels: [disc(...p, h, 42, 34)] };
    },
    observatory(i, j) {
      const p = top(i, j, 34, 8);
      if (!p) return null;
      const h = Math.max(base(...p) - 2, ring(...p, 22).mean);
      return { x: p[0], z: p[1], yaw: downhill(...p, 160), r: 34, h, levels: [disc(...p, h, 26, 26)] };
    },
    lighthouse(i, j, pick) {
      // Out on a point: with the most sea round it, and the higher the better. Each spot is walked down to the shore first.
      const points: { x: number; z: number; score: number }[] = [];
      for (let k = 0; k < 26; k++) {
        let [x, z] = spot(i, j, k);
        let c = f.continent(x, z);
        if (Math.abs(c) > 0.3) continue;
        for (let n = 0; n < 5 && Math.abs(c - 0.022) > 0.004; n++) {
          const [gx, gz] = [(f.continent(x + 20, z) - c) / 20, (f.continent(x, z + 20) - c) / 20];
          const t = (0.022 - c) / Math.max(1e-7, gx * gx + gz * gz);
          const far = Math.min(1, 260 / Math.max(1, Math.hypot(gx * t, gz * t)));
          [x, z] = [x + gx * t * far, z + gz * t * far];
          c = f.continent(x, z);
        }
        if (c < 0.014 || c > 0.034 || !inside(i, j, x, z)) continue;
        let sea = 0;
        for (let a = 0; a < 16; a++) sea += +(f.continent(x + Math.cos(a * 0.7854) * (a < 8 ? 160 : 330), z + Math.sin(a * 0.7854) * (a < 8 ? 160 : 330)) < 0) / 16;
        const h = raw(x, z);
        if (h > 2 && sea > 0.4) points.push({ x, z, score: sea + Math.min(0.15, h / 150) });
      }
      const p = points.sort((a, b) => b.score - a.score).slice(0, TRIES).find((o) => clear(o.x, o.z, 13, 0.01));
      if (!p) return null;
      const h = Math.max(3.2, base(p.x, p.z));
      return { x: p.x, z: p.z, yaw: pick * Math.PI * 2, r: 13, h, levels: [disc(p.x, p.z, h, 11, 12)] };
    },
    windfarm(i, j, pick) {
      // Two lines of them across open, high ground.
      const o = top(i, j, 30, 3) ?? spot(i, j, 30);
      const a = pick * Math.PI * 2;
      const at: [number, number][] = [];
      for (let k = 0; k < 14; k++) {
        const [u, v] = [(Math.floor(k / 2) - 3) * 150 + (k % 2) * 60, (k % 2) * 210 - 105];
        const [x, z] = [o[0] + Math.cos(a) * u - Math.sin(a) * v, o[1] + Math.sin(a) * u + Math.cos(a) * v];
        if (off(x, z) > 62 && clear(x, z, 14, 0.06)) at.push([x, z]);
      }
      return at.length < 5 ? null : { x: o[0], z: o[1], yaw: a, r: 500, at };
    },
    telescopes(i, j, pick) {
      const p = flat(i, j, 130, 26);
      if (!p) return null;
      const at = [[0, 0], [0, 62], [0, 118], [54, -31], [102, -59], [-54, -31], [-102, -59]].map(([u, v]): [number, number] => [p[0] + u, p[1] + v]);
      const h = ring(...p, 90).mean;
      return { x: p[0], z: p[1], yaw: pick * Math.PI * 2, r: 142, h, levels: [disc(...p, h, 132, 60)], at };
    },
    monastery(i, j) {
      // On a shelf cut in a steep hillside, looking down it on a road.
      const roads = along((i + INNER) * CELL, (j + INNER) * CELL, (i + 1 - INNER) * CELL, (j + 1 - INNER) * CELL).filter((r) => !r.city && !r.deck);
      const slopes: { x: number; z: number; rise: number }[] = [];
      for (let k = 0; k < 90 && roads.length; k++) {
        const u = (n: number) => rand(seed, i * 128 + k, j, 180 + n);
        const r = roads[Math.floor(u(0) * roads.length)];
        const m = Math.floor(u(1) * r.x.length);
        const d = (u(2) < 0.5 ? -1 : 1) * (85 + 85 * u(3));
        const [x, z] = [r.x[m] + r.nx[m] * d, r.z[m] + r.nz[m] * d];
        const rise = raw(x, z) - r.h[m];
        if (rise > 24 && inside(i, j, x, z)) slopes.push({ x, z, rise });
      }
      for (const { x, z } of slopes.sort((p, q) => q.rise - p.rise).slice(0, 3 * TRIES)) {
        if (!clear(x, z, 26)) continue;
        const yaw = downhill(x, z, 34);
        const fall = (base(x - Math.sin(yaw) * 30, z - Math.cos(yaw) * 30) - base(x + Math.sin(yaw) * 30, z + Math.cos(yaw) * 30)) / 60;
        if (fall > 0.2 && fall < 0.95) return { x, z, yaw, r: 26, levels: [disc(x, z, base(x, z), 17, 13)] };
      }
      return null;
    },
    solar(i, j, pick) {
      const p = flat(i, j, 120, 34);
      if (!p) return null;
      const h = ring(...p, 80).mean;
      return { x: p[0], z: p[1], yaw: pick * 0.3, r: 128, h, levels: [disc(...p, h, 122, 70)] };
    },
    kiln(i, j, pick) {
      const p = flat(i, j, 40, 9);
      return p && { x: p[0], z: p[1], yaw: pick * Math.PI * 2, r: 40, levels: [disc(...p, base(...p), 38, 24)] };
    },
    mill(i, j, pick) {
      const p = flat(i, j, 44, 10);
      return p && { x: p[0], z: p[1], yaw: pick * Math.PI * 2, r: 44, levels: [disc(...p, base(...p), 42, 24)] };
    },
    station(i, j) {
      // High up among the pines.
      const p = flat(i, j, 62, 52, (x, z) => f.alpine(x, z) < 0.8 && raw(x, z) > 95);
      return p && { x: p[0], z: p[1], yaw: downhill(...p, 80), r: 66, h: ring(...p, 40).mean, levels: [disc(...p, ring(...p, 40).mean, 62, 36)] };
    },
    palace(i, j) {
      const box = [(i + INNER) * CELL, (j + INNER) * CELL, (i + 1 - INNER) * CELL, (j + 1 - INNER) * CELL] as const;
      for (const l of f.rivers.near(...box, 0).lakes.sort((a, b) => b.r - a.r)) {
        const [x, z] = [l.x, l.z];
        if (l.r < 95 || !inside(i, j, x, z) || f.water(x, z) > -58 || f.alpine(x, z) > 0.6 || f.cityAt(x, z, 600) || f.trackAt(x, z, 400) || scenic(x, z, l.r) || !free(x, z, 30) || off(x, z) < 60) continue;
        // A causeway to the shore nearest its middle.
        let [yaw, far] = [0, Infinity];
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          let d = 34;
          while (d < 420 && f.water(x + Math.sin(a) * d, z + Math.cos(a) * d) < 3) d += 6;
          if (d < far) [yaw, far] = [a, d];
        }
        const h = l.level + 1.1;
        const [ex, ez] = [x + Math.sin(yaw) * (far + 10), z + Math.cos(yaw) * (far + 10)];
        return { x, z, yaw, r: 34, h, levels: [{ x0: x, z0: z, x1: ex, z1: ez, h: h - 0.25, pad: 3, skirt: 5, isle: true }, { ...disc(x, z, h, 27, 10), isle: true }], at: [[ex, ez]] };
      }
      return null;
    },
    temple(i, j, pick) {
      const p = flat(i, j, 32, 22, (x, z) => f.jungle(x, z) > 0.7);
      return p && { x: p[0], z: p[1], yaw: pick * Math.PI * 2, r: 32, h: ring(...p, 20).mean, levels: [disc(...p, ring(...p, 20).mean, 28, 20)] };
    },
    stepwell(i, j, pick) {
      const p = flat(i, j, 24, 8, (x, z) => !f.pans.on(x, z)); // no sweet water under the salt
      if (!p) return null;
      const [h, yaw] = [base(...p), pick * Math.PI * 2];
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      // Its yard, and the square pit in it, dug as three strips side by side.
      const pit = [-8.8, 0, 8.8].map((v) => ({ x0: p[0] - 8.8 * c + v * s, z0: p[1] + v * c + 8.8 * s, x1: p[0] + 8.8 * c + v * s, z1: p[1] + v * c - 8.8 * s, h: h - 10.6, pad: 4.6, skirt: 2.4 }));
      return { x: p[0], z: p[1], yaw, r: 26, h, levels: [disc(...p, h, 25, 18), ...pit] };
    },
    tea(i, j) {
      // The factory of an estate, on a shelf among its bushes by a road, looking on it.
      const roads = along((i + INNER) * CELL, (j + INNER) * CELL, (i + 1 - INNER) * CELL, (j + 1 - INNER) * CELL).filter((r) => !r.city && !r.deck && !r.pass);
      const spots: { x: number; z: number; yaw: number; h: number; steep: number }[] = [];
      for (let k = 0; k < 70 && roads.length; k++) {
        const u = (n: number) => rand(seed, i * 128 + k, j, 186 + n);
        const r = roads[Math.floor(u(0) * roads.length)];
        const m = Math.floor(u(1) * r.x.length);
        const side = u(2) < 0.5 ? -1 : 1;
        const [x, z] = [r.x[m] + r.nx[m] * side * 74, r.z[m] + r.nz[m] * side * 74];
        if (tea(x, z) < 0.5 || !inside(i, j, x, z)) continue;
        const o = ring(x, z, 34, raw);
        if (o.hi - o.lo < 24) spots.push({ x, z, yaw: Math.atan2(-side * r.nx[m], -side * r.nz[m]), h: o.mean, steep: o.hi - o.lo });
      }
      const p = spots.sort((a, b) => a.steep - b.steep).slice(0, TRIES).find((o) => clear(o.x, o.z, 40));
      if (!p) return null;
      const h = ring(p.x, p.z, 26).mean;
      return { x: p.x, z: p.z, yaw: p.yaw, r: 42, h, levels: [disc(p.x, p.z, h, 36, 24)] };
    },
    mast(i, j, pick) {
      const p = top(i, j, 8, 6);
      return p && { x: p[0], z: p[1], yaw: pick * Math.PI * 2, r: 8 };
    },
  };

  function decide(i: number, j: number): Landmark | null {
    if (rand(seed, i, j, 170) > CHANCE) return null;
    const pick = rand(seed, i, j, 173);
    // Its lake or its headland first, if the square has one; then what suits the country.
    const order: Mark[] = [];
    if (rand(seed, i, j, 174) < 0.7) order.push('palace');
    const kinds = [[(i + 0.5) * CELL, (j + 0.5) * CELL], spot(i, j, 0), spot(i, j, 1), spot(i, j, 2)].map(([x, z]) => biomeAt(f, x, z));
    if ((kinds.includes('sea') || kinds.includes('coast')) && rand(seed, i, j, 175) < 0.75) order.push('lighthouse');
    if (tea((i + 0.5) * CELL, (j + 0.5) * CELL) > 0.3 && rand(seed, i, j, 179) < 0.8) order.push('tea');
    const likes = LIKES[kinds.find((k) => k !== 'sea') ?? 'coast'];
    const from = Math.floor(rand(seed, i, j, 176) * likes.length);
    for (let k = 0; k < likes.length; k++) order.push(likes[(from + k) % likes.length]);
    for (const kind of new Set(order)) {
      const p = place[kind](i, j, pick);
      if (p) return { kind, name: nameOf(kind, i, j, hash(seed, 177)), h: base(p.x, p.z), pick, levels: [], at: [], ...p };
    }
    return null;
  }

  const cells = new Map<string, Landmark | null>();
  function of(i: number, j: number): Landmark | null {
    const key = `${i},${j}`;
    let l = cells.get(key);
    if (l === undefined) {
      l = decide(i, j);
      if (cells.size >= 1024) cells.delete(cells.keys().next().value!);
      cells.set(key, l);
    }
    return l;
  }
  /** The squares whose landmarks may come within `reach` m of a box. */
  function squares(x0: number, z0: number, x1: number, z1: number, reach: number): [number, number][] {
    const far = reach - INNER * CELL;
    const out: [number, number][] = [];
    for (let i = Math.floor((x0 - far) / CELL); i <= Math.floor((x1 + far) / CELL); i++) for (let j = Math.floor((z0 - far) / CELL); j <= Math.floor((z1 + far) / CELL); j++) out.push([i, j]);
    return out;
  }
  const about = (x0: number, z0: number, x1: number, z1: number, reach: number) => squares(x0, z0, x1, z1, reach).flatMap(([i, j]) => of(i, j) ?? []);
  return {
    /** What stands in the squares about a box, to be told to a world on another thread, which then need not look (`learn`). */
    told: (x0: number, z0: number, x1: number, z1: number): Told[] => squares(x0, z0, x1, z1, REACH).map(([i, j]) => [i, j, of(i, j)]),
    learn(told: Told[]) {
      for (const [i, j, l] of told) if (!cells.has(`${i},${j}`)) cells.set(`${i},${j}`, l);
    },
    /** Those already known, within r m of (x, z): never looks for more. */
    known: (x: number, z: number, r: number): Landmark[] =>
      squares(x, z, x, z, r + REACH).flatMap(([i, j]) => cells.get(`${i},${j}`) ?? []).filter((l) => Math.hypot(l.x - x, l.z - z) < r),
    /** The landmarks reaching to within `margin` m of box [x0, x1) × [z0, z1). */
    near: (x0: number, z0: number, x1: number, z1: number, margin = 0): Landmark[] =>
      about(x0, z0, x1, z1, REACH + margin).filter((l) => l.x + l.r + margin > x0 && l.x - l.r - margin < x1 && l.z + l.r + margin > z0 && l.z - l.r - margin < z1),
    /** The ground levelled for landmarks in and about a box. */
    levels(x0: number, z0: number, x1: number, z1: number): Level[] {
      const out: Level[] = [];
      for (const { levels } of about(x0, z0, x1, z1, LEVELLED)) {
        for (const l of levels) {
          const m = l.pad + l.skirt;
          if (Math.max(l.x0, l.x1) + m > x0 && Math.min(l.x0, l.x1) - m < x1 && Math.max(l.z0, l.z1) + m > z0 && Math.min(l.z0, l.z1) - m < z1) out.push(l);
        }
      }
      return out;
    },
  };
}

/** What a landmark is made of: its pieces, words and trodden ground, and the ground nothing grows on. */
export interface Raised {
  things: Thing[];
  words: Words[];
  room: Footprint[];
  worn: Worn[];
}
/** The way worn from a road's point to (x, z), bending a little on its way, first to one `side` (1 or -1). */
export function trail(from: { x: number; z: number }, x: number, z: number, r: number, side: number): Worn[] {
  const far = Math.hypot(x - from.x, z - from.z);
  const n = Math.max(2, Math.round(far / 45));
  const at = Array.from({ length: n + 1 }, (_, k): [number, number] => {
    const t = k / n;
    const bow = Math.sin(t * Math.PI * (1 + Math.floor(far / 160))) * Math.min(26, far * 0.12) * side;
    return [from.x + (x - from.x) * t - ((z - from.z) / far) * bow, from.z + (z - from.z) * t + ((x - from.x) / far) * bow];
  });
  return at.slice(1).map(([x1, z1], k) => ({ x0: at[k][0], z0: at[k][1], x1, z1, r }));
}
/** The parts of landmark `l`; `ground`: the terrain's height, `road(x, z)`: the nearest road's point. */
export function raise(l: Landmark, ground: (x: number, z: number) => number, road: (x: number, z: number) => { x: number; z: number } | null): Raised {
  const out: Raised = { things: [], words: [], room: [{ x: l.x, z: l.z, w: l.r * 1.3, d: l.r * 1.3 }], worn: [] };
  const [c, s] = [Math.cos(l.yaw), Math.sin(l.yaw)];
  const roll = (n: number) => rand(Math.floor(l.pick * 2 ** 31), n, 0, 178);
  const at = (x: number, z: number): [number, number] => [l.x + x * c + z * s, l.z + z * c - x * s];
  /** A piece x m along and z m out from the middle, on the ground (or `up` m over the landmark's own height). */
  const put = (kind: Thing['kind'], x = 0, z = 0, turn = 0, up: number | null = null, tone = roll(20 + out.things.length)) => {
    const [wx, wz] = at(x, z);
    out.things.push({ kind, x: wx, y: up === null ? ground(wx, wz) : l.h + up, z: wz, yaw: l.yaw + turn, s: 1, lean: 0, tone });
  };
  const say = (text: string, x: number, up: number, z: number, size: number, room: number, ink: Words['ink']) => {
    const [wx, wz] = at(x, z);
    out.words.push({ text, x: wx, y: l.h + up, z: wz, yaw: l.yaw, size, room, ink });
  };
  const bare = (x: number, z: number, r: number) => {
    const [wx, wz] = at(x, z);
    out.worn.push({ x0: wx, z0: wz, x1: wx, z1: wz, r });
  };
  /** A track worn from the road to (x, z). */
  const track = (x: number, z: number, wide: number) => {
    const [tx, tz] = at(x, z);
    const from = road(tx, tz);
    if (from) out.worn.push(...trail(from, tx, tz, wide, l.pick < 0.5 ? 1 : -1));
  };
  switch (l.kind) {
    case 'fort':
      put('fort', 0, 0, 0, 0);
      bare(0, 0, 44);
      track(0, 46, 2.6);
      break;
    case 'lighthouse':
      put('lighthouse', 0, 0, 0, 0);
      bare(0, 0, 9);
      track(0, 6, 1.6);
      break;
    case 'windfarm':
      out.room = [];
      l.at.forEach(([x, z], k) => {
        const y = ground(x, z);
        const facing = l.yaw + (roll(60 + k) - 0.5) * 0.12;
        const tone = roll(80 + k);
        out.things.push({ kind: 'turbine', x, y, z, yaw: facing, s: 1, lean: 0, tone });
        out.things.push({ kind: 'rotor', x: x + Math.sin(facing) * 5.2, y: y + 78, z: z + Math.cos(facing) * 5.2, yaw: facing, s: 1, lean: 0, tone });
        out.room.push({ x, z, w: 13, d: 13 });
        out.worn.push({ x0: x, z0: z, x1: x, z1: z, r: 7 });
      });
      break;
    case 'observatory':
      put('observatory', 0, 0, 0, 0);
      bare(0, 0, 19);
      track(0, 18, 2.2);
      break;
    case 'telescopes':
      out.room = l.at.map(([x, z]) => ({ x, z, w: 42, d: 42 }));
      for (const [x, z] of l.at) {
        out.things.push({ kind: 'dish', x, y: ground(x, z), z, yaw: l.yaw, s: 1, lean: 0, tone: l.pick });
        out.worn.push({ x0: l.x, z0: l.z, x1: x, z1: z, r: 2 }, { x0: x, z0: z, x1: x, z1: z, r: 6 });
      }
      track(0, 0, 2.2);
      break;
    case 'monastery':
      put('monastery', 0, 0, 0, 0);
      for (let k = 0; k < 3; k++) put('chorten', -11 + k * 4.2, 13.5);
      put('flags', 13, 11, 0.5);
      bare(0, 4, 14);
      track(0, 15, 1.4);
      break;
    case 'solar':
      out.room = [{ x: l.x, z: l.z, w: 168, d: 168 }];
      put('suntower', 0, 0, 0, 0);
      for (let r = 32; r < 100; r += 13) {
        const n = Math.floor((r * Math.PI * 2) / 11.5);
        // Ring behind ring, each mirror facing the tower; a way in left open at the front.
        for (let k = 0; k < n; k++) {
          const a = ((k + 0.5) / n) * Math.PI * 2;
          if (r * Math.abs(Math.sin(a)) > 7 || Math.cos(a) < 0) put('mirror', Math.sin(a) * r, Math.cos(a) * r, a + Math.PI, null, l.pick);
        }
      }
      bare(0, 0, 100);
      track(0, 16, 3);
      break;
    case 'kiln':
      put('kiln', 0, 0, 0, 0);
      for (let k = 0; k < 6; k++) put('bricks', -21 + (k % 3) * 4.4, 23 + Math.floor(k / 3) * 3.4, (roll(k) - 0.5) * 0.1);
      put('truck', 14, 25, 1.4 + roll(8) * 0.4);
      bare(0, 0, 37);
      track(0, 30, 3);
      break;
    case 'mill':
      put('mill', 0, 0, 0, 0);
      say(['NEW INDIA MILLS', 'LAKSHMI TEXTILES', 'EASTERN COTTON CO', 'VICTORY MILLS'][Math.floor(roll(3) * 4)], 0, 7.05, 10.14, 1.1, 26, 'white');
      bare(4, 18, 16);
      track(0, 32, 2.4);
      break;
    case 'station':
      out.room = []; // the forest comes in between what is left
      put('hotel', 0, -26, 0, 0);
      say('HOTEL GRAND VIEW', 0, 7.72, -18.88, 0.62, 13, 'white');
      put('bigwheel', 34, 16, -0.9, 0);
      put('bandstand', 0, 14, 0, 0);
      for (const [x, z, turn] of [[-38, -14, 0.7], [-44, 10, 1.4], [-30, 34, 2.3], [38, -18, -0.6], [22, 40, -2.6]]) put('cottage', x, z, turn + (roll(Math.abs(x)) - 0.5) * 0.3, 0);
      for (const [x, z, turn] of [[-9, -8, 0], [9, -8, Math.PI], [-15, 18, 0], [15, 20, Math.PI], [-6, 34, 0], [7, 48, Math.PI]]) put('oldlamp', x, z, turn, 0, Math.abs(x) === 9 ? 0.1 : 0.9); // two of them still light
      for (const t of out.things) {
        const w = { hotel: 44, bigwheel: 22, bandstand: 14, cottage: 13 }[t.kind as string] ?? 4;
        out.room.push({ x: t.x, z: t.z, w, d: w });
      }
      out.worn.push({ x0: l.x, z0: l.z, x1: at(0, -18)[0], z1: at(0, -18)[1], r: 3.4 });
      bare(0, 14, 8);
      track(0, 50, 2.6);
      break;
    case 'palace':
      put('palace', 0, 0, 0, 0);
      out.worn.push({ x0: l.x, z0: l.z, x1: l.at[0][0], z1: l.at[0][1], r: 2.6 });
      break;
    case 'temple':
      put('temple', 0, 0, 0, 0);
      bare(0, 13, 7);
      break;
    case 'mast':
      put('radiomast');
      break;
    case 'tea':
      put('teafactory', 0, -10, 0, 0);
      out.room.push({ x: at(4, 46)[0], z: at(4, 46)[1], w: 40, d: 30 }); // open to the road
      say(l.name.toUpperCase(), 0, 8.95, -3.34, 0.72, 21, 'white');
      put('bungalow', -25, 12, 0.7, 0);
      put('truck', 13, 4, Math.PI / 2 + (roll(1) - 0.5) * 0.2);
      for (const x of [-9, 21]) put('lamp', x, 7, 0);
      bare(2, 4, 17);
      out.worn.push({ x0: at(2, 4)[0], z0: at(2, 4)[1], x1: at(-19, 12)[0], z1: at(-19, 12)[1], r: 2.4 });
      track(4, 20, 3);
      break;
    case 'stepwell':
      put('stepwell', 0, 0, 0, 0);
      for (const x of [-20, 20]) for (const z of [-20, 20]) put('chhatri', x, z);
      bare(0, 0, 23);
      track(0, 22, 2.4);
      break;
  }
  return out;
}

// ---------- names

// 37 = 6² + 1² and 17 = 4² + 1²: counted by i + 6j and i + 4j, a name comes back only 6 (or 4) squares away (see nameOf).
const FIRST = [
  'Kesar', 'Moti', 'Neel', 'Suraj', 'Chandra', 'Ratna', 'Vira', 'Jaya', 'Megh', 'Sona', 'Bhan', 'Rana', 'Amar', 'Hira', 'Tej', 'Kiran', 'Deva', 'Indra', 'Kamal',
  'Lal', 'Mani', 'Nava', 'Padma', 'Raja', 'Sagar', 'Shyam', 'Tara', 'Arjun', 'Vijay', 'Bala', 'Chitra', 'Durga', 'Ganga', 'Hari', 'Jal', 'Kala', 'Uma',
];
const HILLS = ['Fernhill', 'Mount Clare', 'Glenmore', 'Ravenscar', 'Elphin Ridge', 'Cairnwood', 'Lochmoor', 'Thistledown', 'Ashgrove', 'Briar Tor', 'Heatherleigh', 'Rowanfield', 'Strathmere', 'Dunbrae', 'Whinstone', 'Larkrise', 'Inverlee'];
const LAMAS = ['Tashi', 'Norbu', 'Pema', 'Dorje', 'Yangchen', 'Rinchen', 'Lhamo', 'Tenzin', 'Karma', 'Sonam', 'Namgyal', 'Choden', 'Jampa', 'Thinley', 'Dawa', 'Nyima', 'Zangpo'];
const STARS = ['Dhruva', 'Rohini', 'Arundhati', 'Swati', 'Abhijit', 'Chitra', 'Vishakha', 'Ashwini', 'Revati', 'Pushya', 'Magha', 'Hasta', 'Shravana', 'Anuradha', 'Krittika', 'Bharani', 'Mrigashira'];
const LAST: Record<Exclude<Mark, 'station' | 'monastery' | 'observatory' | 'telescopes' | 'mast' | 'tea'>, string> = {
  fort: 'garh Fort',
  lighthouse: ' Point Light',
  windfarm: 'pur Wind Farm',
  solar: 'pur Solar Park',
  kiln: 'pur Brick Kiln',
  mill: 'pur Old Mill',
  palace: ' Sarovar Palace',
  temple: 'vana Ruins',
  stepwell: ' Baoli',
};
/** Its name, by its square, so none is met twice within a dozen km. */
function nameOf(kind: Mark, i: number, j: number, first: number): string {
  const of = (list: string[]) => {
    const n = list.length;
    return list[(((((first % n) + i + j * (n === 37 ? 6 : 4)) % n) + n) % n)];
  };
  if (kind === 'mast') return '';
  if (kind === 'station') return `${of(HILLS)} Hill Station`;
  if (kind === 'tea') return `${of(HILLS)} Tea Estate`;
  if (kind === 'monastery') return `${of(LAMAS)} Gompa`;
  if (kind === 'observatory') return `${of(STARS)} Observatory`;
  if (kind === 'telescopes') return `${of(STARS)} Array`;
  return of(FIRST) + LAST[kind];
}
