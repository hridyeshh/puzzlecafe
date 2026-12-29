// The islands: a few raised out of the open sea near where the world starts, each after a real coast, each joined to the
// mainland's coast road by a bridge and by a glass tunnel along the seabed, so the way out and the way back differ.
// The shape of the land (`rise`) comes first, from the natural coastline alone; the links (`build`) once the land's
// heights and rivers are known. Pure, like the rest of world/.
import { rand } from './hash.ts';

/** What makes one island unlike another; how each is drawn beyond its land is in isleview.ts, by `id`. */
export interface IsleTheme {
  id: string;
  name: string;
  tag: string; // a few words for the map
  r: number; // m from its middle to its shore, about
  cliff: number; // m its ring road stands over the beach road's height
  hills: number; // times the coast's hills
  cone: number; // m a volcano rises in its middle; 0 for none
  jungle: number; // 0–1: rainforest
  palms: number; // 0–1: how many of its trees are palms, and how thick they stand
  bridge: Bridge;
}
/** causeway: long and low, one high span (the Overseas Highway); leap: humps and a sideways bend (Norway's Atlantic
 * Road); red: a suspension bridge (the Golden Gate). */
export type Bridge = 'causeway' | 'leap' | 'red';
export const ISLES: IsleTheme[] = [
  { id: 'motidweep', name: 'Motidweep', tag: 'the pearl island', r: 520, cliff: 0, hills: 0.12, cone: 0, jungle: 0, palms: 1, bridge: 'causeway' },
  { id: 'agnidweep', name: 'Agnidweep', tag: 'the fire island', r: 640, cliff: 9, hills: 0.7, cone: 170, jungle: 1, palms: 1, bridge: 'leap' },
  { id: 'stambha', name: 'Stambha', tag: 'the island of sea stacks', r: 500, cliff: 9, hills: 0.5, cone: 0, jungle: 0, palms: 0, bridge: 'red' },
];

/** A road over or under the sea, from the coast road (its first point) to the island's ring road (its last). */
export interface Link {
  kind: Bridge | 'tunnel';
  x: number[];
  z: number[];
  h: number[];
  s: number[]; // m along it
  box: [number, number, number, number]; // min x, min z, max x, max z
}
export interface Isle extends IsleTheme {
  x: number;
  z: number;
  phase: number; // turns its outline
  ends: { bridge: End[]; tunnel: End[] }; // where a link could meet the mainland, best first
  links: Link[]; // [bridge, tunnel] once built
}
/** A point of the mainland's coast road, seen from an island at angle a. */
interface End { x: number; z: number; a: number }

const COAST = 0.05; // COAST_C (fields.ts imports this file)
const BEACH = 70; // m from an island's shore to its ring road
const SHELF = 120; // m of shallows round it
const TOP = 0.17; // continentalness in its middle: coast through and through, and no node of the road grid
const OUT = 700; // m beyond the shore an island changes the seabed
const DEPTH = 17; // m under the sea a tunnel's road runs
const PLAIN = [50, 420]; // m either side of a tunnel: the seabed is level with it, and by here back to its own depth
const STRAIGHT = 330; // m at each end that a tunnel runs straight, while it dives
const DIVE = 0.095; // its slope there
/** The tube over a tunnel's road: m from its middle to the wall, and from the road to its crown. */
export const TUBE = { half: 6.2, high: 6.6 };
/** m a tunnel's road is down where the sea closes over its roof: before that it runs in an open cutting between walls. */
export const ROOFED = -(TUBE.high + 1.6);

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const unit = (x: number, z: number): [number, number] => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};

/** m inland of island i's shore (below 0: out at sea). */
export function inland(i: Isle, x: number, z: number): number {
  const [dx, dz] = [x - i.x, z - i.z];
  const a = Math.atan2(dz, dx);
  const p = i.phase;
  return i.r * (1 + 0.1 * Math.sin(2 * a + p) + 0.07 * Math.sin(3 * a + 2.1 * p) + 0.035 * Math.sin(5 * a + 3.7 * p)) - Math.hypot(dx, dz);
}

/** Continentalness island i gives (x, z): COAST on its ring road, the shallows' and the drop-off's beyond the shore. */
function lifted(i: Isle, x: number, z: number): number {
  const s = inland(i, x, z);
  if (s >= 0) return s < BEACH ? (COAST * s) / BEACH : COAST + (TOP - COAST) * (1 - Math.exp((-(s - BEACH) * COAST) / (BEACH * (TOP - COAST))));
  return s > -SHELF ? (0.009 * s) / SHELF : -0.009 + ((s + SHELF) * 0.05) / 140;
}

