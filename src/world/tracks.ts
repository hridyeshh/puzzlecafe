// Race tracks: closed circuits at a few spots in the endless world, one on the coast, one in the desert, one in the
// mountains, each on land levelled like a city's (PLAN, Phase 6.5). The layouts are hand-drawn: corners with a radius
// each, joined by straights, the way circuits are sketched. A perimeter road rings each site, inland roads end on it as
// they end on a city's ring, and one access lane leads in to the pits (roads.ts).
// Pure, like the rest of world/: a seed always puts the same tracks in the same places.
import type { City, Probe } from './cities.ts';
import { REACH } from './cities.ts';
import { rand } from './hash.ts';
import { catmullRom } from './nodes.ts';
import { MS } from './nodes.ts';

export interface Layout {
  id: 'coast' | 'desert' | 'mountains'; // also the land it suits
  name: string;
  points: [number, number][]; // closed control points in metres, in its own frame, its middle at (0, 0)
  start: number; // fractions 0–1 of the lap from points[0], in the racing direction: the start/finish line
  pit: number; // where the pit lane rejoins the circuit (the access lane meets it here)
  stands: number[]; // grandstands
  boards: number[]; // sponsor boards
}

export interface Track {
  id: Layout['id'];
  name: string;
  x: number; // the middle
  z: number;
  turn: number; // radians the layout is turned by
  mirror: boolean; // the layout's x flipped
  level: number; // m: the circuit's (and its site's) height
  ring: number; // m: radius of the perimeter road
}

const FADE = 600; // m beyond the ring over which the land comes back
const SPACING = 20; // m between the control points sampled off a layout's sketch

/**
 * A closed sketch, corners [x, z, radius] in order of travel, as points every ~SPACING m: each corner rounded by an arc
 * of its radius tangent to the straights either side. The path starts where the last corner's arc ends, on the
 * straight into the first corner.
 */
function sketch(corners: [number, number, number][]): { points: [number, number][]; length: number } {
  const n = corners.length;
  const arcs = corners.map(([x, z, r], k) => {
    const [px, pz] = corners[(k + n - 1) % n];
    const [qx, qz] = corners[(k + 1) % n];
    const [ul, wl] = [Math.hypot(x - px, z - pz), Math.hypot(qx - x, qz - z)];
    const [ux, uz, wx, wz] = [(x - px) / ul, (z - pz) / ul, (qx - x) / wl, (qz - z) / wl];
    const cross = ux * wz - uz * wx;
    const theta = Math.acos(Math.max(-1, Math.min(1, ux * wx + uz * wz)));
    const t = r * Math.tan(theta / 2);
    const [ax, az] = [x - ux * t, z - uz * t];
    const s = Math.sign(cross) || 1;
    const [cx, cz] = [ax - s * uz * r, az + s * ux * r];
    return { ax, az, bx: x + wx * t, bz: z + wz * t, cx, cz, r, a0: Math.atan2(az - cz, ax - cx), sweep: s * theta };
  });
  // The path as dense points, then thinned to every ~SPACING m.
  const dense: [number, number][] = [];
  arcs.forEach((a, k) => {
    const prev = arcs[(k + n - 1) % n];
    const straight = Math.hypot(a.ax - prev.bx, a.az - prev.bz);
    for (let s = 0; s < Math.ceil(straight); s++) dense.push([prev.bx + ((a.ax - prev.bx) * s) / Math.ceil(straight), prev.bz + ((a.az - prev.bz) * s) / Math.ceil(straight)]);
    const steps = Math.ceil(Math.abs(a.sweep) * a.r);
    for (let s = 0; s < steps; s++) dense.push([a.cx + Math.cos(a.a0 + (a.sweep * s) / steps) * a.r, a.cz + Math.sin(a.a0 + (a.sweep * s) / steps) * a.r]);
  });
  const along = [0];
  for (let k = 1; k <= dense.length; k++) along.push(along[k - 1] + Math.hypot(dense[k % dense.length][0] - dense[k - 1][0], dense[k % dense.length][1] - dense[k - 1][1]));
  const length = along[dense.length];
  const count = Math.round(length / SPACING);
  const points: [number, number][] = [];
  for (let s = 0, j = 0; s < count; s++) {
    const d = (s * length) / count;
    while (along[j + 1] < d) j++;
    points.push(dense[j]);
  }
  return { points, length };
}

