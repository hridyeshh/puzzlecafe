// The shapes of what stands in the landscapes by the cities (world/wonderland.ts places them): rocks, boats, houses, trees.
// One per kind, its foot at the origin (a boat's or an iceberg's waterline) and its front toward +z, sized in metres.
import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { MOSS, MUD, ROCK, SAND, SNOW, STRATA, STRAW } from './groundlayers.ts';
import { ends, gable, leaves } from './landmarkpieces.ts';
import { CLOTH, DRIFT, FLUTTER, type Look, PAINT, PANE, PLANK, RIDE, SPIN, Shape, TIN, VAST, WIRE, arch } from './shape.ts';
import { mulberry32 } from './world/hash.ts';

const [STONE, PLASTER, THATCH, EARTH, MOSSY, FROST, BANDED] = [ROCK, SAND, STRAW, MUD, MOSS, SNOW, STRATA].map((layer) => layer + 1);
const WHITE = 0xefebe0;
const TIMBER = 0x6d5440;
const DARK = 0x1c1a18;
const STEEL = 0x8c9196;
const RED = 0xa83226;
const BULB = 0xffd28a;
const LEAF = [0x3b5a27, 0x4a6b2d, 0x2f4a22];

const sat = (x: number) => Math.min(1, Math.max(0, x));
const S = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** From colour a to b. */
function blend(a: number, b: number, t: number): number {
  const k = sat(t);
  const mix = (n: number) => Math.round(((a >> n) & 255) * (1 - k) + ((b >> n) & 255) * k) << n;
  return mix(16) | mix(8) | mix(0);
}
const simplex = new SimplexNoise({ random: mulberry32(54) });
/** −1 to 1, `size` m from one swell to the next. */
function rough(x: number, y: number, z: number, size: number): number {
  let [sum, a, f] = [0, 0.58, 1 / size];
  for (let k = 0; k < 3; k++, a *= 0.5, f *= 2.13) sum += a * simplex.noise3d(x * f + k * 19, y * f, z * f - k * 7);
  return sum;
}

// ---------- rocks

