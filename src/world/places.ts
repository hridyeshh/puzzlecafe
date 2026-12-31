// Places: what kind of country a point is in, the name of the region around it, and where to find each kind.
// Pure, like the rest of world/: names come from hashes, so a seed always names the same places the same way.
import { CHUNK } from './chunk.ts';
import { FRONT } from './cities.ts';
import type { Fields } from './fields.ts';
import { hash, rand } from './hash.ts';
import { newFlow } from './rivers.ts';
import { type Pan, edgeOf } from './salt.ts';
import { LANE, laneOf } from './roads.ts';
import { skyway } from './skyway.ts';
import type { World } from './world.ts';

export type Biome = 'sea' | 'coast' | 'country' | 'rainforest' | 'mountains' | 'desert';
export const BIOMES: Exclude<Biome, 'sea'>[] = ['coast', 'country', 'rainforest', 'mountains', 'desert'];

export function biomeAt(f: Fields, x: number, z: number): Biome {
  const c = f.continent(x, z);
  if (c < 0) return 'sea';
  if (f.alpine(x, z) > 0.5) return 'mountains';
  if (f.arid(x, z) > 0.5) return 'desert';
  if (f.jungle(x, z) > 0.5) return 'rainforest';
  return c < 0.18 ? 'coast' : 'country';
}

const WORDS: Record<Exclude<Biome, 'sea'>, [string[], string[]]> = {
  coast: [['Lavender', 'Olive', 'Cypress', 'Saffron', 'Lemon', 'Fig', 'Azure', 'Salt'], ['Coast', 'Bay', 'Shore', 'Riviera', 'Cove', 'Point']],
  country: [['Golden', 'Willow', 'Meadow', 'Hazel', 'Barley', 'Linden', 'Clover'], ['Hills', 'Vale', 'Downs', 'Fields', 'Hollow']],
  rainforest: [['Emerald', 'Orchid', 'Monsoon', 'Jade', 'Parrot', 'Fern', 'Green'], ['Rainforest', 'Jungle', 'Wilds', 'Canopy', 'Forest']],
  mountains: [['Granite', 'Eagle', 'Silver', 'Frost', 'Pine', 'Cloud', 'High'], ['Peaks', 'Range', 'Pass', 'Ridge', 'Heights']],
  desert: [['Red', 'Amber', 'Copper', 'Sun', 'Dune', 'Ochre', 'Mirage'], ['Mesa', 'Flats', 'Sands', 'Basin', 'Canyon']],
};
const SALT = [['White', 'Moon', 'Mirror', 'Pearl', 'Chalk', 'Flamingo', 'Bright'], ['Rann', 'Salt Flats', 'Salt Pan']];
/** A salt flat's name. */
export function saltName(f: Fields, p: Pan): string {
  const h = hash(f.seed, Math.round(p.x), Math.round(p.z), 44);
  return `${SALT[0][h % SALT[0].length]} ${SALT[1][(h >>> 8) % SALT[1].length]}`;
}
const CELL = 9000; // m: regions are cells about this big, around a jittered centre each

/** A region's centre: one per CELL cell, jittered. */
function centre(seed: number, i: number, j: number): [number, number] {
  return [(i + 0.2 + rand(seed, i, j, 41) * 0.6) * CELL, (j + 0.2 + rand(seed, i, j, 42) * 0.6) * CELL];
}

const LINKS = { causeway: 'Causeway', leap: 'Leaping Bridge', red: 'Red Bridge', tunnel: 'Undersea Tunnel' };