/** A layout from its sketch, with where things stand given in metres along the lap from the sketch's start. */
function layout(id: Layout['id'], name: string, corners: [number, number, number][], at: { start: number; pit: number; stands: number[]; boards: number[] }): Layout {
  const { points, length } = sketch(corners);
  const f = (m: number) => (((m / length) % 1) + 1) % 1;
  return { id, name, points, start: f(at.start), pit: f(at.pit), stands: at.stands.map(f), boards: at.boards.map(f) };
}

export const LAYOUTS: Layout[] = [
  // A long seafront straight into a hairpin, fast sweepers back, a chicane before the line.
  layout(
    'coast',
    'Seafront Circuit',
    [
      [620, 300, 26], // the hairpin
      [620, 245, 26],
      [380, 220, 160],
      [150, 120, 200],
      [-60, 120, 140],
      [-250, -60, 110],
      [-200, -330, 90],
      [-450, -420, 70],
      [-680, -250, 60],
      [-640, 120, 40],
      [-610, 200, 18], // the chicane
      [-650, 240, 18],
      [-600, 300, 40],
    ],
    { start: 250, pit: 520, stands: [180, 330], boards: [600, 1100, 1700, 2300, 2900, 3400] },
  ),
  // Two long straights joined by a tight hairpin, and a technical infield of esses.
  layout(
    'desert',
    'Mesa Raceway',
    [
      [640, -320, 28], // the hairpin
      [640, -250, 28],
      [-250, 0, 60],
      [-150, 150, 35], // the esses
      [0, 90, 35],
      [150, 180, 35],
      [300, 110, 40],
      [450, 300, 70],
      [300, 420, 80],
      [-600, 420, 80],
      [-680, -100, 70],
      [-600, -320, 60],
    ],
    { start: 300, pit: 560, stands: [220, 380], boards: [700, 1300, 1900, 2500, 3100, 3800] },
  ),
  // Short and twisty on a plateau: a double-apex corner and a chicane.
  layout(
    'mountains',
    'Summit Ring',
    [
      [504, -360, 54],
      [624, -72, 48], // the double apex
      [576, 144, 48],
      [240, 312, 72],
      [120, 360, 25], // the chicane
      [72, 324, 25],
      [0, 324, 25],
      [-48, 360, 25],
      [-360, 396, 84],
      [-576, 120, 60],
      [-360, -72, 48],
      [-552, -312, 60],
      [-240, -432, 96],
    ],
    { start: 180, pit: 450, stands: [120, 280], boards: [600, 1200, 1800, 2400, 3000] },
  ),
];

/** The layout a track is drawn from. */
export const layoutOf = (t: { id: Layout['id'] }) => LAYOUTS.find((l) => l.id === t.id)!;

export interface Circuit {
  x: number[];
  z: number[];
  along: number[]; // m from the start line
  length: number; // m a lap
}

const made = new Map<string, Circuit>();
/**
 * Track t's centreline in world metres, every ~MS m: index 0 on the start line, in the racing direction. Closed: the
 * last point leads back to the first, which is not repeated.
 */
export function circuit(t: Track): Circuit {
  const key = `${t.id},${t.x},${t.z},${t.turn},${t.mirror}`;
  let c = made.get(key);
  if (!c) {
    c = makeCircuit(t);
    if (made.size >= 32) made.delete(made.keys().next().value!);
    made.set(key, c);
  }
  return c;
}