type Hue = NonNullable<Look['hue']>;
interface Mass {
  high: number;
  foot?: number; // the height it starts at, under the ground or the water
  /** m from its axis to its side, `t` (0–1) of the way up, `a` round from its front. */
  out(t: number, a: number): number;
  hue: Hue;
  jag?: number; // m its sides are broken in and out,
  grain?: number; // this far apart,
  tall?: number; // and how much farther apart up than across: the higher, the more fluted
  jointed?: true; // broken by cracks, blocks standing out between them, not swelling and sinking softly
  crown?: number; // m its top is higher in the middle than at its rim
  sides?: number;
  rings?: number;
  skin?: number;
}
type Side = (t: number, a: number) => [number, number, number];
/** A rock about its axis at (x, z); returns where its side is, `t` of the way up toward `a`. */
function mass(s: Shape, m: Mass, x = 0, z = 0): Side {
  const { high, foot = -6, jag = 2, grain = 12, tall = 2.5, jointed, crown = 1.5, sides = 32, rings = 22, skin = STONE } = m;
  const at: Side = (t, a) => {
    const r0 = m.out(t, a);
    const h = foot + t * (high - foot);
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const n = rough(sx * r0 + x * 3.1, h / tall + x, sz * r0 + z * 3.1, grain);
    const r = Math.max(0.15, r0 + jag * Math.min(1, r0 / (jag * 3)) * (jointed ? 2.6 * Math.sqrt(Math.abs(n)) - 1.5 : n));
    return [x + sx * r, h, z + sz * r];
  };
  const [position, index]: [number[], number[]] = [[], []];
  const row = (n: number, ring: (a: number) => [number, number, number]) => {
    const base = position.length / 3;
    for (let k = 0; k < sides; k++) position.push(...ring((k / sides) * Math.PI * 2));
    for (let k = 0; n > 0 && k < sides; k++) {
      const [a, b] = [base - sides + k, base - sides + ((k + 1) % sides)];
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  };
  for (let n = 0; n <= rings; n++) row(n, (a) => at(1 - (1 - n / rings) ** 1.4, a)); // closer together toward its head, where it rounds off
  // Its top, from a rim of its own, so that the edge is sharp.
  for (let n = 0; n <= 4; n++) {
    const q = 1 - n / 4;
    row(n, (a) => {
      const [px, py, pz] = at(1, a);
      const [qx, qz] = [x + (px - x) * q, z + (pz - z) * q];
      return [qx, py + crown * (1 - q * q) + (n === 0 ? 0 : jag * 0.3 * rough(qx, 50, qz, grain * 0.7)), qz];
    });
  }
  s.add(solid(position, index), 0, 0, 0, 0, { skin: high > 15 ? skin + VAST : skin, hue: m.hue });
  return at;
}
function solid(position: number[], index?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  if (index) g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** The outline of a block w by d m with rounded corners, as m from its middle; `square`: 2 an oval, 8 nearly a box. */
const block = (w: number, d: number, square = 5) => (a: number) => (Math.abs((Math.sin(a) * 2) / w) ** square + Math.abs((Math.cos(a) * 2) / d) ** square) ** (-1 / square);
/** An outline that swells and shrinks `n` times round. */
const lobed = (r: number, n: number, deep: number, turn = 0) => (a: number) => r * (1 + deep * Math.cos(n * a + turn) + deep * 0.6 * Math.cos((n + 2) * a + turn * 2.3));
/** Beds of two colours one over the other, and dark streaks down them. */
const beds = (light: number, deep: number, streak: number, thick = 8, top = light): Hue => (x, y, z, up) => {
  const bed = blend(deep, light, 0.5 + 1.1 * rough(x * 0.05, y, z * 0.05, thick));
  const run = S(0.12, 0.42, rough(x, y * 0.12, z, 7)) * (1 - S(0.4, 0.7, up));
  return blend(blend(bed, streak, run * 0.75), top, S(0.6, 0.85, up));
};
const REDBEDS = beds(0xc06d42, 0x99472a, 0x63291b, 10, 0xb9693f);
const ROSEBEDS = beds(0xcf976c, 0xa9623f, 0x713a29, 13, 0xd2a078);
const GRANITE = beds(0xbfb2a4, 0x958a7f, 0x5d5751, 30, 0xb5aca0);
/** Limestone in the wet: grey with rust and white running down it, green wherever a leaf can hold. */
const KARST: Hue = (x, y, z, up) => {
  const run = rough(x, y * 0.14, z, 8);
  const bare = blend(blend(0x8d9089, 0x5a5e5a, S(0, 0.4, run)), run < -0.18 ? 0xb99c6d : 0xc9c6b8, S(-0.12, -0.45, run) * 0.8);
  return blend(blend(bare, 0x3c5a28, S(0.3, 0.5, up + 0.16 * rough(x, y, z, 9))), 0x3b3c36, S(3.2, 1.4, y) * 0.8);
};
/** A clump of leaves, `r` m. */
const clump = (s: Shape, k: number, x: number, y: number, z: number, r: number) => s.add(new THREE.IcosahedronGeometry(r, 0), LEAF[k % 3], x, y + r * 0.25, z, { skin: MOSSY, turn: [k, k * 2, k * 3], scale: [1.1, 0.8, 1.1] });
/** `n` spots on a rock about (x, z) where a plant can hold: `tops` of them on its head, the rest down its side to `low`. */
function holds(side: Side, n: number, tops: number, low: number, x = 0, z = 0): [number, number, number, boolean][] {
  return Array.from({ length: n }, (_, k) => {
    const top = k < n * tops;
    const [px, py, pz] = side(top ? 0.98 : low + (0.96 - low) * ((k * 0.618) % 1), k * 2.39996);
    const q = top ? Math.sqrt((k + 0.4) / (n * tops)) * 0.95 : 1;
    return [x + (px - x) * q, py, z + (pz - z) * q, top];
  });
}
/** A dark pine `h` m high. */
const pine = (s: Shape, x: number, y: number, z: number, h: number) => {
  for (const [r, up, tall] of [[0.24, 0.08, 0.5], [0.19, 0.34, 0.42], [0.12, 0.62, 0.4]]) s.add(new THREE.ConeGeometry(r * h, tall * h, 6, 1, true), up > 0.3 ? 0x2c4527 : 0x243a22, x, y + (up + tall / 2) * h, z, { turn: [0, x + up, 0], skin: MOSSY });
};
/** A boulder. */
function boulder(s: Shape, r: number, x: number, y: number, z: number, hue: Hue, flat = 0.8, skin = STONE) {
  const g = new THREE.SphereGeometry(r, 12, 8);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [a, b, c] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.24 * rough(a + x * 5, b + y, c + z * 5, r * 1.5);
    p.setXYZ(i, a * k, b * k * flat, c * k);
  }
  g.computeVertexNormals();
  s.add(g, 0, x, y, z, { skin, hue });
}
/** A round limb from a to b, `ra` and `rb` m thick at its ends. */
function limb(s: Shape, a: [number, number, number], b: [number, number, number], ra: number, rb: number, hex: number, look: Look = {}) {
  const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const g = new THREE.CylinderGeometry(rb, ra, p.distanceTo(q) + rb, 6, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
  s.add(g, hex, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, look);
}
/** A stone tube along a line in the plane of its front, `r` m thick at t. */
function tube(s: Shape, along: (t: number) => [number, number], r: (t: number) => number, hue: Hue, jag: number, rings = 26, sides = 14) {
  const [position, index]: [number[], number[]] = [[], []];
  for (let n = 0; n <= rings; n++) {
    const t = n / rings;
    const [[x, y], [px, py], [qx, qy]] = [along(t), along(t - 0.01), along(t + 0.01)];
    const long = Math.hypot(qx - px, qy - py);
    const [nx, ny] = [-(qy - py) / long, (qx - px) / long];
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const [across, z] = [Math.cos(a) * r(t), Math.sin(a) * r(t) * 0.8];
      const q = 1 + (jag * rough(x + nx * across, (y + ny * across) * 0.6, z, 5)) / r(t);
      position.push(x + nx * across * q, y + ny * across * q, z * q);
      if (n === 0) continue;
      const [b, c] = [(n - 1) * sides + k, (n - 1) * sides + ((k + 1) % sides)];
      index.push(b, c, b + sides, c, c + sides, b + sides);
    }
  }
  s.add(solid(position, index), 0, 0, 0, 0, { skin: STONE, hue });
}
/** Six-sided columns of basalt, `r` m to their corners, from `foot` up to `top(x, z)`, over a patch wherever that is a number. */
function basalt(s: Shape, w: number, d: number, r: number, foot: number, top: (x: number, z: number) => number) {
  const [dx, dz] = [r * 1.74, r * 1.5];
  for (let j = -Math.ceil(d / dz); j <= d / dz; j++) {
    for (let i = -Math.ceil(w / dx); i <= w / dx; i++) {
      const [x, z] = [(i + (j & 1) / 2) * dx, j * dz];
      const h = top(x, z);
      if (Number.isFinite(h)) s.add(new THREE.CylinderGeometry(r, r, h - foot, 6, 1), blend(0x55524f, 0x37363a, 0.5 + 0.7 * Math.sin(i * 7.3 + j * 3.1)), x, (h + foot) / 2, z, { skin: STONE });
    }
  }
}
/** Umbrella stones: [x, z, how high, how wide]. */
function hoodoos(list: number[][]): Shape {
  const s = new Shape();
  const clay = beds(0xb9ab98, 0x8c8078, 0x6a605c, 1.6, 0xb9ab98);
  for (const [x, z, high, wide] of list) {
    mass(s, { high, foot: -0.8, out: (t, a) => wide * (1.35 - 0.85 * S(0, 0.4, t) + 0.12 * Math.cos(3 * a + x) + 0.1 * S(0.8, 1, t)), hue: clay, jag: 0.35, grain: 1.4, tall: 1.6, crown: 0.1, sides: 14, rings: 9, skin: EARTH }, x, z);
    boulder(s, wide * 1.65, x + wide * 0.12, high + wide * 0.22, z, (a, b, c, up) => blend(0x6b4f40, 0x8a6a55, up * 0.6 + 0.4 * rough(a, b, c, 1.5)), 0.36);
  }
  return s;
}
/** Stone pillars with pines on their heads: [x, z, how high, m to their sides]. */
function pillars(list: number[][]): Shape {
  const s = new Shape();
  const stone: Hue = (x, y, z, up) => {
    const bed = blend(0x8b7a66, 0xb5a58c, 0.5 + 1.2 * rough(x * 0.04, y, z * 0.04, 6));
    const run = S(0.05, 0.4, rough(x, y * 0.15, z, 6));
    return blend(blend(bed, 0x57503f, run * 0.6), 0x3c5a28, S(0.3, 0.5, up + 0.2 * rough(x, y, z, 5)));
  };
  for (const [x, z, high, r] of list) {
    const at = block(r * 2.1, r * 1.8, 3.4);
    const side = mass(s, { high, foot: -10, out: (t, a) => at(a) * (1.3 - 0.32 * S(0, 0.16, t) - 0.12 * t + 0.09 * rough(x, t * high, z, 9) + 0.1 * S(0.86, 0.95, t)), hue: stone, jag: r * 0.3, grain: 8, tall: 1.5, crown: 2, sides: 28, rings: 44 }, x, z);
    holds(side, 24, 0.55, 0.35, x, z).forEach(([a, b, c, top], k) => (k % 3 === 1 ? clump(s, k, a, b, c, 1.7) : pine(s, a, b - 0.6, c, (top ? 8 : 5) * (0.75 + 0.5 * ((k * 0.377) % 1)))));
  }
  return s;
}

// ---------- boats

/** A hull `long` m from its bow (+z) to its stern and `wide` across, `up` m over the water and `down` under it; `rise`: how
 * much higher its bow and its stern are, `stern`: how wide it is there. */
export function hull(s: Shape, long: number, wide: number, up: number, down: number, hex: number, { rise = [0.6, 0.3], stern = 0.6, skin = 0, deck = 0x8a6a48 }: { rise?: [number, number]; stern?: number; skin?: number; deck?: number } = {}, x = 0, y = 0, z = 0) {
  const n = 10;
  const at = Array.from({ length: n + 1 }, (_, k) => {
    const t = k / n; // from stern to bow
    const half = (wide / 2) * (t < 0.45 ? stern + (1 - stern) * Math.sin((t / 0.45) * (Math.PI / 2)) : Math.max(0, Math.cos(((t - 0.45) / 0.55) * (Math.PI / 2))) ** 0.75);
    const top = up + (t < 0.4 ? rise[1] * (1 - t / 0.4) ** 2 : rise[0] * ((t - 0.4) / 0.6) ** 2);
    return [(t - 0.5) * long, Math.max(0.02, half), top, -down * (1 - 0.5 * t ** 6)];
  });
  const [side, top]: [number[], number[]] = [[], []];
  const quad = (to: number[], a: number[], b: number[], c: number[], d: number[]) => to.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let k = 0; k < n; k++) {
    const [[z0, h0, t0, b0], [z1, h1, t1, b1]] = [at[k], at[k + 1]];
    for (const q of [1, -1]) {
      const [a, b, c, d] = [[q * h0, t0, z0], [q * h0 * 0.6, b0, z0], [q * h1 * 0.6, b1, z1], [q * h1, t1, z1]];
      if (q > 0) quad(side, d, c, b, a);
      else quad(side, a, b, c, d);
    }
    quad(top, [-h1, t1 - 0.12, z1], [h1, t1 - 0.12, z1], [h0, t0 - 0.12, z0], [-h0, t0 - 0.12, z0]);
  }
  const [z0, h0, t0, b0] = at[0];
  quad(side, [h0 * 0.6, b0, z0], [-h0 * 0.6, b0, z0], [-h0, t0, z0], [h0, t0, z0]);
  s.add(solid(side), hex, x, y, z, { skin }).add(solid(top), deck, x, y, z, { skin: PLANK });
}
/** A flat outline of x, y points, seen from both sides, turned by `yaw`. */
export function sail(s: Shape, points: [number, number][], hex: number, x: number, y: number, z: number, yaw: number, look: Look = {}) {
  s.add(new THREE.ShapeGeometry(new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)))), hex, x, y, z, { both: true, turn: [0, yaw, 0], ...look });
}
/** Somebody standing. */
export function folk(s: Shape, x: number, y: number, z: number, coat: number, hat = 0) {
  s.drum(0.17, 0.22, 0.95, coat, x, y + 0.5, z, { n: 6 }).drum(0.15, 0.17, 0.55, 0x3d3a38, x, y, z, { n: 6 }).ball(0.12, 0x7d5236, x, y + 1.58, z, { n: 6 });
  if (hat) s.add(new THREE.ConeGeometry(0.34, 0.2, 8), hat, x, y + 1.74, z);
}

// ---------- houses

/** A row of `n` windows, `gap` m apart, on a wall facing `yaw`; (x, y, z) the middle of the row's foot. */
export function windows(s: Shape, n: number, gap: number, w: number, h: number, x: number, y: number, z: number, yaw = 0, hex = 0x2f3b42) {
  for (let k = 0; k < n; k++) {
    const o = (k - (n - 1) / 2) * gap;
    s.add(new THREE.PlaneGeometry(w, h), hex, x + Math.cos(yaw) * o, y + h / 2, z - Math.sin(yaw) * o, { skin: PANE, turn: [0, yaw, 0] });
  }
}
/** A roof sloping in on all four sides over w by d, `flat` (0–1) of it level at the top. */
const hipped = (s: Shape, w: number, d: number, rise: number, hex: number, x: number, y: number, z: number, skin: number, flat = 0.3) =>
  s.add(new THREE.CylinderGeometry(0.7071 * Math.max(0.01, flat), 0.7071, 1, 4, 1).rotateY(Math.PI / 4).scale(w, rise, d), hex, x, y + rise / 2, z, { skin });
/** A hut of stones laid without mortar, each ring a little in from the one under it. */
function beehive(r: number, h: number, hex: number): Shape {
  const s = new Shape();
  const rings = Math.round(h / 0.42);
  const at = (q: number) => r * Math.sqrt(1 - q ** 2.1);
  for (let k = 0; k < rings; k++) s.drum(Math.max(0.2, at((k + 1) / rings) + 0.1), at(k / rings) + 0.05, h / rings + 0.02, blend(hex, 0x5f594e, 0.3 + 0.3 * Math.sin(k * 5)), 0, (k * h) / rings - 0.1, 0, { skin: STONE, n: 14 });
  return s.box(1.5, 0.3, 0.7, blend(hex, 0x3b382f, 0.3), 0, 1.75, r - 0.2, { skin: STONE }).box(0.9, 1.75, 0.5, DARK, 0, -0.1, r - 0.16);
}

