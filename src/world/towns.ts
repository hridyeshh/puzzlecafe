// What stands in and about the three later cities besides their buildings: a harbour's quay, the boats on its lagoon and
// the port across it; a hill town's church, its tea factory and the boats on its lakes; a white town's palace and the
// camp out on its salt. Pure: each is a Thing (things.ts), drawn by ../townpieces.ts and its fellows.
import type { Landmark } from './blocks.ts';
import { type City, GHAT, themeOf, urban, waters, within } from './cities.ts';
import { rand } from './hash.ts';
import { COURSE, type Kind, type Thing } from './things.ts';

const TIED = -0.01; // the `lean` of a boat made fast: it neither sails nor swings (../things.ts)
const LIT = 0.1; // the tone of an old lamp that still burns

interface Site {
  c: City;
  marks: Landmark[]; // the city's landmarks (blocks.ts), for whatever stands about them
  groundAt(x: number, z: number): number;
  clear(x: number, z: number): number; // m from (x, z) to the nearest asphalt
}
interface More {
  turn?: number;
  y?: number; // of its foot; the ground's if left out
  s?: number;
  lean?: number;
  tone?: number;
}
export interface Town {
  things: Thing[];
  ways: [number, number][]; // places people walk to from the nearest road
}

/** Puts a piece at (x, z) of a frame whose middle is at (ox, oz) and whose +z faces `yaw`. */
const frame = ({ c, groundAt }: Site, to: Thing[], ox: number, oz: number, yaw: number) => {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return (kind: Kind, x: number, z: number, { turn = 0, y, s = 1, lean = 0, tone }: More = {}) => {
    const [wx, wz] = [ox + x * cos + z * sin, oz + z * cos - x * sin];
    to.push({ kind, x: wx, y: y ?? groundAt(wx, wz), z: wz, yaw: yaw + turn, s, lean, tone: tone ?? rand(Math.round(c.x), to.length, 0, 244) });
  };
};

