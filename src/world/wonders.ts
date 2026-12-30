// Landscapes: each city has a few in the country at its gates, after the most beautiful in the world (the list in PLAN.md,
// 12.8). Each stands as near its city as the land suits it, clear of the roads, rivers, passes and villages, which stay
// where they were. Found from the road grid's nodes alone, before there are roads, so every thread knows them all at once.
// What a landscape is made of is in wonderland.ts: the shape of its ground, its lakes and its pieces. Pure.
import type { City } from './cities.ts';
import { hash, rand } from './hash.ts';
import { GRID, type Nodes, catmullRom } from './nodes.ts';

/** Where a landscape can stand: among the roads of the grid; out in the sea, in sight of the shore; or on the shore itself. */
export type Site = 'open' | 'sea' | 'shore';
/** What country it wants: anything dry and lowland; desert; mountains; or the wet green lowland. */
export type Country = 'any' | 'desert' | 'mountains' | 'green';

export interface WonderTheme {
  id: string;
  name: string;
  after: string; // the landscape it is modelled on
  city: string; // the city it belongs to, by its theme's id
  site: Site;
  land: Country;
  r: number; // m from its middle that are its own
  tag: string; // a few words for the map
}
export interface Wonder extends WonderTheme {
  x: number;
  z: number;
  yaw: number; // the way its front (local +z) faces: a road, or on a shore the sea
  h: number; // the land's height at its middle, as the roads about it have it
  pick: number; // its own number, for its parts
  reach: number; // m from its middle, the way its front faces, to the road
}

