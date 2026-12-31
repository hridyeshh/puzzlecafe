// Today's drive: one drive a day, the same for everyone. It ends at something worth seeing and starts some 5 to 11 km from
// it by road, five to ten minutes at an easy pace. And what the car has come upon that is worth a stamp (`found`; the log
// is travel.ts). Pure: from the day and the world alone, so every browser works out the same drive.
import { type Goal, type Kind, dayNumber, todaysKind } from './travel.ts';
import { CHUNK } from './world/chunk.ts';
import { rand } from './world/hash.ts';
import { GRID } from './world/nodes.ts';
import { type Biome, biomeAt, findSight, regionAt, roadNear, saltName } from './world/places.ts';
import { directions, progress } from './world/route.ts';
import type { World } from './world/world.ts';
import { skyway } from './world/skyway.ts';

type Spot = { x: number; z: number; yaw: number };
export interface Drive {
  kind: Goal;
  name: string;
  start: Spot; // both in a road's right lane
  to: Spot;
  m: number; // by road
}

const AROUND = 30_000; // m from the spawn that the days' places are looked for near (cities: anywhere)
const SHORT = 5000; // m by road
const LONG = 11_000;
const WORD: Record<Exclude<Goal, 'city'>, string> = { waterfall: 'falls', cafe: 'café', pass: 'pass', lake: 'lake', glacier: 'glacier' };

/** What to call the `kind` at (x, z): the region's name and what it is. */
function nameOf(world: World, kind: Goal | 'airport' | 'launch', x: number, z: number): string {
  const region = regionAt(world.fields, x, z).name || 'Seaside';
  return kind === 'city' || kind === 'airport' || kind === 'launch' || (kind === 'pass' && region.endsWith('Pass')) ? region : `${region} ${WORD[kind]}`;
}

/** The middle of pass p's crest. */
const crest = (p: { ox: number; oz: number; ax: number; az: number; len: number }): [number, number] => [p.ox + (p.ax * p.len) / 2, p.oz + (p.az * p.len) / 2];

/** The road at a place of `kind` near (x, z): somewhere to end up. `pick` (0–1) says which city. */
function destination(world: World, kind: Goal, x: number, z: number, pick: number): Spot | null {
  const f = world.fields;
  if (kind === 'city') {
    const c = f.cities[Math.floor(pick * f.cities.length)];
    return c ? roadNear(world, c.x, c.z, (rx, rz) => Math.hypot(rx - c.x, rz - c.z) < c.ring) : null;
  }
  if (kind === 'cafe') {
    const cafes = world.mapData(x - 5000, z - 5000, x + 5000, z + 5000, 32).pois.filter((p) => p.kind === 'cafe' && biomeAt(f, p.x, p.z) !== 'coast'); // routes keep to the inland roads
    const best = cafes.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    return best ? roadNear(world, best.x, best.z) : null;
  }
  if (kind !== 'pass') return findSight(world, kind, x, z);
  const [ci, cj] = [Math.floor(x / GRID), Math.floor(z / GRID)];
  for (let ring = 0; ring < 40; ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j += Math.abs(i) === ring ? 1 : 2 * ring) {
        for (const dir of [0, 1]) {
          const p = f.passes.at(ci + i, cj + j, dir);
          if (p) return roadNear(world, ...crest(p));
        }
      }
    }
  }
  return null;
}

/** The drive of `day` ('YYYY-MM-DD'). Null if the world has none to offer (seed 1 always has). */
export function todaysDrive(world: World, day: string): Drive | null {
  const f = world.fields;
  const n = dayNumber(day);
  const kind = todaysKind(day);
  for (let go = 0; go < 6; go++) {
    const roll = (k: number) => rand(world.seed, n, go, 91 + k);
    const [a, r] = [roll(0) * 2 * Math.PI, Math.sqrt(roll(1)) * AROUND];
    const to = destination(world, kind, Math.cos(a) * r, Math.sin(a) * r, roll(2));
    if (!to) continue;
    const ring = f.cityAt(to.x, to.z, 0)?.ring ?? 0; // a city's drive starts outside it
    for (let k = 0; k < 16; k++) {
      const b = roll(3) * 2 * Math.PI + k * 2.4; // the golden angle: all round, never the same way twice
      const d = ring + SHORT * (0.8 + 0.5 * roll(4));
      const inland = (x: number, z: number) => !(['sea', 'coast'] as Biome[]).includes(biomeAt(f, x, z)) && !f.cityAt(x, z, 200);
      const [px, pz] = [to.x + Math.cos(b) * d, to.z + Math.sin(b) * d];
      const near = inland(px, pz) && roadNear(world, px, pz, inland);
      if (!near) continue;
      const { path, left } = progress(directions(world, near.x, near.z, to.x, to.z), near.x, near.z);
      if (path.length < 2 || left < SHORT || left > LONG + ring) continue;
      // All the way on roads the GPS knows, so that it and autodrive can lead there (a city's streets it does not).
      if (!ring && path.some((p, i) => i > 0 && Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) > 60)) continue;
      return { kind, name: nameOf(world, kind, to.x, to.z), start: roadNear(world, px, pz, inland, path[0])!, to, m: left };
    }
  }
  return null;
}