/** The harbour: its quay with the spices laid out on it, piers, fishing nets on poles, boats under way; the port across the water. */
function harbour(site: Site): Town {
  const { c } = site;
  const things: Thing[] = [];
  /** A frame `s` m along the river from the middle's line and `out` m out from its centreline, facing the water from the town, or from the far bank. */
  const at = (s: number, out: number, across = false) => {
    const a = c.beta + s / c.arc;
    return frame(site, things, c.ox + Math.cos(a) * (c.arc + out), c.oz + Math.sin(a) * (c.arc + out), Math.atan2(-Math.cos(a), -Math.sin(a)) + (across ? Math.PI : 0));
  };
  const long = themeOf(c).quay * c.span * c.arc - 12; // the quay's half
  const foot = c.half - GHAT; // of the steps, a metre under the water
  const piers = [-0.42, -0.21, 0, 0.23, 0.46].map((k) => k * long);

  // Along the top of the steps: a lamp, a bench, a lamp.
  for (let k = 0, s = -long; s <= long; s += 15, k++) {
    if (piers.some((p) => Math.abs(p - s) < 5)) continue;
    if (k % 2) at(s, c.half + 4.5)('bench', 0, 0);
    else at(s, c.half + 3)('oldlamp', 0, 0, { tone: LIT });
  }
  // Piers of three lengths out from the steps, a boat made fast on either side; the ferry's stands free.
  for (const s of piers) {
    const put = at(s, foot);
    for (let k = 0; k < 3; k++) put('jetty', 0, -12.6 + k * 11.7, { y: c.water + 0.75 });
    if (s === 0) continue;
    for (const side of [1, -1]) if (side > 0 || s > 0) put('houseboat', side * 4.3, 13, { y: c.water, lean: TIED, turn: side > 0 ? 0 : 0.03 });
  }
  // The nets on their poles where the water is knee deep, boats drawn up on the steps between them, the catch above.
  for (let k = 0; k < 6; k++) {
    const s = -long + 4 + k * 25;
    if (s > piers[0] - 14) break;
    at(s, foot + 13)('cheena', 0, 0, { y: c.water, turn: 0.05 * ((k % 3) - 1) });
    at(s + 12.5, foot + 17 + (k % 2) * 3)('vallam', 0, 0, { turn: Math.PI / 2 + 0.06 * ((k % 3) - 1) });
    if (k % 2) at(s + 4, c.half + 13)('fishrack', 0, 0);
    else at(s + 4, c.half + 12)('nets', 0, 0, { turn: 0.2 });
  }
  // Spices out to dry, and stalls along the avenue that sell them.
  for (const s of [-0.31, -0.1, 0.12, 0.35, 0.58, 0.8]) {
    at(s * long, c.half + 25)('spices', 0, 0, { turn: s > 0 ? Math.PI : 0 });
    for (let k = 0; k < 4; k++) at(s * long, c.half + 50)('stall', (k - 1.5) * 4.6, 0, { turn: Math.PI });
    at(s * long, c.half + 48)(s === 0.35 ? 'truck' : 'cart', 13, 0, { turn: s === 0.35 ? Math.PI / 2 : 2.6 });
  }
  // Under way: two houseboats down each half of the lagoon, one after the other, and the ferry across it.
  const [reach, wide] = [c.span * c.arc, 0.36 * c.span * c.arc];
  for (const side of [1, -1]) for (const tone of [0.2, 0.7]) at(side * (reach - wide - 24), -5)('houseboat', 0, 0, { y: c.water, turn: Math.PI / 2, lean: wide / 100, tone });
  at(0, 2)('ferry', 0, 0, { y: c.water, lean: (foot - 40) / 100, tone: 0.4 });

  // The port: two rows of wharf, the back one running up into the sand; a ship alongside under the cranes.
  const port = at(0.47 * reach, -c.half, true);
  const top = c.water + 1.6;
  for (const x of [-80.4, 0, 80.4]) {
    port('dock', x, 2, { y: top });
    port('dock', x, -42, { y: top, turn: Math.PI });
  }
  for (const x of [-30, 12, 52]) port('portcrane', x, 12, { y: top });
  port('freighter', 0, 38.5, { y: c.water, turn: Math.PI / 2, lean: TIED });
  for (let k = 0; k < 7; k++) {
    port('containers', (k - 3) * 32, -9, { y: top, turn: Math.PI / 2 + Math.PI * (k % 2) });
    if (k % 3 !== 1) port('containers', (k - 3) * 32, -36, { y: top, turn: -Math.PI / 2 + Math.PI * (k % 2) });
  }
  for (const x of [-64, 32]) port('truck', x, -22.5, { y: top, turn: Math.PI / 2 });
  // The light at the lagoon's other end.
  at(-0.8 * reach, -c.half - 44, true)('lighthouse', 0, 0);
  const yard = things.find((t) => t.kind === 'dock' && t.yaw !== things[0].yaw)!;
  return { things, ways: [[yard.x, yard.z]] };
}

/** The hill town: its church, lamps and benches round its lakes, boats shaped like swans on them, a bandstand, a tea factory. */
function hills(site: Site): Town {
  const { c, clear } = site;
  const things: Thing[] = [];
  const pools = waters(c);
  for (const w of pools) {
    // The lake's own frame: z along it, x across.
    const put = frame(site, things, c.ox + w.cos * w.u - w.sin * w.v, c.oz + w.sin * w.u + w.cos * w.v, Math.atan2(w.cos, w.sin));
    const top = c.level - w.top;
    const straight = w.hu - w.round; // its sides run straight so far either way
    for (const side of [1, -1]) {
      for (let k = 0, z = -straight; z <= straight; z += 13, k++) {
        if (side > 0 && Math.abs(z) < 5) continue; // the pier's way in
        if (k % 2) put('bench', side * (w.hv + 4), z, { turn: (-side * Math.PI) / 2 });
        else put('oldlamp', side * (w.hv + 3), z, { tone: LIT });
      }
    }
    put('jetty', w.hv - 3.6, 0, { y: c.level - 0.12, turn: Math.PI / 2 });
    for (const [x, z] of [[8.6, 2.4], [8.8, -2.5], [8.5, -4.8]]) put('swanboat', w.hv - x, z, { y: top, turn: Math.PI / 2, lean: TIED });
    const course = Math.min(straight, (w.hv - 12) / COURSE); // clear of the banks and the pier all the way round
    for (const tone of [0.05, 0.36, 0.74]) put('swanboat', -2, 0, { y: top, lean: course / 100, tone });
    put('bandstand', 0, w.hu + 13);
  }
  // The tea factory, out where the town has thinned to open ground.
  const spot = pick(c, 0.78, 0.9, (x, z) => (urban(c, x, z) < 0.01 && pools.every((w) => within(c, w, x, z) < -52) ? clear(x, z) : 0));
  frame(site, things, ...spot, Math.atan2(c.x - spot[0], c.z - spot[1]))('teafactory', 0, 0);
  return { things, ways: [spot] };
}