const w = (city: string, site: Site, land: Country, r: number, id: string, name: string, after: string, tag: string): WonderTheme => ({ id, name, after, city, site, land, r, tag });
/** In the order they choose their places. */
export const WONDERS: WonderTheme[] = [
  w('gulabgarh', 'open', 'desert', 330, 'haathi', 'Haathi Buttes', 'Monument Valley', 'red towers over the sand'),
  w('gulabgarh', 'open', 'desert', 335, 'gulab', 'Gulab Canyon', 'the Grand Canyon', 'a river’s work, seen from a glass walk'),
  w('gulabgarh', 'open', 'desert', 330, 'sandhya', 'Sandhya Rock', 'Uluru', 'one great stone, red at sunset'),
  w('gulabgarh', 'open', 'desert', 335, 'laltibba', 'Lal Tibba', 'Sossusvlei', 'red dunes round a white pan'),
  w('gulabgarh', 'open', 'desert', 320, 'chandni', 'Chandni Wadi', 'Wadi Rum', 'a stone arch and a camp under the stars'),
  w('gulabgarh', 'open', 'desert', 250, 'chhatri', 'Chhatri Stones', 'the Bisti Badlands', 'a field of stone umbrellas'),
  w('gulabgarh', 'open', 'desert', 335, 'sona', 'Sona Parvat', 'Mount Toubkal', 'the golden mountain'),

  w('himmarg', 'open', 'mountains', 335, 'maha', 'Mahashikhar', 'Denali', 'the highest of them all'),
  w('himmarg', 'open', 'mountains', 300, 'neelam', 'Neelam Jheel', 'Lake Louise', 'a sapphire lake under the ice'),
  w('himmarg', 'open', 'mountains', 335, 'trikona', 'Trikona', 'K2 and the Trango Towers', 'a pyramid among granite spires'),
  w('himmarg', 'open', 'mountains', 335, 'behnein', 'Teen Behnein', 'the Grand Tetons', 'three sisters in a row'),
  w('himmarg', 'open', 'mountains', 320, 'stambh', 'Teen Stambh', 'Torres del Paine', 'three towers over a green lake'),
  w('himmarg', 'open', 'mountains', 280, 'phoolon', 'Phoolon ki Ghati', 'the Valley of Flowers', 'a high meadow in bloom'),
  w('himmarg', 'open', 'mountains', 335, 'kalash', 'Himkalash', 'Mount Rainier', 'a white dome over meadows'),
  w('himmarg', 'open', 'mountains', 300, 'vyas', 'Vyas Shila', 'Pulpit Rock', 'a stone table over the water'),
  w('himmarg', 'open', 'mountains', 320, 'naag', 'Naag Shikhar', 'Mount Pilatus', 'a cable car to the dragon’s peak'),
  w('himmarg', 'open', 'any', 280, 'panna', 'Panna Taal', 'Lake Tahoe', 'an emerald lake and its boulders'),
  w('himmarg', 'open', 'any', 300, 'rajat', 'Rajat Taal', 'Queenstown', 'a lakeside town under a saw of peaks'),
  w('himmarg', 'open', 'mountains', 260, 'barf', 'Barf Khadi', 'Glacier Bay', 'ice calving into a bay'),

  w('sutanuti', 'sea', 'any', 170, 'sanyasi', 'Sanyasi Rock', 'Skellig Michael', 'hermits’ huts on a rock in the sea'),
  w('sutanuti', 'shore', 'any', 150, 'daitya', 'Daitya Setu', 'the Giant’s Causeway', 'a giant’s road of stone columns'),
  w('sutanuti', 'sea', 'any', 260, 'naagtat', 'Naag Tat', 'Rhossili Bay', 'a serpent asleep off a golden beach'),
  w('sutanuti', 'sea', 'any', 270, 'kaal', 'Kaal Shringa', 'Vestrahorn', 'black horns over black sand'),
  w('sutanuti', 'open', 'any', 300, 'mukut', 'Mukut Parvat', 'Kirkjufell', 'the crown mountain'),
  w('sutanuti', 'sea', 'any', 250, 'devdar', 'Devdar Dweep', 'Mount Desert Island', 'pink granite and dark pines'),
  w('sutanuti', 'sea', 'any', 320, 'navbhoomi', 'Nav Bhoomi', 'Terra Nova', 'icebergs going by the cliffs'),
  w('sutanuti', 'open', 'any', 330, 'ghati', 'Teen Ghati', 'the Three Gorges', 'a river between walls'),

  w('saptadweep', 'sea', 'any', 340, 'naagkhadi', 'Naag Khadi', 'Ha Long Bay', 'a bay of a hundred stone isles'),
  w('saptadweep', 'sea', 'any', 150, 'keel', 'Keel Rock', 'James Bond Island', 'a nail of rock in green water'),
  w('saptadweep', 'open', 'green', 320, 'megh', 'Megh Stambh', 'Zhangjiajie', 'pillars standing in the clouds'),
  w('saptadweep', 'open', 'green', 330, 'garjan', 'Megh Garjan', 'Victoria Falls', 'the smoke that thunders'),
  w('saptadweep', 'open', 'green', 330, 'harita', 'Harita River', 'the Li River', 'a jade river among stone hills'),
  w('saptadweep', 'sea', 'any', 300, 'yugal', 'Yugal Shikhar', 'the Pitons', 'twin green peaks in the sea'),
  w('saptadweep', 'open', 'green', 330, 'jalkanth', 'Jal Kanth', 'Milford Sound', 'waterfalls down the walls of a fjord'),
  w('saptadweep', 'open', 'green', 330, 'geru', 'Geru Canyon', 'Waimea Canyon', 'red earth and green forest, cut deep'),
  w('saptadweep', 'sea', 'any', 280, 'godhika', 'Godhika Dweep', 'Komodo', 'dragons, bare hills and a pink beach'),
  w('saptadweep', 'open', 'green', 160, 'hansti', 'Hansti Dhara', 'Laughing Waters', 'a small fall among ferns'),
  w('saptadweep', 'open', 'green', 240, 'hana', 'Jharna Marg', 'the Road to Hana', 'falls and pools beside the road'),

  w('prakashi', 'sea', 'any', 250, 'shwetpuri', 'Shwetpuri', 'Santorini', 'white houses on a crater’s rim'),
  w('prakashi', 'sea', 'any', 180, 'shwetghat', 'Shwet Ghat', 'the Scala dei Turchi', 'white steps down to the sea'),
  w('prakashi', 'sea', 'any', 260, 'neel', 'Neel Lagoon', 'Ölüdeniz', 'a blue lagoon behind a sand bar'),

  w('udyanapuri', 'open', 'any', 300, 'sopan', 'Sopan Taal', 'Plitvice Lakes', 'lakes that step down through the woods'),
  w('udyanapuri', 'open', 'any', 300, 'jamuni', 'Jamuni Khet', 'the Luberon', 'lavender in rows to the hills'),
  w('udyanapuri', 'open', 'any', 230, 'indradhanush', 'Indradhanush Kund', 'Yellowstone', 'a rainbow of hot water, and geysers'),

  w('indrapuri', 'sea', 'any', 280, 'lehar', 'Lehar Atoll', 'Laamu Atoll', 'huts on stilts round a lagoon'),
  w('indrapuri', 'sea', 'any', 300, 'pravaal', 'Pravaal Reef', 'the Great Barrier Reef', 'a reef, and a heart in it'),
  w('indrapuri', 'sea', 'any', 240, 'shankh', 'Shankh Tat', 'Whitehaven Beach', 'white sand in swirls'),
  w('indrapuri', 'sea', 'any', 180, 'aaram', 'Aaram Tat', 'Grace Bay', 'parasols on coral sand'),
  w('indrapuri', 'sea', 'any', 340, 'rangoli', 'Rangoli Atoll', 'Rangiroa', 'a ring of a hundred islets'),
  w('indrapuri', 'sea', 'any', 300, 'sui', 'Sui Dweep', 'Funafuti', 'an island thin as a needle'),
  w('indrapuri', 'sea', 'any', 90, 'resham', 'Resham Caye', 'Silk Caye', 'nine palms and a patch of sand'),
  w('indrapuri', 'open', 'any', 320, 'tara', 'Tara Giri', 'Mauna Kea', 'telescopes on a red cinder hill'),
];

