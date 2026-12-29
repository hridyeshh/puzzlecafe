// A city's skyway: a road that leaves an avenue, climbs twice round a skyscraper, runs over the roofs through the middle
// of another building, and winds down round a third onto an avenue further out. After Shanghai's Nanpu Bridge spiral,
// Chongqing's stacked interchanges and Osaka's Gate Tower. Pure, like the rest of world/.
import { BLOCK, type City, plan, themeOf, urban, viaduct, waters, within } from './cities.ts';

export interface Skyway {
  x: number[];
  z: number[];
  h: number[]; // m over the city's level
  cuts: [avenue: number, angle: number][]; // the avenues it leaves and joins, and where along them
  towers: { x: number; z: number; from: number; to: number }[]; // the two it winds round, and which of its points do
  gate: { x: number; z: number; yaw: number } | null; // the building it runs through
}

/** m: the radius it winds at, the towers' own, and how far from their middles nothing else is built. */
export const COIL = 50;
export const BODY = 31;
/** The gate building: half its width across the road and half its depth along it; its height over the road. */
export const GATE = { across: 17, along: 11, over: 46 };
const HIGH = 58; // m over the city it runs
const LEVEL = 14; // m at each end at the street's height
const IN = 21; // m from the lane beside the way in to the way in itself
const STEP = 5; // m between its points

const made = new WeakMap<City, Skyway | { none: true }>();
/** The skyway of city c; null if it has none, or nowhere to put it. */
export function skyway(c: City): Skyway | null {
  let s = made.get(c);
  if (!s) made.set(c, (s = (themeOf(c).skyway && build(c)) || { none: true }));
  return 'none' in s ? null : s;
}