/** The white town: what is sold before its palace, and the camp people sleep in to see the salt by moonlight. */
function white(site: Site): Town {
  const { c, marks, clear } = site;
  const things: Thing[] = [];
  for (const m of marks) {
    const put = frame(site, things, m.x, m.z, m.yaw);
    for (const side of [1, -1]) {
      for (let k = 0; k < 3; k++) put('stall', side * (12 + k * 5), 27, { turn: side * -0.12 });
      put('oldlamp', side * 6, 21, { tone: LIT });
      put('oldlamp', side * 28, 23, { tone: LIT });
      put('camel', side * 33, 15 + side * 3, { turn: side * 1.9 });
    }
  }
  const spot = pick(c, 1.12, 1.16, clear);
  const put = frame(site, things, ...spot, Math.atan2(c.x - spot[0], c.z - spot[1]));
  put('campfire', 0, 0);
  for (let k = 0; k < 3; k++) put('charpai', 5 * Math.sin(k * 2.1 + 0.5), 5 * Math.cos(k * 2.1 + 0.5), { turn: k * 2.1 + 0.5 });
  // Tents all round, facing the fire, but for the way in from the town.
  const tents = 13;
  for (let k = 1; k < tents; k++) {
    const a = (k / tents) * Math.PI * 2;
    put('tent', 29 * Math.sin(a), 29 * Math.cos(a), { turn: a + Math.PI });
    if (k % 3 === 1) put('oldlamp', 19 * Math.sin(a), 19 * Math.cos(a), { tone: LIT });
  }
  put('chai', -9, 33, { turn: 2.7 });
  for (let k = 0; k < 6; k++) put('camel', 46 + (k % 2) * 0.6, 18 - k * 4.6, { turn: 0.06 * ((k % 3) - 1), s: 0.94 + 0.03 * (k % 4) });
  return { things, ways: [[spot[0], spot[1]]] };
}

/** The place between `from` and `to` ring radii out from the middle of `c` that scores best. */
function pick(c: City, from: number, to: number, score: (x: number, z: number) => number): [number, number] {
  let best: [number, number, number] = [c.x, c.z, -Infinity];
  for (let k = 0; k < 96; k++) {
    for (let j = 0; j < 4; j++) {
      const [a, d] = [(k / 96) * Math.PI * 2, c.ring * (from + ((to - from) * j) / 3)];
      const [x, z] = [c.x + Math.cos(a) * d, c.z + Math.sin(a) * d];
      const s = score(x, z);
      if (s > best[2]) best = [x, z, s];
    }
  }
  return [best[0], best[1]];
}

const TOWNS: Record<string, (site: Site) => Town> = { kayalpuram: harbour, kurinji: hills, lavanpur: white };
/** Has city `c` anything of its own here? */
export const dressed = (c: City) => c.kind in TOWNS;
/** What stands in and about city `c`: its landmarks, which are pieces too, and all the rest. */
export function town(site: Site): Town {
  const made = TOWNS[site.c.kind](site);
  for (const m of site.marks) frame(site, made.things, m.x, m.z, m.yaw)(m.kind as Kind, 0, 0);
  return made;
}