/** The region (x, z) is in: the nearest centre's, named for the kind of country at it (or at x, z if that is sea). */
export function regionAt(f: Fields, x: number, z: number): { id: string; name: string; biome: Biome; x: number; z: number } {
  const c = f.cityAt(x, z, 50);
  if (c) return { id: `city ${c.kind}`, name: c.name, biome: 'country', x: c.x, z: c.z };
  for (const p of [f.airport, f.launch]) if (p && Math.hypot(x - p.x, z - p.z) < p.ring + 50) return { id: p.name, name: p.name, biome: 'country', x: p.x, z: p.z };
  const link = f.isles.on(x, z);
  if (link) return { id: `isle ${link.isle.id} ${link.l.kind}`, name: `${link.isle.name} ${LINKS[link.l.kind]}`, biome: 'coast', x: link.isle.x, z: link.isle.z };
  const isle = f.isles.at(x, z, 250);
  if (isle) return { id: `isle ${isle.id}`, name: isle.name, biome: 'coast', x: isle.x, z: isle.z };
  const pan = f.pans.on(x, z);
  if (pan) return { id: `salt ${pan.id}`, name: saltName(f, pan), biome: 'desert', x: pan.x, z: pan.z };
  const wonder = f.wonders.by(x, z);
  if (wonder) return { id: `wonder ${wonder.id}`, name: wonder.name, biome: wonder.site === 'open' ? biomeAt(f, x, z) : 'coast', x: wonder.x, z: wonder.z };
  const ci = Math.floor(x / CELL);
  const cj = Math.floor(z / CELL);
  let best: [number, number, number, number] = [0, 0, 0, 0];
  let bestD = Infinity;
  for (let i = ci - 1; i <= ci + 1; i++) {
    for (let j = cj - 1; j <= cj + 1; j++) {
      const [px, pz] = centre(f.seed, i, j);
      const d = Math.hypot(px - x, pz - z);
      if (d < bestD) [bestD, best] = [d, [i, j, px, pz]];
    }
  }
  const [i, j, px, pz] = best;
  let biome = biomeAt(f, px, pz);
  if (biome === 'sea') biome = biomeAt(f, x, z);
  if (biome === 'sea') return { id: 'sea', name: '', biome, x: px, z: pz };
  const [first, second] = WORDS[biome];
  const h = hash(f.seed, 43, i, j);
  return { id: `${i},${j}`, name: `${first[h % first.length]} ${second[(h >>> 8) % second.length]}`, biome, x: px, z: pz };
}

/** Region centres inside [x0, x1) × [z0, z1), named, for map labels. */
export function regionsIn(f: Fields, x0: number, z0: number, x1: number, z1: number) {
  const out: { name: string; x: number; z: number }[] = [];
  for (let i = Math.floor(x0 / CELL) - 1; i <= Math.floor(x1 / CELL) + 1; i++) {
    for (let j = Math.floor(z0 / CELL) - 1; j <= Math.floor(z1 / CELL) + 1; j++) {
      const [px, pz] = centre(f.seed, i, j);
      if (px < x0 || px >= x1 || pz < z0 || pz >= z1) continue;
      const r = regionAt(f, px, pz);
      if (r.name && !/^(city|isle|salt|wonder)/.test(r.id)) out.push({ name: r.name, x: px, z: pz }); // the map names cities and landscapes itself
    }
  }
  for (const p of f.pans.near(x0, z0, x1, z1)) if (p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1) out.push({ name: saltName(f, p), x: p.x, z: p.z + (p.town ? 0.75 * p.r : 0) }); // clear of the city on it
  return out;
}

/** The right lane of the road nearest (x, z) within two chunks, facing along it (`toward` a point, if given); `keep` picks which road points count. */
export function roadNear(world: World, x: number, z: number, keep = (_x: number, _z: number) => true, toward?: [number, number]): { x: number; z: number; yaw: number } | null {
  const cx = Math.floor(x / CHUNK);
  const cz = Math.floor(z / CHUNK);
  let best: { x: number; z: number; yaw: number } | null = null;
  let bestD = Infinity;
  for (let a = -2; a <= 2; a++) {
    for (let b = -2; b <= 2; b++) {
      for (const r of world.area(cx + a, cz + b).roads) {
        for (let k = 1; k + 1 < r.x.length; k += 4) {
          const d = Math.hypot(r.x[k] - x, r.z[k] - z);
          if (d >= bestD || !keep(r.x[k], r.z[k])) continue;
          let dx = r.x[k + 1] - r.x[k - 1];
          let dz = r.z[k + 1] - r.z[k - 1];
          if (toward && dx * (toward[0] - r.x[k]) + dz * (toward[1] - r.z[k]) < 0) [dx, dz] = [-dx, -dz];
          const l = Math.hypot(dx, dz) || 1;
          bestD = d;
          best = { x: r.x[k] - (dz / l) * laneOf(r), z: r.z[k] + (dx / l) * laneOf(r), yaw: Math.atan2(dx, dz) }; // right of (dx, dz) is (-dz, dx)
        }
      }
    }
  }
  return best;
}