function build(c: City): Skyway | null {
  const { oc, rho0, gap } = plan(c);
  const rail = viaduct(c); // the avenue under the railway: to be crossed high up, or not at all
  const pools = waters(c);
  const dry = (x: number, z: number, r: number) => !pools.some((w) => within(c, w, x, z) > -r);
  type P = [number, number];
  const ray = (a: number): P => [Math.cos(c.beta + a), Math.sin(c.beta + a)];
  /** The middle of the coil in the block out from avenue m, on the + side of lane k; and the angle its way in lies at. */
  const coil = (m: number, k: number) => {
    const rho = rho0 + (m + 0.5) * BLOCK;
    const a = k * gap + IN / rho;
    const [ex, ez] = ray(a);
    return { a, rho, e: [ex, ez] as P, foot: [c.ox + ex * rho, c.oz + ez * rho] as P, mid: [c.ox + ex * rho - ez * COIL, c.oz + ez * rho + ex * COIL] as P, room: gap * rho - IN - 2 * COIL };
  };
  const wanted: P = [c.x + Math.cos(c.beta) * 250, c.z + Math.sin(c.beta) * 250]; // downtown (blocks.ts)
  let best: { m: number; A: ReturnType<typeof coil>; B: ReturnType<typeof coil> } | null = null;
  let least = Infinity;
  for (let m = 0; rho0 + (m + 5) * BLOCK < oc + c.ring - 200; m++) {
    if (rail >= 0 && [m, m + 1, m + 4, m + 5].includes(rail)) continue;
    for (let k = -12; k <= 12; k += 2) { // from an even lane: the canals run beside the odd ones
      for (const over of [2, -4]) {
        const [A, B] = [coil(m + 1, k), coil(m + 3, k + over)];
        const d = Math.hypot((A.mid[0] + B.mid[0]) / 2 - wanted[0], (A.mid[1] + B.mid[1]) / 2 - wanted[1]);
        if (d >= least || Math.min(A.room, B.room) < 14) continue;
        if (![A, B].every((t) => urban(c, ...t.mid) > 0.5 && dry(...t.mid, BODY + 8) && Math.hypot(t.mid[0] - c.x, t.mid[1] - c.z) < c.ring - 250)) continue;
        [least, best] = [d, { m, A, B }];
      }
    }
  }
  if (!best) return null;
  const { m, A, B } = best;
  // Everything turns the same way: round A from the way in to the line to B, round B from that line to the way out.
  const angle = ([x, z]: P) => Math.atan2(z, x);
  const l = Math.hypot(B.mid[0] - A.mid[0], B.mid[1] - A.mid[1]);
  const D: P = [(B.mid[0] - A.mid[0]) / l, (B.mid[1] - A.mid[1]) / l];
  const turn = (from: number, to: number) => (((to - from) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const [inA, mid, outB] = [angle(A.e), angle(D), angle(B.e)].map((t) => t - Math.PI / 2);
  const [sweepA, sweepB] = [turn(inA, mid), turn(mid, outB)].map((t) => t + 2 * Math.PI * (t > Math.PI ? 1 : 2));
  const out: Skyway = { x: [], z: [], h: [], cuts: [[m, A.a], [m + 5, B.a]], towers: [], gate: null };
  const add = (x: number, z: number) => out.x.push(x) && out.z.push(z);
  const line = (p: P, q: P) => {
    const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / STEP);
    for (let s = 0; s < n; s++) add(p[0] + ((q[0] - p[0]) * s) / n, p[1] + ((q[1] - p[1]) * s) / n);
  };
  const wind = (o: P, from: number, sweep: number) => {
    const n = Math.ceil((sweep * COIL) / STEP);
    const first = out.x.length;
    for (let s = 0; s < n; s++) add(o[0] + COIL * Math.cos(from + (sweep * s) / n), o[1] + COIL * Math.sin(from + (sweep * s) / n));
    out.towers.push({ x: o[0], z: o[1], from: first, to: out.x.length });
  };
  const at = (rho: number, e: P): P => [c.ox + e[0] * rho, c.oz + e[1] * rho];
  const off = (o: P, t: number): P => [o[0] + COIL * Math.cos(t), o[1] + COIL * Math.sin(t)];
  line(at(rho0 + m * BLOCK, A.e), A.foot);
  wind(A.mid, inA, sweepA);
  const top = out.x.length;
  line(off(A.mid, mid), off(B.mid, mid));
  const down = out.x.length;
  wind(B.mid, mid, sweepB);
  const end = at(rho0 + (m + 5) * BLOCK, B.e);
  line(B.foot, end);
  add(...end);
  // Up all the way to the top, level, and down all the way; the changes of slope rounded off.
  const s = [0];
  for (let k = 1; k < out.x.length; k++) s.push(s[k - 1] + Math.hypot(out.x[k] - out.x[k - 1], out.z[k] - out.z[k - 1]));
  const [total, s0, s1] = [s[s.length - 1], s[top], s[down]];
  const raw = s.map((d) => HIGH * Math.max(0, Math.min(1, (d - LEVEL) / (s0 - LEVEL), (total - LEVEL - d) / (total - LEVEL - s1))));
  out.h = raw.map((h, k) => {
    const w = Math.min(4, k, raw.length - 1 - k);
    return w ? raw.slice(k - w, k + w + 1).reduce((a, b) => a + b) / (2 * w + 1) : h;
  });
  // The gate, where along the high stretch it stands furthest from the avenues and lanes.
  let room = Math.hypot(GATE.across, GATE.along) + 5;
  for (let k = top + 14; k < down - 14; k++) {
    const [x, z] = [out.x[k], out.z[k]];
    const rho = Math.hypot(x - c.ox, z - c.oz);
    const a = Math.atan2(z - c.oz, x - c.ox) - c.beta;
    const near = (v: number, every: number) => Math.abs(v - Math.round(v / every) * every);
    const free = Math.min(near(rho - rho0, BLOCK), near(Math.atan2(Math.sin(a), Math.cos(a)), gap) * rho);
    if (free > room && dry(x, z, 24)) [room, out.gate] = [free, { x, z, yaw: Math.atan2(D[0], D[1]) }];
  }
  return out;
}