/** The way round island i by its ring road from where the way out to (x0, z0) crosses it to where that to (x1, z1) does, the shorter way. */
export function roundIsle(i: Isle, x0: number, z0: number, x1: number, z1: number): [number, number][] {
  const [a, b] = [Math.atan2(z0 - i.z, x0 - i.x), Math.atan2(z1 - i.z, x1 - i.x)];
  const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const n = Math.max(1, Math.ceil((Math.abs(turn) * i.r) / 20));
  return Array.from({ length: n + 1 }, (_, k): [number, number] => {
    const [cos, sin] = [Math.cos(a + (turn * k) / n), Math.sin(a + (turn * k) / n)];
    const d = inland(i, i.x + cos, i.z + sin) + 1 - BEACH; // the outline is a radius for each angle
    return [i.x + cos * d, i.z + sin * d];
  });
}

export type Isles = ReturnType<typeof makeIsles>;

/** `natural`: continentalness without them. */
export function makeIsles(seed: number, natural: (x: number, z: number) => number) {
  const list: Isle[] = [];
  const slope = (x: number, z: number) => unit(natural(x + 1, z) - natural(x - 1, z), natural(x, z + 1) - natural(x, z - 1)); // inland

  /** Where the mainland's coast road is first met from an island's middle, every 3°, where the way there suits a link. */
  function shores(x: number, z: number, r: number): (End & { m: number })[] {
    const out: (End & { m: number })[] = [];
    for (let k = 0; k < 120; k++) {
      const a = (k * Math.PI) / 60;
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      let d = r + 350;
      while (d < r + 2600 && natural(x + cos * d, z + sin * d) < COAST) d += 40;
      if (d >= r + 2600) continue;
      let [lo, hi] = [d - 40, d];
      for (let it = 0; it < 14; it++) {
        const m = (lo + hi) / 2;
        if (natural(x + cos * m, z + sin * m) < COAST) lo = m;
        else hi = m;
      }
      d = hi;
      const [px, pz] = [x + cos * d, z + sin * d];
      const [nx, nz] = slope(px, pz);
      if (nx * cos + nz * sin < 0.72) continue; // it would meet the coast at a slant
      // The mainland, not another islet: well inland a kilometre on. And open water most of the way.
      if (natural(px + nx * 500, pz + nz * 500) < 0.12 || natural(px + nx * 1000, pz + nz * 1000) < 0.15) continue;
      if (natural(px - cos * 260, pz - sin * 260) > -0.02) continue;
      out.push({ x: px, z: pz, a, m: d - r });
    }
    return out;
  }

  ISLES.forEach((t, n) => {
    for (let dist = 1750; dist < 16_000; dist += 250) {
      const count = Math.ceil((2 * Math.PI * dist) / 500);
      const turn = rand(seed, n, 0, 140) * Math.PI * 2;
      for (let k = 0; k < count; k++) {
        const a = turn + (k * 2 * Math.PI) / count;
        const [x, z] = [Math.cos(a) * dist, Math.sin(a) * dist];
        if (natural(x, z) > -0.05 || list.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + t.r + 1500)) continue;
        let open = true;
        for (const d of [t.r * 0.6, t.r * 1.2, t.r * 1.2 + 260]) for (let q = 0; open && q < 20; q++) open = natural(x + Math.cos(q * 0.314) * d, z + Math.sin(q * 0.314) * d) < -0.035;
        if (!open) continue;
        const all = shores(x, z, t.r);
        const bridge = all.filter((e) => e.m > 500 && e.m < 1900).sort((p, q) => p.m - q.m);
        const tunnel = all.filter((e) => e.m > 950 && e.m < 2300).sort((p, q) => p.m - q.m);
        if (!bridge.length || !tunnel.some((e) => apart(e, bridge[0]))) continue;
        list.push({ ...t, x, z, phase: rand(seed, n, k, 141) * Math.PI * 2, ends: { bridge, tunnel }, links: [] });
        return;
      }
    }
  });

  const near = (x: number, z: number): Isle | null => {
    for (const i of list) if ((x - i.x) ** 2 + (z - i.z) ** 2 < (i.r * 1.25 + OUT) ** 2) return i;
    return null;
  };
  const links: Link[] = [];
  /** m from (x, z) to link l (Infinity if over `reach`), the height of its road there and how far along it that is. */
  const from = { d: 0, h: 0, s: 0 };
  function off(l: Link, x: number, z: number, reach: number) {
    from.d = Infinity;
    const [x0, z0, x1, z1] = l.box;
    if (x < x0 - reach || x > x1 + reach || z < z0 - reach || z > z1 + reach) return from;
    // Coarsely first, for a distance to beat; then every stretch that could. The points are evenly spaced, so none within
    // the metres skipped can be nearer.
    for (const stride of [16, 1]) {
      for (let k = 0; k + 1 < l.x.length; ) {
        const [ex, ez] = [l.x[k + 1] - l.x[k], l.z[k + 1] - l.z[k]];
        const t = Math.min(1, Math.max(0, ((x - l.x[k]) * ex + (z - l.z[k]) * ez) / (ex * ex + ez * ez)));
        const d = Math.sqrt((l.x[k] + ex * t - x) ** 2 + (l.z[k] + ez * t - z) ** 2); // not hypot: every sample of the seabed asks
        if (d < from.d) [from.d, from.h, from.s] = [d, l.h[k] + (l.h[k + 1] - l.h[k]) * t, l.s[k] + (l.s[k + 1] - l.s[k]) * t];
        k += Math.max(stride, Math.floor((d - Math.min(reach, from.d)) / l.s[1]));
      }
    }
    if (from.d > reach) from.d = Infinity;
    return from;
  }

  return {
    list,
    links,
    /** Continentalness at (x, z), `c` without the islands. */
    rise(x: number, z: number, c: number): number {
      const i = near(x, z);
      return i ? Math.max(c, lifted(i, x, z)) : c;
    },
    /** The island (x, z) is on, or within `reach` m of the shore of; else null. */
    at(x: number, z: number, reach = 0): Isle | null {
      const i = near(x, z);
      return i && inland(i, x, z) > -reach ? i : null;
    },
    /** m the volcano of island i stands over the land at (x, z), its crater taken out of its top. */
    cone(i: Isle, x: number, z: number): number {
      if (!i.cone) return 0;
      const d = Math.hypot(x - i.x, z - i.z) / (i.r * 0.66);
      const up = i.cone * Math.max(0, 1 - d) ** 1.35;
      return Math.min(up, i.cone * 0.8 - 26 * (1 - ss(0.03, 0.14, d)));
    },
    /** The seabed's height at (x, z) under the sea, given its own `h`: raised to a plain either side of a tunnel. */
    seabed(x: number, z: number, h: number): number {
      let up = h;
      for (const l of links) {
        if (l.kind !== 'tunnel') continue;
        const { d } = off(l, x, z, PLAIN[1]);
        if (d < Infinity) up = Math.max(up, h + (-DEPTH - 1 - h) * (1 - ss(PLAIN[0], PLAIN[1], d)));
      }
      return up;
    },
    /** 0–1: how much of the land's hills are left at (x, z): none under a link, which would run into them. */
    calm(x: number, z: number): number {
      let k = 1;
      for (const l of links) k = Math.min(k, ss(18, 80, off(l, x, z, 80).d));
      return k;
    },
    /** The link (x, z) is on, within `reach` m of its middle, with how far along it that is and how high it is there. In a
     * tunnel, or the open cutting down to one, a car may be under the sea and dry. */
    on(x: number, z: number, reach = TUBE.half + 1): { l: Link; isle: Isle; s: number; h: number } | null {
      for (const l of links) {
        const { d, h, s } = off(l, x, z, reach);
        if (d < Infinity) return { l, isle: list.find((i) => i.links.includes(l))!, s, h };
      }
      return null;
    },
    /** Lay each island's links, given the height roads sit on and how far water is (m). */
    build(smooth: (x: number, z: number) => number, water: (x: number, z: number) => number) {
      for (const i of list) {
        const fits = (e: End, high: number) => water(e.x, e.z) > 70 && smooth(e.x, e.z) < high && links.every((l) => off(l, e.x, e.z, 300).d === Infinity);
        const b = i.ends.bridge.find((e) => fits(e, 45));
        const t = b && i.ends.tunnel.find((e) => apart(e, b) && fits(e, 14));
        const made: Link[] = [];
        for (const [kind, e] of [[i.bridge, b], ['tunnel', t]] as const) {
          if (!e) continue;
          const l = lay(i, kind, e, slope, smooth);
          if (list.some((o) => o !== i && off(l, o.x, o.z, o.r * 1.2 + 200).d < Infinity)) continue;
          made.push(l);
        }
        i.links = made;
        links.push(...made);
      }
    },
  };
}