/**
 * The right lane of a road in `biome`, nearest (x, z): the land is searched in rings 1.5 km apart, out to 90 km, and the
 * first spot of that kind gives the nearest road around it that is itself in that kind of country. Null if there is
 * none that close.
 */
export function findPlace(world: World, biome: Exclude<Biome, 'sea'>, x: number, z: number): { x: number; z: number; yaw: number } | null {
  const f = world.fields;
  return nearest(world, (px, pz) => biomeAt(f, px, pz) === biome && (biome !== 'rainforest' || f.jungle(px, pz) > 0.95), x, z, 60); // deep in it
}
function nearest(world: World, there: (x: number, z: number) => boolean, x: number, z: number, rings: number) {
  for (let ring = 0; ring <= rings; ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const px = x + i * 1500;
        const pz = z + j * 1500;
        if (!there(px, pz)) continue;
        const best = roadNear(world, px, pz, there);
        if (best) return best;
      }
    }
  }
  return null;
}

/** Waters worth a drive, the salt flats they dried out of, and the mountains they never came to. */
export type Sight = 'river' | 'lake' | 'waterfall' | 'glacier' | 'salt' | 'highdesert';
export const SIGHTS: Sight[] = ['river', 'lake', 'waterfall', 'glacier', 'salt', 'highdesert'];

/** The road by the nearest such sight to (x, z) that has one near enough to see it from, within 48 km. Null if none has. */
export function findSight(world: World, sight: Sight, x: number, z: number): { x: number; z: number; yaw: number } | null {
  const f = world.fields;
  const flow = newFlow();
  if (sight === 'highdesert') return nearest(world, (px, pz) => f.tawny(px, pz) > 0.85, x, z, 32);
  if (sight === 'salt') {
    const pans = f.pans.near(x - 48000, z - 48000, x + 48000, z + 48000).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (const p of pans) {
      const best = Math.hypot(p.x - x, p.z - z) < 48000 && roadNear(world, p.x + (p.town ? p.town + 450 : 0), p.z, (rx, rz) => edgeOf(p, rx, rz) < -150);
      if (best) return best;
    }
    return null;
  }
  const reach = { river: 60, lake: 60, waterfall: 340, glacier: 420 }[sight]; // m from the road
  /** Does nothing stand between a car at (ax, az) and the point `h` m high at (bx, bz)? */
  const seen = (ax: number, az: number, bx: number, bz: number, h: number) => {
    const eye = world.standAt(ax, az) + 3;
    for (let k = 1; k < 14; k++) if (world.heightAt(ax + ((bx - ax) * k) / 16, az + ((bz - az) * k) / 16) > eye + ((h - eye) * k) / 16) return false;
    return true;
  };
  for (let r = 6000, inner = 0; r <= 48000; inner = r, r *= 2) {
    const { courses, lakes } = f.rivers.near(x - r, z - r, x + r, z + r);
    const spots: [x: number, z: number, h: number][] = [];
    if (sight === 'lake') for (const l of lakes) if (l.r > 120) spots.push([l.x, l.z, 0]);
    for (const c of courses) {
      if (sight === 'glacier') {
        if (c.snout) spots.push([c.x[c.x.length - 1], c.z[c.z.length - 1], c.level[c.x.length - 1] + 5]);
      } else if (sight !== 'lake' && !c.ice) {
        for (let k = 0; k + 1 < c.x.length; k++) if (sight === 'waterfall' ? c.level[k] - c.level[k + 1] > 7 : k % 6 === 0 && c.half[k] > 9) spots.push([c.x[k + 1], c.z[k + 1], c.level[k + 1] + 0.3 * (c.level[k] - c.level[k + 1])]);
      }
    }
    const far = spots.map((s) => [Math.hypot(s[0] - x, s[1] - z), s] as const).filter(([d]) => d > inner && d <= r).sort((a, b) => a[0] - b[0]);
    for (const [, [sx, sz, h]] of far) {
      const best = roadNear(world, sx, sz, (rx, rz) => {
        if (sight === 'waterfall' || sight === 'glacier') return Math.hypot(rx - sx, rz - sz) < reach && seen(rx, rz, sx, sz, h);
        const { bank, soft } = f.rivers.at(rx, rz, flow);
        return bank > 12 && bank < reach && !!soft === (sight === 'lake');
      });
      if (!best) continue;
      return sight === 'river' ? best : { ...best, yaw: Math.atan2(sx - best.x, sz - best.z) }; // drawn up to look at it
    }
  }
  return null;
}