export const WONDERLAND = {
  // ---------- the desert

  // A mitten of red sandstone: a tall slab, and beside it the thumb.
  mitten() {
    const s = new Shape();
    const [palm, thumb] = [block(58, 33, 4), block(9, 13, 3)];
    mass(s, { high: 74, foot: -14, out: (t, a) => palm(a) * (1.24 - 0.24 * S(0, 0.34, t) - 0.07 * t), hue: REDBEDS, jag: 4.4, grain: 17, tall: 6, jointed: true, sides: 60, rings: 28, skin: BANDED });
    mass(s, { high: 57, foot: -14, out: (t, a) => thumb(a) * (1.9 - 0.95 * S(0, 0.4, t) - 0.12 * t), hue: REDBEDS, jag: 1.6, grain: 8, tall: 5, jointed: true, sides: 22, rings: 24, skin: BANDED }, 39, 3);
    return s;
  },
  butte() {
    const s = new Shape();
    const at = block(62, 52, 3.4);
    mass(s, { high: 71, foot: -14, out: (t, a) => at(a) * (1.22 - 0.2 * S(0, 0.3, t) - 0.05 * S(0.42, 0.46, t) - 0.06 * t), hue: REDBEDS, jag: 5, grain: 18, tall: 6, jointed: true, sides: 64, rings: 28, skin: BANDED });
    return s;
  },
  // A horseshoe of glass over the drop, held at its two ends; the house it starts from stands behind.
  skywalk() {
    const s = new Shape();
    const RAIL = 0xd6dadb;
    s.box(26, 4.4, 9, 0xb88d63, 0, -0.6, -8, { skin: STONE }).box(28, 0.5, 11, 0x8a6a4c, 0, 3.8, -8, { skin: PLASTER });
    windows(s, 9, 2.6, 1.9, 2.3, 0, 0.7, -3.46);
    const at = (r: number, a: number): [number, number, number] => [Math.cos(a) * r, 0, 9 + Math.max(0, Math.sin(a)) * r];
    const beam = (p: [number, number, number], q: [number, number, number]) => s.bar(p, q, 0.55, STEEL).bar([p[0], 1.25, p[2]], [q[0], 1.25, q[2]], 0.07, RAIL).bar(p, [p[0], 1.25, p[2]], 0.05, RAIL);
    const n = 18;
    for (const r of [6.6, 10]) {
      for (const x of [r, -r]) beam([x, 0, -4], [x, 0, 9]);
      for (let k = 0; k < n; k++) beam(at(r, (k / n) * Math.PI), at(r, ((k + 1) / n) * Math.PI));
    }
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI;
      const [x, , z] = at(8.3, a);
      s.box(3.2, 0.1, 1.5, 0x7fa9b0, x, 0.2, z, { skin: PANE, turn: [0, -a, 0] });
    }
    for (const x of [-8.3, 8.3]) s.box(3.2, 0.1, 13, 0x7fa9b0, x, 0.2, 2.5, { skin: PANE });
    return s.lamp(0, 3.2, -2.6, 3).lamp(-8.3, 1.4, 9, 2, false).lamp(8.3, 1.4, 9, 2, false);
  },
  // An acacia dead for six hundred years, black in the sun.
  deadtree() {
    const s = new Shape();
    const grow = (x: number, y: number, z: number, a: number, up: number, long: number, thick: number, left: number, n: number) => {
      const to: [number, number, number] = [x + Math.sin(a) * Math.cos(up) * long, y + Math.sin(up) * long, z + Math.cos(a) * Math.cos(up) * long];
      limb(s, [x, y, z], to, thick / 2, thick * 0.33, left % 2 ? 0x2b211b : 0x35291f);
      for (let k = 0; left > 0 && k < (left > 3 ? 3 : 2); k++) grow(...to, a + (k - 0.5) * 1.9 + n * 1.3, Math.max(0.1, up * 0.72 + 0.35 * Math.sin(n * 3 + k * 2.1)), long * (0.78 - 0.08 * k), thick * 0.66, left - 1, n * 2 + k);
    };
    grow(0, -0.3, 0, 0.4, 1.35, 2.3, 0.46, 4, 1);
    return s;
  },
  // A mountain of soft rose sandstone, its sides run down like wax.
  jebel() {
    const s = new Shape();
    const [wide, small] = [lobed(43, 4, 0.13, 1), lobed(17, 3, 0.16, 2)];
    mass(s, { high: 72, foot: -5, out: (t, a) => wide(a) * (1.06 - 0.1 * S(0, 0.15, t)) * (1 - 0.985 * t ** 5) ** 0.42, hue: ROSEBEDS, jag: 6, grain: 15, tall: 4, crown: 1, sides: 64, rings: 30, skin: BANDED });
    mass(s, { high: 41, foot: -5, out: (t, a) => small(a) * 1.05 * (1 - 0.985 * t ** 4) ** 0.42, hue: ROSEBEDS, jag: 3, grain: 11, tall: 3.5, crown: 1, sides: 32, rings: 20, skin: BANDED }, 36, 17);
    return s;
  },
  // A stone arch to stand under.
  archrock() {
    const s = new Shape();
    tube(s, (t) => [-Math.cos(t * Math.PI) * (11 + 1.6 * Math.sin(t * 5)), -2 + Math.max(0, Math.sin(t * Math.PI)) ** 0.62 * 14.5], (t) => 2.3 + 6.8 * Math.abs(t - 0.52) ** 1.1 + 0.5 * Math.sin(t * 9), ROSEBEDS, 1.5, 34, 18);
    for (const [x, z, r] of [[-15.5, 2, 4.4], [15.8, -1.5, 3.8], [12, 5, 2.2], [-9, 5.5, 1.5]]) boulder(s, r, x, r * 0.25, z, ROSEBEDS);
    return s;
  },
  // A long low tent of the desert, open to the fire, a lamp and cushions in it.
  tent() {
    const s = new Shape();
    const g = new THREE.PlaneGeometry(9.2, 4.8, 12, 4).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      p.setY(i, 1.5 + 0.9 * Math.cos((x / 4.6) * 4.7) ** 2 * (1 - Math.abs(z) / 3.4) + (z > 0 ? 0.55 : 0) * (1 - Math.abs(x) / 9));
    }
    g.computeVertexNormals();
    s.add(g, 0x3c2e27, 0, 0, 0, { both: true }).box(9.2, 1.62, 0.06, 0x4a372c, 0, 0, -2.4);
    for (const x of [-4.6, 4.6]) s.box(0.06, 1.6, 4.6, 0x7b2f27, x, 0, 0);
    for (const y of [0.35, 0.95]) s.box(9.22, 0.16, 0.08, 0xd9c9a8, 0, y, -2.4).box(0.08, 0.16, 4.62, 0xd9c9a8, -4.6, y, 0).box(0.08, 0.16, 4.62, 0xd9c9a8, 4.6, y, 0);
    for (const x of [-4.4, -1.5, 1.5, 4.4]) s.drum(0.05, 0.05, 2.1, TIMBER, x, 0, 2.3, { n: 5 }).bar([x, 2, 2.3], [x * 1.12, 0, 5], 0.03, 0xc9b896);
    s.box(8.6, 0.05, 4.4, 0x9a3a2c, 0, 0, 0, { skin: THATCH });
    for (const [x, w] of [[-3, 2.2], [0, 2.4], [3, 2.2]]) s.box(w, 0.36, 0.7, 0xffffff, x, 0.05, -1.8, { skin: CLOTH }).box(w, 0.4, 0.22, 0xffffff, x, 0.35, -2.15, { skin: CLOTH });
    return s.ball(0.12, BULB, 0, 1.75, -0.4, { glow: 6, n: 6 }).lamp(0, 1.7, -0.3, 3.4);
  },
  campfire() {
    const s = new Shape();
    for (let k = 0; k < 9; k++) boulder(s, 0.24, Math.sin(k * 0.698) * 1.05, 0.08, Math.cos(k * 0.698) * 1.05, () => 0x6d6258);
    for (let k = 0; k < 5; k++) s.bar([Math.sin(k * 1.257) * 0.75, 0.06, Math.cos(k * 1.257) * 0.75], [Math.sin(k * 1.257 + 2.8) * 0.12, 0.62, Math.cos(k * 1.257 + 2.8) * 0.12], 0.13, 0x33251c);
    for (const [x, z, h, r, hex] of [[0, 0, 1.25, 0.3, 0xff8a2a], [0.17, 0.1, 0.85, 0.22, 0xffb03c], [-0.16, 0.05, 0.75, 0.2, 0xff6a1c]]) s.add(new THREE.ConeGeometry(r, h, 6), hex, x, 0.15 + h / 2, z, { glow: 7 });
    return s.lamp(0, 0.9, 0, 9).vent(0, 1.3, 0, 0.35);
  },
  // A cap of hard rock on a stalk of clay the rain has worn thin.
  hoodoo: () => hoodoos([[0, 0, 4.6, 1]]),
  hoodoos: () => hoodoos([[0, 0, 5.4, 1], [2.9, 0.7, 3.5, 0.8], [-2.3, 1.7, 2.5, 0.7], [-1.2, -2.5, 4, 0.75], [1.9, -2.7, 1.9, 0.62]]),

  // ---------- the snow mountains

  // A grand hotel by the lake: storey on storey under steep green roofs.
  chateau() {
    const s = new Shape();
    s.fine = 5;
    const [wall, roof] = [0xe0d3b8, 0x4c7a74];
    const wing = (x: number, z: number, w: number, h: number, d: number, rise: number) => {
      s.box(w, h + 5, d, wall, x, -5, z, { skin: PLASTER }).box(w + 0.7, 0.5, d + 0.7, 0xb7a88a, x, h - 0.3, z);
      hipped(s, w + 1.2, d + 1.2, rise, roof, x, h + 0.2, z, TIN, 0.42);
      for (let f = 0; f < Math.floor(h / 3.3); f++) {
        const y = 1.1 + f * 3.3;
        for (const side of [1, -1]) {
          windows(s, Math.floor(w / 3), 3, 1.25, 1.7, x, y, z + side * (d / 2 + 0.04), side > 0 ? 0 : Math.PI);
          windows(s, Math.floor(d / 3), 3, 1.25, 1.7, x + side * (w / 2 + 0.04), y, z, (side * Math.PI) / 2);
        }
      }
      const n = Math.floor(w / 6);
      for (let k = 0; k < n; k++) {
        const o = x + (k - (n - 1) / 2) * 6; // a dormer
        s.box(1.9, 2.3, 2.6, wall, o, h + 0.8, z + d / 2 - 1, { skin: PLASTER });
        windows(s, 1, 0, 1.1, 1.4, o, h + 1.2, z + d / 2 + 0.34);
        s.add(new THREE.ConeGeometry(1.75, 1.3, 4).rotateY(Math.PI / 4), roof, o, h + 3.75, z + d / 2 - 0.8, { skin: TIN });
      }
    };
    wing(0, 0, 22, 33, 16, 9);
    for (const side of [1, -1]) {
      wing(side * 26, -1, 31, 21, 13, 7);
      wing(side * 47, 1, 12, 27, 17, 9);
    }
    s.box(44, 4.6, 7, 0xb9a98a, 0, -0.6, 10.5, { skin: STONE }).box(45, 0.4, 7.8, 0x8f8168, 0, 4, 10.6);
    windows(s, 13, 3.2, 2.2, 3, 0, 0.5, 14.04);
    for (const x of [-9, 9]) s.drum(0.08, 0.1, 9, STEEL, x, 42, 0, { n: 5 }).add(new THREE.PlaneGeometry(2.6, 1.5, 3, 1), RED, x + 1.35, 50, 0, { both: true, skin: FLUTTER, glow: 1 });
    for (const x of [-16, 0, 16]) s.lamp(x, 3, 14.7, 6);
    return s.lamp(-34, 8, 14, 14, false).lamp(34, 8, 14, 14, false).lamp(0, 20, 16, 22, false).vent(-30, 28, -1, 0.8);
  },
  // A length of boardwalk or jetty, along z.
  jetty() {
    const s = new Shape();
    s.box(2.3, 0.14, 11.7, 0x9a8468, 0, -0.14, 0, { skin: PLANK });
    for (const z of [-4.4, 0, 4.4]) {
      s.box(2.5, 0.2, 0.2, 0x6f5b45, 0, -0.34, z);
      for (const x of [-1.05, 1.05]) s.drum(0.1, 0.12, 6, 0x5d4c3a, x, -6.2, z, { n: 5 }).box(0.09, 1.05, 0.09, 0x7d684f, x, 0, z);
    }
    for (const x of [-1.05, 1.05]) s.box(0.09, 0.08, 11.7, 0x8a745a, x, 0.98, 0).box(0.05, 0.05, 11.7, 0x8a745a, x, 0.5, 0);
    return s;
  },
  canoe() {
    const s = new Shape();
    hull(s, 5.2, 0.95, 0.34, 0.12, 0xb32a22, { rise: [0.28, 0.28], stern: 0.12, deck: 0x6b3f28 });
    for (const z of [-1.3, 1.1]) s.box(0.78, 0.06, 0.26, 0xc9a878, 0, 0.3, z);
    return s.bar([0.2, 0.36, -0.9], [0.05, 0.42, 1], 0.05, 0xc9a878);
  },
  // Granite needles, snow on their ledges.
  spire() {
    const s = new Shape();
    const snowy: Hue = (x, y, z, up) => blend(GRANITE(x, y, z, 0), 0xf2f5f8, S(0.34, 0.5, up + 0.1 * rough(x, y, z, 9)) * S(20, 40, y));
    for (const [x, z, high, r, n] of [[0, 0, 128, 17, 1], [15, 7, 86, 12, 2], [-13, 9, 64, 11, 4]]) {
      const at = lobed(r, 3, 0.16, n);
      mass(s, { high, foot: -12, out: (t, a) => at(a) * (1.5 - 0.75 * S(0, 0.3, t) - 0.62 * t ** 2.2), hue: snowy, jag: r * 0.2, grain: 13, tall: 3, jointed: true, crown: 3, sides: 36, rings: 36 }, x, z);
    }
    return s;
  },
  // A tower of pale granite, sheer all round, a dark cap on it.
  torre() {
    const s = new Shape();
    const at = block(33, 27, 3.2);
    const pale = beds(0xcbb9a6, 0xa89a8c, 0x6f675f, 34, 0xf0f3f6);
    const hue: Hue = (x, y, z, up) => blend(pale(x, y, z, up), 0x4e4844, S(94, 104, y + 5 * rough(x, 0, z, 9)) * (1 - S(0.4, 0.6, up)));
    mass(s, { high: 119, foot: -22, out: (t, a) => at(a) * (1.35 - 0.42 * S(0, 0.32, t) - 0.3 * t ** 1.8 - 0.42 * S(0.86, 1, t)), hue, jag: 4, grain: 17, tall: 4, jointed: true, crown: 4, sides: 48, rings: 38 });
    return s;
  },
  barn() {
    const s = new Shape();
    const [wall, roof] = [0x7c5a3f, 0x5f5249];
    const nave = new Shape().box(10.5, 5.2, 7, wall, 0, -0.4, 0, { skin: PLANK });
    gable(nave, 10.5, 7, 4.4, roof, 0, 4.8, 0, PLANK, 0.5);
    ends(nave, 10.5, 7, 4.4, wall, 0, 4.8, 0, PLANK);
    s.with(nave, 0, 0, 0, Math.PI / 2);
    for (const side of [1, -1]) {
      s.box(3.8, 3, 9.6, wall, side * 5.4, -0.4, -0.3, { skin: PLANK });
      s.add(new THREE.BoxGeometry(4.5, 0.12, 10.4), roof, side * 5.5, 3.2, -0.3, { skin: PLANK, turn: [0, 0, side * -0.32] });
    }
    s.box(2.6, 3, 0.1, 0x4c382a, 0, -0.2, 5.28, { skin: PLANK }).box(1.2, 1.3, 0.1, 0x2a211a, 0, 5.2, 5.28).box(1.5, 0.14, 0.14, 0x4c382a, 0, 6.9, 5.4);
    for (let k = 0; k < 9; k++) s.bar([-11 - k * 2.6, 0.9, 6 + (k % 2)], [-13.6 - k * 2.6, 0.7, 6 + ((k + 1) % 2)], 0.12, 0x8a7a66).drum(0.07, 0.09, 1.3, 0x7b6b58, -11 - k * 2.6, -0.2, 6 + (k % 2), { n: 5 });
    return s;
  },
  // Granite boulders, rounded by the ice.
  boulders() {
    const s = new Shape();
    const grey: Hue = (x, y, z, up) => blend(blend(0xb5aa9b, 0x8c8478, 0.5 + rough(x, y, z, 2.2)), 0x7d8263, S(0.7, 0.95, up) * 0.35);
    for (const [x, z, r] of [[0, 0, 2.2], [2.9, 1.1, 1.4], [-2.5, 1.5, 1.6], [0.9, -2.8, 1.5], [-1.7, -2, 0.9], [1.5, 2.8, 0.75], [4.1, -1.2, 0.7]]) boulder(s, r, x, r * 0.32, z, grey, 0.78);
    return s;
  },
  // A block split from the cliff, its top as flat as a table, and the people who have walked up to it.
  pulpit() {
    const s = new Shape();
    const at = block(27, 27, 9);
    mass(s, { high: 118, foot: -4, out: (t, a) => at(a) * (1.1 - 0.1 * S(0, 0.7, t)), hue: beds(0xa9a197, 0x827b72, 0x544f49, 24, 0xb5ada1), jag: 2, grain: 15, tall: 2.4, jointed: true, crown: 0.4, sides: 52, rings: 36 });
    for (const [x, z, coat] of [[-3, 9.5, 0xc0392b], [0, 10.5, 0x2e6da4], [4.5, 9, 0xd9a032], [6, 4, 0x3d7d4e]]) folk(s, x, 118.2, z, coat);
    return s;
  },
  // Where the cable car comes in: the cable meets it 7 m up.
  cablestation() {
    const s = new Shape();
    s.box(11, 9.4, 10, 0xcfc8ba, 0, -4, -1, { skin: PLASTER }).box(11.4, 4, 10.4, 0x7b5a40, 0, 5.4, -1, { skin: PLANK }).box(8, 5.2, 0.3, 0x24201d, 0, 3.6, 4.05);
    gable(s, 13, 13, 2.6, 0x5a4d44, 0, 9.3, 0.4, PLANK, 0.9);
    ends(s, 13, 13, 2.6, 0x7b5a40, 0, 9.3, 0.4, PLANK);
    for (const x of [-5.6, 5.6]) s.box(0.35, 9.3, 0.35, 0x4c3a2c, x, 0, 6.4, { skin: PLANK });
    s.add(new THREE.TorusGeometry(2.2, 0.14, 6, 24), STEEL, 0, 7, 4.4, { turn: [Math.PI / 2, 0, 0] }).box(6, 0.9, 0.1, RED, 0, 3, 4.12);
    windows(s, 3, 3, 1.4, 1.5, 0, 0.8, 4.06);
    return s.ball(0.12, BULB, 0, 3.1, 4.7, { glow: 5, n: 6 }).lamp(0, 3, 5.2, 2.4).lamp(0, 5.5, 5, 6, false);
  },
  pylon() {
    const s = new Shape();
    const leg = (x: number, z: number, y: number): [number, number, number] => [x * (1.7 - y * 0.045), y, z * (1.7 - y * 0.045)];
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    corners.forEach(([x, z], i) => {
      s.bar(leg(x, z, -3), leg(x, z, 24), 0.24, 0x7d8a86);
      const [p, q] = corners[(i + 1) % 4];
      for (let k = 0; k < 7; k++) s.bar(leg(x, z, k * 3.4), leg(p, q, (k + 1) * 3.4), 0.1, 0x7d8a86);
    });
    s.box(6, 0.45, 0.6, 0x6d7976, 0, 23.4, 0).box(1.9, 0.5, 1.9, 0xa8a398, 0, -0.3, 0, { skin: STONE });
    for (const x of [-2.2, 2.2]) s.box(0.3, 0.3, 3, 0x59646a, x, 23.8, 0);
    return s.beacon(0, 24.6, 0, 0xff2a18, 1);
  },
  // Two cables over a span of 40 m, stretched as a power line's wires are, and the cabins that ride on them.
  cable: () => new Shape().box(0.1, 0.1, 40, 0x2b2d2f, -2.2, -0.05, 0, { skin: WIRE }).box(0.1, 0.1, 40, 0x2b2d2f, 2.2, -0.05, 0, { skin: WIRE }),
  cabin() {
    const s = new Shape();
    for (const side of [1, -1]) {
      const look = { glow: side, skin: RIDE };
      const x = side * 2.2;
      s.box(0.22, 0.4, 1.9, 0x4b4f52, x, 0.08, 0, look).bar([x, 0.2, 0], [x, -2.5, 0], 0.16, 0x4b4f52, look);
      s.box(2.3, 0.18, 3.5, 0xe5e2d9, x, -2.7, 0, look).box(2.2, 1, 3.4, RED, x, -5, 0, look).box(2.1, 1.3, 3.3, 0x39474d, x, -4, 0, { glow: side, skin: RIDE + PANE });
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.box(0.12, 1.35, 0.12, RED, x + a * 1.04, -4.05, b * 1.64, look);
    }
    return s;
  },
  // A house with a steep roof, each one's of its own colour.
  chalet() {
    const s = new Shape();
    s.box(9, 4.2, 7.4, WHITE, 0, -1.2, 0, { skin: PLASTER }).box(9.2, 1, 7.6, 0xa59c8d, 0, -1.4, 0, { skin: STONE });
    gable(s, 9, 7.4, 3, 0xffffff, 0, 3, 0, PAINT, 0.7);
    ends(s, 9, 7.4, 3, 0x9b7250, 0, 3, 0, PLANK);
    for (const side of [1, -1]) {
      windows(s, 3, 2.7, 1.2, 1.2, -0.1, 1.1, side * 3.74, side > 0 ? 0 : Math.PI);
      windows(s, 2, 3, 1.1, 1.2, side * 4.54, 1.1, 0, (side * Math.PI) / 2);
      windows(s, 1, 0, 1.2, 1.2, side * 4.72, 3.7, 0, (side * Math.PI) / 2);
    }
    s.box(1, 2.1, 0.1, 0x5a3c25, 3.75, 0, 3.74, { skin: PLANK }).box(0.8, 2.4, 0.8, 0x9b8f80, -2.6, 4, -1.2, { skin: STONE });
    return s.ball(0.09, BULB, 3.7, 2.4, 3.95, { glow: 5, n: 6 }).lamp(3.7, 2.3, 4.3, 1.4).vent(-2.6, 6.5, -1.2, 0.5);
  },
  steamer() {
    const s = new Shape();
    const white = 0xf1efe8;
    hull(s, 44, 7.6, 2.4, 1, white, { rise: [1.4, 0.5], stern: 0.62, deck: 0xb08a5c });
    s.box(5.6, 2.5, 25, white, 0, 2.3, -3).box(6.6, 0.18, 28, 0xd8d3c6, 0, 4.8, -3).box(3.4, 2.1, 3.4, 0x8a5c3a, 0, 4.9, 6.4, { skin: PLANK });
    for (const side of [1, -1]) windows(s, 10, 2.4, 1.3, 1.1, side * 2.84, 3, -3, (side * Math.PI) / 2);
    windows(s, 3, 1.05, 0.8, 0.9, 0, 5.7, 8.14);
    s.drum(0.95, 0.95, 6.4, 0xc0392b, 0, 4.8, -2, { n: 14 }).drum(0.98, 0.98, 1, 0x23201e, 0, 10.4, -2, { n: 14 });
    for (const z of [13, -14]) s.drum(0.08, 0.12, 9, 0xb08a5c, 0, 2.4, z, { n: 5 });
    s.line([0, 11, 13], [0, 11, -14], 0.6, 0.04, DARK, 6);
    s.sheet(6, 9, 0.2, 0xe9e2d0, 0, 7.2, -12);
    for (const x of [-2.9, 2.9]) for (const z of [-15.5, -8.5]) s.drum(0.05, 0.05, 2.3, 0xd8d3c6, x, 4.9, z, { n: 4 });
    return s.vent(0, 11.6, -2, 1).lamp(0, 4.4, 8.4, 2.4, false).lamp(0, 6.5, -12, 4, false);
  },
  sailboat() {
    const s = new Shape();
    const [white, cloth] = [0xf3f1ea, { skin: FLUTTER, glow: 0.5 }];
    hull(s, 9.4, 2.8, 0.85, 0.5, white, { rise: [0.4, 0.05], stern: 0.7, deck: 0xc9a878 });
    s.box(1.7, 0.5, 2.8, white, 0, 0.8, 0.6).box(1.72, 0.2, 2, 0x2f3b42, 0, 0.98, 0.6, { skin: PANE });
    s.drum(0.05, 0.07, 11.4, 0xdedcd4, 0, 0.7, 0.9, { n: 5 }).bar([0, 1.9, 0.9], [0.5, 1.9, -3.7], 0.09, 0xdedcd4);
    sail(s, [[0, 0], [4.5, 0], [0.15, 9.6]], 0xf7f4ec, 0, 2.05, 0.8, Math.PI / 2 - 0.1, cloth);
    sail(s, [[0, 0], [3.5, 0.3], [3.4, 8.2]], 0xffffff, 0.1, 1.4, 4.5, Math.PI / 2 + 0.06, cloth);
    return s.beacon(0, 12.2, 0.9, 0xfff0d8, 0.7);
  },

  // ---------- the ice

  berg() {
    const s = new Shape();
    const ice: Hue = (x, y, z, up) => {
      const crack = S(0.16, 0.02, Math.abs(rough(x, y * 0.5, z, 11)));
      return blend(blend(blend(0xd9ecf5, 0xf6fafc, S(0.2, 0.6, up)), 0x79bcd8, crack * 0.7), 0x5fb2cf, S(2.6, 0.4, y) * 0.75);
    };
    const [a, b, c] = [lobed(23, 3, 0.16, 1), lobed(13, 2, 0.14, 2), lobed(16, 3, 0.2, 4)];
    mass(s, { high: 21, foot: -7, out: (t, q) => a(q) * (1.02 - 0.3 * t ** 1.6), hue: ice, jag: 6, grain: 14, tall: 1.8, crown: 5, sides: 40, rings: 12, skin: FROST });
    mass(s, { high: 38, foot: -7, out: (t, q) => b(q) * (1.1 - 0.86 * t ** 1.3), hue: ice, jag: 4.6, grain: 11, tall: 2.6, crown: 3, sides: 28, rings: 18, skin: FROST }, -8, -5);
    mass(s, { high: 11, foot: -7, out: (t, q) => c(q) * (1.04 - 0.2 * t), hue: ice, jag: 4, grain: 9, tall: 1.6, crown: 3, sides: 28, rings: 8, skin: FROST }, 21, 9);
    return s;
  },
  floe() {
    const s = new Shape();
    const at = lobed(3.8, 3, 0.2, 1);
    const ice: Hue = (_x, y, _z, up) => blend(0x86c4da, 0xf4f8fb, S(0.3, 0.7, up) + 0.3 * S(0.2, 0.8, y));
    mass(s, { high: 0.75, foot: -0.9, out: (t, a) => at(a) * (1 - 0.06 * t), hue: ice, jag: 0.9, grain: 3, tall: 1, crown: 0.3, sides: 18, rings: 3, skin: FROST });
    boulder(s, 1.1, 0.8, 0.8, -0.5, ice, 0.8, FROST);
    return s;
  },

  // ---------- the cold coast

  clochan: () => beehive(2.5, 4.4, 0x8f8778),
  // Stepping stones for a giant.
  columns() {
    const s = new Shape();
    basalt(s, 8.6, 8.6, 0.62, -2.6, (x, z) => {
      const d = Math.hypot(x, z);
      return d > 8.4 + rough(x, 3, z, 4) ? NaN : 1.5 + Math.round(2.6 * rough(x, 0, z, 6)) * 0.42 + 0.12 * rough(x * 9, 1, z * 9, 3) - 0.13 * d;
    });
    return s;
  },
  organ() {
    const s = new Shape();
    basalt(s, 9.2, 2.6, 0.66, -3, (x, z) => (Math.abs(z + 0.02 * x * x) > 2.4 ? NaN : 11.5 - 0.055 * x * x + 1.4 * rough(x, 7, z, 5) - 1.6 * Math.max(0, z)));
    return s;
  },
  // What is left of a ship: her ribs, standing in the sand.
  wreck() {
    const s = new Shape();
    const look = { skin: PLANK };
    for (let k = 0; k < 13; k++) {
      const t = k / 12;
      const half = 3.7 * Math.sin(Math.PI * (0.13 + 0.8 * t)) ** 0.8;
      const z = (t - 0.5) * 25;
      for (const side of [1, -1]) {
        const high = (1.4 + 2.6 * Math.abs(Math.sin(k * 2.3 + side))) * (t > 0.85 ? 1.3 : 1);
        s.bar([side * half * 0.5, -0.6, z], [side * half * 0.92, high * 0.45, z], 0.3, 0x3f342b, look).bar([side * half * 0.92, high * 0.45, z], [side * half * 1.04, high, z + 0.1], 0.24, 0x4a3d32, look);
      }
    }
    return s.bar([0, 0, -13.5], [0, 0.35, 12.5], 0.5, 0x3a3028, look).bar([0, 0.3, 12.5], [0, 4.2, 14.2], 0.42, 0x3f342b, look);
  },
  // A fisherman's red store on stilts, his boat tied up beside it.
  stage() {
    const s = new Shape();
    for (const x of [-3.4, 0, 3.4]) for (const z of [-3.6, 0, 3.6, 7]) s.drum(0.13, 0.15, 7, 0x6a5846, x, -5.6, z, { n: 5 });
    s.box(8.4, 0.25, 13, 0x8f7c64, 0, 1.4, 1.4, { skin: PLANK }).box(7, 3.4, 7, 0xa5352a, 0, 1.6, -1, { skin: PLANK });
    gable(s, 7, 7, 2.4, 0x4c4a47, 0, 5, -1, PLANK, 0.35);
    ends(s, 7, 7, 2.4, 0xa5352a, 0, 5, -1, PLANK);
    for (const x of [-3.5, 3.5]) for (const z of [-4.5, 2.5]) s.box(0.24, 3.4, 0.24, WHITE, x, 1.6, z);
    s.box(1.3, 2.3, 0.1, WHITE, -1.4, 1.65, 2.54, { skin: PLANK });
    windows(s, 1, 0, 1.1, 1.1, 1.6, 2.6, 2.56);
    hull(s, 5.6, 1.7, 0.5, 0.2, 0xe8e3d4, { rise: [0.4, 0.1] }, 6.2, -1.2, 2);
    return s.ball(0.09, BULB, -1.4, 4.2, 2.8, { glow: 5, n: 6 }).lamp(-1.4, 4.1, 3.2, 1.6, false);
  },

  // ---------- the wet hills

  // Storey on storey of red wood, each roof's corners turned up.
  pagoda() {
    const s = new Shape();
    s.fine = 3;
    s.box(17, 3, 17, 0x9b9384, 0, -2.4, 0, { skin: STONE });
    let y = 0.6;
    for (let k = 0; k < 9; k++, y += 4.2) {
      const r = 6.8 - k * 0.52;
      s.drum(r, r, 3.4, 0x9c2f24, 0, y, 0, { n: 8, skin: PLANK });
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        windows(s, 1, 0, r * 0.4, 1.5, Math.sin(a) * (r * 0.924 + 0.05), y + 1, Math.cos(a) * (r * 0.924 + 0.05), a, 0x3b2a1e);
      }
      s.turned([[r * 0.95, 0], [r * 1.3, -0.5], [r * 1.52, 0.15], [r * 1.24, 0.35], [r * 0.9, 1.5]], 0x54605a, 0, y + 3.4, 0, { n: 8, skin: TIN, both: true });
    }
    s.turned([[0.9, 0], [0.5, 1.2], [0.8, 1.7], [0.3, 2.6], [0.06, 4.6], [0, 4.6]], 0xc9962e, 0, y, 0, { n: 8 });
    for (const a of [0.4, 3.5]) s.lamp(Math.sin(a) * 8, 2.6, Math.cos(a) * 8, 7);
    return s.lamp(9, 14, 0, 14, false).lamp(-9, 26, 0, 12, false);
  },
  // Three sails of russet cloth, spread on battens like a fan.
  junk() {
    const s = new Shape();
    const [wood, dark] = [0x7a4f31, 0x54361f];
    hull(s, 23, 6, 1.7, 0.8, 0x5b3c28, { rise: [1.9, 2.4], stern: 0.7, skin: PLANK, deck: 0x9a7a54 });
    s.box(4.2, 2.3, 9.4, wood, 0, 1.6, -3.6, { skin: PLANK }).box(4.8, 0.2, 10.4, dark, 0, 3.9, -3.6).box(3.4, 1.9, 4.6, wood, 0, 4.1, -5.6, { skin: PLANK }).box(4.2, 0.2, 5.6, dark, 0, 6, -5.6);
    for (const side of [1, -1]) windows(s, 5, 1.7, 1, 1, side * 2.12, 2.2, -3.6, (side * Math.PI) / 2);
    const yaw = Math.PI / 2 - 0.35;
    for (const [z, w, h, up] of [[1.8, 6.4, 13, 4.2], [7.6, 4.4, 9.5, 3.4], [-9, 3.6, 7.5, 6.6]]) {
      s.drum(0.09, 0.15, h + up - 1, 0x6b4a30, 0, 1.6, z, { n: 5 });
      const battens = Array.from({ length: 7 }, (_, k): [number, number, number] => [-w * 0.28 * (1 - 0.06 * k), w * 0.72 * (0.78 + 0.32 * Math.sin(k * 0.433)), (k / 6) * h]);
      sail(s, [...battens.map(([, b, t]): [number, number] => [b, t]), ...[...battens].reverse().map(([a, , t]): [number, number] => [a, t])], 0xa84f26, 0, up, z, yaw, { skin: FLUTTER, glow: 0.35 });
      for (const [a, b, t] of battens) s.bar([a * Math.cos(yaw), up + t, z - a * Math.sin(yaw)], [b * Math.cos(yaw), up + t, z - b * Math.sin(yaw)], 0.09, dark);
    }
    for (const z of [-0.5, -7.8]) s.ball(0.14, BULB, 0, 4.4, z, { glow: 5, n: 6 });
    return s.lamp(0, 4.6, 0.6, 3, false).lamp(0, 6, -9, 2, false);
  },
  // A tower of limestone, green on top, cut in at the water by the tides.
  karst() {
    const s = new Shape();
    const at = lobed(20, 3, 0.12, 1);
    const side = mass(s, { high: 62, foot: -9, out: (t, a) => at(a) * (0.98 - 0.09 * S(0.2, 0.12, t) + 0.05 * S(0.2, 0.4, t) - 0.5 * S(0.55, 1, t) ** 1.5), hue: KARST, jag: 6, grain: 14, tall: 2.6, crown: 8, sides: 40, rings: 26 });
    holds(side, 70, 0.5, 0.4).forEach(([x, y, z, top], k) => clump(s, k, x, y + (top ? 5 : 0), z, 1.9 + 1.7 * ((k * 0.377) % 1)));
    return s;
  },
  karstridge() {
    const s = new Shape();
    for (const [x, z, high, r, n] of [[-19, 0, 48, 17, 1], [6, 4, 34, 18, 2], [27, -3, 52, 13, 4]]) {
      const at = lobed(r, 3, 0.13, n);
      const side = mass(s, { high, foot: -9, out: (t, a) => at(a) * (0.98 - 0.09 * S(0.25, 0.15, t) + 0.05 * S(0.24, 0.42, t) - 0.52 * S(0.5, 1, t) ** 1.4), hue: KARST, jag: 5, grain: 13, tall: 2.4, crown: 7, sides: 32, rings: 20 }, x, z);
      holds(side, 28, 0.55, 0.45, x, z).forEach(([a, b, c, top], k) => clump(s, k, a, b + (top ? 4.5 : 0), c, 1.8 + 1.4 * ((k * 0.377) % 1)));
    }
    return s;
  },
  // A house on a raft of drums, as a fishing village has them.
  floathouse() {
    const s = new Shape();
    for (const x of [-3, -1, 1, 3]) s.add(new THREE.CylinderGeometry(0.35, 0.35, 8.6, 8), 0x2f5f8c, x, 0, 0, { turn: [Math.PI / 2, 0, 0] });
    s.box(7.8, 0.16, 9, 0x9a8468, 0, 0.34, 0, { skin: PLANK }).box(5, 2.4, 4.6, 0xffffff, 0, 0.5, -1.4, { skin: PAINT });
    gable(s, 5, 4.6, 1.1, 0x8d8a83, 0, 2.9, -1.4, TIN, 0.6);
    ends(s, 5, 4.6, 1.1, 0xb9a98a, 0, 2.9, -1.4, PLANK);
    s.box(0.9, 1.9, 0.08, 0x54361f, 1, 0.5, 0.94, { skin: PLANK });
    windows(s, 1, 0, 0.9, 0.8, -1.2, 1.4, 0.95);
    for (const x of [-3.4, 3.4]) s.bar([x, 0.5, 3.8], [x, 2.2, 3.8], 0.07, TIMBER);
    s.line([-3.4, 2.2, 3.8], [3.4, 2.2, 3.8], 0.25, 0.03, DARK, 6);
    hull(s, 4.6, 1.3, 0.4, 0.2, 0x4d7a63, { rise: [0.35, 0.1] }, 5, 0, 0.6);
    return s.ball(0.09, BULB, 0, 2.5, 1.3, { glow: 5, n: 6 }).lamp(0, 2.4, 1.6, 1.6, false);
  },
  // A nail of rock, thinner at the water than at its head.
  keelrock() {
    const s = new Shape();
    const at = lobed(4, 3, 0.12, 2);
    const side = mass(s, { high: 21, foot: -5, out: (t, a) => at(a) * (0.62 + 0.62 * S(0.2, 0.75, t) - 0.3 * S(0.85, 1, t)), hue: KARST, jag: 1.5, grain: 5, tall: 2.6, crown: 1.6, sides: 26, rings: 24 });
    holds(side, 30, 0.7, 0.72).forEach(([x, y, z, top], k) => clump(s, k, x, y + (top ? 1 : 0), z, 0.7 + 0.5 * ((k * 0.377) % 1)));
    return s;
  },
  longtail() {
    const s = new Shape();
    hull(s, 10.5, 1.7, 0.55, 0.25, 0x8a5a34, { rise: [1.7, 0.4], stern: 0.55, skin: PLANK, deck: 0xb58a58 });
    for (const x of [-0.65, 0.65]) for (const z of [-2.2, 1]) s.drum(0.035, 0.035, 1.7, TIMBER, x, 0.5, z, { n: 4 });
    s.sheet(1.9, 3.9, -0.16, 0xffffff, 0, 2.2, -0.6, { skin: CLOTH });
    for (const [k, hex] of [0xd23b2e, 0xe8b93a, 0x3f8f5a].entries()) s.add(new THREE.TorusGeometry(0.2, 0.07, 4, 8), hex, 0, 1.75 - k * 0.13, 4.62 - k * 0.1, { turn: [1.1, 0, 0] });
    return s.bar([0, 0.9, -4.8], [0, -0.1, -8.2], 0.06, STEEL).box(0.5, 0.5, 0.7, 0x4b4f52, 0, 0.7, -4.6);
  },
  pillar: () => pillars([[0, 0, 108, 10]]),
  pillars: () => pillars([[-7, 0, 92, 7], [8, 4, 70, 6.4], [2, -11, 104, 5.8]]),
  // A raft of bamboo: its fisherman, two cormorants waiting, and the lantern that brings the fish.
  raft() {
    const s = new Shape();
    for (let k = 0; k < 7; k++) s.add(new THREE.CylinderGeometry(0.11, 0.13, 8.2, 6), k % 2 ? 0xb59a5e : 0x9c8450, (k - 3) * 0.25, 0.04, 0, { turn: [Math.PI / 2, 0, 0] });
    for (const z of [-2.6, 0.4, 3]) s.box(1.9, 0.07, 0.1, 0x7d6638, 0, 0.14, z);
    folk(s, 0.1, 0.16, -1.8, 0x3b4c5a, 0xc9ab6c);
    s.bar([0.45, 2.4, -1.9], [0.8, -1.2, -3], 0.045, 0xb59a5e).drum(0.32, 0.26, 0.45, 0x9a7b4a, -0.3, 0.16, 0.9, { n: 8 });
    for (const z of [2.1, 2.8]) s.ball(0.17, 0x1d2022, 0.2, 0.52, z, { n: 6, scale: [0.8, 1.35, 1] }).bar([0.2, 0.7, z + 0.05], [0.2, 0.98, z + 0.16], 0.06, 0x1d2022).bar([0.2, 0.98, z + 0.14], [0.2, 0.96, z + 0.36], 0.03, 0xc9a24a);
    return s.bar([0, 0.1, 3.7], [0, 1.4, 4], 0.05, 0x7d6638).ball(0.15, BULB, 0, 1.25, 4.1, { glow: 5, n: 6 }).lamp(0, 1.2, 4, 1.2, false);
  },
  // A lizard as long as a cow, tasting the air.
  dragon() {
    const s = new Shape();
    const [hide, belly] = [0x5b5645, 0x6d6650];
    const spine: [number, number, number, number][] = [[0, 0.42, 1.42, 0.13], [0, 0.44, 1.05, 0.2], [0, 0.42, 0.7, 0.18], [0, 0.44, 0.3, 0.3], [0, 0.42, -0.2, 0.33], [0, 0.38, -0.65, 0.24], [0.1, 0.24, -1.15, 0.14], [0.28, 0.12, -1.65, 0.09], [0.55, 0.07, -2.15, 0.05]];
    spine.forEach(([x, y, z, r], k) => {
      s.ball(r, k % 2 ? hide : belly, x, y, z, { n: 8, scale: [1, 0.85, 1.35], skin: STONE });
      const next = spine[k + 1];
      if (next) limb(s, [x, y, z], [next[0], next[1], next[2]], r * 0.86, next[3] * 0.86, hide, { skin: STONE });
    });
    for (const side of [1, -1]) for (const z of [0.42, -0.5]) {
      limb(s, [side * 0.18, 0.4, z], [side * 0.5, 0.3, z + 0.12], 0.12, 0.08, hide);
      limb(s, [side * 0.52, 0.34, z + 0.12], [side * 0.56, 0.02, z + 0.02], 0.08, 0.06, hide);
      s.box(0.2, 0.05, 0.3, 0x3f3b30, side * 0.57, 0, z + 0.12);
    }
    return s.bar([0, 0.36, 1.52], [0.05, 0.33, 1.86], 0.025, 0xc9a24a);
  },
  // A small bridge of planks, along z.
  footbridge() {
    const s = new Shape();
    const up = (z: number) => 0.55 * (1 - (z / 5) ** 2);
    for (let z = -5; z < 5; z++) {
      for (const x of [-1.05, 1.05]) s.bar([x, up(z) - 0.12, z], [x, up(z + 1) - 0.12, z + 1], 0.2, 0x5d4c3a).bar([x, up(z) + 1, z], [x, up(z + 1) + 1, z + 1], 0.08, 0x8a745a);
      s.add(new THREE.BoxGeometry(2.3, 0.1, 1.04), 0x9a8468, 0, up(z + 0.5), z + 0.5, { skin: PLANK, turn: [-Math.atan(up(z + 1) - up(z)), 0, 0] });
    }
    for (const z of [-5, -2.5, 0, 2.5, 5]) for (const x of [-1.05, 1.05]) s.box(0.1, 1.15, 0.1, 0x7d684f, x, up(z) - 0.1, z);
    return s;
  },

  // ---------- the white town

  whitehouse() {
    const s = new Shape();
    const [wash, blue] = [{ skin: PLASTER }, 0x2563a0];
    s.box(6.4, 6.6, 5.4, WHITE, 0, -3.2, 0, wash).box(4, 3, 4.4, WHITE, -1.6, 3.4, -0.6, wash);
    s.add(new THREE.CylinderGeometry(1.55, 1.55, 5.2, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), WHITE, 1.9, 3.3, 0, wash);
    s.box(6.6, 0.5, 0.2, WHITE, 0, 3.3, 2.7, wash).box(1, 2.1, 0.1, blue, 1.2, 0, 2.74).box(0.9, 1.7, 0.1, blue, -1.6, 3.6, 1.64);
    windows(s, 2, 1.7, 0.7, 0.8, -1.5, 1.1, 2.73);
    for (let k = 0; k < 5; k++) s.box(1.2, 0.6 + k * 0.62, 0.55, 0xe2ddd0, 3.8, -0.2, 2.2 - k * 0.55, wash);
    leaves(s, 7, 2.7, 0.8, 2.9, 1.1, 1.3, 0.5, 0.32);
    return s.ball(0.08, BULB, 1.2, 2.5, 2.9, { glow: 5, n: 6 }).lamp(1.2, 2.4, 3.2, 1.7);
  },
  bluedome() {
    const s = new Shape();
    const [wash, blue] = [{ skin: PLASTER }, 0x2463a4];
    s.box(8, 7.4, 9, WHITE, 0, -3, 0, wash).drum(3.2, 3.2, 1.6, WHITE, 0, 4.4, -0.6, { skin: PLASTER, n: 20 }).dome(3.35, 0.95, blue, 0, 6, -0.6, { n: 22 });
    s.box(0.14, 1.3, 0.14, WHITE, 0, 9.1, -0.6).box(0.7, 0.14, 0.14, WHITE, 0, 9.8, -0.6).box(5.4, 3.4, 0.7, WHITE, 0, 4.4, 4.2, wash);
    for (const x of [-1.6, 0, 1.6]) s.slab(arch(1, 2, false), 0.8, 0x7fa6c4, x, 4.9, 4.62).ball(0.24, 0x9a7b3a, x, 6, 4.66, { n: 8 });
    s.slab(arch(1.5, 2.7, false), 0.12, blue, 0, 0, 4.62);
    windows(s, 2, 5, 0.7, 1.1, 0, 1.6, 4.54);
    return s.ball(0.1, BULB, 0, 3.1, 4.8, { glow: 5, n: 6 }).lamp(0, 3, 5.2, 2.2).lamp(5.4, 5, 1, 5, false);
  },
  windmill() {
    const s = new Shape();
    s.turned([[4, -4], [3.7, 0], [3.2, 8.4], [0, 8.4]], WHITE, 0, 0, 0, { skin: PLASTER, n: 20 }).add(new THREE.ConeGeometry(3.7, 2.9, 20), 0x8f7a55, 0, 9.8, 0, { skin: THATCH });
    s.slab(arch(1.2, 2.3, false), 0.3, 0x2563a0, 0, 0, 3.75);
    windows(s, 1, 0, 0.6, 0.7, 0, 4.8, 3.5);
    return s.add(new THREE.CylinderGeometry(0.16, 0.16, 3.2, 8), TIMBER, 0, 8.9, 3.6, { turn: [Math.PI / 2, 0, 0] }).lamp(0, 2.8, 4.2, 1.6);
  },
  // Its wheel of sails, which turns by itself: 8.9 m up and 5 m out from the mill's middle.
  sails() {
    const s = new Shape();
    const at = (a: number, r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      s.bar([0, 0, 0], [...at(a, 5.4), 0], 0.09, TIMBER, { skin: SPIN });
      if (k % 2) sail(s, [at(a, 5.2), at(a, 1.4), at(a + 0.4, 4.4)], 0xf2eee2, 0, 0, 0.05, 0, { skin: SPIN });
    }
    return s;
  },

  // ---------- warm water

  parasol() {
    const s = new Shape();
    s.drum(0.04, 0.05, 2.5, 0xd9c9a8, 0, -0.1, 0, { n: 5 }).add(new THREE.ConeGeometry(1.7, 0.62, 10, 1, true), 0xffffff, 0, 2.4, 0, { both: true, skin: CLOTH });
    for (const x of [-0.95, 0.95]) {
      s.box(0.72, 0.09, 1.35, WHITE, x, 0.3, 0.35).add(new THREE.BoxGeometry(0.72, 0.09, 0.8), WHITE, x, 0.55, -0.62, { turn: [0.75, 0, 0] });
      for (const z of [-0.3, 0.9]) s.box(0.62, 0.3, 0.06, 0x9a8468, x, 0, z);
    }
    return s.box(0.72, 0.03, 0.6, 0xffffff, 0.95, 0.39, 0.6, { skin: CLOTH });
  },
  // In the air, going slowly round.
  paraglider() {
    const s = new Shape();
    const at = (a: number, z: number): [number, number, number] => [Math.sin(a) * 5.4, 2 + Math.cos(a) * 5.4 + 0.18 * Math.cos(z * 2), z];
    for (let k = 0; k < 12; k++) {
      const [a, b] = [k / 6 - 1, (k + 1) / 6 - 1];
      const deep = 1.15 * Math.sqrt(1 - (0.93 * (a + b)) ** 2 / 4);
      const [p, q, r, t] = [at(a, -deep), at(b, -deep), at(b, deep), at(a, deep)];
      s.add(solid([...p, ...r, ...q, ...p, ...t, ...r]), k % 4 === 1 ? 0xf2eee2 : 0xffffff, 0, 0, 0, { both: true, skin: DRIFT + (k % 4 === 1 ? 0 : PAINT) });
      if (k % 2 === 0) s.bar([0, 0.6, 0], at(a, 0), 0.025, DARK, { skin: DRIFT });
    }
    return s.box(0.5, 0.5, 0.9, 0x2b2d2f, 0, -0.3, 0, { skin: DRIFT }).ball(0.16, 0xd9a032, 0, 0.42, 0, { n: 6, skin: DRIFT }).drum(0.17, 0.2, 0.6, 0x3a5a7a, 0, -0.1, 0, { n: 6, skin: DRIFT });
  },
  // A house on stilts in a lagoon: its door to the walk, its deck and steps to the water behind.
  villa() {
    const s = new Shape();
    for (const x of [-3.4, 0, 3.4]) for (const z of [-7, -3.4, 0.4, 3.6]) s.drum(0.13, 0.13, 5.4, 0x7d684f, x, -4.8, z, { n: 5 });
    s.box(8.2, 0.24, 12, 0xa58d6d, 0, 0.5, -1.7, { skin: PLANK }).box(6.4, 2.7, 6.2, 0xc7a77a, 0, 0.7, 0.4, { skin: PLANK });
    hipped(s, 8.4, 8.2, 3.6, 0xa58a5c, 0, 3.3, 0.4, THATCH, 0.12);
    s.box(1.1, 2.1, 0.1, 0x54361f, 0, 0.7, 3.54, { skin: PLANK });
    windows(s, 2, 2.6, 1.5, 1.9, 0, 0.9, -2.74, Math.PI);
    for (const side of [1, -1]) windows(s, 1, 0, 2, 1.2, side * 3.24, 1.5, 0.4, (side * Math.PI) / 2);
    for (const x of [-1.5, 1.5]) s.box(0.7, 0.25, 1.8, WHITE, x, 0.78, -5.4);
    for (let k = 0; k < 4; k++) s.box(1.1, 0.08, 0.35, 0x8a745a, 2.8, 0.4 - k * 0.38, -7.9 - k * 0.32);
    return s.ball(0.1, BULB, 0, 3, 3.8, { glow: 5, n: 6 }).lamp(0, 2.9, 4, 2).lamp(0, 2.4, -3.6, 3, false);
  },
  // A coconut palm leaning out over the sand.
  palmtree() {
    const s = new Shape();
    const at = (t: number): [number, number, number] => [2.7 * t ** 1.7, 8.6 * t, 0.5 * Math.sin(t * 3)];
    for (let k = 0; k < 9; k++) limb(s, at(k / 9), at((k + 1) / 9), 0.21 - 0.011 * k, 0.17 - 0.011 * k, k % 2 ? 0x9a8468 : 0x857052);
    const [x, y, z] = at(1);
    for (let k = 0; k < 13; k++) {
      const droop = 0.55 + 0.5 * ((k * 0.618) % 1);
      const g = new THREE.PlaneGeometry(0.95, 4.3, 2, 6).rotateX(-Math.PI / 2).translate(0, 0, 2.15);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const [px, pz] = [p.getX(i), p.getZ(i)];
        const t = pz / 4.3;
        p.setXYZ(i, px * (1 - t * 0.75), 0.9 * Math.sin(t * 2.2) - droop * 2.6 * t * t - Math.abs(px) * 0.5, pz * (1 - 0.18 * t * droop));
      }
      g.rotateY(k * 2.39996).computeVertexNormals();
      s.add(g, k % 3 ? 0x567a2c : 0x6d8c36, x, y, z, { both: true, skin: FLUTTER, glow: 0.35 });
    }
    for (let k = 0; k < 4; k++) s.ball(0.17, 0x7a6a32, x + Math.sin(k * 1.6) * 0.26, y - 0.24, z + Math.cos(k * 1.6) * 0.26, { n: 6 });
    return s;
  },

  // ---------- the garden country

  borie: () => beehive(3.2, 5, 0xb3a68c),
  // A cone of sinter, and the steam standing over it.
  geyser() {
    const s = new Shape();
    mass(s, { high: 1.5, foot: -0.5, out: (t) => 3.6 - 2.7 * t ** 0.7, hue: beds(0xe6dfd0, 0xcbbda4, 0xb08a5c, 1.2, 0xeee8dc), jag: 0.5, grain: 1.6, tall: 1, crown: -0.5, sides: 20, rings: 7 });
    return s.vent(0, 1.2, 0, 0.7).vent(0.1, 3, 0, 1.3).vent(0, 6, 0.1, 2.2).vent(0.6, 9, 0.4, 3);
  },
  steam() {
    const s = new Shape();
    boulder(s, 0.55, 0, 0.1, 0, () => 0xcbbda4, 1);
    return s.vent(0, 0.4, 0, 1.5);
  },
};
