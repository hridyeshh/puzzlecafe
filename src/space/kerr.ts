// A spinning black hole (Kerr's), in units of its own mass (G = c = M = 1) and along Kerr and Schild's axes: it turns about
// +z, and these axes run on smoothly through its horizon. How a ship goes round it and how it falls, and what the clocks
// do; hole.ts draws the light by the same equations. Pure, tested (kerr.test.ts).

export type V3 = [number, number, number];
export type V4 = [number, number, number, number]; // t first

export const horizon = (a: number) => 1 + Math.sqrt(1 - a * a);
/** Where light itself goes round, the way the hole turns. */
export const lightRing = (a: number) => 2 * (1 + Math.cos((2 / 3) * Math.acos(-a)));
/** The last stable orbit over its equator. */
export function lastOrbit(a: number): number {
  const z1 = 1 + Math.cbrt(1 - a * a) * (Math.cbrt(1 + a) + Math.cbrt(1 - a));
  const z2 = Math.sqrt(3 * a * a + z1 * z1);
  return 3 + z2 - Math.sqrt((3 - z1) * (3 + z1 + 2 * z2));
}

/** At a place: its radius, and f and k of the metric η + f·l·l with l = (1, k). */
export function frame([x, y, z]: V3, a: number) {
  const q = x * x + y * y + z * z - a * a;
  const r = Math.sqrt((q + Math.sqrt(q * q + 4 * a * a * z * z)) / 2);
  const f = (2 * r ** 3) / (r ** 4 + a * a * z * z);
  const d = r * r + a * a;
  return { r, f, k: [(r * x + a * y) / d, (r * y - a * x) / d, z / r] as V3 };
}
const dot = (p: readonly number[], q: readonly number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];

/** A 4-velocity as an ordinary velocity (of light), to someone at rest on these axes. */
export function local(at: V3, [ut, x, y, z]: V4, a: number): V3 {
  const { f, k } = frame(at, a);
  const sq = Math.sqrt(1 + f);
  const v = [x, y, z].map((c, i) => (c * sq) / ut + (f * k[i]) / sq);
  const along = dot(k, v) * (sq - 1);
  return v.map((c, i) => c + along * k[i]) as V3;
}

/** What stays the same all along a way: energy, turning about the axis, and Carter's constant. */
export interface Way {
  E: number;
  L: number;
  Q: number;
}
/** The round way at `r` that leans `lean` radians out of its equator. */
export function round(r: number, lean: number, a: number): Way {
  const s = r ** -1.5;
  const d = Math.sqrt(1 - 3 / r + 2 * a * s);
  let E = (1 - 2 / r + a * s) / d;
  let L = ((Math.sqrt(r) * (1 - 2 * a * s + (a * a) / (r * r))) / d) * Math.cos(lean);
  const k = Math.tan(lean) ** 2;
  // The push along r, and how it changes with r, are both nothing there: Newton's method on the two.
  const off = (e: number, l: number) => {
    const P = e * (1 + (a * a) / (r * r)) - (a * l) / (r * r);
    const K = 1 + ((l - a * e) ** 2 + k * l * l) / (r * r);
    const D = 1 - 2 / r + (a * a) / (r * r);
    return [(P * P - D * K) * r, (4 * e * P - 2 * (1 - 1 / r) * K - 2 * D) * r];
  };
  for (let n = 0; n < 12; n++) {
    const [p, q] = off(E, L);
    const [he, hl] = [1e-6, 1e-6 * L];
    const [pe, qe] = off(E + he, L).map((v, i) => (v - [p, q][i]) / he);
    const [pl, ql] = off(E, L + hl).map((v, i) => (v - [p, q][i]) / hl);
    const det = pe * ql - pl * qe;
    const [de, dl] = [(p * ql - q * pl) / det, (q * pe - p * qe) / det];
    E -= de;
    L -= dl;
    if (Math.abs(de) + Math.abs(dl) < 1e-13) break;
  }
  return { E, L, Q: k * L * L };
}
/** Where a ship on that way is, `up` through its swing over and under the equator and `turned` about the axis (radians); its
 * 4-velocity there; and how fast both go, to its own clock. */
export function on({ E, L, Q }: Way, r: number, up: number, turned: number, a: number): { at: V3; u: V4; upRate: number; turnRate: number } {
  const b = a * a * (1 - E * E);
  const S = Q + L * L + b;
  const root = Math.sqrt(S * S - 4 * b * Q);
  const most = Math.sqrt((2 * Q) / (S + root)); // the furthest it gets from the equator, as a cosine
  const c = most * Math.sin(up);
  const upRate = Math.sqrt((S + root) / 2 - b * c * c);
  const s2 = 1 - c * c;
  const s = Math.sqrt(s2);
  const sigma = r * r + a * a * c * c;
  const P = (E * (r * r + a * a) - a * L) / (r * r - 2 * r + a * a);
  const turn = L / s2 - a * E + a * P;
  const t = a * (L - a * E * s2) + (r * r + a * a) * P;
  const lean = -(most * Math.cos(up) * upRate) / s;
  const [x, y] = [r * Math.cos(turned) - a * Math.sin(turned), r * Math.sin(turned) + a * Math.cos(turned)];
  return {
    at: [x * s, y * s, r * c],
    u: [t / sigma, (x * c * lean - y * s * turn) / sigma, (y * c * lean + x * s * turn) / sigma, (-r * s * lean) / sigma],
    upRate: upRate / sigma,
    turnRate: turn / sigma,
  };
}