/** Where travelling to island `id` starts: on its bridge (or its tunnel's way in, with `by` 'tunnel'), heading for it. Null if this world has not got it. */
export function isleStart(world: World, id: string, by: 'bridge' | 'tunnel' = 'bridge'): { x: number; z: number; yaw: number; h: number } | null {
  const isle = world.fields.isles.list.find((i) => i.id === id && i.links.length);
  if (!isle) return null;
  const l = isle.links.find((o) => (o.kind === 'tunnel') === (by === 'tunnel')) ?? isle.links[0];
  const k = 5; // 40 m on: past the junction with the coast road
  const s = l.s[k + 1] - l.s[k];
  const [dx, dz] = [(l.x[k + 1] - l.x[k]) / s, (l.z[k + 1] - l.z[k]) / s];
  return { x: l.x[k] - dz * LANE, z: l.z[k] + dx * LANE, yaw: Math.atan2(dx, dz), h: l.h[k] };
}

/** Where travelling to landscape `id` starts: on the road, a little way before it comes into view. Null if this world has not got it. */
export function wonderStart(world: World, id: string): { x: number; z: number; yaw: number } | null {
  const w = world.fields.wonders.list.find((o) => o.id === id);
  if (!w) return null;
  const [x, z] = world.fields.wonders.front(w);
  return roadNear(world, x, z, (rx, rz) => Math.hypot(rx - x, rz - z) > 130, [x, z]) ?? roadNear(world, x, z);
}

/** Where travelling to the skyway of city `kind` starts (of any that has one, if it is not given): on its way up, clear of the street. */
export function skywayStart(world: World, kind = ''): { x: number; z: number; yaw: number; h: number } | null {
  for (const c of world.fields.cities) {
    const s = (!kind || c.kind === kind) && skyway(c);
    if (!s) continue;
    const k = 6;
    const l = Math.hypot(s.x[k + 1] - s.x[k], s.z[k + 1] - s.z[k]);
    const [dx, dz] = [(s.x[k + 1] - s.x[k]) / l, (s.z[k + 1] - s.z[k]) / l];
    return { x: s.x[k] - dz * LANE, z: s.z[k] + dx * LANE, yaw: Math.atan2(dx, dz), h: c.level + s.h[k] };
  }
  return null;
}

/**
 * Where travelling to the city starts: the right lane of the expressway on stilts, at its middle, heading with the river
 * on the right and the ghats on the left, as in the concept art (h: the deck's height). Else the riverfront avenue.
 */
export function cityStart(world: World, kind: string): { x: number; z: number; yaw: number; h?: number } | null {
  const c = world.fields.cities.find((o) => o.kind === kind) ?? (kind === 'city' ? world.fields.cities[0] : null);
  if (!c) return null;
  const deck = world.buildings(c).deck();
  if (!deck) {
    // The riverfront avenue; with no river, a street in the middle.
    const rho = c.river ? c.arc + c.half + FRONT : Math.hypot(c.x - c.ox, c.z - c.oz);
    return roadNear(world, c.ox + Math.cos(c.beta + 0.02) * rho, c.oz + Math.sin(c.beta + 0.02) * rho, (x, z) => Math.hypot(x - c.x, z - c.z) < c.ring);
  }
  const k = Math.floor(deck.x.length * 0.25); // the yantra hangs over the river ~900 m ahead
  const l = Math.hypot(deck.x[k + 1] - deck.x[k - 1], deck.z[k + 1] - deck.z[k - 1]) || 1;
  let [dx, dz] = [(deck.x[k + 1] - deck.x[k - 1]) / l, (deck.z[k + 1] - deck.z[k - 1]) / l];
  if (-dz * (c.ox - deck.x[k]) + dx * (c.oz - deck.z[k]) < 0) [dx, dz] = [-dx, -dz]; // right of (dx, dz) is (-dz, dx): the river's side
  return { x: deck.x[k] - dz * laneOf(deck), z: deck.z[k] + dx * laneOf(deck), yaw: Math.atan2(dx, dz), h: deck.h[k] };
}