export interface Find {
  kind: Kind;
  name: string;
  of?: string; // a landmark's own kind
  x: number;
  z: number;
}

/** What a car at (x, z), `y` m up, going `speed` m/s has come upon: a landscape, a landmark, a salt flat, an island, a tunnel's glass, the top of a skyway, the city or the airport it is in, a waterfall in sight, the crest of a pass under it, a café it has stopped at. */
export function found(world: World, x: number, z: number, speed: number, y = 0): Find[] {
  const f = world.fields;
  const out: Find[] = [];
  const add = (kind: Goal | 'airport' | 'launch', px: number, pz: number) => out.push({ kind, name: nameOf(world, kind, px, pz), x: px, z: pz });
  const city = f.cityAt(x, z, 0);
  if (city) add('city', city.x, city.z);
  const sky = city && skyway(city);
  if (sky && y > city.level + 40 && sky.x.some((sx, k) => sky.h[k] > 50 && Math.hypot(sx - x, sky.z[k] - z) < 8)) out.push({ kind: 'skyway', name: `${city.name} Skyway`, x: sky.x[0], z: sky.z[0] });
  const isle = f.isles.at(x, z);
  if (isle) out.push({ kind: 'island', name: isle.name, x: isle.x, z: isle.z });
  const under = f.isles.on(x, z);
  if (under?.l.kind === 'tunnel' && under.h < -14) out.push({ kind: 'tunnel', name: `${under.isle.name} Undersea Tunnel`, x: under.l.x[0], z: under.l.z[0] });
  const sight = f.wonders.by(x, z);
  if (sight) out.push({ kind: 'landscape', name: sight.name, x: sight.x, z: sight.z });
  for (const l of world.landmarks.known(x, z, 700)) if (l.name && Math.hypot(l.x - x, l.z - z) < l.r + 200) out.push({ kind: 'landmark', name: l.name, of: l.kind, x: l.x, z: l.z }); // seen from the road by it
  const pan = f.pans.on(x, z);
  if (pan) out.push({ kind: 'salt', name: saltName(f, pan), x: pan.x, z: pan.z });
  for (const [kind, port] of [['airport', f.airport], ['launch', f.launch]] as const) if (port && Math.hypot(port.x - x, port.z - z) < port.ring - 60) add(kind, port.x, port.z); // in by its lane, past the ring road
  for (const c of f.rivers.near(x - 200, z - 200, x + 200, z + 200).courses) {
    if (c.ice) continue;
    for (let k = 0; k + 1 < c.x.length; k++) if (c.level[k] - c.level[k + 1] > 7 && Math.hypot(c.x[k + 1] - x, c.z[k + 1] - z) < 200) add('waterfall', c.x[k + 1], c.z[k + 1]);
  }
  const [ci, cj] = [Math.floor(x / GRID), Math.floor(z / GRID)];
  for (let i = ci - 1; i <= ci + 1; i++) {
    for (let j = cj - 1; j <= cj + 1; j++) {
      for (const dir of [0, 1]) {
        const p = f.passes.at(i, j, dir);
        if (p && Math.hypot(crest(p)[0] - x, crest(p)[1] - z) < 40) add('pass', ...crest(p));
      }
    }
  }
  if (Math.abs(speed) < 3) {
    for (const cx of new Set([Math.floor((x - 35) / CHUNK), Math.floor((x + 35) / CHUNK)])) {
      for (const cz of new Set([Math.floor((z - 35) / CHUNK), Math.floor((z + 35) / CHUNK)])) {
        for (const p of world.area(cx, cz).pois) if (p.kind === 'cafe' && Math.hypot(p.x - x, p.z - z) < 35) add('cafe', p.x, p.z);
      }
    }
  }
  return out;
}
