// The airport: one in the world, outside Indrapuri, on land levelled like a race track's (tracks.ts), ringed by a road
// that the inland roads end on. One lane leads in past the terminal and onto the apron, with no gate: the taxiway and the
// runway are the car's too. Pure, like the rest of world/.
import { type City, type Probe, REACH } from './cities.ts';
import { TRACK_REACH, type Track } from './tracks.ts';

export interface Airport {
  name: string;
  x: number; // the middle
  z: number;
  yaw: number; // the way the runway runs
  level: number; // m: everything on it is this high
  ring: number; // m: radius of the road round it
}

// Its own frame: v to the left of the runway's way, u along it (three's x and z once turned by `yaw`).
export const RUNWAY = { v: -190, from: -680, to: 680, half: 20 };
export const APRON = { v: 0, u: 130, half: 28 }; // from -u to u
const TAXI = -70; // v of the taxiway beside the runway
const LANE_IN = 100; // v of the terminal's forecourt
const RING = 860;

/** World [x, z] of the point (u, v) of its frame. */
export const airportAt = (a: Airport, u: number, v: number): [number, number] => [a.x + Math.sin(a.yaw) * u + Math.cos(a.yaw) * v, a.z + Math.cos(a.yaw) * u - Math.sin(a.yaw) * v];
/** The point (u, v) of its frame at world (x, z). */
export const airportFrame = (a: Airport, x: number, z: number): [number, number] => [(x - a.x) * Math.sin(a.yaw) + (z - a.z) * Math.cos(a.yaw), (x - a.x) * Math.cos(a.yaw) - (z - a.z) * Math.sin(a.yaw)];

/** Its roads as straight pieces [u, v] to [u, v] with their half widths, each ending where others do. The first comes in from the ring. */
export function airportRoads(): { from: [number, number]; to: [number, number]; half: number }[] {
  const [L, R] = [-APRON.u, APRON.u];
  const { v: run, from, to } = RUNWAY;
  const road = (u0: number, v0: number, u1: number, v1: number, half: number) => ({ from: [u0, v0] as [number, number], to: [u1, v1] as [number, number], half });
  const wide = 8;
  return [
    road(L, Math.sqrt(RING * RING - L * L), L, LANE_IN, 4),
    road(L, LANE_IN, L, APRON.v, 4),
    road(L, LANE_IN, R, LANE_IN, 4), // the forecourt, and back to the apron on the terminal's other side
    road(R, LANE_IN, R, APRON.v, 4),
    road(L, APRON.v, R, APRON.v, APRON.half),
    ...[L, R].flatMap((u) => [road(u, APRON.v, u, TAXI, wide), road(u, TAXI, u, run, wide)]),
    ...[[from, L], [L, R], [R, to]].flatMap(([a, b]) => [road(a, TAXI, b, TAXI, wide), road(a, run, b, run, RUNWAY.half)]),
    ...[from, to].map((u) => road(u, TAXI, u, run, wide)),
  ];
}

/** Lined up on the runway: where a jump to the airport starts. */
export function airportStart(a: Airport): { x: number; z: number; yaw: number; h: number } {
  const [x, z] = airportAt(a, RUNWAY.from + 40, RUNWAY.v);
  return { x, z, yaw: a.yaw, h: a.level };
}

/** The airport of these cities: at the first spot out from Indrapuri where the whole site is fairly level land, clear of the cities and the tracks. */
export function placeAirport(p: Probe, cities: City[], tracks: Track[]): Airport | null {
  const home = cities.find((c) => c.kind === 'indrapuri');
  if (!home) return null;
  for (let dist = home.ring + REACH + RING; dist < 20_000; dist += 250) {
    for (let k = 0; k < 48; k++) {
      const a = (k * Math.PI) / 24;
      const [x, z] = [home.x + Math.cos(a) * dist, home.z + Math.sin(a) * dist];
      if (cities.some((c) => Math.hypot(c.x - x, c.z - z) < c.ring + REACH + RING)) continue; // its land comes back to its own height before a city's streets begin
      if (tracks.some((t) => Math.hypot(t.x - x, t.z - z) < t.ring + RING + 2 * TRACK_REACH)) continue;
      const level = fit(p, x, z);
      if (level !== null) return { name: `${home.name} Airport`, x, z, yaw: a + Math.PI / 4, level, ring: RING };
    }
  }
  return null;
}

/** The height of the site at (x, z), or null if it would take too much levelling. It may lie by the sea, but the ring road and all in it stands on land. */
function fit(p: Probe, x: number, z: number): number | null {
  const heights: number[] = [];
  for (const r of [0, RING / 2, RING + 60, RING + 300, RING + TRACK_REACH]) {
    for (let k = 0; k < (r ? 16 : 1); k++) {
      const [sx, sz] = [x + Math.cos((k * Math.PI) / 8) * r, z + Math.sin((k * Math.PI) / 8) * r];
      const c = p.continent(sx, sz);
      if (p.alpine(sx, sz) > 0.25 || (r <= RING + 60 && c < 0.1)) return null;
      if (c > 0.05) heights.push(p.base(sx, sz));
    }
  }
  const level = heights.reduce((a, b) => a + b, 0) / heights.length;
  return heights.every((h) => Math.abs(h - level) <= 40) ? level : null;
}

/**
 * The round a plane makes of it, as points [u, v] a few m apart: from where it touches down along the runway, back by the
 * taxiway, and out onto the runway's start again. Corners are rounded. The runway goes on straight past the last point.
 */
export function planeRound(): [number, number][] {
  const { v: run, from, to } = RUNWAY;
  const corners: [number, number][] = [[from + 140, run], [to, run], [to, TAXI], [from, TAXI], [from, run], [from + 60, run]];
  const out: [number, number][] = [];
  corners.forEach(([u, v], k) => {
    const [before, after] = [corners[k - 1], corners[k + 1]];
    if (!before || !after) return void out.push([u, v]);
    /** The point 30 m from this corner toward `o`. */
    const near = (o: [number, number]) => {
      const l = Math.hypot(o[0] - u, o[1] - v);
      return [u + ((o[0] - u) * 30) / l, v + ((o[1] - v) * 30) / l];
    };
    const [a, b] = [near(before), near(after)];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      out.push([(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * u + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * v + t * t * b[1]]);
    }
  });
  return out;
}