function makeCircuit(t: Track): Circuit {
  const l = layoutOf(t);
  const [cos, sin] = [Math.cos(t.turn), Math.sin(t.turn)];
  const pts = l.points.map(([x, z]) => {
    const mx = t.mirror ? -x : x;
    return [t.x + mx * cos - z * sin, t.z + mx * sin + z * cos];
  });
  const n = pts.length;
  const dense: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((s) => pts[(k + s + n) % n]);
    const steps = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
    for (let s = 0; s < steps; s++) {
      const [x, z] = catmullRom(p0, p1, p2, p3, s / steps);
      dense.push([x, z]);
    }
  }
  const run = [0];
  for (let k = 1; k <= dense.length; k++) run.push(run[k - 1] + Math.hypot(dense[k % dense.length][0] - dense[k - 1][0], dense[k % dense.length][1] - dense[k - 1][1]));
  const length = run[dense.length];
  const count = Math.round(length / MS);
  const step = length / count;
  const out: Circuit = { x: [], z: [], along: [], length };
  const s0 = l.start * length;
  for (let s = 0, j = 0, wrapped = false; s < count; s++) {
    let d = s0 + s * step;
    if (d >= length) {
      d -= length;
      if (!wrapped) [j, wrapped] = [0, true];
    }
    while (run[j + 1] < d) j++;
    const u = (d - run[j]) / (run[j + 1] - run[j] || 1);
    const [a, b] = [dense[j], dense[(j + 1) % dense.length]];
    out.x.push(a[0] + (b[0] - a[0]) * u);
    out.z.push(a[1] + (b[1] - a[1]) * u);
    out.along.push(s * step);
  }
  return out;
}

/** The circuit's index nearest fraction `f` of the layout's lap (fractions count from points[0], as the layout's do). */
export const indexAt = (t: Track, c: Circuit, f: number) => Math.round(((((f - layoutOf(t).start) % 1) + 1) % 1) * c.x.length) % c.x.length;

/**
 * The access lane, the only way on: straight in from the ring to the circuit at the pits, along the line from the
 * site's middle. World [x, z] of its ends, the ring's first. roads.ts lays it; track.ts opens the barriers for it.
 */
export function accessLane(t: Track): [[number, number], [number, number]] {
  const c = circuit(t);
  const pit = indexAt(t, c, layoutOf(t).pit);
  const a = Math.atan2(c.z[pit] - t.z, c.x[pit] - t.x);
  return [[t.x + Math.cos(a) * t.ring, t.z + Math.sin(a) * t.ring], [c.x[pit], c.z[pit]]];
}

/**
 * The paddock's paperboxd café and bookstore, met on the way in: either side of the access lane, 65 m in from the
 * circuit (clear of the pit building however the lane meets it) and 30 m off the lane, fronts to it (a café's terrace
 * reaches 11 m in front). World x, z and yaw (+z local is the front).
 */
export function paddock(t: Track) {
  const [[rx, rz], [px, pz]] = accessLane(t);
  const l = Math.hypot(rx - px, rz - pz);
  const [ux, uz] = [(rx - px) / l, (rz - pz) / l]; // out along the lane
  return (['cafe', 'bookstore'] as const).map((kind, i) => {
    const s = i ? -1 : 1; // which side of the lane
    return { kind, x: px + ux * 65 - uz * s * 30, z: pz + uz * 65 + ux * s * 30, yaw: Math.atan2(uz * s, -ux * s) };
  });
}

const RUN_UP = 90; // m before the start line where the grid (and a jump to the track) starts

/** The circuit's index RUN_UP m before the start line. */
const gridIndex = (c: Circuit) => (c.x.length - Math.round(RUN_UP / (c.length / c.x.length))) % c.x.length;

/** The grid: RUN_UP m before the start line, in the right lane (2 m right of the centreline), facing the race's way. */
export function trackStart(t: Track): { x: number; z: number; yaw: number; h: number } {
  const c = circuit(t);
  const n = c.x.length;
  const k = gridIndex(c);
  const [dx, dz] = [c.x[(k + 1) % n] - c.x[(k + n - 1) % n], c.z[(k + 1) % n] - c.z[(k + n - 1) % n]];
  const l = Math.hypot(dx, dz) || 1;
  return { x: c.x[k] - (dz / l) * 2, z: c.z[k] + (dx / l) * 2, yaw: Math.atan2(dx, dz), h: t.level }; // right of (dx, dz) is (-dz, dx)
}

const KERB_RADIUS = 120; // m: corners tighter than this get kerbs

/**
 * The corners of a circuit, as index ranges (inclusive; `from` > `to` wraps past the line) where the turning radius
 * (the circle through the points 3 either side) is under KERB_RADIUS m, run on 2 points each way; `side` is the
 * outside of the turn: 1 on the right of the way the race goes, -1 the left.
 */
