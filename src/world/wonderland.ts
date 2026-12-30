// What each landscape (wonders.ts) is made of: the shape and the paint of its ground, its lakes, rivers and falls, how thick
// its trees stand, and the pieces put down on it. All in its own frame: u m to the right of its middle and v m to its front,
// seen from there, heights in m over the land about it (over the sea, for those in it). Pure.
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { LAVENDER, WHEAT } from './farmland.ts';
import { smoothstep as S } from './fields.ts';
import { hash, mulberry32, rand } from './hash.ts';
import type { WaterMesh } from './rivers.ts';
import type { Kind, Thing } from './things.ts';
import type { Wonder } from './wonders.ts';

/** What a landscape makes of a point. */
export interface Own {
  own: number; // 0–1: how far the ground there is its own
  lift: number; // m: the height it has then
  tarn: number; // m from the edge of its water, below 0 in it; Infinity: none about
  brink: number; // that water's level
  shore: number; // 0.5 at its edge, up to 1 out in it, down to 0 where the pebbles beside it end
  paint: number; // what its ground is painted (PAINTS)
  tint: number; // 0–1: how far
  bald: number; // 0–1: how far it is bare rock (or snow), level or not
  grove: number; // 0–1: how thick its trees stand; below 0: as they would anyway
  crop: number; // what it is sown with (farmland.ts)
}
export const newOwn = (): Own => ({ own: 0, lift: 0, tarn: Infinity, brink: 0, shore: 0, paint: 0, tint: 0, bald: 0, grove: -1, crop: 0 });

/** A paint: the colour of level ground and of rock (linear), and how far the ground is sand rather than turf. A white that
 * is bluer than it is red is snow: it does not lie on the steepest rock. */
export interface Paint {
  ground: number[];
  rock: number[];
  soil: number;
}
export const PAINTS: Paint[] = [];
const paint = (ground: number[], rock: number[], soil: number) => PAINTS.push({ ground, rock, soil }) - 1;
const REDSAND = paint([0.5, 0.235, 0.11], [0.42, 0.17, 0.085], 1);
const BUFF = paint([0.5, 0.36, 0.2], [0.46, 0.3, 0.17], 0.9);
const CANYON = paint([0.42, 0.2, 0.11], [0.4, 0.165, 0.085], 1);
const ULURU = paint([0.45, 0.155, 0.06], [0.45, 0.155, 0.06], 1);
const DUNE = paint([0.66, 0.27, 0.085], [0.66, 0.27, 0.085], 1);
const CLAY = paint([0.66, 0.6, 0.5], [0.62, 0.56, 0.46], 1);
const ROSE = paint([0.62, 0.34, 0.2], [0.5, 0.3, 0.2], 1);
const ASHES = [[0.3, 0.28, 0.27], [0.46, 0.4, 0.33], [0.26, 0.19, 0.21], [0.13, 0.12, 0.125]].map((c) => paint(c, c, 1));
const GOLD = paint([0.36, 0.25, 0.12], [0.42, 0.3, 0.16], 0.8);
const SNOW = paint([0.8, 0.84, 0.9], [0.82, 0.87, 0.95], 0);
const ICE = paint([0.6, 0.78, 0.9], [0.55, 0.76, 0.92], 0);
const GRANITE = paint([0.25, 0.24, 0.22], [0.3, 0.29, 0.28], 0.5);
const TURF = paint([0.1, 0.2, 0.05], [0.2, 0.19, 0.17], 0);
const BASALT = paint([0.06, 0.058, 0.06], [0.05, 0.048, 0.052], 1);
const GOLDSAND = paint([0.6, 0.47, 0.29], [0.34, 0.31, 0.26], 1);
const PINKROCK = paint([0.42, 0.3, 0.25], [0.5, 0.33, 0.27], 0.3);
const CHALK = paint([0.8, 0.77, 0.7], [0.86, 0.83, 0.76], 1);
const WHITESAND = paint([0.82, 0.78, 0.7], [0.6, 0.57, 0.5], 1);
const PINKSAND = paint([0.78, 0.5, 0.42], [0.3, 0.24, 0.18], 1);
const SAVANNA = paint([0.34, 0.29, 0.1], [0.25, 0.2, 0.14], 0);
const LATERITE = paint([0.36, 0.13, 0.06], [0.4, 0.14, 0.07], 1);
const JUNGLE = paint([0.05, 0.125, 0.03], [0.11, 0.115, 0.09], 0);
const VERDANT = paint([0.05, 0.125, 0.03], [0.075, 0.105, 0.045], 0); // where even the rock is green
const CALDERA = paint([0.36, 0.25, 0.18], [0.17, 0.09, 0.07], 0.9);
const CINDER = paint([0.2, 0.09, 0.06], [0.17, 0.08, 0.055], 1);
const SINTER = paint([0.6, 0.56, 0.5], [0.6, 0.56, 0.5], 1);
const MATS = [[0.68, 0.52, 0.08], [0.64, 0.25, 0.045], [0.34, 0.13, 0.05]].map((c) => paint(c, c, 1));
const FLOWERS = [[0.5, 0.12, 0.3], [0.27, 0.14, 0.42], [0.6, 0.48, 0.06], [0.6, 0.62, 0.55]].map((c) => paint(c, [0.3, 0.29, 0.28], 0));
const TUFA = paint([0.2, 0.24, 0.12], [0.34, 0.33, 0.24], 0);
/** No landscape's, but the cold desert's (fields.ts): tawny gravel, and rock in bands of ochre, mauve, grey-green and buff. */
export const TAWNY = [[0.42, 0.27, 0.15], [0.3, 0.195, 0.165], [0.31, 0.29, 0.2], [0.52, 0.42, 0.29]].map((rock, k) => paint([[0.43, 0.33, 0.21], [0.37, 0.28, 0.2], [0.36, 0.31, 0.2], [0.47, 0.38, 0.26]][k], rock, 0.9));

type Line = [number, number][];
/** Water: `y` m over the land about, `off` m from its edge at (u, v), its colour (linear), how deep, and how steep its shore may rise. */
interface Pool {
  y: number;
  off(u: number, v: number): number;
  dye: number[] | ((u: number, v: number) => number[]);
  deep?: number;
  bank?: number;
  bare?: true; // no pebbles about it
}
/** A fall over a lip from a to b (u, v), `y` m up at its top. It comes down to the front of a lip that runs from left to
 * right, and so on round, its foot `out` m clear of the lip. */
interface Fall {
  a: [number, number];
  b: [number, number];
  y: number;
  drop: number;
  out?: number;
}
const reachOf = (f: Fall) => f.out ?? 1 + f.drop * 0.12;
export type Leaf = 'pine' | 'tree' | 'palm' | 'jungle' | 'cypress' | 'bush';

interface Point extends Own {
  u: number;
  v: number;
  d: number;
  h: number;
}
/** Its noises: `roll` −1 to 1, gentle; `crag` 0 to 1, with sharp crests. `size`: m from one to the next of the largest. */
interface Noises {
  roll(u: number, v: number, size: number, octaves?: number): number;
  crag(u: number, v: number, size: number, octaves?: number): number;
}
interface Put {
  turn?: number; // from its landscape's front
  s?: number;
  y?: number; // m over the land about; left out: it stands on the ground
  tone?: number;
  lean?: number;
}
/** What a landscape's pieces are put down with. */
interface Stage {
  put(kind: Kind, u: number, v: number, how?: Put): void;
  /** Its own numbers, 0–1. */
  of(n: number): number;
  /** Up to `n` places at least `gap` m apart, `w` and `d` m either way of (0, 0), where `ok`. */
  spread(n: number, gap: number, w: number, d: number, ok: (u: number, v: number) => boolean): [number, number][];
  /** The ground at (u, v), over the land about. */
  height(u: number, v: number): number;
}
interface Recipe {
  leaf?: Leaf;
  ground?(p: Point, n: Noises, w: Wonder): void;
  pools?: Pool[] | ((w: Wonder) => Pool[]);
  falls?: Fall[];
  way?: [number, number]; // where the track from the road leads
  pieces?(s: Stage): void;
}

const DARK = -19; // m of water through which no floor is seen
const sat = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const root = (v: number) => 255 * Math.sqrt(sat(v));
/** Along straight lines through [x, y] points. */
function through(x: number, points: number[][]): number {
  for (let i = 1; i < points.length; i++) if (x < points[i][0]) return lerp(points[i - 1][1], points[i][1], sat((x - points[i - 1][0]) / (points[i][0] - points[i - 1][0])));
  return points[points.length - 1][1];
}
/** `h` in steps `high` m each, `flat` (0–1) of each level. */
const steps = (h: number, high: number, flat: number) => (Math.floor(h / high) + S(flat, 1, h / high - Math.floor(h / high))) * high;
/** m from (u, v) to a line. */
function off(u: number, v: number, line: Line): number {
  let d = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [[a, b], [p, q]] = [line[i - 1], line[i]];
    const t = sat(((u - a) * (p - a) + (v - b) * (q - b)) / ((p - a) ** 2 + (q - b) ** 2));
    d = Math.min(d, Math.hypot(a + (p - a) * t - u, b + (q - b) * t - v));
  }
  return d;
}
/** An oval lake, its shore running in and out. */
const oval = (u0: number, v0: number, a: number, b: number, wave = 0.07) => (u: number, v: number) => {
  const [x, y] = [(u - u0) / a, (v - v0) / b];
  const t = Math.atan2(y, x);
  const q = Math.hypot(x, y) / (1 + wave * Math.sin(3 * t + a) + wave * 0.7 * Math.sin(5 * t + b));
  return (q - 1) * (q < 1 ? Math.min(a, b) : lerp(b, a, Math.abs(Math.cos(t))));
};
/** A river along a line. */
const river = (line: Line, half: number) => (u: number, v: number) => off(u, v, line) - half;
/** An island's height `inland` m from its shore (below 0: out at sea), `high` m from `beach` m on. The floor falls away until
 * the water over it is as dark as the sea's about it. */
const strand = (inland: number, beach: number, high = 2.4) => (inland < 0 ? Math.max(DARK, -0.4 + 0.06 * inland - 0.0016 * inland * inland) : -0.4 + (high + 0.4) * S(0, beach, inland));
/** A peak at (u, v): `high` m, `wide` m to its foot, the more hollow its sides the higher `hollow`. */
const peak = (p: Point, u: number, v: number, high: number, wide: number, hollow: number) => high * sat(1 - Math.hypot(p.u - u, p.v - v) / wide) ** hollow;

/** A shallow bay `r` m wide, its floor at `h`. */
const bay = (d: number, r: number, h: number) => lerp(h, DARK, S(0.5 * r, 0.84 * r, d));

const TURQUOISE = [0.035, 0.36, 0.4];
const MILKY = [0.12, 0.42, 0.4];
const EMERALD = [0.015, 0.26, 0.2];
const SAPPHIRE = [0.012, 0.14, 0.27];
const FJORD = [0.01, 0.045, 0.05];
const JADE = [0.03, 0.2, 0.11];
const BROOK = [0.05, 0.2, 0.15];

