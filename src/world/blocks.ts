// A city's buildings: a dense fabric between its streets in rows out from the river, thinning out and coming down over
// its outskirts to open land (see `urban`); tall havelis and palaces along the ghats; tenements with rooftop water tanks,
// stair rooms, wooden water towers and aerials, neon blade signs over the streets; Art Deco towers in setbacks crowned
// with temple spires, gathered downtown; mandirs among the houses (the Bebop-era concepts, art-src/concepts/
// prakashi-bebop-c*); temple spires on the riverfront; broadcast towers. Pure: decided once per world from the seed, the
// city and its streets, then handed out by area.
import { CHUNK } from './chunk.ts';
import { type City, FRONT, themeOf, urban, waters, within as inWater } from './cities.ts';
import { rand } from './hash.ts';
import { BODY, GATE, skyway } from './skyway.ts';
import { HIGHWAY_HALF, type Near, ROAD_HALF, type Road, RoadIndex } from './roads.ts';

/**
 * A box of a building: its middle, the way its front faces (local +z, toward the river), its size in metres, its foot
 * `y` m over the city's level, and a style: a 0–1 tone plus ROOM for a stair room on a roof (plain walls and a door),
 * TIER for a tower's upper tier (no shops), or ROOF for a pitched roof lying on the walls and out over them (h: its rise).
 */
export interface Block {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  h: number;
  y: number;
  style: number;
  out?: true; // stands outside the ring, on the land's own ground rather than the city's level
}
export const ROOM = 2;
export const TIER = 4;
export const ROOF = 6;

/** A temple spire (a shikhara) in scaffolding: its middle, the radius of its foot, its height, the way it faces. */
export interface Spire {
  x: number;
  z: number;
  r: number;
  h: number;
  yaw: number;
}

/** A palace on the ghats (the generated model): its middle, the way its front faces (toward the river), its height. */
export interface Palace {
  x: number;
  z: number;
  yaw: number;
  h: number;
}
/** The palace model's footprint per metre of its height: across its front, and deep. */
export const PALACE = { w: 0.57, d: 0.69 };

/**
 * A city's own landmark (drawn by city.ts by `kind`): its middle, its radius, the radius nothing is built within (a
 * square around it, open to the nearest street so it is seen from the road), the way it faces.
 */
export interface Landmark {
  kind: string;
  x: number;
  z: number;
  r: number;
  free: number;
  yaw: number;
}
// Per theme: the landmark, where it would stand (out from the arc's centre and across, in ring radii from the city's
// middle) and the radius it would like.
const LANDMARKS: Record<string, [string, number, number, number][]> = {
  indrapuri: [['dome', 0, 0, 44]],
  gulabgarh: [['solar', 0.42, 0.25, 56], ['dome', -0.1, -0.1, 30]],
  udyanapuri: [['glasshouse', 0, 0.05, 44]],
  himmarg: [['gompa', 0.1, 0, 40]],
  // These are pieces (things.ts), placed by towns.ts.
  kayalpuram: [['basilica', -0.19, -0.06, 30]],
  kurinji: [['kirk', -0.12, 0.1, 24]],
  lavanpur: [['clockpalace', -0.1, -0.12, 34]],
};

/** A broadcast tower: its foot, its height and the way its loudspeakers face. */
export interface Tower {
  x: number;
  z: number;
  h: number;
  yaw: number;
}

/**
 * A small thing on or by a building, drawn instanced by kind (city.ts): its place, its foot `y` m over the city's level,
 * the way it faces, a size `s` and its kind.
 */