export function kerbs(c: Circuit): { from: number; to: number; side: 1 | -1 }[] {
  const n = c.x.length;
  const at = (k: number) => (k + n) % n;
  const bend = (k: number) => {
    const [ax, az] = [c.x[at(k)] - c.x[at(k - 3)], c.z[at(k)] - c.z[at(k - 3)]];
    const [bx, bz] = [c.x[at(k + 3)] - c.x[at(k)], c.z[at(k + 3)] - c.z[at(k)]];
    const chord = Math.hypot(c.x[at(k + 3)] - c.x[at(k - 3)], c.z[at(k + 3)] - c.z[at(k - 3)]);
    const cross = ax * bz - az * bx; // > 0: a right turn
    const r = Math.abs(cross) < 1e-9 ? Infinity : (Math.hypot(ax, az) * Math.hypot(bx, bz) * chord) / (2 * Math.abs(cross));
    return { r, cross };
  };
  const tight = Array.from({ length: n }, (_, k) => bend(k).r < KERB_RADIUS);
  // Start the scan on a straight, so no corner is cut in two by the scan's start.
  const s0 = Math.max(0, tight.findIndex((v) => !v));
  const out: { from: number; to: number; side: 1 | -1 }[] = [];
  for (let i = 0; i < n; i++) {
    const k = at(s0 + i);
    if (!tight[k] || tight[at(k - 1)]) continue;
    let e = 0;
    while (e < n && tight[at(k + e + 1)]) e++;
    let turn = 0;
    for (let j = 0; j <= e; j++) turn += bend(k + j).cross;
    out.push({ from: at(k - 2), to: at(k + e + 2), side: turn > 0 ? -1 : 1 });
  }
  return out;
}

const LINE_REACH = 25; // m either side of the centreline that the start line counts
const JUMP = 20; // m in one step: more is a reset or a jump, never a lap

/** Did the step from (ax, az) to (bx, bz) cross track t's start line? 1 in the racing direction, -1 against, 0 not. */
export function crossed(t: Track, ax: number, az: number, bx: number, bz: number): 1 | -1 | 0 {
  const c = circuit(t);
  const n = c.x.length;
  const [dx, dz] = [c.x[1] - c.x[n - 1], c.z[1] - c.z[n - 1]];
  const l = Math.hypot(dx, dz) || 1;
  const [tx, tz] = [dx / l, dz / l];
  const sa = (ax - c.x[0]) * tx + (az - c.z[0]) * tz;
  const sb = (bx - c.x[0]) * tx + (bz - c.z[0]) * tz;
  if ((sa < 0) === (sb < 0)) return 0;
  const u = sa / (sa - sb);
  const side = (ax + (bx - ax) * u - c.x[0]) * -tz + (az + (bz - az) * u - c.z[0]) * tx;
  if (Math.abs(side) > LINE_REACH) return 0;
  return sb >= 0 ? 1 : -1;
}

/**
 * Lap timing: fed each step's track (or null off one) and the car's move, it starts a lap when the car crosses the
 * start line the racing way and completes it at the next such crossing. Crossing back over the line, a jump (a reset)
 * or leaving the track voids the lap under way, so only whole laps driven forward count.
 */
export function createLaps() {
  let track: Track | null = null;
  let started: number | null = null;
  return {
    /** `lap`: seconds into the lap under way (null if none); `done`: a lap just completed, in seconds. */
    step(t: Track | null, ax: number, az: number, bx: number, bz: number, now: number): { lap: number | null; done: number | null } {
      if (t !== track) [track, started] = [t, null];
      if (!t) return { lap: null, done: null };
      let done: number | null = null;
      if (Math.hypot(bx - ax, bz - az) > JUMP) started = null;
      else {
        const way = crossed(t, ax, az, bx, bz);
        if (way > 0) {
          if (started !== null) done = now - started;
          started = now;
        } else if (way < 0) started = null;
      }
      return { lap: started === null ? null : now - started, done };
    },
  };
}

/** m from a layout's middle to its farthest point, whatever its turn and mirror. */
const reachOf = (l: Layout) => {
  const c = circuit({ id: l.id, name: l.name, x: 0, z: 0, turn: 0, mirror: false, level: 0, ring: 0 });
  return Math.max(...c.x.map((x, k) => Math.hypot(x, c.z[k])));
};