const HAATHI: [number, number, number][] = [[-112, 5, 1], [108, 30, 1], [5, -150, 1.15]];
const GORGE: Line = [[-300, -40], [-190, 45], [-95, -25], [0, -70], [95, -5], [190, -60], [300, 10]];
/** A canyon's side by m from its river: 0 its floor, 1 its rim. */
const CANYON_SIDE = [[0, 0], [11, 0], [16, 0.05], [36, 0.34], [70, 0.42], [80, 0.72], [116, 0.84], [125, 1]];
/** Dunes: their crests, how high and how far out their feet. */
const DUNES: [Line, number, number][] = [[[[-215, -40], [-130, -110], [-60, -190]], 74, 150], [[[70, -170], [140, -90], [215, -70]], 60, 125], [[[-235, 120], [-185, 60], [-205, 0]], 40, 84], [[[180, 90], [240, 20]], 34, 76]];
const YANGTZE: Line = [[30, -320], [-24, -190], [26, -60], [-20, 70], [14, 190], [-10, 330]];
/** The five falls of Garjan, side by side, and 0–1 how far u is into the rock that parts them. */
const CURTAINS = [[-166, -92], [-84, -14], [2, 74], [84, 122], [132, 166]];
const between = (u: number) => S(0, 4, Math.min(...CURTAINS.map(([a, b]) => Math.max(a - u, u - b))));
const SOUND: Line = [[-10, -135], [22, -20], [-14, 110], [10, 290]];
const LIJIANG: Line = [[-325, 120], [-190, 40], [-60, 62], [60, 150], [190, 128], [325, 40]];
const KOALAU: Line = [[-300, 20], [-170, -30], [-40, 25], [90, -40], [300, 15]];
const SERPENT: Line = [[-205, 62], [-120, 18], [-30, -22], [70, 8], [185, -34]];
const NEEDLE: Line = [[-255, 95], [-150, 12], [0, -32], [150, 12], [255, 95]];
/** The stepped lakes, from the top one down: u, v, half its width, half its depth, height. */
const SOPAN: [number, number, number, number, number][] = [[20, -196, 58, 27, 33], [-22, -132, 66, 27, 27.5], [26, -68, 70, 27, 22], [-16, -4, 64, 27, 16.5], [22, 60, 72, 27, 11], [-14, 124, 78, 28, 5.5], [6, 190, 86, 30, 0]];
const TELESCOPES: [number, number, number][] = [[24, -8, 86], [-112, 28, 78], [104, -60, 74], [-60, 66, 62]];
const TAHOE = oval(0, 6, 186, 138);
const BAY = oval(0, 66, 172, 88);
const GRANITES = [[-62, -30, 62, 142], [84, -46, 46, 118], [26, 62, 27, 96]];

/** How deep a canyon may go below the land about: never down to the sea. */
const gorge = (w: Wonder, most = 96) => Math.min(most, Math.max(14, w.h - 7));
/** The v, coming from `v` at the front, at which the ground at u first drops below `h`. */
function edge(height: Stage['height'], u: number, v: number, h: number): number {
  while (v > 0 && height(u, v) > h) v -= 2;
  return v;
}
/** A hot spring's colours, 0 in the middle to 1 at its edge. */
function rainbow(q: number): number[] {
  const bands = [[0, 0.01, 0.07, 0.3], [0.45, 0.02, 0.24, 0.5], [0.66, 0.05, 0.45, 0.34], [0.82, 0.35, 0.5, 0.08], [0.94, 0.7, 0.42, 0.05], [1.1, 0.62, 0.22, 0.04]];
  return [1, 2, 3].map((c) => through(q, bands.map((b) => [b[0], b[c]])));
}