/** A ship let go of: where it is, its momentum, and the time by its own clock. */
export interface Fall {
  at: V3;
  p: V3;
  E: number;
  tau: number;
}
export function letGo(at: V3, u: V4, a: number): Fall {
  const { f, k } = frame(at, a);
  const s = f * (u[0] + k[0] * u[1] + k[1] * u[2] + k[2] * u[3]);
  return { at: [...at], p: [u[1] + s * k[0], u[2] + s * k[1], u[3] + s * k[2]], E: u[0] - s, tau: 0 };
}
/** The 4-velocity `u` after braking to `much` of its speed (outside the horizon). */
export function braked(at: V3, u: V4, much: number, a: number): V4 {
  const { f, k } = frame(at, a);
  const v = [u[1] * much, u[2] * much, u[3] * much];
  const s = f * dot(k, v);
  return [(s + Math.sqrt(s * s + (1 - f) * (1 + dot(v, v) + s * dot(k, v)))) / (1 - f), ...v] as V4;
}
/** Its 4-velocity. */
export function velocity({ at, p, E }: Fall, a: number): V4 {
  const { f, k } = frame(at, a);
  const s = f * (E + dot(k, p));
  return [E + s, p[0] - s * k[0], p[1] - s * k[1], p[2] - s * k[2]];
}
/** `time` further along, by its own clock. Holds inside the horizon too, down to the ring in the middle. */
export function fall(o: Fall, time: number, a: number) {
  const pull = (at: V3, p: V3) => {
    const { f, k } = frame(at, a);
    return (f * (o.E + dot(k, p)) ** 2) / 2;
  };
  const rate = (at: V3, p: V3) => {
    const { r, f, k } = frame(at, a);
    const s = f * (o.E + dot(k, p));
    const h = 3e-5 * r;
    const force = [0, 1, 2].map((i) => {
      const [m, n] = [[...at] as V3, [...at] as V3];
      m[i] -= h;
      n[i] += h;
      return (pull(n, p) - pull(m, p)) / (2 * h);
    });
    return { v: p.map((c, i) => c - s * k[i]), force };
  };
  const plus = (p: V3, q: number[], h: number) => p.map((c, i) => c + q[i] * h) as V3;
  for (let left = time; left > 0; ) {
    const r = frame(o.at, a).r;
    const h = Math.min(left, Math.max(1e-5, 0.012 * r * Math.min(1, r / 2)));
    const k1 = rate(o.at, o.p);
    const k2 = rate(plus(o.at, k1.v, h / 2), plus(o.p, k1.force, h / 2));
    const k3 = rate(plus(o.at, k2.v, h / 2), plus(o.p, k2.force, h / 2));
    const k4 = rate(plus(o.at, k3.v, h), plus(o.p, k3.force, h));
    const mean = (key: 'v' | 'force') => k1[key].map((c, i) => (c + 2 * k2[key][i] + 2 * k3[key][i] + k4[key][i]) / 6);
    [o.at, o.p] = [plus(o.at, mean('v'), h), plus(o.p, mean('force'), h)];
    o.tau += h;
    left -= h;
  }
}

/** The last stable orbit of those that lean: under it a ship has more energy the lower it is, and falls. */
export function lastLeaning(lean: number, a: number): number {
  let [lo, hi] = [lastOrbit(a) * 0.98, lastOrbit(a) * 1.5];
  for (let n = 0; n < 60; n++) {
    const [m, k] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3];
    if (round(m, lean, a).E < round(k, lean, a).E) hi = k;
    else lo = m;
  }
  return (lo + hi) / 2;
}

/** Seconds far away to one on a round orbit. */
export const slowed = (r: number, a: number) => (1 + a * r ** -1.5) / Math.sqrt(1 - 3 / r + 2 * a * r ** -1.5);
/** The same round a hole spinning all but as fast as one can, `above` its last orbit: there an hour is seven years. The film
 * did this too: its clock is that hole's, its picture one spinning slower, which looks better. */
export function filmSlowed(above: number): number {
  const r = 1 + 3.763e-5 + above;
  const s = Math.sqrt(r);
  return (1 + r ** -1.5) / (((r - 1) / (s + 1)) * Math.sqrt((s + 2) / s ** 3));
}