/** What finding their places reads from the fields. */
export interface Lie {
  seed: number;
  nodes: Nodes;
  cities: City[];
  continent(x: number, z: number): number;
  alpine(x: number, z: number): number;
  arid(x: number, z: number): number;
  smooth(x: number, z: number): number;
  /** m to the nearest river, lake, glacier or salt; below 0 in it. */
  water(x: number, z: number): number;
  /** Has a pass, a track, the airport, an island or its bridges the ground within r m? */
  taken(x: number, z: number, r: number): boolean;
}

const FARTHEST = 9500; // m from a city's ring that its landscapes may stand
const VERGE = 55; // m that is kept beside a road: a café and its yard stand there
const RISE = 20; // m that a landscape may lie over the road before it: from much farther down one sees only the bank it stands on
const APART = 90; // m between two landscapes
const COAST = 0.05; // COAST_C (fields.ts imports this file)
const SQUARE = 512; // m: those about a point are looked up by these
const NONE: never[] = [];

const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
type Spot = { x: number; z: number; yaw: number; score: number; reach: number };
const ringOf = (x: number, z: number, r: number, n = 10): [number, number][] => Array.from({ length: n }, (_, k) => [x + Math.cos((k * 2 * Math.PI) / n) * r, z + Math.sin((k * 2 * Math.PI) / n) * r]);