const RECIPES: Record<string, Recipe> = {
  // ---------- Gulabgarh, in the desert

  haathi: {
    ground(p, n) {
      p.h = 2 * n.roll(p.u, p.v, 90);
      for (const [u, v, k] of HAATHI) p.h = Math.max(p.h, 34 * k * sat((98 * k - Math.hypot(p.u - u, p.v - v)) / (58 * k)) ** 1.25 * (1 + 0.14 * n.crag(p.u, p.v, 34)));
      p.paint = REDSAND;
    },
    way: [0, 150],
    pieces({ put }) {
      put('mitten', -112, 5, { turn: 0.25, y: 31 });
      put('mitten', 108, 30, { turn: Math.PI - 0.3, y: 31 });
      put('butte', 5, -150, { s: 1.15, y: 36, turn: 0.5 });
    },
  },
  gulab: {
    pools: (w) => [{ y: -gorge(w) + 1.6, off: river(GORGE, 8), dye: [0.09, 0.1, 0.045], deep: 3, bank: 9 }],
    ground(p, n, w) {
      const wide = off(p.u + 24 * n.roll(p.u, p.v, 95), p.v + 24 * n.roll(p.v + 400, p.u, 95), GORGE) + 7 * n.roll(p.u, p.v, 26);
      const up = through(wide, CANYON_SIDE);
      p.h = -gorge(w) * (1 - up) + (up >= 1 ? 1.4 * n.roll(p.u, p.v, 50) : 0);
      p.paint = up > 0.93 ? BUFF : CANYON;
      p.grove = up > 0.93 ? -1 : 0;
    },
    way: [-20, 124],
    pieces: ({ put, height }) => put('skywalk', -20, edge(height, -20, 210, -8) + 4, { y: 0.4, turn: Math.PI }),
  },
  sandhya: {
    ground(p, n) {
      const q = Math.hypot(p.u / 236, (p.v + 24) / 126) * (1 + 0.05 * n.roll(p.u, p.v, 120, 2));
      const rib = Math.abs(n.roll(p.u, p.v * 0.2, 30, 2)); // the gullies rain has run down its sides
      p.h = q < 1 ? 82 * (1 - q ** 4.4) ** 0.8 - 8 * (1 - sat(rib * 3)) * S(0.45, 0.85, q) * S(1, 0.93, q) + 2 * n.roll(p.u, p.v * 3, 60) * S(1, 0.8, q) : 1.4 * n.roll(p.u, p.v, 60);
      p.bald = S(1.02, 0.98, q);
      p.paint = q < 1.03 ? ULURU : REDSAND;
      if (q < 1.05) p.grove = 0;
    },
    way: [40, 190],
  },
  laltibba: {
    ground(p) {
      const pan = Math.hypot(p.u / 82, (p.v - 58) / 50);
      for (const [line, high, wide] of DUNES) p.h = Math.max(p.h, high * sat(1 - off(p.u + 13 * Math.sin(p.v / 37), p.v + 11 * Math.sin(p.u / 41), line) / wide) ** 1.12);
      p.h = (p.h + 1.3) * S(0.95, 1.5, pan);
      p.paint = pan < 1 + 0.05 * Math.sin(p.u / 9) ? CLAY : DUNE;
      p.grove = 0;
    },
    way: [60, 92],
    pieces({ put, spread, of }) {
      spread(15, 11, 74, 44, (u, v) => Math.hypot(u / 74, v / 44) < 1).forEach(([u, v], k) => put('deadtree', u, v + 58, { turn: of(k) * 6.3, s: 0.75 + 0.6 * of(k + 40), y: -0.1 }));
    },
  },
  chandni: {
    ground(p, n) {
      p.h = 3.5 * n.crag(p.u, p.v, 120, 2) + 1.2 * n.roll(p.u, p.v, 40);
      p.paint = ROSE;
      p.grove = 0;
    },
    way: [66, 176],
    pieces({ put, of }) {
      for (const [k, [u, v, s]] of ([[-190, -40, 1.25], [-60, -190, 1.45], [130, -150, 1.2], [215, -10, 0.9], [-205, 120, 0.62]] as const).entries()) put('jebel', u, v, { s, turn: of(k) * 6.3, tone: of(k + 9) });
      put('archrock', -36, 74, { turn: 0.2, s: 1.15 });
      for (let k = 0; k < 6; k++) {
        const a = -1.15 + k * 0.46;
        put('tent', 66 + Math.sin(a) * 24, 150 - Math.cos(a) * 24, { turn: -a, tone: of(k + 20) });
      }
      put('campfire', 66, 150);
    },
  },
  chhatri: {
    ground(p, n) {
      p.h = 13 * n.crag(p.u, p.v, 85, 3) ** 1.7 * S(240, 160, p.d);
      p.paint = ASHES[Math.floor(p.h / 0.95 + 0.5 * n.roll(p.u, p.v, 60) + 4) % 4];
      p.grove = 0;
    },
    way: [0, 150],
    pieces({ put, spread, of }) {
      spread(66, 13, 185, 185, (u, v) => Math.hypot(u, v) < 185).forEach(([u, v], k) => put(k % 3 ? 'hoodoo' : 'hoodoos', u, v, { turn: of(k) * 6.3, s: 0.8 + 1.1 * of(k + 100) ** 2, tone: of(k + 200) }));
    },
  },
  sona: {
    ground(p, n) {
      const ridge = n.crag(p.u, p.v, 165, 5);
      p.h = peak(p, 0, 0, 205, 322, 1.25) * (0.68 + 0.62 * ridge);
      p.bald = S(14, 50, p.h);
      p.paint = p.h > 128 && ridge < 0.52 ? SNOW : GOLD;
      p.grove = p.h > 25 ? 0 : -1;
    },
    way: [30, 250],
  },

  // ---------- Himmarg, in the snow mountains

  maha: {
    leaf: 'pine',
    ground(p, n) {
      const [u, v] = [p.u + 30 * n.roll(p.u, p.v, 160), p.v + 30 * n.roll(p.v, p.u + 300, 160)];
      const ridge = n.crag(u, v, 190, 5);
      p.h = Math.max(268 * sat(1 - Math.hypot(u - 18, v + 30) / 318) ** 1.02, 225 * sat(1 - Math.hypot(u + 95, v + 60) / 240) ** 1.1) * (0.68 + 0.5 * ridge);
      p.bald = S(26, 48, p.h);
      p.paint = p.h > 34 + 26 * ridge ? SNOW : GRANITE;
      p.grove = p.h < 30 ? 0.35 : 0;
    },
  },
  neelam: {
    leaf: 'pine',
    pools: [{ y: -1.5, off: oval(0, 34, 128, 66), dye: TURQUOISE, deep: 9, bank: 0.35 }],
    ground(p, n) {
      const back = S(-24, -190, p.v + 26 * n.roll(p.u, 0, 90));
      const side = S(138, 262, Math.abs(p.u) + 0.3 * Math.max(0, -p.v)) * S(150, 60, p.v);
      p.h = Math.max(172 * back ** 0.9, 105 * side) * (0.72 + 0.5 * n.crag(p.u, p.v, 120));
      const ice = S(74, 48, Math.abs(p.u + 18 * n.roll(0, p.v, 60))) * S(34, 52, p.h);
      p.bald = Math.max(ice, S(48, 80, p.h));
      p.paint = p.v > 90 ? TURF : ice > 0.5 ? ICE : p.h > 118 ? SNOW : GRANITE;
      p.grove = p.h > 62 || ice > 0.1 ? 0 : p.v > 96 ? 0.06 : 0.75;
    },
    way: [66, 122],
    pieces({ put, of }) {
      put('chateau', -34, 152, { turn: Math.PI });
      put('jetty', 58, 92, { y: -0.9 });
      for (let k = 0; k < 7; k++) put('canoe', 44 + k * 4.2, 86 + (k % 2), { y: -1.5, turn: 0.1 * of(k) });
      for (let k = 0; k < 5; k++) put('canoe', -80 + 34 * k + 14 * of(k + 9), 10 + 44 * of(k + 19), { y: -1.5, turn: 6.3 * of(k + 29) });
    },
  },
  trikona: {
    leaf: 'pine',
    ground(p, n) {
      const [a, b] = [(p.u + p.v + 80) * 0.7071, (p.u - p.v) * 0.7071];
      const q = 0.62 * Math.max(Math.abs(a), Math.abs(b)) + 0.38 * Math.hypot(a, b); // four faces, and the ridges between them
      const ridge = n.crag(p.u, p.v, 110, 4);
      p.h = 300 * sat(1 - q / 252) ** 1.38 * (0.86 + 0.24 * ridge) + 26 * S(280, 160, p.d) * ridge;
      p.bald = S(16, 34, p.h);
      p.paint = p.h > 60 + 70 * ridge || (a > 0 && p.h > 40 && ridge < 0.5) ? SNOW : GRANITE;
      p.grove = p.h < 16 ? 0.2 : 0;
    },
    pieces({ put, of }) {
      for (const [k, [u, v, s]] of ([[192, 40, 0.95], [226, -14, 1.1], [176, -30, 0.82], [236, 52, 0.74], [208, 92, 0.6]] as const).entries()) put('spire', u, v, { s, turn: of(k) * 6.3, tone: of(k + 9) });
    },
  },
  behnein: {
    leaf: 'pine',
    ground(p, n) {
      const ridge = n.crag(p.u, p.v, 90, 5);
      for (const [u, high, wide] of [[-14, 262, 168], [-132, 188, 142], [112, 205, 146], [212, 120, 110], [-226, 112, 100]]) p.h = Math.max(p.h, peak(p, u, -118, high, wide, 1.32));
      p.h *= 0.8 + 0.36 * ridge;
      p.bald = S(24, 46, p.h);
      p.paint = p.h > 88 && ridge < 0.55 ? SNOW : p.h > 20 ? GRANITE : SAVANNA;
      p.grove = p.h > 60 ? 0 : p.h > 5 ? 0.6 : p.v > 40 ? 0 : 0.2;
    },
    way: [-60, 206],
    pieces({ put }) {
      put('barn', -76, 176, { turn: 0.5 });
      put('barn', 74, 190, { turn: -0.4, s: 0.8, tone: 0.2 });
    },
  },
  stambh: {
    leaf: 'pine',
    pools: [{ y: 0, off: oval(4, 52, 92, 54), dye: MILKY, deep: 8, bank: 0.7 }],
    ground(p, n) {
      const ridge = n.crag(p.u, p.v, 100, 4);
      p.h = Math.max(78 * S(-6, -120, p.v + 20 * n.roll(p.u, 0, 70)) * S(290, 190, Math.abs(p.u)) * S(-300, -170, p.v), 48 * S(108, 220, Math.abs(p.u)) * S(150, 40, p.v)) * (0.74 + 0.5 * ridge);
      p.bald = S(12, 30, p.h);
      p.paint = p.h > 62 && ridge < 0.5 ? SNOW : p.v > 80 ? TURF : GRANITE;
      p.grove = p.h > 34 ? 0 : p.v > 100 ? 0.12 : 0.3;
    },
    way: [30, 116],
    pieces({ put }) {
      put('torre', -58, -112, { y: 58, s: 0.94, turn: 0.4, tone: 0.1 });
      put('torre', 2, -132, { y: 62, s: 1.12, turn: 1.9, tone: 0.5 });
      put('torre', 62, -106, { y: 56, s: 0.86, turn: 3.6, tone: 0.8 });
    },
  },
  phoolon: {
    leaf: 'pine',
    pools: [{ y: -0.6, off: river([[-30, -270], [14, -150], [-22, -40], [20, 70], [-8, 170], [16, 280]], 3.4), dye: [0.05, 0.2, 0.2], deep: 1.4, bank: 0.3 }],
    ground(p, n) {
      p.h = 74 * S(70, 260, Math.abs(p.u + 24 * n.roll(0, p.v, 120))) * (0.7 + 0.45 * n.crag(p.u, p.v, 130)) + 26 * S(-60, -260, p.v) + 1.5 * n.roll(p.u, p.v, 40);
      const bed = n.roll(p.u, p.v, 46, 2) + 0.35 * n.roll(p.u + 90, p.v, 13) > -0.02;
      p.paint = p.h > 52 ? GRANITE : bed ? FLOWERS[Math.floor((n.roll(p.u - 200, p.v + 100, 90, 2) + 1) * 4) % 4] : TURF;
      if (bed) p.tint *= 0.85;
      p.grove = p.h > 24 && p.h < 58 ? 0.25 : 0;
    },
    way: [36, 150],
    pieces({ put, spread, of }) {
      spread(14, 26, 120, 200, () => true).forEach(([u, v], k) => put('boulders', u, v, { s: 0.35 + 0.4 * of(k), turn: 6.3 * of(k + 30), tone: of(k + 60) }));
    },
  },
  kalash: {
    leaf: 'pine',
    ground(p, n) {
      const a = Math.atan2(p.v, p.u);
      const rib = Math.abs(n.roll(Math.cos(a) * 300, Math.sin(a) * 300, 105, 2)); // ribs of rock between its glaciers
      p.h = 268 * sat(1 - (p.d / 330) ** 1.25) ** 1.55 * (0.93 + 0.12 * (1 - rib)) - 16 * S(30, 12, p.d) + 5 * n.roll(p.u, p.v, 44) * S(0, 60, p.d);
      p.bald = S(44, 66, p.h);
      p.paint = p.h > 60 + 26 * n.roll(p.u, p.v, 60) ? (rib < 0.09 && p.h < 205 ? GRANITE : SNOW) : p.h > 40 ? GRANITE : n.roll(p.u, p.v, 40) > 0.1 ? FLOWERS[1] : TURF;
      p.grove = p.h < 26 ? 0.45 * S(0, 0.3, n.roll(p.u, p.v, 70)) : 0;
    },
    way: [40, 268],
  },
  vyas: {
    leaf: 'pine',
    pools: [{ y: -2, off: oval(0, 78, 205, 82), dye: FJORD, deep: 12, bank: 2.2 }],
    ground(p, n) {
      const face = p.v + 11 * n.roll(p.u, 0, 62) + 0.0009 * p.u * p.u;
      p.h = 112 * S(-4, -20, face) * S(290, 215, Math.abs(p.u)) + 24 * n.crag(p.u, p.v, 90) * S(-40, -140, face);
      p.bald = S(30, 60, p.h) * 0.9;
      p.paint = GRANITE;
      p.grove = p.h > 60 ? 0.04 : p.v > 150 ? 0.25 : 0.3;
    },
    way: [0, 176],
    pieces: ({ put }) => put('pulpit', 0, 1, { y: -6 }),
  },
  naag: {
    leaf: 'pine',
    ground(p, n) {
      const ridge = n.crag(p.u, p.v, 80, 5);
      const d = off(p.u + 14 * n.roll(p.u, p.v, 70), p.v, [[-190, -120], [-90, -84], [10, -112], [95, -78], [200, -118]]);
      p.h = 196 * sat(1 - d / 178) ** 1.3 * (0.6 + 0.62 * ridge) * S(300, 190, Math.abs(p.u));
      p.h = lerp(p.h, 150, S(34, 15, Math.hypot(p.u + 2, p.v + 104))); // blasted level for the top station
      p.bald = S(70, 100, p.h);
      p.paint = p.h > 128 && ridge < 0.5 ? SNOW : p.h > 80 ? GRANITE : TURF;
      p.grove = p.h > 8 && p.h < 88 ? 0.55 : 0.05;
    },
    way: [44, 236],
    pieces({ put, height }) {
      // From the valley to the top by two spans of cable, a red cabin on each.
      const [low, mid, high]: [number, number, number][] = [[44, 214, 7], [22, 60, height(22, 60) + 24], [-2, -98, 157]];
      put('cablestation', 44, 222, { turn: Math.PI });
      put('pylon', mid[0], mid[1], { y: mid[2] - 24, turn: 0.1 });
      put('cablestation', -2, -104, { y: high[2] - 7 });
      for (const [a, b] of [[low, mid], [mid, high]]) {
        const [du, dv] = [b[0] - a[0], b[1] - a[1]];
        const long = Math.hypot(du, dv);
        const how = { y: (a[2] + b[2]) / 2, turn: Math.atan2(du, dv), s: long / 40, lean: (b[2] - a[2]) / long };
        put('cable', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, how);
        put('cabin', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { ...how, tone: a === low ? 0.1 : 0.6 });
      }
    },
  },
  panna: {
    leaf: 'pine',
    pools: [{ y: -1.2, off: (u, v) => Math.max(TAHOE(u, v), 24 - Math.hypot(u - 34, v + 26)), dye: EMERALD, deep: 11, bank: 0.3 }],
    ground(p, n) {
      const isle = Math.hypot(p.u - 34, p.v + 26);
      p.h = isle < 40 ? 11 * S(24, 6, isle) : 30 * S(150, 270, p.d) * S(120, -40, p.v) * (0.7 + 0.5 * n.crag(p.u, p.v, 90));
      p.paint = p.d > 200 || isle < 30 ? GRANITE : BUFF;
      p.tint *= 0.7;
      p.bald = isle < 26 ? 0.8 : 0;
      p.grove = isle < 24 ? 0.25 : p.v > 130 ? 0.1 : 0.7;
    },
    way: [20, 158],
    pieces({ put, spread, of }) {
      const shore = (u: number, v: number) => TAHOE(u, v) > -20 && TAHOE(u, v) < 9 && v > -70;
      spread(48, 8, 215, 170, shore).forEach(([u, v], k) => put('boulders', u, v, { s: 0.5 + 0.75 * of(k), turn: 6.3 * of(k + 60), tone: of(k + 120) }));
      put('chhatri', 34, -26);
    },
  },
  rajat: {
    leaf: 'pine',
    pools: [{ y: -1.2, off: oval(0, 34, 206, 88), dye: SAPPHIRE, deep: 13, bank: 0.35 }],
    ground(p, n) {
      const ridge = n.crag(p.u, p.v, 62, 5);
      p.h = 178 * sat(1 - Math.abs(p.v + 176) / 128) ** 1.15 * (0.52 + 0.74 * ridge) * S(320, 230, Math.abs(p.u));
      p.bald = S(46, 80, p.h);
      p.paint = p.h > 104 ? SNOW : p.h > 50 ? GRANITE : TURF;
      p.grove = p.h > 60 ? 0 : p.v > 110 ? 0.03 : 0.4;
    },
    way: [0, 178],
    pieces({ put, of }) {
      for (let k = 0; k < 17; k++) {
        const u = -168 + k * 21;
        put('chalet', u + 5 * of(k), 146 + 34 * (k % 2) - 0.0011 * u * u + 6 * of(k + 20), { turn: Math.PI + 0.3 * (of(k + 40) - 0.5), tone: of(k + 60) });
      }
      put('jetty', 30, 114, { y: -0.6 });
      put('jetty', 30, 102, { y: -0.6 });
      put('steamer', 44, 92, { y: -1.2, turn: 1.45 });
      for (let k = 0; k < 4; k++) put('sailboat', -120 + 70 * k, 20 + 40 * of(k + 80), { y: -1.2, turn: 6.3 * of(k + 84), s: 0.8, tone: of(k + 88) });
    },
  },
  barf: {
    pools: [{ y: -2, off: BAY, dye: [0.1, 0.23, 0.26], deep: 12, bank: 0.5 }],
    ground(p, n) {
      const front = p.v + 14 * n.roll(p.u, 0, 60);
      const ice = S(6, -4, front) * S(212, 180, Math.abs(p.u) + 12 * n.roll(p.v, 0, 50));
      const split = n.crag(p.u, p.v, 26, 2);
      p.h = lerp(44 * S(168, 260, Math.abs(p.u)) * (0.7 + 0.5 * n.crag(p.u, p.v, 90)), 33 + 46 * S(-10, -250, p.v) - 11 * S(0.6, 0.95, split) * S(-150, 0, p.v), ice);
      p.bald = Math.max(ice, S(14, 34, p.h));
      p.paint = ice > 0.5 ? (split > 0.62 || p.v > -8 ? ICE : SNOW) : GRANITE;
      p.grove = 0;
    },
    way: [0, 172],
    pieces({ put, spread, of }) {
      const wide = (k: number) => (k % 9 === 0 ? 0.32 + 0.2 * of(k) : 0.6 + 0.9 * of(k));
      spread(46, 9, 165, 80, (u, v) => BAY(u, v + 66) < -7).forEach(([u, v], k) => put(k % 9 === 0 ? 'berg' : 'floe', u, v + 66, { y: -2, s: wide(k), turn: 6.3 * of(k + 50) }));
    },
  },

  // ---------- Sutanuti, on a cold coast in the fog

  sanyasi: {
    ground(p, n) {
      const jag = 0.66 + 0.62 * n.crag(p.u, p.v, 44, 4);
      p.h = Math.max(peak(p, -30, 0, 118, 84, 0.95), peak(p, 46, 6, 86, 66, 0.9)) * jag;
      p.h = lerp(p.h, 41, S(1.35, 1, Math.hypot((p.u - 44) / 21, (p.v - 27) / 12))); // the terrace the hermits built up
      if (p.h < 2) p.h = strand(Math.max(82 - Math.hypot(p.u + 30, p.v), 64 - Math.hypot(p.u - 46, p.v - 6)), 6);
      const green = p.h > 24 && n.roll(p.u, p.v, 30) > -0.25;
      p.paint = green ? TURF : GRANITE;
      p.bald = green ? 0 : 0.8;
      p.grove = 0;
    },
    pieces({ put }) {
      for (const [k, [u, v]] of [[34, 24], [41, 30], [48, 24], [55, 29], [46, 33], [38, 19]].entries()) put('clochan', u, v, { y: 40.8, s: 0.85 + 0.08 * (k % 4), turn: 0.4 * (k - 2) });
    },
  },
  daitya: {
    ground(p, n) {
      const arm = Math.abs(p.u + 0.22 * p.v) - 34 + 0.26 * p.v; // it narrows as it goes out to sea
      p.own = S(20, -14, arm) * S(148, 110, p.d) * S(-82, -48, p.v);
      p.h = through(p.v, [[-70, 15], [-34, 9], [0, 4.2], [60, 1.1], [120, -2], [150, -6]]) - 1.2 + 0.6 * n.roll(p.u, p.v, 16);
      p.paint = BASALT;
      p.bald = 1;
      p.grove = 0;
    },
    pieces({ put, of, height }) {
      for (let k = 0; k < 21; k++) {
        const v = -34 + 14.6 * (k % 11) + 3 * of(k);
        const u = -0.22 * v + (k < 11 ? -0.5 : 0.5) * Math.max(0, 27 - 0.2 * v) + 5 * (of(k + 30) - 0.5);
        put('columns', u, v, { y: height(u, v) - 1.2, turn: Math.floor(of(k + 60) * 6) * 1.0472, tone: of(k + 90) });
      }
      for (let k = 0; k < 4; k++) put('organ', -26 + 17 * k, -52 - 2 * (k % 2), { y: 5, s: 0.9 + 0.35 * of(k + 120), turn: 0.1 * (k - 1.5) });
    },
  },
  naagtat: {
    ground(p, n) {
      const along = p.u + 205;
      const hump = through(along, [[0, 9], [70, 21], [135, 11], [190, 24], [262, 9], [330, 40], [385, 47], [395, 10]]);
      const wide = through(along, [[0, 24], [80, 40], [150, 26], [210, 40], [270, 20], [340, 40], [395, 26]]);
      const inland = wide - off(p.u, p.v, SERPENT) + 6 * n.roll(p.u, p.v, 34);
      p.h = inland > 0 ? hump * S(0, 16, inland) ** 0.8 : strand(inland, 1);
      const beach = off(p.u, p.v, [[-190, 116], [-90, 70], [10, 48], [70, 62]]);
      if (inland < 8) p.h = Math.max(p.h, 1.9 * S(46, 14, beach) - 0.6 - 11 * S(40, 90, beach));
      p.paint = p.h > 5 ? TURF : GOLDSAND;
      p.grove = 0;
    },
    pieces: ({ put }) => put('wreck', -50, 74, { turn: 1.1 }),
  },
  kaal: {
    ground(p, n) {
      const ridge = n.crag(p.u, p.v, 58, 5);
      for (const [u, high, wide] of [[-128, 128, 96], [-46, 184, 112], [52, 158, 104], [136, 104, 86]]) p.h = Math.max(p.h, peak(p, u, -76, high, wide, 1.18));
      p.h *= 0.56 + 0.72 * ridge;
      const flat = 1 - Math.hypot(p.u / 222, (p.v + 6) / 150);
      const tuft = S(0.15, 0.5, n.roll(p.u, p.v, 17, 2)) * S(0.1, 0.25, flat) * S(-20, 10, p.v);
      const sand = strand(flat * 150 + 8 * n.roll(p.u, p.v, 60), 24, 1.9) + 1.5 * tuft;
      p.h = p.h > 1 ? Math.max(sand, p.h) : sand;
      p.paint = tuft > 0.45 && p.h < 6 ? SAVANNA : BASALT;
      p.bald = S(9, 20, p.h);
      p.grove = 0;
    },
  },
  mukut: {
    pools: [{ y: 11, off: oval(64, 118, 36, 17), dye: [0.05, 0.16, 0.17], deep: 2.5, bank: 0.8 }, { y: 0, off: oval(70, 176, 52, 27), dye: [0.05, 0.16, 0.17], deep: 4, bank: 0.35 }],
    falls: [{ a: [44, 139], b: [54, 142], y: 11, drop: 11 }, { a: [60, 143], b: [73, 143], y: 11, drop: 11 }, { a: [79, 142], b: [87, 139], y: 11, drop: 11 }],
    ground(p, n) {
      const q = Math.hypot((p.u + 26) / 138, (p.v + 48) / 188);
      const crown = 132 * Math.sqrt(sat(1 - (q / 0.66) ** 2.4)) * S(0.66, 0.5, q) ** 0.4 + 54 * sat(1 - q) ** 1.6 + 6 * n.roll(p.u, p.v, 34) * S(1, 0.7, q);
      const bench = 11.6 * S(148, 139, p.v) * S(150, 90, Math.abs(p.u - 64)) * S(20, 60, p.v);
      p.h = Math.max(q < 1 ? 0.45 * steps(crown, 15, 0.42) + 0.55 * crown : 0, bench);
      p.paint = TURF;
      p.grove = 0;
    },
    way: [76, 214],
  },
  devdar: {
    leaf: 'pine',
    ground(p, n) {
      for (const [u, v, high, wide] of GRANITES) p.h = Math.max(p.h, high * (1 - sat(Math.hypot(p.u - u, p.v - v) / wide) ** 2.4));
      p.h += 4 * n.roll(p.u, p.v, 38) * S(0, 8, p.h);
      if (p.h < 3) p.h = strand(Math.max(...GRANITES.map(([u, v, , r]) => r - Math.hypot(p.u - u, p.v - v))), 9, 3);
      const top = S(46, 56, p.h);
      p.paint = p.h > 8 && top < 0.4 ? TURF : PINKROCK;
      p.bald = Math.max(S(9, 5, p.h), top) * 0.95;
      p.grove = p.h > 7.5 && top < 0.3 ? 0.8 : 0;
    },
    pieces: ({ put, height }) => put('lighthouse', 34, 128, { y: Math.max(3, height(34, 128)) }),
  },
  navbhoomi: {
    leaf: 'pine',
    ground(p, n) {
      const inland = 188 - Math.hypot(p.u * 0.86, (p.v + 46) * 1.18) + 40 * n.roll(p.u, p.v, 100);
      const cove = Math.hypot(p.u + 24, p.v - 92);
      p.h = inland > 0 ? lerp(52 * S(0, 22, inland) + 7 * n.roll(p.u, p.v, 60) * S(10, 60, inland), 2.2, S(56, 30, cove)) : strand(inland, 1);
      p.paint = p.h > 30 || cove < 60 ? TURF : GRANITE;
      p.grove = p.h > 40 ? 0.75 : 0;
    },
    pieces({ put, of }) {
      for (const [k, [u, v, s]] of ([[-205, 150, 1.1], [96, 206, 0.72], [232, 96, 1.25], [-92, 236, 0.5], [190, 190, 0.4]] as const).entries()) put('berg', u, v, { y: 0, s, turn: 6.3 * of(k) });
      for (const [k, [u, v]] of [[-44, 92], [-24, 100], [-4, 94]].entries()) put('stage', u, v, { y: 1.2, turn: 0.3 * (1 - k), tone: of(k + 9) });
    },
  },
  ghati: {
    pools: [{ y: -5, off: river(YANGTZE, 23), dye: [0.05, 0.13, 0.075], deep: 9, bank: 3 }],
    ground(p, n) {
      const wide = off(p.u, p.v, YANGTZE) + 9 * n.roll(p.u, p.v, 50);
      p.h = 166 * S(24, 92, wide) * S(286, 150, Math.abs(p.u)) * S(268, 120, p.v) * (0.62 + 0.52 * n.crag(p.u, p.v, 96, 4));
      p.h = steps(p.h, 23, 0.25) * 0.6 + p.h * 0.4;
      p.paint = p.h > 5 ? VERDANT : TURF;
      p.tint *= 0.8;
      p.grove = p.h > 6 ? 0.5 : 0.08;
    },
    way: [40, 262],
    pieces({ put, height }) {
      put('pagoda', 62, 96, { y: height(62, 96) - 1, turn: -0.5 });
      put('junk', -14, 186, { y: -5, turn: 2.9, s: 1.1 });
      put('junk', 12, 6, { y: -5, turn: -0.1, tone: 0.7 });
    },
  },

  // ---------- Saptadweep, in the monsoon

  naagkhadi: {
    ground(p) {
      p.h = bay(p.d, 340, -6);
      p.tint = 0;
    },
    pieces({ put, spread, of }) {
      const isles = spread(27, 46, 300, 300, (u, v) => Math.hypot(u, v) < 305 && !(Math.abs(u) < 44 && v > -60));
      isles.forEach(([u, v], k) => put(k % 2 ? 'karst' : 'karstridge', u, v, { y: 0, s: 0.42 + 0.85 * of(k) + (v < -60 ? 0.28 : 0), turn: 6.3 * of(k + 40), tone: of(k + 80) }));
      for (const [k, [u, v]] of [[-14, 190], [26, 96], [-8, 4], [160, 236]].entries()) put('junk', u, v, { y: 0, turn: 1.2 + 1.3 * k, tone: of(k + 120) });
      for (let k = 0; k < 5; k++) put('floathouse', 34 + 9 * k, 22 + 5 * (k % 2), { y: 0, turn: 0.2 * k, tone: of(k + 130) });
    },
  },
  keel: {
    leaf: 'palm',
    ground(p) {
      const inland = 26 - Math.hypot(p.u + 58, (p.v + 34) * 1.2);
      p.h = Math.max(bay(p.d, 150, -4), strand(inland, 14, 1.9));
      p.paint = WHITESAND;
      p.grove = inland > 10 ? 0.25 : 0;
    },
    pieces({ put }) {
      put('keelrock', 14, 26, { y: 0 });
      put('karst', -72, -62, { y: 0, s: 0.62, turn: 1 });
      put('karstridge', 62, -78, { y: 0, s: 0.7, turn: 2.4 });
      put('longtail', -40, -8, { y: 0, turn: 0.6 });
      put('longtail', -32, 0, { y: 0, turn: 0.9, tone: 0.8 });
    },
  },
  megh: {
    leaf: 'jungle',
    ground(p, n) {
      p.h = 9 * n.roll(p.u, p.v, 90) + 10 * S(100, -200, p.v);
      p.paint = JUNGLE;
      p.grove = p.v > 150 ? 0.25 : 0.8;
    },
    way: [0, 210],
    pieces({ put, spread, of }) {
      spread(38, 33, 235, 230, (u, v) => Math.hypot(u, v) < 252 && v < 150).forEach(([u, v], k) => put(k % 2 ? 'pillar' : 'pillars', u, v, { s: 0.62 + 0.5 * of(k) + 0.0009 * Math.max(0, -v), turn: 6.3 * of(k + 50), tone: of(k + 100) }));
    },
  },
  garjan: {
    leaf: 'jungle',
    pools: [
      { y: 46, off: (u, v) => Math.max(Math.abs(u) - 168, v + 21 + 13 * between(u), -v - 236), dye: [0.05, 0.13, 0.09], deep: 2, bank: 1.5 },
      { y: -20, off: (u, v) => Math.max(Math.abs(u) - 176, Math.abs(v - 1) - 17), dye: [0.09, 0.19, 0.15], deep: 6, bank: 9 },
    ],
    falls: CURTAINS.map(([a, b]): Fall => ({ a: [a, -21], b: [b, -21], y: 46, drop: 66 })),
    ground(p, n) {
      const top = S(-18, -20.5, p.v);
      const deep = S(192, 176, Math.abs(p.u)) * S(22, 18.5, p.v) * (1 - top);
      p.h = lerp(4 * S(18, 24, p.v) * S(120, 40, p.v), 47.2 + 3 * n.roll(p.u, p.v, 50) * S(170, 200, Math.abs(p.u)) + 4 * between(p.u) * S(-36, -28, p.v), top);
      p.h = lerp(p.h, -24, deep);
      p.paint = p.v < 60 && p.v > -21 ? BASALT : JUNGLE;
      p.grove = p.v > 90 ? 0.12 : Math.abs(p.u) > 176 && p.v < -21 ? 0.8 : p.v > 28 ? 0.5 : 0;
      if (Math.abs(p.u) < 150 && p.v > 22) p.grove *= 0.06;
    },
    way: [0, 40],
    pieces: ({ put }) => put('view', 0, 32, { turn: Math.PI, y: 3.9 }),
  },
  harita: {
    leaf: 'jungle',
    pools: [{ y: -2.5, off: river(LIJIANG, 27), dye: JADE, deep: 4, bank: 0.25 }],
    ground(p, n) {
      p.h = 1.5 * n.roll(p.u, p.v, 70) + 5 * S(-40, -200, p.v);
      p.paint = TURF;
      p.grove = p.v > 130 ? 0.05 : p.v < 0 ? 0.45 : 0.15;
    },
    way: [66, 196],
    pieces({ put, spread, of }) {
      const dry = (u: number, v: number) => Math.hypot(u, v) < 285 && off(u, v, LIJIANG) > 62 && v < 60;
      spread(22, 44, 270, 260, dry).forEach(([u, v], k) => put(k % 2 ? 'karst' : 'karstridge', u, v, { s: Math.min(1.05 + 1.05 * of(k), (off(u, v, LIJIANG) - 24) / 36), turn: 6.3 * of(k + 40), tone: of(k + 80), y: -2 }));
      for (const [k, [u, v]] of [[-40, 66], [26, 118], [130, 144], [-160, 40]].entries()) put('raft', u, v, { y: -2.5, turn: 1 + 1.7 * k, tone: of(k + 120) });
    },
  },
  yugal: {
    leaf: 'jungle',
    ground(p, n) {
      const jag = 0.88 + 0.2 * n.crag(p.u, p.v, 56, 4);
      const spire = (u: number, v: number, high: number, wide: number) => high * sat(1 - (Math.hypot(p.u - u, p.v - v) / wide) ** 1.12) ** 1.12 * jag;
      const rock = Math.max(spire(-104, -22, 190, 128), spire(96, 8, 176, 96));
      const land = (1 - Math.hypot(p.u / 214, (p.v + 48) / 108)) * 108;
      const shore = strand(Math.max(land, 128 - Math.hypot(p.u + 104, p.v + 22), 96 - Math.hypot(p.u - 96, p.v - 8)), 26, 3) + 14 * S(38, 86, land);
      p.h = rock > 2 ? Math.max(rock, shore) : shore;
      p.paint = p.h < 4 ? GOLDSAND : VERDANT;
      p.grove = p.h > 5 ? 0.85 : 0;
    },
    pieces({ put }) {
      for (let k = 0; k < 5; k++) put('sailboat', -30 + 17 * k, 92 + 13 * (k % 3), { y: 0, turn: 1 + k, tone: k / 5 });
    },
  },
  jalkanth: {
    leaf: 'jungle',
    pools: [{ y: -4, off: river(SOUND, 50), dye: FJORD, deep: 16, bank: 6 }],
    falls: [{ a: [82, 34], b: [80, 46], y: 118, drop: 122, out: 16 }, { a: [-66, 128], b: [-66, 121], y: 84, drop: 88, out: 12 }, { a: [-14, -190], b: [-6, -190], y: 96, drop: 100, out: 16 }],
    ground(p, n) {
      const ridge = n.crag(p.u, p.v, 110, 4);
      p.h = 214 * S(52, 146, off(p.u, p.v, SOUND) + 7 * n.roll(p.u, p.v, 46)) * S(300, 190, Math.abs(p.u)) * S(252, 110, p.v) * (0.66 + 0.46 * ridge);
      p.h = Math.max(p.h, peak(p, -74, -196, 246, 150, 1.25) * (0.86 + 0.22 * ridge));
      const cold = p.h + 34 * n.roll(p.u, p.v, 34) + 44 * (ridge - 0.5);
      p.paint = cold > 196 ? SNOW : cold > 158 ? GRANITE : VERDANT;
      p.bald = S(156, 176, cold);
      p.grove = p.h > 128 ? 0 : p.h > 4 ? 0.6 : 0.1;
    },
    way: [60, 268],
  },
  geru: {
    leaf: 'jungle',
    pools: (w) => [{ y: -gorge(w, 66) + 1.4, off: river(KOALAU, 6), dye: [0.1, 0.1, 0.05], deep: 2, bank: 9 }],
    falls: [{ a: [36, -92], b: [43, -92], y: -9, drop: 34, out: 5 }],
    ground(p, n, w) {
      const spur = n.crag(p.u * 0.5, p.v, 74, 4);
      const up = S(6, 138, off(p.u + 14 * n.roll(p.u, p.v, 80), p.v, KOALAU) * (0.62 + 0.75 * spur));
      p.h = up > 0.97 ? 1.5 * n.roll(p.u, p.v, 50) : steps(-gorge(w, 66) * (1 - up), 11, 0.4);
      p.paint = up > 0.9 || spur > 0.56 ? JUNGLE : LATERITE;
      p.grove = up > 0.93 ? (p.v > 120 ? 0.1 : 0.6) : spur > 0.6 ? 0.2 : 0;
    },
    way: [0, 150],
    pieces: ({ put, height }) => put('view', 0, edge(height, 0, 220, -6) + 6, { turn: Math.PI, y: 0.2 }),
  },
  godhika: {
    ground(p, n) {
      // Ridges running out from the middle with a bay between each two.
      const arm = 0.5 + 0.5 * Math.cos(5 * Math.atan2(p.v, p.u) - 1.4 + 0.35 * Math.sin(p.d / 60));
      const inland = 96 + 134 * arm ** 1.3 - p.d + 10 * n.roll(p.u, p.v, 50);
      const crest = 0.35 + 0.65 * arm ** 2 + 0.6 * S(110, 20, p.d);
      p.h = inland > 0 ? strand(inland, 14, 2.2) + 84 * crest * S(6, 110, inland) * (0.72 + 0.4 * n.crag(p.u, p.v, 60, 3)) : strand(inland, 1);
      p.paint = p.h < 3.4 ? PINKSAND : SAVANNA;
      p.grove = 0;
    },
    pieces({ put, height, spread, of }) {
      const sandy = (u: number, v: number) => v > 0 && height(u, v) > 1.6 && height(u, v) < 9;
      spread(6, 18, 170, 190, sandy).forEach(([u, v], k) => put('dragon', u, v, { turn: 6.3 * of(k + 100), s: 0.9 + 0.3 * of(k + 150), tone: of(k + 200) }));
      put('longtail', 20, 236, { y: 0, turn: 0.4 });
    },
  },
  hansti: {
    leaf: 'jungle',
    pools: [{ y: 0, off: oval(0, 8, 24, 15, 0.12), dye: [0.05, 0.22, 0.17], deep: 3, bank: 0.35 }, { y: -0.8, off: river([[4, 20], [-14, 56], [10, 96], [-6, 150]], 2.6), dye: BROOK, deep: 1, bank: 0.3 }],
    falls: [{ a: [-7, -10], b: [7, -10], y: 17, drop: 8, out: 2 }, { a: [-9, -7], b: [10, -7], y: 9, drop: 9, out: 2.5 }],
    ground(p, n) {
      p.h = steps(17.4 * S(-3, -14, p.v + 5 * n.roll(p.u, 0, 30) * S(8, 22, Math.abs(p.u))) * S(110, 60, Math.abs(p.u)), 8.7, 0.3) + 5 * S(-30, -120, p.v) + 0.8 * n.roll(p.u, p.v, 26);
      p.paint = VERDANT;
      p.grove = p.v > 30 && Math.abs(p.u) < 26 ? 0 : 0.85;
    },
    way: [0, 40],
    pieces({ put, of }) {
      for (let k = 0; k < 9; k++) put('boulders', -30 + 7.5 * k + 3 * of(k), 14 + 10 * of(k + 10) * (k % 2 ? 1 : -0.2), { s: 0.24 + 0.18 * of(k + 20), turn: 6 * of(k + 30), tone: 0.95 });
      put('footbridge', -9, 46, { y: 0.6, turn: 1.2 });
    },
  },
  hana: {
    leaf: 'jungle',
    pools: [
      ...[[-74, 6, 22, 15], [4, 8, 28, 17], [84, 4, 21, 14]].map(([u, v, a, b]): Pool => ({ y: 0, off: oval(u, v, a, b), dye: TURQUOISE, deep: 4, bank: 0.4 })),
      { y: -0.8, off: river([[-74, 16], [-40, 40], [4, 34], [50, 44], [84, 14]], 2.8), dye: BROOK, deep: 1, bank: 0.3 },
      { y: -1.2, off: river([[4, 34], [16, 90], [-8, 150], [6, 224]], 3.4), dye: BROOK, deep: 1.2, bank: 0.3 },
    ],
    falls: [{ a: [-79, -10], b: [-70, -10], y: 41, drop: 41, out: 5 }, { a: [-3, -10], b: [11, -10], y: 41, drop: 41, out: 6 }, { a: [81, -11], b: [87, -11], y: 41, drop: 41, out: 5 }],
    ground(p, n) {
      const fall = Math.min(Math.abs(p.u + 74), Math.abs(p.u - 4), Math.abs(p.u - 84));
      p.h = 41.6 * S(-6, -14, p.v + 9 * n.roll(p.u, 0, 44) * S(12, 34, fall)) * S(232, 160, Math.abs(p.u)) + 12 * S(-30, -190, p.v) + n.roll(p.u, p.v, 30);
      p.paint = VERDANT;
      p.grove = p.v > 26 && Math.abs(p.u - 4) < 50 ? 0.08 : 0.85;
    },
    way: [24, 60],
    pieces: ({ put }) => put('footbridge', 16, 92, { y: 0.4, turn: Math.PI / 2 }),
  },

  // ---------- Prakashi, by the sea below its ghats

  shwetpuri: {
    ground(p, n) {
      // A crater the sea has broken into, open to the front: a cliff inside, a long slope down to the sea outside.
      const r = Math.hypot(p.u, p.v - 34) + 6 * n.roll(p.u, p.v, 50);
      const gap = Math.abs(Math.atan2(p.u, p.v - 34)); // from the front
      const high = 104 * S(0.62, 1.9, gap);
      const up = r < 150 ? through(r, [[0, DARK], [106, DARK], [128, 0], [139.5, 0.8], [147, 0.83], [151, 1]]) : S(262, 152, r);
      p.h = up <= 0 ? (r < 150 ? lerp(up, DARK, S(0.8, 0.5, gap)) : lerp(strand(262 - r, 1), DARK, S(0.8, 0.5, gap))) : lerp(high * up - 0.6, DARK, S(0.8, 0.5, gap));
      const inside = r < 151 && p.h > 0;
      p.paint = inside && Math.floor((p.h + 4 * n.roll(p.u, p.v, 30)) / 11) % 2 === 0 ? BASALT : CALDERA;
      p.bald = inside ? 0.9 : 0;
      p.grove = 0;
    },
    pieces({ put, of, height }) {
      let n = 0;
      for (let k = 0; k < 114; k++) {
        // Shoulder to shoulder along the rim, and on the shelf under it.
        const a = Math.PI + (k / 113 - 0.5) * 3.5;
        const r = [165, 155.5, 143.5][k % 3] + 1.6 * of(k);
        const [u, v] = [Math.sin(a) * r, 34 + Math.cos(a) * r];
        const h = height(u, v);
        if (h < 26) continue;
        n++;
        put(n % 13 === 6 ? 'bluedome' : 'whitehouse', u, v, { y: h - 0.8 - (k % 3 ? 0 : 1.2), turn: a + Math.PI + 0.3 * (of(k + 300) - 0.5), tone: of(k + 100), s: 1.1 + 0.3 * of(k + 200) });
      }
      for (const side of [-1, 1]) {
        const [u, v] = [Math.sin(2.1) * 172 * side, 34 + Math.cos(2.1) * 172];
        const turn = 0.6 * side;
        const y = height(u, v);
        put('windmill', u, v, { turn, y });
        put('sails', u + Math.sin(turn) * 5, v + Math.cos(turn) * 5, { turn, y: y + 8.9 });
      }
    },
  },
  shwetghat: {
    leaf: 'cypress',
    ground(p, n) {
      const inland = 120 - Math.hypot(p.u * 0.78, (p.v + 24) * 1.1) + 12 * n.roll(p.u, p.v, 70);
      p.h = inland > 0 ? steps(52 * S(-4, 58, inland), 3.1, 0.62) : strand(inland, 1);
      p.paint = p.h > 46 ? SAVANNA : CHALK;
      p.bald = p.h > 0.2 && p.h < 46 ? 1 : 0;
      p.grove = p.h > 48 ? 0.12 : 0;
    },
  },
  neel: {
    leaf: 'pine',
    ground(p, n) {
      // A hill, and from its foot a bar of sand curling round a lagoon.
      const hill = 1 - Math.hypot((p.u + 20) / 178, (p.v + 128) / 92);
      const bar = off(p.u + 13 * n.roll(p.u, p.v, 90), p.v + 13 * n.roll(p.v, p.u, 90), [[-176, -84], [-174, -30], [-160, 26], [-118, 72], [-60, 98], [10, 106], [58, 96], [96, 74]]);
      const lagoon = Math.hypot((p.u + 26) / 130, (p.v - 2) / 88);
      p.h = hill > 0 ? strand(hill * 92, 10, 3) + 92 * S(0.04, 0.8, hill) * (0.7 + 0.45 * n.crag(p.u, p.v, 70, 3)) : lagoon < 1 ? -1.9 - 1.4 * S(0.9, 0.2, lagoon) : strand(hill * 92, 1);
      p.h = Math.max(p.h, strand(19 - bar, 12, 2.3));
      p.paint = p.h > 5 ? JUNGLE : WHITESAND;
      p.grove = p.h > 7 ? 0.7 : 0;
    },
    pieces({ put, of }) {
      for (let k = 0; k < 22; k++) put('parasol', lerp(-140, 74, k / 21), 46 + 60 * Math.sin((k / 21) * 2.5) + 5 * (k % 2), { turn: Math.PI * (k % 2), tone: of(k) });
      for (let k = 0; k < 6; k++) put('paraglider', -120 + 50 * k, -30 + 60 * of(k + 30), { y: 92 + 46 * of(k + 40), tone: of(k + 50) });
      for (let k = 0; k < 3; k++) put('sailboat', 120 + 26 * k, 30 + 30 * k, { y: 0, turn: 2 * k, tone: of(k + 60) });
    },
  },

  // ---------- Udyanapuri, the garden city

  sopan: {
    leaf: 'tree',
    pools: SOPAN.map(([u, v, a, b, y]) => ({ y, off: oval(u, v, a, b, 0.05), dye: [0.03, 0.34, 0.31], deep: 5, bank: 1.1 })),
    falls: SOPAN.slice(1).flatMap(([u, v, , b, y], k) => {
      const [pu, , pa, , top] = SOPAN[k];
      return [-0.5, -0.12, 0.26, 0.58].map((t, i): Fall => {
        const at = (u + pu) / 2 + t * pa * 0.95;
        const half = 3.4 + 2.6 * ((i * 7 + k * 3) % 3);
        return { a: [at - half, v - b - 6.4], b: [at + half, v - b - 6.4], y: top, drop: top - y, out: 5 };
      });
    }),
    ground(p, n) {
      let level = 0;
      for (const [, v, , b] of SOPAN.slice(1)) level += 5.5 * S(v - b - 1.5, v - b - 6.5, p.v);
      const side = Math.max(0, Math.abs(p.u) - 84 + 14 * n.roll(p.v, 0, 60));
      p.h = level + 0.6 + 26 * S(0, 120, side) * (0.8 + 0.3 * n.roll(p.u, p.v, 60));
      p.paint = TUFA;
      p.grove = side > 4 ? 0.85 : 0.05;
    },
    way: [70, 224],
    pieces({ put }) {
      for (let k = 0; k < 9; k++) put('jetty', 78 - 0.5 * k, 168 - 11.6 * k, { y: 1.1 + 5.5 * S(98, 84, 168 - 11.6 * k), turn: 0.04 });
    },
  },
  jamuni: {
    leaf: 'cypress',
    ground(p, n) {
      p.h = 2.2 * n.roll(p.u, p.v, 260, 1) + 30 * S(-165, -285, p.v); // so level that its rows run straight
      p.paint = TURF;
      p.tint *= 0.4;
      p.grove = p.v < -180 ? 0.4 : 0;
      if (p.v > -165 && p.v < 150 && Math.abs(p.u) < 215 && Math.abs(p.u - 96) > 4) p.crop = p.u > 96 ? WHEAT : LAVENDER;
    },
    way: [18, 96],
    pieces({ put }) {
      put('borie', 14, 70, { turn: 0.2 });
      put('borie', 24, 64, { turn: -0.3, s: 0.8 });
      put('chalet', -120, -120, { turn: 0.4, tone: 0.55 });
      put('stack', 40, 78);
    },
  },
  indradhanush: {
    leaf: 'pine',
    pools: [
      { y: 1.3, off: oval(-20, 10, 46, 42, 0.05), dye: (u, v) => rainbow(Math.hypot((u + 20) / 46, (v - 10) / 42)), deep: 14, bank: 0.12, bare: true },
      { y: 0.6, off: oval(92, 44, 15, 12, 0.08), dye: [0.03, 0.3, 0.42], deep: 8, bank: 0.12, bare: true },
      { y: 0.8, off: oval(70, -72, 11, 10, 0.08), dye: [0.05, 0.36, 0.3], deep: 8, bank: 0.12, bare: true },
    ],
    ground(p, n) {
      const q = Math.hypot((p.u + 20) / 46, (p.v - 10) / 42);
      const a = Math.atan2(p.v - 10, p.u + 20);
      const out = (q - 1) / (0.55 + 0.7 * Math.abs(n.roll(Math.cos(a) * 90, Math.sin(a) * 90, 26, 2))); // the mats run out in rays, as the water does
      p.h = 1.6 * S(4.6, 1.3, q) + 0.25 * n.roll(p.u, p.v, 30);
      p.paint = out < 0.16 ? MATS[0] : out < 0.55 ? MATS[1] : out < 1.05 ? MATS[2] : SINTER;
      p.tint *= S(190, 120, p.d);
      p.grove = p.d < 150 ? 0 : 0.5;
    },
    way: [-20, 98],
    pieces({ put, of }) {
      put('geyser', 92, -14, { s: 1.2 });
      put('geyser', 118, 6, { s: 0.7, tone: 0.6 });
      for (let k = 0; k < 5; k++) put('steam', -20 + 34 * Math.sin(k * 1.257), 10 + 30 * Math.cos(k * 1.257), { y: 1.3, tone: of(k) });
      for (let k = 0; k < 10; k++) put('jetty', -78 + 11.7 * k, 72 + 6 * Math.sin(k * 0.6), { y: 1.4, turn: Math.PI / 2 - 0.3 * Math.cos(k * 0.6) });
    },
  },

  // ---------- Indrapuri, by a warm sea

  lehar: {
    leaf: 'palm',
    ground(p, n) {
      const a = Math.atan2(p.u, p.v);
      const ring = Math.abs(Math.hypot(p.u, p.v * 1.12) - 176 - 8 * n.roll(p.u, p.v, 70));
      const isle = 34 * S(-0.1, 0.5, Math.sin(2 * a + 0.7) + 0.35 * Math.sin(5 * a)) - ring;
      p.h = Math.max(strand(isle, 14, 2.3), p.d < 172 ? -2.2 : -0.9 - 18 * S(16, 80, ring));
      p.paint = isle > 15 ? TURF : WHITESAND;
      p.grove = isle > 9 ? 0.34 : 0;
    },
    pieces({ put, of }) {
      for (let k = 0; k < 17; k++) {
        const a = 0.55 + k * 0.105;
        const at = (r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r - 6];
        put('jetty', ...at(112), { y: 1, turn: a + Math.PI / 2 });
        put('villa', ...at(k % 2 ? 98 : 125), { y: 0.4, turn: k % 2 ? a : a + Math.PI, tone: of(k) });
      }
      put('sailboat', -60, 30, { y: 0, turn: 1, tone: 0.3 });
    },
  },
  pravaal: {
    ground(p, n) {
      p.h = DARK + 17.9 * S(300, 210, p.d) * S(-0.08, 0.2, n.roll(p.u, p.v, 96, 3) + 0.25 * n.roll(p.u + 300, p.v, 24));
      // The heart, by itself in a lagoon of its own.
      const [x, y] = [p.u / 30, (p.v - 132) / 30 + 0.15];
      const pond = Math.hypot(p.u, p.v - 132);
      if (pond < 78) p.h = (x * x + y * y - 1) ** 3 - x * x * y ** 3 < 0 ? -0.75 : lerp(-6.5, p.h, S(52, 78, pond));
      const cay = 30 - Math.hypot(p.u + 120, (p.v + 20) * 1.5);
      p.h = Math.max(p.h, strand(cay, 13, 1.8));
      p.paint = p.h > -0.3 ? WHITESAND : TUFA;
      p.grove = 0;
    },
    pieces({ put }) {
      put('floathouse', 36, 86, { y: 0, tone: 0.9 });
      put('sailboat', 58, 96, { y: 0, turn: 0.7, s: 1.2, tone: 0.5 });
      put('sailboat', -96, 14, { y: 0, turn: 2, tone: 0.1 });
    },
  },
  shankh: {
    leaf: 'tree',
    ground(p, n) {
      // Sand drawn out by the tide into swirls, and a wooded hill behind it.
      const [u, v] = [p.u + 40 * n.roll(p.u, p.v, 120), p.v + 46 * n.roll(p.v + 200, p.u, 120)];
      const swirl = Math.sin(v / 13 + 1.5 * Math.sin(u / 60));
      const shoal = lerp(DARK, lerp(-2.6, 1.5, S(-0.35, 0.75, swirl)), S(216, 116, Math.hypot(p.u, p.v * 1.25 - 26)));
      const hill = 1 - Math.hypot((p.u - 10) / 172, (p.v + 128) / 74);
      p.h = Math.max(shoal, strand(hill * 74, 12, 3) + (hill > 0 ? 46 * S(0.08, 0.85, hill) * (0.75 + 0.4 * n.crag(p.u, p.v, 60, 3)) : 0));
      p.paint = p.h > 4 ? JUNGLE : WHITESAND;
      p.grove = p.h > 5.5 ? 0.75 : 0;
    },
    pieces: ({ put }) => put('sailboat', 96, 96, { y: 0, turn: 0.4, s: 1.2, tone: 0.5 }),
  },
  aaram: {
    leaf: 'palm',
    ground(p, n) {
      const inland = 34 - Math.abs(p.v - 0.0017 * p.u * p.u + 26) + 3 * n.roll(p.u, p.v, 44) - 60 * S(130, 172, Math.abs(p.u));
      p.h = Math.max(strand(inland, 20, 2.4), -1.6 - 17 * S(0, 100, -inland));
      p.paint = inland > 27 ? TURF : WHITESAND;
      p.grove = inland > 21 ? 0.3 : 0;
    },
    pieces({ put, of }) {
      for (let k = 0; k < 24; k++) put('parasol', -118 + 10.3 * k, -13 + 0.0017 * (-118 + 10.3 * k) ** 2 + 4.4 * (k % 2), { tone: of(k) });
      put('floathouse', 0, 40, { y: 0, tone: 0.3 });
      for (let k = 0; k < 3; k++) put('sailboat', -70 + 64 * k, 62 + 12 * of(k + 30), { y: 0, turn: 2 * k, tone: of(k + 40) });
    },
  },
  rangoli: {
    leaf: 'palm',
    ground(p, n) {
      const a = Math.atan2(p.u, p.v);
      const ring = Math.abs(p.d - 278 - 7 * n.roll(p.u, p.v, 80));
      const isle = 25 * S(0.02, 0.4, n.roll(Math.cos(a) * 278, Math.sin(a) * 278, 62, 2) + 0.12) - ring;
      p.h = Math.max(strand(isle, 11, 2.2), -1.1 - 18 * S(12, 58, ring));
      if (p.d < 262) p.h = Math.max(p.h, -4.6 + 3.4 * S(0.25, 0.5, n.roll(p.u, p.v, 60)));
      p.own = p.tint = S(340, 312, p.d);
      p.paint = isle > 13 ? TURF : WHITESAND;
      p.grove = isle > 8 ? 0.36 : 0;
    },
    pieces({ put, of }) {
      for (let k = 0; k < 3; k++) put('sailboat', -90 + 80 * k, 60 * of(k), { y: 0, turn: 6 * of(k + 9), tone: of(k + 19) });
    },
  },
  sui: {
    leaf: 'palm',
    ground(p, n) {
      const inland = 17 + 3 * n.roll(p.u, p.v, 50) - off(p.u, p.v, NEEDLE);
      p.h = Math.max(strand(inland, 11, 2.5), -1.5 - 17 * S(4, 70, -inland), lerp(DARK, -3, S(-60, -10, p.v - 0.0014 * p.u * p.u) * S(262, 190, p.d)));
      p.own = p.tint = S(300, 272, p.d);
      p.paint = inland > 8 ? TURF : WHITESAND;
      p.grove = inland > 5 ? 0.3 : 0;
    },
    pieces({ put, of }) {
      const on = (u: number) => through(u, NEEDLE);
      for (let k = 0; k < 13; k++) put('chalet', -190 + 31.6 * k, on(-190 + 31.6 * k), { turn: 0.5 * (of(k) - 0.5), tone: of(k + 20), s: 0.72 });
      put('longtail', -40, 6, { y: 0, turn: 1 });
      put('longtail', 60, 10, { y: 0, turn: 0.6, tone: 0.8 });
    },
  },
  resham: {
    ground(p, n) {
      const inland = 25 + 3 * n.roll(p.u, p.v, 30) - Math.hypot(p.u, p.v * 1.3);
      p.h = Math.max(strand(inland, 18, 1.9), -1.4 - 17 * S(6, 50, -inland));
      p.paint = WHITESAND;
      p.grove = 0;
    },
    pieces({ put, of }) {
      for (let k = 0; k < 9; k++) put('palmtree', 15 * Math.sin(k * 2.4) * Math.sqrt((k + 0.5) / 9), 10 * Math.cos(k * 2.4) * Math.sqrt((k + 0.5) / 9), { turn: 6.3 * of(k), s: 0.85 + 0.35 * of(k + 10), tone: of(k + 20) });
      put('parasol', 8, 13, { tone: 0.2 });
      put('longtail', -14, 24, { y: 0, turn: 1.2 });
    },
  },
  tara: {
    ground(p, n) {
      const cone = (u: number, v: number, high: number, wide: number, dish: number) => {
        const d = Math.hypot(p.u - u, p.v - v);
        return high * S(wide, wide * 0.16, d) ** 1.15 - dish * S(wide * 0.17, wide * 0.05, d);
      };
      p.h = Math.max(cone(-46, -40, 128, 236, 20), cone(120, -96, 82, 168, 13), cone(110, 96, 40, 104, 9)) + 1.6 * n.roll(p.u, p.v, 40);
      for (const [u, v, y] of TELESCOPES) p.h = lerp(p.h, y, S(40, 22, Math.hypot(p.u - u, p.v - v)));
      p.bald = p.h > 104 && n.roll(p.u, p.v, 30) > 0.1 ? 1 : 0;
      p.paint = p.bald ? SNOW : CINDER;
      p.grove = p.h > 10 ? 0 : -1;
    },
    way: [20, 250],
    pieces({ put, of }) {
      for (const [k, [u, v, y]] of TELESCOPES.entries()) put('observatory', u, v, { y, s: k ? 0.8 : 1, turn: 0.5 * (k - 1.5), tone: of(k) });
    },
  },
};