/**
 * The tracks of this seed, one per layout, each at the first spot ringing out from the origin where its whole site is
 * level land of its kind, clear of cities and of the tracks before it. A layout that fits nowhere within reach is left
 * out, so a world may have fewer than three, or none.
 */
export function placeTracks(seed: number, p: Probe, cities: City[]): Track[] {
  const out: Track[] = [];
  LAYOUTS.forEach((l, n) => {
    const s = 5000 + n * 100;
    const turn = rand(seed, s, 0, 93) * Math.PI * 2;
    const mirror = rand(seed, s, 0, 94) < 0.5;
    const start = rand(seed, s, 0, 95) * Math.PI * 2;
    const ring = Math.ceil(reachOf(l)) + 150;
    for (let dist = 3000; dist <= 40000; dist += 1000) {
      const count = Math.ceil((2 * Math.PI * dist) / 2000);
      for (let k = 0; k < count; k++) {
        const a = start + (k * 2 * Math.PI) / count;
        const [x, z] = [Math.cos(a) * dist, Math.sin(a) * dist];
        if (cities.some((c) => Math.hypot(c.x - x, c.z - z) < c.ring + REACH + ring + FADE)) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < o.ring + ring + 2 * FADE + 1000)) continue;
        const level = fit(p, l, x, z, ring);
        if (level === null) continue;
        const t: Track = { id: l.id, name: l.name, x, z, turn, mirror, level, ring };
        if (l.id === 'coast') {
          // On land all the way round: no circuit point down by the coast road or over the sea.
          const c = circuit(t);
          if (c.x.some((cx, j) => j % 4 === 0 && p.continent(cx, c.z[j]) < 0.12)) continue;
        }
        out.push(t);
        return;
      }
    }
  });
  return out;
}

/** The level of layout l's site at (x, z) with perimeter `ring`, or null if it does not fit there. */
function fit(p: Probe, l: Layout, x: number, z: number, ring: number): number | null {
  const heights: number[] = [];
  let sea = false;
  for (const r of [0, ring / 2, ring, ring + 300, ring + FADE]) {
    for (let k = 0; k < (r ? 12 : 1); k++) {
      const [sx, sz] = [x + Math.cos((k * Math.PI) / 6) * r, z + Math.sin((k * Math.PI) / 6) * r];
      const c = p.continent(sx, sz);
      // The coast track wants the sea close by (out past its ring, within ~1.5 km of its middle); inside, land.
      if (l.id === 'coast' && r > ring && c < 0.05) {
        sea = true;
        continue;
      }
      if (c < 0.12) return null;
      const [alpine, arid] = [p.alpine(sx, sz), p.arid(sx, sz)];
      if (l.id === 'mountains' ? alpine < 0.6 : alpine > 0.25) return null;
      if (l.id === 'desert' ? arid < 0.6 : arid > 0.35) return null;
      heights.push(p.base(sx, sz));
    }
  }
  if (l.id === 'coast' && !sea) return null;
  const level = heights.reduce((a, b) => a + b, 0) / heights.length;
  const tol = l.id === 'mountains' ? 60 : 40; // over FADE m, the roads in climb at most ~11%
  return heights.every((h) => Math.abs(h - level) <= tol) ? level : null;
}

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Land levelled inside a ring road: a track's, or the airport's (airport.ts). */
export type Site = Pick<Track, 'x' | 'z' | 'level' | 'ring'>;

/** 0–1: how far track t has levelled the land at (x, z): all of it within the ring, none FADE m beyond. */
export const trackFade = (t: Site, x: number, z: number) => 1 - ss(t.ring + 40, t.ring + FADE, Math.hypot(x - t.x, z - t.z));

/** The ground at (x, z), given the land's height `h` there: the track's level within the ring, back to the land beyond. */
export const trackGround = (t: Site, x: number, z: number, h: number) => h + (t.level - h) * trackFade(t, x, z);

/** + outside the ring, - inside, in units of continentalness: roads treat the inside as they do the sea. */
export const trackGap = (t: Site, x: number, z: number) => (Math.hypot(x - t.x, z - t.z) - t.ring) * 1e-4;

/** As far out as a track changes the land. */
export const TRACK_REACH = FADE + 50;