export interface Prop {
  x: number;
  z: number;
  y: number;
  yaw: number;
  s: number;
  kind: number;
  out?: true; // as a Block's
}
export const TANK = 0; // a black plastic water tank on a roof
export const WATER_TOWER = 1; // an old wooden water tower on legs
export const AERIAL = 2;
export const DISH = 3;
export const SIGN = 4; // a neon blade sign out over the street, s m tall; its local +z points out from the wall
export const CROWN = 5; // a temple spire crowning a tower, s m the radius of its foot
export const MANDIR = 6; // a street temple, s m tall
export const DOME = 7; // a dome on a drum crowning a tower, s m the radius of its foot
export const GARDEN = 8; // trees and shrubs on a roof (or a tower's top), s a scale
export const PAD = 9; // a landing pad for drones on a tower's top, s m its radius
export const WINDCATCHER = 10; // a wind tower on a roof
export const FLAGS = 11; // a pole strung with prayer flags
export const STUPA = 12; // a whitewashed chorten, s m tall
export const TOMB = 13; // a domed pavilion on a plinth, s m tall
export const MAST = 14; // a tower's needle with red lights, s m the radius of its foot
export const SCREEN = 15; // a billboard screen on a tower's wall, s m tall; its local +z points out from the wall
export const LAUNDRY = 16; // a line of washing along a wall, s m long
export const CABLE = 17; // poles either side of a narrow street and a tangle of wires between, s m across
export const BUNTING = 18; // the same, strung with prayer flags
export const LAMP = 19; // a street lamp; its local +z points out over the road
export const POOL = 20; // the pool of light it throws on the road at night
export const CANOPY = 21; // a solar canopy over a wide street; its local +z runs along the street
export const POLE = 22; // a power pole and its wires to the next one, s m off along its local +z
export const DHABA = 23; // a roadside eatery, open to the road along its local +z
export const HUT = 24; // a round hut of the salt country, white walls painted round under a cone of thatch, s a scale
export const TORAN = 25; // a CABLE's poles and one line between them, hung all along with embroidered cloth
export const KINDS = 26;
export const APPROACH = 500; // m beyond the ring along the roads in that a city dresses: power lines, houses, a dhaba
/** Street shrines: solid, s m tall, their plinth reaching MANDIR_FOOT·s from the middle. */
export const SHRINES = [MANDIR, STUPA, TOMB];
/** What shows over the roofs from far off. */
export const TALL = [CROWN, MANDIR, DOME, STUPA, TOMB, MAST, PAD];
/** m a mandir's plinth reaches from its middle, per metre of its height. */
export const MANDIR_FOOT = 0.31;
/** Props a car cannot drive through: m each reaches from its middle, per unit of its size. */
export const FOOT: Record<number, number> = { [MANDIR]: MANDIR_FOOT, [STUPA]: MANDIR_FOOT, [TOMB]: MANDIR_FOOT, [DHABA]: 3.4, [HUT]: 2.6 };
/** The posts of a prop of `kind` and size s that stand in the street: x, z from its middle (turned by its yaw), radius
 * and height, m, as city.ts draws them. A car hits them. */
export function posts(kind: number, s: number): [number, number, number, number][] {
  if (kind === LAMP) return [[0, 0, 0.1, 7]];
  if (kind === POLE) return [[0, 0, 0.0038 * s, 0.21 * s]];
  if (kind === CABLE || kind === BUNTING || kind === TORAN) return [-0.5, 0.5].map((x) => [x * s, 0, 0.008 * s, 0.56 * s]);
  if (kind === CANOPY) return [[5.3, 6], [5.3, -6], [-5.3, 6], [-5.3, -6]].map(([x, z]) => [x, z, 0.14, 7.2]);
  return [];
}

const DEEP = 15; // m between rows of buildings, out from the river
const WIDE = 13; // m between buildings along a row
const FLOOR = 3.2; // m
const WALK = 2.5; // m of pavement between a street's asphalt and a building

export type Blocks = ReturnType<typeof makeBlocks>;