/** A landscape's water: a sheet as rivers have (rivers.ts), and at each vertex its colour (the square roots of it, 0–255) and how far it has it. */
export interface TarnMesh extends WaterMesh {
  dye: Uint8Array;
}

export type Wonderland = ReturnType<typeof makeWonderland>;

export function makeWonderland(seed: number) {
  const simplex = new SimplexNoise({ random: mulberry32(hash(seed, 232)) });
  const noisesOf = (w: Wonder): Noises => {
    const [du, dv] = [(w.pick & 1023) * 7, ((w.pick >>> 10) & 1023) * 7];
    const sum = (octaves: number, size: number, finer: number, weaker: number, read: (f: number) => number) => {
      let [total, all] = [0, 0];
      for (let k = 0, a = 1, f = 1 / size; k < octaves; k++, a *= weaker, f *= finer) {
        total += a * read(f);
        all += a;
      }
      return total / all;
    };
    return {
      roll: (u, v, size, octaves = 2) => sum(octaves, size, 2.1, 0.45, (f) => simplex.noise((u + du) * f, (v + dv) * f)),
      crag: (u, v, size, octaves = 4) => sum(Math.min(octaves, 1 + Math.floor(Math.log(size / 15) / Math.log(2.15))), size, 2.15, 0.44, (f) => (1 - Math.abs(simplex.noise((u + dv) * f, (v + du) * f))) ** 1.6),
    };
  };
  const made = new Map<string, { noises: Noises; pools: Pool[]; falls: Fall[]; c: number; s: number }>();
  const partsOf = (w: Wonder) => {
    let m = made.get(w.id);
    if (!m) {
      const { pools = [], falls = [] } = RECIPES[w.id];
      // Its waters end well inside it: past there the land is lower or higher than they are.
      const within = (typeof pools === 'function' ? pools(w) : pools).map((p) => ({ ...p, off: (u: number, v: number) => Math.max(p.off(u, v), Math.hypot(u, v) - 0.84 * w.r) }));
      made.set(w.id, (m = { noises: noisesOf(w), pools: within, falls, c: Math.cos(w.yaw), s: Math.sin(w.yaw) }));
    }
    return m;
  };
  /** From its own frame to the world's. */
  const out = (w: Wonder, u: number, v: number): [number, number] => {
    const { c, s } = partsOf(w);
    return [w.x + u * c + v * s, w.z + v * c - u * s];
  };
  const point: Point = { ...newOwn(), u: 0, v: 0, d: 0, h: 0 };

  /** What `w` makes of world (x, z). */
  function at(w: Wonder, x: number, z: number, to: Own): Own {
    const { noises, pools, falls, c, s } = partsOf(w);
    const [dx, dz] = [x - w.x, z - w.z];
    const p = point;
    [p.u, p.v, p.d, p.h] = [dx * c - dz * s, dx * s + dz * c, Math.hypot(dx, dz), 0];
    p.own = p.tint = S(w.r, w.r * 0.8, p.d);
    [p.paint, p.bald, p.grove, p.crop, p.tarn, p.brink, p.shore] = [0, 0, -1, 0, Infinity, 0, 0];
    RECIPES[w.id].ground?.(p, noises, w);
    p.tint *= p.own;
    for (const pool of pools) {
      const t = pool.off(p.u, p.v);
      if (t < p.tarn) [p.tarn, p.brink, p.shore] = [t, w.h + pool.y, pool.bare ? 0 : sat(0.5 - t / 18)];
      if (t < 0) p.h = Math.min(p.h, pool.y - 0.35 - Math.min(pool.deep ?? 7, -t * 0.3));
      else if (t < 34) {
        p.h = Math.min(p.h, pool.y + 0.25 + t * (pool.bank ?? 0.5) + 0.05 * Math.max(0, t - 10) ** 2);
        if (t < 7) p.h = Math.max(p.h, pool.y + 0.5 * S(0, 3, t)); // the water is held in
      }
    }
    // A fall runs up to its lip in a bed, and the rock behind it is sheer.
    for (const f of falls) {
      const [du, dv] = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
      const long = Math.hypot(du, dv);
      const [a, b] = [p.u - f.a[0], p.v - f.a[1]];
      const [along, on] = [(a * du + b * dv) / long, (b * du - a * dv) / long];
      if (along > -1 && along < long + 1 && on > -11 && on < reachOf(f) + 2) p.h = Math.min(p.h, f.y - 0.3 - (f.drop + 0.4) * S(0, 1.6, on));
    }
    [to.own, to.lift, to.tarn, to.brink, to.shore, to.paint, to.tint, to.bald, to.grove, to.crop] = [p.own, w.h + p.h, p.tarn, p.brink, p.shore, p.paint, p.tint, p.bald * p.own, p.grove, p.crop];
    return to;
  }

  /** The lakes, rivers and falls of `list` in the square from (x0, z0), as sheets on a `cell` m grid over ground on a
   * `step` m one; null without any. */
  function water(list: Wonder[], x0: number, z0: number, size: number, cell: number, step: number): TarnMesh | null {
    const [position, flow, run, dye, index, spray]: number[][] = [[], [], [], [], [], []];
    const [ox, oz, n] = [x0 + size / 2, z0 + size / 2, size / cell + 1];
    const EDGE = 1.6; // m past its shore that a sheet goes, under the ground there
    let level = 0;
    for (const w of list) {
      const { pools, falls, c, s } = partsOf(w);
      const local = (x: number, z: number): [number, number] => [(x - w.x) * c - (z - w.z) * s, (x - w.x) * s + (z - w.z) * c];
      for (const pool of pools) {
        const base = position.length / 3;
        const shore = (x: number, z: number) => pool.off(...local(x, z));
        const dry: number[] = [];
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            let [x, z] = [x0 + i * cell, z0 + j * cell];
            let t = shore(x, z);
            dry.push(t);
            // Drawn in to the shore, so that no corner of it stands out over a dam.
            for (let k = 0; k < 3 && t > EDGE && t < cell * 2; k++) {
              const [gx, gz] = [shore(x + 0.5, z) - shore(x - 0.5, z), shore(x, z + 0.5) - shore(x, z - 0.5)];
              const g = Math.max(0.5, Math.hypot(gx, gz));
              [x, z] = [x - (gx * (t - EDGE)) / (g * g), z - (gz * (t - EDGE)) / (g * g)];
              t = shore(x, z);
            }
            position.push(x - ox, w.h + pool.y, z - oz);
            flow.push(0, 0, 0.12, Math.min(t, 40));
            run.push(x - x0, z - z0);
            dye.push(...(typeof pool.dye === 'function' ? pool.dye(...local(x, z)) : pool.dye).map(root), 255);
          }
        }
        for (let i = 0; i + 1 < n; i++) {
          for (let j = 0; j + 1 < n; j++) {
            const [a, b, p, q] = [i * n + j, i * n + j + 1, (i + 1) * n + j, (i + 1) * n + j + 1];
            if (Math.min(dry[a], dry[b], dry[p], dry[q]) >= 0) continue;
            index.push(base + a, base + b, base + p, base + p, base + b, base + q);
            level = w.h + pool.y;
          }
        }
      }
      for (const f of falls) {
        const [[ax, az], [bx, bz]] = [out(w, ...f.a), out(w, ...f.b)];
        const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
        if (mx < x0 || mx >= x0 + size || mz < z0 || mz >= z0 + size) continue;
        const long = Math.hypot(bx - ax, bz - az);
        const [tx, tz] = [(bx - ax) / long, (bz - az) / long];
        const [nx, nz] = [-tz, tx]; // the way it comes down
        const [reach, clear] = [reachOf(f), Math.max(0, step - 2)]; // farther out where the ground's cells are too wide for a sheer face
        const columns = Math.max(3, Math.ceil(long / 4));
        const rows = [[-3, 0], [0.1, 0], [0.4, 0.4], [0.65, 0.65], [0.85, 0.85], [1, 1]];
        const base = position.length / 3;
        rows.forEach(([on, down], r) => {
          const to = on < 0 ? on : on * reach + clear * Math.min(1, r / 2);
          for (let k = 0; k <= columns; k++) {
            const o = ((long + 1.6) * k) / columns - long / 2 - 0.8;
            position.push(mx + tx * o + nx * to - ox, w.h + f.y + 0.12 - f.drop * down * down, mz + tz * o + nz * to - oz);
            flow.push(nx, nz, r === 0 ? 6 : 20, Math.abs(o) - long / 2);
            run.push(f.drop * down, o);
            dye.push(...[0.2, 0.32, 0.32].map(root), 128);
            if (r === 0 || k === columns) continue;
            const [a, b] = [base + (r - 1) * (columns + 1) + k, base + r * (columns + 1) + k];
            index.push(a, b, a + 1, a + 1, b, b + 1);
          }
        });
        if (f.drop > 7) spray.push(mx + nx * (reach + clear) - ox, w.h + f.y - f.drop, mz + nz * (reach + clear) - oz, long / 2, f.drop, nx, nz);
      }
    }
    if (index.length === 0) return null;
    return { position: Float32Array.from(position), flow: Float32Array.from(flow), run: Float32Array.from(run), dye: Uint8Array.from(dye), index: Uint32Array.from(index), falls: Float32Array.from(spray), level };
  }

  /** The pieces standing in `w`, on the ground as `height` has it (world m). */
  function pieces(w: Wonder, height: (x: number, z: number) => number): Thing[] {
    const things: Thing[] = [];
    const of = (n: number) => rand(w.pick, n, 0, 233);
    const ground = (u: number, v: number) => height(...out(w, u, v)) - w.h;
    RECIPES[w.id].pieces?.({
      of,
      height: ground,
      put(kind, u, v, { turn = 0, s = 1, y, tone = of(900 + things.length), lean = 0 } = {}) {
        const [x, z] = out(w, u, v);
        things.push({ kind, x, y: w.h + (y ?? ground(u, v)), z, yaw: w.yaw + turn, s, lean, tone });
      },
      spread(n, gap, wide, deep, ok) {
        const found: [number, number][] = [];
        for (let k = 0; k < n * 14 && found.length < n; k++) {
          const [u, v] = [(of(1000 + 2 * k) * 2 - 1) * wide, (of(1001 + 2 * k) * 2 - 1) * deep];
          if (!found.some(([a, b]) => Math.hypot(a - u, b - v) < gap) && ok(u, v)) found.push([u, v]);
        }
        return found;
      },
    });
    return things;
  }

  return { at, out, water, pieces, leaf: (w: Wonder): Leaf => RECIPES[w.id].leaf ?? 'bush', way: (w: Wonder) => RECIPES[w.id].way ?? null };
}