/** Do two ends stand far enough apart for a round trip: over 50° round the island, and 500 m along the coast? */
const apart = (p: End, q: End) => Math.cos(p.a - q.a) < 0.64 && Math.hypot(p.x - q.x, p.z - q.z) > 500;

const STEP = 8; // m between a link's points

/** The link of `kind` between end e and island i's ring road facing it. */
function lay(i: Isle, kind: Link['kind'], e: End, slope: (x: number, z: number) => [number, number], smooth: (x: number, z: number) => number): Link {
  // The island's end: on its ring road, in line with the mainland's.
  const [cos, sin] = [Math.cos(e.a), Math.sin(e.a)];
  let [lo, hi] = [0, i.r * 1.3];
  for (let it = 0; it < 24; it++) {
    const m = (lo + hi) / 2;
    if (inland(i, i.x + cos * m, i.z + sin * m) > BEACH) lo = m;
    else hi = m;
  }
  const b: [number, number] = [i.x + cos * lo, i.z + sin * lo];
  const a: [number, number] = [e.x, e.z];
  // It leaves the coast road half square to it, half straight for the island.
  const [nx, nz] = slope(e.x, e.z);
  const da = unit(-nx - cos, -nz - sin);
  const run = kind === 'tunnel' ? STRAIGHT : 70;
  const [p, q] = [[a[0] + da[0] * run, a[1] + da[1] * run], [b[0] + cos * run, b[1] + sin * run]];
  const pts: [number, number][] = [a];
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  for (let t = 1; t <= 16; t++) pts.push([a[0] + (da[0] * run * t) / 16, a[1] + (da[1] * run * t) / 16]);
  for (let t = 1; t <= 200; t++) {
    const u = t / 200;
    const w = [2 * u ** 3 - 3 * u * u + 1, u ** 3 - 2 * u * u + u, 3 * u * u - 2 * u ** 3, u ** 3 - u * u];
    const bend = kind === 'leap' ? Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI) ** 2 * l * 0.055 : 0; // the Atlantic Road's sideways lean
    pts.push([w[0] * p[0] + w[1] * da[0] * l + w[2] * q[0] - w[3] * cos * l - sin * bend, w[0] * p[1] + w[1] * da[1] * l + w[2] * q[1] - w[3] * sin * l + cos * bend]);
  }
  for (let t = 15; t >= 0; t--) pts.push([b[0] + (cos * run * t) / 16, b[1] + (sin * run * t) / 16]);
  // Even steps along it.
  const along = [0];
  for (let k = 1; k < pts.length; k++) along.push(along[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const total = along[along.length - 1];
  const n = Math.round(total / STEP);
  const out: Link = { kind, x: [], z: [], h: [], s: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
  for (let k = 0, j = 0; k <= n; k++) {
    const s = (total * k) / n;
    while (j + 2 < pts.length && along[j + 1] < s) j++;
    const t = (s - along[j]) / (along[j + 1] - along[j] || 1);
    out.x.push(pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t);
    out.z.push(pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t);
    out.s.push(s);
  }
  const [ha, hb] = [smooth(...a), smooth(...b)];
  const raw = out.s.map((s) => profile(kind, s, total, ha, hb));
  // Crests and dips rounded off over 40 m, the ends left at their junctions' heights.
  out.h = raw.map((h, k) => {
    const w = Math.min(5, k, raw.length - 1 - k);
    let sum = 0;
    for (let j = k - w; j <= k + w; j++) sum += raw[j];
    return w ? sum / (2 * w + 1) : h;
  });
  out.box = [Math.min(...out.x), Math.min(...out.z), Math.max(...out.x), Math.max(...out.z)];
  return out;
}

/** A link's height s m along its `total`, from ha to hb. */
function profile(kind: Link['kind'], s: number, total: number, ha: number, hb: number): number {
  const level = 16; // m at each end at its junction's height
  const [u, v] = [Math.max(0, s - level), Math.max(0, total - s - level)];
  if (kind === 'tunnel') return Math.max(-DEPTH, ha - DIVE * u, hb - DIVE * v);
  const t = s / total;
  if (kind === 'leap') {
    // Three humps, the middle one the highest, over a line from end to end; none steeper than 10%.
    const hump = Math.sin(t * Math.PI * 3) ** 2 * (t > 1 / 3 && t < 2 / 3 ? 1 : 0.5);
    const high = Math.min(26, (0.1 * total) / (3 * Math.PI));
    return ha + (hb - ha) * ss(0, 1, t) + high * hump;
  }
  const slope = 0.05;
  if (kind === 'red') return Math.max(Math.min(ha + slope * u, hb + slope * v, 38), ha - slope * u, hb - slope * v);
  // The causeway: down to 7 m over the water, up over one high span for the boats, and down again.
  const low = Math.max(7, ha - slope * u, hb - slope * v);
  return Math.max(low, 21 - slope * Math.max(0, Math.abs(s - total * 0.45) - 45));
}