/** m from (x, z) to the line from a to b. */
function off(x: number, z: number, [ax, az]: [number, number], [bx, bz]: [number, number]): number {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** Where a village may stand (villages.ts): it takes the best of a few spots, which are not known without the roads. */
const VILLAGE = { cell: 2200, chance: 0.55, reach: 240 };
function villages(l: Lie, x: number, z: number, r: number): boolean {
  const { cell, chance, reach } = VILLAGE;
  for (let i = Math.floor((x - r - reach) / cell); i <= (x + r + reach) / cell; i++) {
    for (let j = Math.floor((z - r - reach) / cell); j <= (z + r + reach) / cell; j++) {
      if (rand(l.seed, i, j, 60) > chance) continue;
      for (let k = 0; k < 6; k++) {
        const [px, pz] = [(i + 0.15 + 0.7 * rand(l.seed, i, j, 61 + 2 * k)) * cell, (j + 0.15 + 0.7 * rand(l.seed, i, j, 62 + 2 * k)) * cell];
        if (Math.hypot(px - x, pz - z) > r + reach || l.continent(px, pz) < 0.07 || l.alpine(px, pz) > 0.3 || l.arid(px, pz) > 0.3) continue;
        if (!l.cities.some((c) => Math.hypot(px - c.x, pz - c.z) < c.ring + 400)) return true;
      }
    }
  }
  return false;
}

export type Wonders = ReturnType<typeof makeWonders>;

export function makeWonders(l: Lie) {
  const { nodes, seed } = l;
  const list: Wonder[] = [];
  const suits = (land: Country, x: number, z: number) => {
    const [a, d] = [l.alpine(x, z), l.arid(x, z)];
    return land === 'desert' ? d > 0.6 && a < 0.3 : land === 'mountains' ? a > 0.55 : land === 'green' ? d < 0.25 && a < 0.35 : d < 0.35;
  };
  const free = (t: WonderTheme, x: number, z: number) => !list.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + t.r + APART) && !l.cities.some((c) => Math.hypot(c.x - x, c.z - z) < c.ring + t.r + 40) && !l.taken(x, z, t.r + 40);

  type Line = [number, number][];
  const lines = new Map<number, Line | null>(); // the grid's roads, as far as they have been asked for
  function line(i: number, j: number, dir: number): Line | null {
    const key = ((i + 4096) * 8192 + j + 4096) * 2 + dir;
    let l = lines.get(key);
    if (l === undefined) {
      l = null;
      if (nodes.exists(i, j, dir)) {
        // As the road itself bends (roads.ts, buildEdge), in ten strokes.
        const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((s) => nodes.nodeAt(i + s * (1 - dir), j + s * dir));
        const at = Array.from({ length: 11 }, (_, k) => catmullRom(p0, p1, p2, p3, k / 10));
        l = at.map(([x, z]): [number, number] => [x, z]);
        const [la, lb] = [nodes.land(i, j), nodes.land(i + 1 - dir, j + dir)];
        if (!la || !lb) {
          const on = nodes.onward(i, j, dir).filter((_, k, all) => k % 10 === 9 || k === all.length - 1).map(([x, z]): [number, number] => [x, z]);
          l = la ? l.concat(on) : on.reverse().concat(l);
        }
      }
      lines.set(key, l);
    }
    return l;
  }
  /** m from (x, z) to the nearest road of the grid, or a city's ring road, where the grid's end. */
  function road(x: number, z: number): number {
    const [i, j] = [Math.floor(x / GRID), Math.floor(z / GRID)];
    let d = Math.min(...l.cities.map((c) => Math.abs(Math.hypot(x - c.x, z - c.z) - c.ring)));
    for (let a = i - 2; a <= i + 1; a++) {
      for (let b = j - 2; b <= j + 1; b++) {
        for (let dir = 0; dir < 2; dir++) {
          const l = line(a, b, dir);
          if (l) for (let k = 1; k < l.length; k++) d = Math.min(d, off(x, z, l[k - 1], l[k]));
        }
      }
    }
    return d;
  }
  /** The way from (x, z) to the nearest road. */
  function toRoad(x: number, z: number): number {
    let [best, yaw] = [Infinity, 0];
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12;
      const d = road(x + Math.sin(a) * 120, z + Math.cos(a) * 120);
      if (d < best) [best, yaw] = [d, a];
    }
    return yaw;
  }
  const inland = (t: WonderTheme, x: number, z: number) => road(x, z) > t.r + VERGE && suits(t.land, x, z) && l.water(x, z) > t.r + 30 && ringOf(x, z, t.r).every(([a, b]) => l.continent(a, b) > COAST + 0.035 && l.water(a, b) > 24) && free(t, x, z) && !villages(l, x, z, t.r);

  /** Between four nodes: of a few spots there the one farthest from the roads, and how far that is. */
  const middles = new Map<string, [number, number, number]>();
  function middle(i: number, j: number, mx: number, mz: number): [number, number, number] {
    const key = `${i},${j}`;
    let best = middles.get(key);
    if (!best) {
      best = [mx, mz, -Infinity];
      for (let a = -2; a <= 2; a++) {
        for (let b = -2; b <= 2; b++) {
          const d = road(mx + a * 60, mz + b * 60);
          if (d > best[2]) best = [mx + a * 60, mz + b * 60, d];
        }
      }
      middles.set(key, best);
    }
    return best;
  }
  function open(t: WonderTheme, c: City): Spot | null {
    const squares: { i: number; j: number; mx: number; mz: number; score: number }[] = [];
    const reach = c.ring + FARTHEST;
    for (let i = Math.floor((c.x - reach) / GRID); i <= (c.x + reach) / GRID; i++) {
      for (let j = Math.floor((c.z - reach) / GRID); j <= (c.z + reach) / GRID; j++) {
        const corners = [nodes.nodeAt(i, j), nodes.nodeAt(i + 1, j), nodes.nodeAt(i + 1, j + 1), nodes.nodeAt(i, j + 1)];
        const [mx, mz] = [corners.reduce((s, p) => s + p[0], 0) / 4, corners.reduce((s, p) => s + p[1], 0) / 4];
        const out = Math.hypot(mx - c.x, mz - c.z) - c.ring;
        if (out > t.r - 100 && out < FARTHEST) squares.push({ i, j, mx, mz, score: out + 900 * rand(seed, i, j, hash(231, t.r)) });
      }
    }
    let high: Spot | null = null; // the first that lies too high, taken if no other will do
    for (const q of squares.sort((a, b) => a.score - b.score)) {
      const [x, z, clear] = middle(q.i, q.j, q.mx, q.mz);
      if (clear <= t.r + VERGE || !inland(t, x, z)) continue;
      const yaw = toRoad(x, z);
      let reach = t.r;
      while (reach < t.r + 600 && road(x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach) > 10) reach += 12;
      const spot = { x, z, yaw, score: q.score, reach };
      if (l.smooth(x, z) - l.smooth(x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach) < RISE) return spot;
      high ??= spot;
    }
    return high;
  }

  /** The sea and the shore about each city: the way to the land, and how far off it is, come from how continentalness slopes. */
  const waters = new Map<City, (Omit<Spot, 'reach'> & { shore: number })[]>();
  const STEP = 170;
  function coast(c: City) {
    let out = waters.get(c);
    if (out) return out;
    waters.set(c, (out = []));
    const reach = c.ring + FARTHEST;
    for (let a = -reach; a <= reach; a += STEP) {
      for (let b = -reach; b <= reach; b += STEP) {
        const [x, z] = [c.x + a, c.z + b];
        const here = l.continent(x, z);
        if (here > 0.005 || here < -0.09) continue;
        const [gx, gz] = [(l.continent(x + 8, z) - l.continent(x - 8, z)) / 16, (l.continent(x, z + 8) - l.continent(x, z - 8)) / 16];
        const steep = Math.hypot(gx, gz);
        if (steep < 6e-5) continue;
        const shore = -here / steep;
        out.push({ x, z, yaw: Math.atan2(gx, gz), score: Math.hypot(a, b) - c.ring + 2.2 * shore, shore });
      }
    }
    return out.sort((p, q) => p.score - q.score);
  }
  function sea(t: WonderTheme, c: City): Spot | null {
    for (const o of coast(c)) {
      let { x, z, yaw } = o;
      if (t.site === 'shore') {
        if (o.shore > STEP) continue;
        [x, z, yaw] = [x + Math.sin(yaw) * o.shore, z + Math.cos(yaw) * o.shore, yaw + Math.PI];
        const ahead = (d: number) => l.continent(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d);
        if (Math.abs(ahead(0)) > 0.006 || ahead(150) > -0.008 || ahead(300) > -0.012 || ahead(520) > -0.012) continue; // the open sea before it
      } else if (o.shore < t.r + 25 || o.shore > t.r + 500 || !ringOf(x, z, t.r, 14).every(([a, b]) => l.continent(a, b) < 0)) continue;
      // The coast road, which runs where the land has come up so far: not close behind, nor out of sight.
      const inward = t.site === 'shore' ? yaw + Math.PI : yaw;
      let reach = 0;
      while (reach < t.r + 520 && l.continent(x + Math.sin(inward) * reach, z + Math.cos(inward) * reach) < COAST) reach += 14;
      if (reach < (t.site === 'shore' ? 130 : t.r + 40) || reach > t.r + 480) continue;
      if (free(t, x, z) && l.water(x, z) > t.r * 0.8) return { x, z, yaw, score: o.score, reach };
    }
    return null;
  }

  for (const t of WONDERS) {
    const c = l.cities.find((o) => o.kind === t.city);
    const s = c && (t.site === 'open' ? open(t, c) : sea(t, c));
    if (s) list.push({ ...t, x: s.x, z: s.z, yaw: s.yaw, reach: s.reach, h: Math.max(0, l.smooth(s.x, s.z)), pick: hash(seed, Math.round(s.x), Math.round(s.z), 230) });
  }

  /** Which of `all` reach into the square a place is in, `far(o)` m either way from the middle of each: every sample of the ground asks. */
  const bySquare = <T extends { x: number; z: number }>(all: T[], far: (o: T) => number) => {
    const squares = new Map<number, T[]>();
    for (const o of all) {
      const r = far(o);
      for (let i = Math.floor((o.x - r) / SQUARE); i <= Math.floor((o.x + r) / SQUARE); i++) {
        for (let j = Math.floor((o.z - r) / SQUARE); j <= Math.floor((o.z + r) / SQUARE); j++) {
          const key = i * 1048576 + j;
          squares.set(key, [...(squares.get(key) ?? []), o]);
        }
      }
    }
    return (x: number, z: number): T[] => squares.get(Math.floor(x / SQUARE) * 1048576 + Math.floor(z / SQUARE)) ?? NONE;
  };
  const here = bySquare(list, (o) => o.r);
  /** Where the road comes before a landscape. */
  const front = (o: Wonder): [number, number] => {
    const d = o.site === 'shore' ? -o.reach : o.reach;
    return [o.x + Math.sin(o.yaw) * d, o.z + Math.cos(o.yaw) * d];
  };
  const fronts = bySquare(list.filter((o) => o.site === 'open').map((o) => ({ o, x: o.x, z: o.z, c: Math.cos(o.yaw), s: Math.sin(o.yaw), far: o.reach + 60 })), (o) => o.far);
  return {
    list,
    front,
    /** The landscape one is at, driving at (x, z): on it, beside it, or on the road before it; the nearest, if there are two. */
    by(x: number, z: number): Wonder | null {
      let [best, most]: [Wonder | null, number] = [null, Infinity];
      for (const o of list) {
        const [fx, fz] = front(o);
        const [on, before] = [Math.hypot(o.x - x, o.z - z) - o.r, Math.hypot(fx - x, fz - z)];
        const d = Math.min(on < 250 ? on : Infinity, before < 180 ? before : Infinity);
        if (d < most) [best, most] = [o, d];
      }
      return best;
    },
    /** 0–1: how far (x, z) is between a landscape and the road before it, where nothing should stand in the view. */
    before(x: number, z: number): number {
      let most = 0;
      for (const { o, c, s, far } of fronts(x, z)) {
        const [dx, dz] = [x - o.x, z - o.z];
        if (Math.abs(dx) > far || Math.abs(dz) > far) continue;
        const v = dx * s + dz * c;
        const u = Math.abs(dx * c - dz * s + 24 * Math.sin(v / 53 + o.pick) + 13 * Math.sin(v / 21 + o.x)); // its sides wander, as a meadow's do
        if (v > 0.4 * o.r) most = Math.max(most, ease(0.75 * o.r + 100, 0.6 * o.r, u) * ease(0.4 * o.r, 0.8 * o.r, v) * ease(far, far - 70, v));
      }
      return most;
    },
    /** The landscape whose own ground (x, z) is on, or within `reach` m of. */
    at: (x: number, z: number, reach = 0): Wonder | null => (reach ? list : here(x, z)).find((o) => Math.hypot(o.x - x, o.z - z) < o.r + reach) ?? null,
    /** Those reaching into a box. */
    near: (x0: number, z0: number, x1: number, z1: number): Wonder[] => list.filter((o) => o.x + o.r > x0 && o.x - o.r < x1 && o.z + o.r > z0 && o.z - o.r < z1),
  };
}