/** `streets()`: the city's roads. */
/** `roadsNear()`: the inland roads within APPROACH m of the ring: the city's streets, and the roads in. */
export function makeBlocks(seed: number, c: City, roadsNear: () => Road[]) {
  const streets = () => roadsNear().filter((r) => r.city);
  const OC = Math.hypot(c.x - c.ox, c.z - c.oz);
  /** The point at angle a (from beta) and radius rho about the river's centre. */
  const P = (a: number, rho: number): [number, number] => [c.ox + Math.cos(c.beta + a) * rho, c.oz + Math.sin(c.beta + a) * rho];
  /** Facing the river from angle a: local +z toward the river's centre. */
  const facing = (a: number) => Math.atan2(-Math.cos(c.beta + a), -Math.sin(c.beta + a));
  /** World point of local (lx, lz) on something at (x, z) turned by yaw (as the shaders turn it: local +z to (sin, cos)). */
  const to = (x: number, z: number, yaw: number, lx: number, lz: number): [number, number] => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z + lz * Math.cos(yaw) - lx * Math.sin(yaw)];

  const th = themeOf(c);
  function make() {
    const index = new RoadIndex(streets(), true); // the expressway's ramps cross the riverfront rows
    const near: Near = { d: 0, h: 0 };
    // m from the asphalt's edge to (x, z)
    const clear = (x: number, z: number) => index.near(x, z, near).d - ROAD_HALF;
    const below = new RoadIndex(streets().filter((r) => !r.span), true); // without the skyway: things may stand under it
    const street = (x: number, z: number) => below.near(x, z, near).d - ROAD_HALF;
    const inside = (x: number, z: number, foot: number) => Math.hypot(x - c.x, z - c.z) < c.ring - HIGHWAY_HALF - WALK - foot;
    // Nothing is built in or right beside the city's canals, lakes and well.
    const pools = waters(c);
    const wet = (x: number, z: number, foot: number) => pools.some((w) => inWater(c, w, x, z) > -foot - 6);
    // Spires on the riverfront, spread along the river, right behind the ghats.
    const spires: Spire[] = [];
    const count = th.old ? Math.round((2 * c.span * c.arc) / 320) : 0;
    for (let k = 0; k < count; k++) {
      const r = (s: number) => rand(seed, k, s, 95);
      const a = c.span * (-0.85 + (1.7 * (k + 0.5 + (r(1) - 0.5) * 0.5)) / count);
      const foot = 13 + r(2) * 5;
      const [x, z] = P(a, c.arc + c.half + 5 + foot);
      spires.push({ x, z, r: foot, h: 60 + r(3) * 40, yaw: facing(a) }); // they rise far over the city, as in the concepts
    }
    // Broadcast towers: one out on the far bank's sand, three among the streets.
    const towers: Tower[] = [];
    for (const [a, rho, h] of !th.old ? [] : [[0.05, c.arc - c.half - 150, 120], [-0.28, c.arc + c.half + 330, 90], [0.3, c.arc + c.half + 520, 100], [0.08, c.arc + c.half + 1100, 110]]) {
      const [x, z] = P(a, rho);
      if (inside(x, z, 10) && clear(x, z) > 12) towers.push({ x, z, h, yaw: facing(a) });
    }

    // The city's own landmarks, each in the middle of a block near where it is wanted: the spot furthest from any street.
    const landmarks: Landmark[] = [];
    for (const [kind, out, across, want] of LANDMARKS[c.kind] ?? []) {
      const [wx, wz] = [c.x + c.ring * (out * Math.cos(c.beta) - across * Math.sin(c.beta)), c.z + c.ring * (out * Math.sin(c.beta) + across * Math.cos(c.beta))];
      let best = [wx, wz, -Infinity];
      for (let i = -6; i <= 6; i++) {
        for (let j = -6; j <= 6; j++) {
          if (wet(wx + i * 25, wz + j * 25, want)) continue;
          const room = Math.min(clear(wx + i * 25, wz + j * 25), 120) - Math.hypot(i, j); // nearer where it is wanted, all else equal (out where the streets give out, no street is near)
          if (room > best[2]) best = [wx + i * 25, wz + j * 25, room];
        }
      }
      const room = Math.min(clear(best[0], best[1]), want + 30); // m to the nearest street's edge
      const r = Math.min(want, room - 4);
      // Built up no nearer than a little past that street's edge: the row along it goes, the row across it stays.
      if (r > 15) landmarks.push({ kind, x: best[0], z: best[1], r, free: room + 6, yaw: Math.atan2(c.ox - best[0], c.oz - best[1]) });
    }
    // The city's skyway: its towers and its gate stand clear of everything, and nothing under it reaches up to it.
    const sky0 = skyway(c);
    const taken = (x: number, z: number, foot: number) =>
      landmarks.some((l) => Math.hypot(l.x - x, l.z - z) < l.free + foot) ||
      !!sky0?.towers.some((t) => Math.hypot(t.x - x, t.z - z) < BODY + 6 + foot) ||
      (!!sky0?.gate && Math.hypot(sky0.gate.x - x, sky0.gate.z - z) < Math.hypot(GATE.across, GATE.along) + 1 + foot);
    /** Would something `h` m tall at (x, z) reach the skyway? */
    const reaches = (x: number, z: number, foot: number, h: number) => !!sky0?.x.some((sx, k) => h > sky0.h[k] - 3 && Math.hypot(sx - x, sky0.z[k] - z) < foot + ROAD_HALF + 3);

    // A walled city: the wall follows a circle about the middle, as arcs (from and to, radians) between the streets it
    // opens for (and whatever else stands in its way); nothing is built against it.
    const WALL = th.wall * c.ring;
    const walls: [number, number][] = [];
    if (WALL) {
      const n = Math.round((2 * Math.PI * WALL) / 3);
      const shut = (k: number) => {
        const t = (k * 2 * Math.PI) / n;
        const [x, z] = [c.x + Math.cos(t) * WALL, c.z + Math.sin(t) * WALL];
        return clear(x, z) > 2.6 && !wet(x, z, 2) && !taken(x, z, 2);
      };
      const first = Array.from({ length: n }, (_, k) => k).find((k) => !shut(k)) ?? 0; // begin at an opening
      for (let k = first, from = -1; k <= first + n; k++) {
        if (shut(k) && k < first + n) from = from < 0 ? k : from;
        else if (from >= 0) {
          if (k - from > 3) walls.push([(from * 2 * Math.PI) / n, ((k - 1) * 2 * Math.PI) / n]);
          from = -1;
        }
      }
    }
    const walled = (x: number, z: number, foot: number) => WALL > 0 && Math.abs(Math.hypot(x - c.x, z - c.z) - WALL) < foot + 2.5;

    const blocks = new Map<string, Block[]>();
    const props = new Map<string, Prop[]>();
    const put = <T extends { x: number; z: number }>(into: Map<string, T[]>, t: T) => {
      const key = `${Math.floor(t.x / CHUNK)},${Math.floor(t.z / CHUNK)}`;
      const list = into.get(key);
      if (list) list.push(t);
      else into.set(key, [t]);
    };
    const palaces: Palace[] = [];

    /** Building `b`, under a pitched roof if `tiled`; `u` (0–1): how steep. */
    const raise = (b: Block, tiled: boolean, u: number) => {
      put(blocks, b);
      if (tiled) put(blocks, { ...b, w: b.w + 1, d: b.d + 1, h: (Math.min(b.w, b.d) / 2 + 0.5) * (0.52 + 0.2 * u), y: b.y + b.h, style: b.style + ROOF });
    };

    const all = roadsNear();
    const every = new RoadIndex(all, true);
    const open = (x: number, z: number) => every.near(x, z, near).d - ROAD_HALF; // m from any asphalt

    // Street furniture: a lamp every 44 m along the streets, by turns on either side, each with its pool of light;
    // midway between lamps, what this city strings across its narrow streets (cables, prayer flags) or roofs its wide
    // ones with (solar canopies).
    streets().forEach((r, n) => {
      if (r.deck) return;
      const lengths = r.x.map((x, k) => (k ? Math.hypot(x - r.x[k - 1], r.z[k] - r.z[k - 1]) : 0));
      const total = lengths.reduce((a, b) => a + b, 0);
      /** The point s m along the street, and its direction there. */
      const at = (s: number) => {
        let k = 1;
        while (k + 1 < r.x.length && s > lengths[k]) s -= lengths[k++];
        const l = lengths[k] || 1;
        const [dx, dz] = [(r.x[k] - r.x[k - 1]) / l, (r.z[k] - r.z[k - 1]) / l];
        return [r.x[k - 1] + dx * s, r.z[k - 1] + dz * s, dx, dz];
      };
      for (let s = 22, i = 0; s < total - 12; s += 44, i++) {
        const [x, z, dx, dz] = at(s);
        if (urban(c, x, z) < 0.03 && i % 2) continue; // fewer out in the open land
        const side = (i + n) % 2 ? 1 : -1;
        const [nx, nz] = [-dz * side, dx * side]; // out from the street, on the lamp's side
        if (open(x + nx * (r.half + 1), z + nz * (r.half + 1)) < 0.6) continue; // another road joins here at a slant
        put(props, { x: x + nx * (r.half + 1), z: z + nz * (r.half + 1), y: 0, yaw: Math.atan2(-nx, -nz), s: 1, kind: LAMP });
        put(props, { x: x + nx * (r.half - 1.8), z: z + nz * (r.half - 1.8), y: 0.07, yaw: 0, s: 1, kind: POOL });
        if (s + 22 > total - 12) continue;
        const [hx, hz, ex, ez] = at(s + 22);
        const dense = urban(c, hx, hz);
        if (th.span >= 0 && r.half < ROAD_HALF && dense > 0.55 && rand(seed, n, i, 120) < th.spans) put(props, { x: hx, z: hz, y: 0, yaw: Math.atan2(ex, ez), s: 2 * (r.half + WALK + 0.4), kind: th.span });
        if (th.canopy && r.half === ROAD_HALF && dense > 0.6 && i % 2 === 0) put(props, { x: hx, z: hz, y: 0, yaw: Math.atan2(ex, ez), s: 1, kind: CANOPY });
      }
    });

    // The roads in (the concepts' C5, the city starting from the fields): power lines along them, low houses beside
    // them, more of them nearer the city, and on some a dhaba. All outside the ring, on the land's own ground.
    all.forEach((r, n) => {
      if (r.city || r.pass) return;
      const poles: [number, number][] = [];
      let fed = false;
      for (let k = 1; k + 1 < r.x.length; k++) {
        const out = Math.hypot(r.x[k] - c.x, r.z[k] - c.z) - c.ring;
        if (out < 45 || out > APPROACH) continue;
        const l = Math.hypot(r.x[k + 1] - r.x[k - 1], r.z[k + 1] - r.z[k - 1]) || 1;
        const [nx, nz] = [-(r.z[k + 1] - r.z[k - 1]) / l, (r.x[k + 1] - r.x[k - 1]) / l];
        const roll = (salt: number) => rand(seed, n * 4096 + k, salt, 130);
        const beside = (side: number, off: number): [number, number] => [r.x[k] + nx * side * off, r.z[k] + nz * side * off];
        if (k % 5 === 0 && open(...beside(1, r.half + 4.5)) > 2) poles.push(beside(1, r.half + 4.5));
        if (k % 7 === 3 && out < 480 && roll(1) < 0.75 - out / 800) {
          const side = roll(2) < 0.5 ? 1 : -1;
          const [w, d] = [7 + roll(3) * 4, 6 + roll(4) * 3];
          const [x, z] = beside(side, r.half + 9 + d / 2 + roll(5) * 5);
          if (open(x, z) <= Math.hypot(w, d) / 2 + 3) continue;
          const yaw = Math.atan2(-nx * side, -nz * side);
          if (roll(9) < th.huts) put(props, { x, z, y: 0, yaw, s: 0.9 + 0.3 * roll(10), kind: HUT, out: true });
          else raise({ x, z, yaw, w, d, h: (1 + Math.floor(roll(6) * 1.7)) * FLOOR + 0.6, y: 0, style: roll(7), out: true }, roll(9) < th.tiled, roll(10));
        }
        if (!fed && k % 7 === 6 && out > 90 && out < 300 && roll(8) < 0.3) {
          const [x, z] = beside(-1, r.half + 9);
          if (open(x, z) < 8) continue;
          fed = true;
          put(props, { x, z, y: 0, yaw: Math.atan2(nx, nz), s: 1, kind: DHABA, out: true });
        }
      }
      // Each pole carries its wires to the next (the last, back to the one before); none across a gap.
      poles.forEach((p, i) => {
        const q = [poles[i + 1], poles[i - 1]].find((o) => o && Math.hypot(o[0] - p[0], o[1] - p[1]) < 60);
        if (q) put(props, { x: p[0], z: p[1], y: 0, yaw: Math.atan2(q[0] - p[0], q[1] - p[1]), s: Math.hypot(q[0] - p[0], q[1] - p[1]), kind: POLE, out: true });
      });
    });

    // Downtown, a little inland of the city's middle: Art Deco towers in setbacks, each crowned with a temple spire.
    const sky: { x: number; z: number; foot: number }[] = [];
    for (let k = 0; k < th.towers; k++) {
      const r = (s: number) => rand(seed, k, s, 110);
      const out = 700 * Math.sqrt(r(1));
      const t = r(2) * Math.PI * 2;
      const [x, z] = [c.x + Math.cos(t) * out + Math.cos(c.beta) * 250, c.z + Math.sin(t) * out + Math.sin(c.beta) * 250];
      const [w, d] = [16 + r(3) * 10, 16 + r(4) * 10];
      const foot = Math.hypot(w, d) / 2;
      const floors = 14 + Math.floor(r(6) * r(7) * th.tall);
      if (urban(c, x, z) < 0.85 || !inside(x, z, foot) || street(x, z) < WALK + foot || reaches(x, z, foot, (floors + 6) * FLOOR) || sky.some((o) => Math.hypot(o.x - x, o.z - z) < o.foot + foot + 24)) continue;
      if (spires.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 10 + foot) || towers.some((o) => Math.hypot(o.x - x, o.z - z) < 16 + foot) || taken(x, z, foot) || wet(x, z, foot) || walled(x, z, foot)) continue;
      sky.push({ x, z, foot });
      const yaw = Math.atan2(c.ox - x, c.oz - z) + (r(5) - 0.5) * 0.2; // more or less toward the river
      const style = 0.45 + r(8) * 0.47; // cream, brick, indigo wash, concrete: not the soot of the outskirts
      // Three setbacks, narrowing, and the spire on the last.
      let y = 0;
      for (const [s, share, tier] of [[1, 0.48, 0], [0.78, 0.3, TIER], [0.56, 0.22, TIER]]) {
        const h = Math.max(2, Math.round(floors * share)) * FLOOR + 0.6;
        put(blocks, { x, z, yaw, w: w * s, d: d * s, h, y, style: style + tier });
        y += h;
      }
      if (th.crown >= 0) put(props, { x, z, y, yaw, s: 0.4 * 0.56 * Math.min(w, d), kind: th.crown });
      if (r(10) < th.screens) {
        const [sx, sz] = to(x, z, yaw, 0, d / 2 + 0.3); // a billboard screen on its front, over the streets
        put(props, { x: sx, z: sz, y: Math.max(2, Math.round(floors * 0.48)) * FLOOR * 0.45, yaw, s: 7 + r(11) * 6, kind: SCREEN });
      }
      if (r(9) < 0.5 * th.tanks) {
        const [tx, tz] = to(x, z, yaw, w * 0.36, d * 0.3); // a water tower on the first setback
        put(props, { x: tx, z: tz, y: Math.max(2, Math.round(floors * 0.48)) * FLOOR + 0.6, yaw, s: 1, kind: WATER_TOWER });
      }
    }

    for (let i = 0; ; i++) {
      const rho = c.arc + c.half + 3 + DEEP / 2 + i * DEEP; // the first row stands on the ghats' top, behind a 3 m walk
      if (rho > OC + c.ring) break;
      const step = WIDE / rho;
      const reach = Math.ceil(Math.asin(Math.min(1, c.ring / OC)) / step) + 1;
      for (let j = -reach; j < reach; j++) {
        const r = (s: number) => rand(seed, i, j, 100 + s);
        const a = (j + 0.5 + (r(1) - 0.5) * 0.15) * step;
        const [x, z] = P(a, rho);
        const u = urban(c, x, z);
        const riverfront = th.old && i === 0 && Math.abs(a) < c.span;
        if (u < 0.03 && !riverfront) continue;
        if (rho < c.arc + c.half + FRONT && Math.abs(a) < th.quay * c.span) continue; // the quay lies open to the water
        const small = riverfront ? 1 : 0.75 + 0.25 * u; // houses in the outskirts are smaller
        const w = (8 + r(2) * 3.5) * small; // along the row
        const d = (9 + r(3) * 4.5) * small; // out from the river
        const foot = Math.hypot(w, d) / 2;
        // Courtyards and gaps: a few in the old city, more and more of them out toward open land.
        if (!riverfront && r(4) > 0.94 * (0.1 + 0.9 * u)) continue;
        if (!inside(x, z, foot) || street(x, z) < WALK + foot || reaches(x, z, foot, 9 * FLOOR * Math.max(1, th.floors))) continue;
        if (spires.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 6 + foot) || towers.some((t) => Math.hypot(t.x - x, t.z - z) < 14 + foot)) continue;
        if (sky.some((s) => Math.hypot(s.x - x, s.z - z) < s.foot + foot + 3) || taken(x, z, foot) || wet(x, z, foot) || walled(x, z, foot)) continue;
        const yaw = facing(a);
        // The riverfront along the river is palaces, 18 to 20 m tall so they fit the row's cells.
        if (riverfront) {
          palaces.push({ x, z, yaw, h: 18 + r(10) * 2 });
          continue;
        }
        // Now and then a mandir in the old city, its spire over the roofs.
        if (u > 0.55 && r(38) < th.shrines) {
          put(props, { x, z, y: 0, yaw, s: Math.min(w, d) / (2 * MANDIR_FOOT), kind: th.shrine });
          continue;
        }
        // Round huts out where the salt country's towns thin out.
        if (u < 0.5 && r(47) < th.huts) {
          put(props, { x, z, y: 0, yaw: yaw + (r(48) - 0.5) * 2, s: 0.85 + r(49) * 0.35, kind: HUT });
          continue;
        }
        // Tall havelis by the ghats; further out three to eight floors, coming down to one or two in the outskirts. The
        // old city by the river is sandstone, ochre, rose and cream (tones under 0.6); brick, indigo wash, concrete, soot
        // and neon further out.
        const floors = th.old && i < 2 ? 5 + Math.floor(r(5) * 5) : Math.max(1, Math.round((1 + 5 * u) * (0.55 + 0.9 * r(6)) * th.floors));
        const h = floors * FLOOR + 0.6;
        const style = th.old && i < 8 ? r(8) * 0.6 : r(8);
        const tiled = r(47) < th.tiled;
        raise({ x, z, yaw, w, d, h, y: 0, style }, tiled, r(48));

        // A flat roof: a stair room, water tanks, now and then a wooden water tower, an aerial, a dish.
        const corner = (k: number, inset: number): [number, number] => to(x, z, yaw, (k & 1 ? 1 : -1) * (w / 2 - inset), (k & 2 ? 1 : -1) * (d / 2 - inset));
        const first = Math.floor(r(11) * 4);
        if (!tiled && floors >= 2 && r(12) < 0.55) {
          const [rx, rz] = corner(first, 1.9);
          put(blocks, { x: rx, z: rz, yaw, w: 2.8, d: 3.4, h: 2.6, y: h, style: style + ROOM });
          if (r(13) < 0.4) put(props, { x: rx, z: rz, y: h + 2.6, yaw, s: 0.9, kind: TANK });
        }
        const tanks = !tiled && r(14) < 0.8 * th.tanks ? 1 + Math.floor(r(15) * 1.6) : 0;
        for (let k = 1; k <= tanks; k++) {
          const [tx, tz] = corner(first + k, 1.4);
          put(props, { x: tx, z: tz, y: h, yaw: r(15 + k) * 6.28, s: 0.85 + r(18 + k) * 0.4, kind: TANK });
        }
        if (!tiled && floors >= 5 && r(22) < 0.22 * th.tanks) {
          const [tx, tz] = to(x, z, yaw, (r(23) - 0.5) * (w - 4), (r(24) - 0.5) * (d - 4));
          put(props, { x: tx, z: tz, y: h, yaw, s: 0.9 + r(25) * 0.3, kind: WATER_TOWER });
        }
        if (!tiled && th.roof >= 0 && r(39) < th.roofs) {
          const [gx, gz] = to(x, z, yaw, (r(40) - 0.5) * (w - 5), (r(41) - 0.5) * (d - 5));
          put(props, { x: gx, z: gz, y: h, yaw: r(42) * 6.28, s: 0.8 + r(43) * 0.5, kind: th.roof });
        }
        if (!tiled && r(26) < 0.35 * th.tanks) {
          const [ax, az] = to(x, z, yaw, (r(27) - 0.5) * w * 0.8, (r(28) - 0.5) * d * 0.8);
          put(props, { x: ax, z: az, y: h, yaw: r(29) * 6.28, s: 0.7 + r(30) * 0.7, kind: AERIAL });
        }
        if (!tiled && r(31) < 0.2 * th.tanks) {
          const [ax, az] = corner(first + 3, 0.9);
          put(props, { x: ax, z: az, y: h, yaw: r(32) * 6.28, s: 0.8 + r(33) * 0.5, kind: DISH });
        }
        // A neon blade sign out over a street, on a wall that fronts one: more of them toward the middle.
        const hung = r(44) < th.laundry; // washing in place of a sign
        if (floors >= 2 && (hung || r(34) < (0.15 + 0.35 * u) * th.signs)) {
          const start = Math.floor(r(35) * 4);
          for (let k = 0; k < 4; k++) {
            const f = (start + k) % 4; // the walls: front, right, back, left
            const [nx, nz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][f];
            const half = nx ? w / 2 : d / 2;
            const [px, pz] = to(x, z, yaw, nx * (half + 1.5), nz * (half + 1.5));
            if (clear(px, pz) > 5) continue;
            const along = (r(36) - 0.5) * ((nx ? d : w) - 2);
            const [sx, sz] = to(x, z, yaw, nx * (half + 0.55) - nz * along, nz * (half + 0.55) + nx * along);
            const turn = yaw + [0, Math.PI / 2, Math.PI, -Math.PI / 2][f];
            if (hung) put(props, { x: sx, z: sz, y: 3.4 + Math.floor(r(45) * Math.min(3, floors - 1)) * FLOOR, yaw: turn, s: Math.min((nx ? d : w) - 2, 4 + r(46) * 3), kind: LAUNDRY });
            else put(props, { x: sx, z: sz, y: 3.6, yaw: turn, s: Math.min(h - 4.4, 3 + r(37) * 7), kind: SIGN });
            break;
          }
        }
      }
    }
    return { blocks, props, spires, towers, palaces, landmarks, walls, wallAt: WALL };
  }
  let made: ReturnType<typeof make> | null = null;
  const get = () => (made ??= make());
  /** What `into` holds whose middles are in [x0, x1) × [z0, z1). */
  const within = <T extends { x: number; z: number }>(into: Map<string, T[]>, x0: number, z0: number, x1: number, z1: number): T[] => {
    const reach = c.ring + APPROACH + 60;
    if (x1 < c.x - reach || x0 > c.x + reach || z1 < c.z - reach || z0 > c.z + reach) return [];
    const out: T[] = [];
    for (let i = Math.floor(x0 / CHUNK); i <= Math.floor((x1 - 1e-6) / CHUNK); i++) {
      for (let j = Math.floor(z0 / CHUNK); j <= Math.floor((z1 - 1e-6) / CHUNK); j++) {
        for (const b of into.get(`${i},${j}`) ?? []) if (b.x >= x0 && b.x < x1 && b.z >= z0 && b.z < z1) out.push(b);
      }
    }
    return out;
  };

  return {
    /** Buildings' boxes whose middles are in [x0, x1) × [z0, z1). */
    blocks: (x0: number, z0: number, x1: number, z1: number): Block[] => within(get().blocks, x0, z0, x1, z1),
    /** Props whose middles are in [x0, x1) × [z0, z1). */
    props: (x0: number, z0: number, x1: number, z1: number): Prop[] => within(get().props, x0, z0, x1, z1),
    spires: () => get().spires,
    towers: () => get().towers,
    palaces: () => get().palaces,
    landmarks: () => get().landmarks,
    /** A walled city's wall: its radius about the middle, and the arcs of it that stand. */
    wall: () => ({ radius: get().wallAt, arcs: get().walls }),
    /** The expressway on stilts, if the city has one. */
    deck: () => streets().find((r) => r.deck && !r.span) ?? null,
  };
}
