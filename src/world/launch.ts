// The launch site: one in the world, on open land by the sea a few kilometres from where a first drive starts, levelled
// like a race track's (tracks.ts) and ringed by a road that the inland roads end on. One lane leads in to the pad, with no
// gate. Pure, like the rest of world/.
import { type Airport, airportAt } from './airport.ts';
import type { Probe } from './cities.ts';

/** Its frame is the airport's: u along `yaw`, out to sea; v to the left of that. The rocket stands at (0, 0). */
export type Launch = Airport;

const RING = 620;
const NEAR = 3200; // m from the world's middle, where first drives start: no nearer
const FAR = 9000;
export const PAD = 46; // m: the radius of the concrete the rocket stands on
const ROUND = 31; // m from the rocket to the way round it
export const BOARD = { u: -ROUND, v: 0 }; // where a car stops to board
/** Where the ship comes back to: a pad of its own. */
export const LANDING = { u: 40, v: -300, r: 32 };
export const HALL = { u: -190, v: 215 }; // the assembly building's middle

/** Its roads as straight pieces [u, v] to [u, v] with their half widths, each ending where others do. The first comes in from the ring. */
export function launchRoads(): { from: [number, number]; to: [number, number]; half: number }[] {
  const road = (u0: number, v0: number, u1: number, v1: number, half: number) => ({ from: [u0, v0] as [number, number], to: [u1, v1] as [number, number], half });
  const cross = -300; // u where the ways part
  return [
    road(-RING, 0, cross, 0, 4),
    road(cross, 0, -110, 0, 11), // the way the rocket is rolled out
    road(-110, 0, -ROUND, 0, 11),
    // Round the rocket and back out.
    road(-ROUND, 0, -ROUND, ROUND, 4),
    road(-ROUND, ROUND, ROUND, ROUND, 4),
    road(ROUND, ROUND, ROUND, -ROUND, 4),
    road(ROUND, -ROUND, -ROUND, -ROUND, 4),
    road(-ROUND, -ROUND, -ROUND, 0, 4),
    road(cross, 0, cross, 150, 4), // to the assembly building, and out to the pad again
    road(cross, 150, -110, 150, 8),
    road(-110, 150, -110, 0, 8),
    road(cross, 0, cross, LANDING.v, 4), // to the landing pad, and up to the rocket from there
    road(cross, LANDING.v, LANDING.u, LANDING.v, 6),
    road(-110, 0, -110, LANDING.v / 2, 6),
    road(-110, LANDING.v / 2, LANDING.u, LANDING.v / 2, 6),
    road(LANDING.u, LANDING.v / 2, LANDING.u, LANDING.v, 6),
  ];
}

/** On the way in, the rocket ahead: where a jump to the site starts. */
export function launchStart(l: Launch): { x: number; z: number; yaw: number; h: number } {
  const [x, z] = airportAt(l, -270, 0);
  return { x, z, yaw: l.yaw, h: l.level };
}

/** The site: the first spot out from the middle that is level land by the sea, with nothing in the way (`clear`). */
export function placeLaunch(p: Probe, clear: (x: number, z: number, r: number) => boolean): Launch | null {
  for (let dist = NEAR; dist < FAR; dist += 250) {
    for (let k = 0; k < 48; k++) {
      const a = (k * Math.PI) / 24;
      const [x, z] = [Math.cos(a) * dist, Math.sin(a) * dist];
      const level = fit(p, x, z);
      if (level === null) continue;
      const sea = seaward(p, x, z);
      if (sea !== null && clear(x, z, RING)) return { name: 'Akashganga Launch Centre', x, z, yaw: sea, level, ring: RING };
    }
  }
  return null;
}

/** The height of the site at (x, z), or null if it would take too much levelling. */
function fit(p: Probe, x: number, z: number): number | null {
  if (p.continent(x, z) < 0.085 || p.alpine(x, z) > 0.2) return null;
  let [low, high, sum, n] = [Infinity, -Infinity, 0, 0];
  for (const r of [0, RING / 2, RING + 60]) {
    for (let k = 0; k < (r ? 16 : 1); k++) {
      const [sx, sz] = [x + Math.cos((k * Math.PI) / 8) * r, z + Math.sin((k * Math.PI) / 8) * r];
      if (p.continent(sx, sz) < 0.085) return null;
      const h = p.base(sx, sz);
      [low, high, sum, n] = [Math.min(low, h), Math.max(high, h), sum + h, n + 1];
    }
  }
  return high - low < 34 ? sum / n : null;
}

/** The way out over the most sea (as a yaw), if that starts within 1.5 km, or null: rockets go up over water. */
function seaward(p: Probe, x: number, z: number): number | null {
  let [best, most] = [null as number | null, 0];
  for (let k = 0; k < 48; k++) {
    const yaw = (k * Math.PI) / 24;
    const wet = (r: number) => p.continent(x + Math.sin(yaw) * r, z + Math.cos(yaw) * r) < 0;
    let [near, sea] = [false, 0];
    for (let r = RING + 100; r < 7000; r += 100) {
      if (!wet(r)) continue;
      sea++;
      near ||= r < 1500;
    }
    if (near && sea > most) [best, most] = [yaw, sea];
  }
  return best;
}
