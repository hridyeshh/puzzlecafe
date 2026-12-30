// The landmarks' shapes (world/landmarks.ts places them): one per kind, its foot at the origin and its front toward +z,
// sized in metres. Made to be read from a mile off first, by their outline, and then from beside them.
import * as THREE from 'three';
import { MOSS, MUD, ROCK, SAND, STRAW } from './groundlayers.ts';
import { BRICK, FLUTTER, PANE, PLANK, SOLAR, SOME, SPIN, SUNLIT, Shape, TIN, WATER, arch, pavilion } from './shape.ts';

const [STONE, PLASTER, THATCH, EARTH, MOSSY] = [ROCK, SAND, STRAW, MUD, MOSS].map((layer) => layer + 1);
const WHITE = 0xe9e4d8;
const CONCRETE = 0xa8a398;
const STEEL = 0x8c9196;
const DARK = 0x1c1a18;
const SANDSTONE = 0xc4965f;
const GOLD = 0xc9962e;
const BULB = 0xffd28a;
const SAFFRON = 0xe07a1f;
const MAROON = 0x6e2a22;
const RED = 0xb23024;
const RUST = 0x7a4a30;
const MARBLE = 0xeae3d6;
const FLAGS = [0x2f62a8, 0xe8e4da, 0xb8352c, 0x3b7f4c, 0xd9a93a]; // sky, wind, fire, water, earth

/** Teeth along the top of a wall from a to b at height y. */
function teeth(s: Shape, a: [number, number], b: [number, number], y: number, hex: number, wide = 1.3, high = 1.2) {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const n = Math.floor(Math.hypot(dx, dz) / (wide * 1.8));
  for (let k = 0; k < n; k++) s.box(wide, high, 0.7, hex, a[0] + (dx * (k + 0.5)) / n, y, a[1] + (dz * (k + 0.5)) / n, { skin: STONE, turn: [0, Math.atan2(-dz, dx), 0] });
}
/** Teeth round a tower r m wide. */
function crownOf(s: Shape, x: number, y: number, z: number, r: number, n: number, hex: number, high = 1.1) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    s.box((r * 3.4) / n, high, 0.6, hex, x + Math.sin(a) * r, y, z + Math.cos(a) * r, { skin: STONE, turn: [0, a, 0] });
  }
}
/** A row of `n` arched openings across the front of a wall at z, `gap` m apart. */
function arcade(s: Shape, n: number, gap: number, w: number, h: number, x: number, y: number, z: number, hex: number, skin: number, yaw = 0) {
  for (let k = 0; k < n; k++) {
    const along = (k - (n - 1) / 2) * gap;
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(arch(w, h).map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.12, bevelEnabled: false });
    s.add(g.rotateY(yaw), hex, x + Math.cos(yaw) * along, y, z - Math.sin(yaw) * along, { skin });
  }
}
/** A roof with two slopes over w by d, its ridge along x, `rise` m high at the ridge. */
export function gable(s: Shape, w: number, d: number, rise: number, hex: number, x: number, y: number, z: number, skin = TIN, over = 0.5) {
  const slope = Math.hypot(d / 2 + over, rise);
  const lean = Math.atan2(rise, d / 2 + over);
  for (const side of [1, -1]) s.add(new THREE.BoxGeometry(w + 2 * over, 0.1, slope), hex, x, y + rise / 2, z + (side * (d / 2 + over)) / 2, { skin, turn: [side * lean, 0, 0] });
  return s;
}
/** Its two end walls, up to the ridge. */
export const ends = (s: Shape, w: number, d: number, rise: number, hex: number, x: number, y: number, z: number, skin: number) => {
  for (const side of [1, -1]) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]), { depth: 0.2, bevelEnabled: false });
    s.add(g.rotateY(Math.PI / 2), hex, x + side * (w / 2) - (side > 0 ? 0.2 : 0), y, z, { skin });
  }
};
/** Prayer flags on a line from a to b. */
function prayers(s: Shape, a: [number, number, number], b: [number, number, number], sag: number, n: number) {
  const at = s.line(a, b, sag, 0.03, DARK, 8);
  const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  for (let k = 1; k < n; k++) {
    const [x, y, z] = at(k / n);
    s.add(new THREE.PlaneGeometry(0.62, 0.5), FLAGS[k % 5], x, y - 0.28, z, { both: true, turn: [0, yaw, 0], skin: FLUTTER, glow: 0.5 });
  }
}
/** Leaves: `n` small clumps over a ball about (x, y, z), w by h by d m. */
export function leaves(s: Shape, n: number, x: number, y: number, z: number, w: number, h: number, d: number, clump = 0.8) {
  for (let k = 0; k < n; k++) {
    // Evenly spread over the ball by the golden angle, a little out of place.
    const [t, a] = [(k + 0.5) / n, k * 2.39996];
    const up = 1 - 1.7 * t;
    const r = Math.sqrt(Math.max(0.05, 1 - up * up)) * (0.72 + 0.28 * Math.sin(k * 5.3));
    const size = clump * (0.75 + 0.5 * Math.abs(Math.sin(k * 3.7)));
    s.add(new THREE.IcosahedronGeometry(size, 0), k % 3 ? 0x3f5f26 : 0x55752f, x + (Math.cos(a) * r * w) / 2, y + (up * h) / 2, z + (Math.sin(a) * r * d) / 2, { skin: MOSSY, turn: [k, k * 2, k * 3], scale: [1.15, 0.62, 1.15] });
  }
}
/** A creeper up a wall from its foot, w m wide there and h m high, ragged at its edge; `side`: the wall faces ±x, not +z. */
function creeper(s: Shape, x: number, y: number, z: number, w: number, h: number, side = 0) {
  const n = Math.round(w * h * 1.5);
  for (let k = 0; k < n; k++) {
    const up = ((k + 0.5) / n) ** 1.25;
    const along = (((k * 0.618034) % 1) - 0.5) * w * (1 - up * 0.8) * (0.8 + 0.3 * Math.sin(up * 9 + x));
    const size = 0.62 - up * 0.24;
    s.add(new THREE.IcosahedronGeometry(size, 0), k % 3 ? 0x3d5c25 : 0x54722f, x + (side ? 0.04 * side : along), y + up * h, z + (side ? along : 0.04), { skin: MOSSY, turn: [0, 0, k * 1.7], scale: side ? [0.3, 1, 1.1] : [1.1, 1, 0.3] });
  }
}
/** A window as a gompa has them: framed in black, wider at its foot, under a red lintel. */
function gompaWindow(s: Shape, x: number, y: number, z: number, big = 1) {
  s.slab([[-0.85 * big, 0], [0.85 * big, 0], [0.66 * big, 2.1 * big], [-0.66 * big, 2.1 * big]], 0.12, DARK, x, y, z + 0.1);
  s.box(0.9 * big, 1.45 * big, 0.06, 0x3a3f42, x, y + 0.32 * big, z + 0.13, { skin: PANE });
  s.box(1.9 * big, 0.24, 0.5, 0x8c3a2c, x, y + 2.1 * big, z + 0.25);
}

export const LANDMARKS = {
  // A hill fort: eight curtain walls between round bastions, a gatehouse, and a palace and a watchtower within.
  fort() {
    const s = new Shape();
    s.fine = 5;
    const R = 40;
    const corner = (k: number): [number, number] => [Math.sin(((k + 0.5) / 8) * Math.PI * 2) * R, Math.cos(((k + 0.5) / 8) * Math.PI * 2) * R];
    for (let k = 0; k < 8; k++) {
      const [a, b] = [corner(k - 1), corner(k)];
      const [mx, mz, long] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1])];
      s.add(new THREE.BoxGeometry(long, 23, 3.2), k % 2 ? 0xbd8f59 : SANDSTONE, mx, -0.9, mz, { skin: STONE, turn: [0, (k / 8) * Math.PI * 2, 0] });
      teeth(s, [a[0] * 1.03, a[1] * 1.03], [b[0] * 1.03, b[1] * 1.03], 10.4, SANDSTONE);
      s.turned([[6.6, -12], [5.4, 0], [4.9, 10], [5.5, 11.4], [5.5, 13.4], [4.7, 13.4], [4.7, 12.6], [0, 12.6]], SANDSTONE, b[0], 0, b[1], { skin: STONE, n: 12 });
      crownOf(s, b[0], 13.4, b[1], 5.1, 10, SANDSTONE);
    }
    // The gatehouse, over the front wall.
    const z = Math.cos(Math.PI / 8) * R;
    s.box(15, 27, 8, SANDSTONE, 0, -10, z, { skin: STONE });
    s.slab(arch(8.4, 13), 0.5, 0xd8b27c, 0, 0, z + 4.3, { skin: STONE });
    s.slab(arch(5.6, 9.5), 0.3, DARK, 0, 0, z + 4.4).slab(arch(4.8, 8.4), 0.2, 0x5a3c25, 0, 0, z + 4.5, { skin: PLANK });
    for (const x of [-7.5, 7.5]) {
      s.turned([[4.2, -11], [3.6, 0], [3.2, 18], [3.6, 18.6], [3.6, 19.4], [0, 19.4]], SANDSTONE, x, 0, z + 1, { skin: STONE, n: 12 });
      s.with(pavilion(1.9, 0xd4ab76, STONE), x, 19.3, z + 1);
    }
    for (const x of [-3.6, 0, 3.6]) s.with(pavilion(1.1, 0xd4ab76, STONE), x, 17, z);
    // The palace: two storeys of arched windows under domes.
    const palace = 0xd6b282;
    s.box(28, 13, 17, palace, 0, 0, -9, { skin: PLASTER }).box(30, 0.7, 19, SANDSTONE, 0, 13, -9, { skin: STONE }).box(29, 0.4, 18, SANDSTONE, 0, 6.6, -9, { skin: STONE });
    s.box(18, 7.6, 11, palace, 0, 13.7, -10, { skin: PLASTER }).box(20, 0.6, 13, SANDSTONE, 0, 21.3, -10, { skin: STONE });
    for (const [n, y, z0, w] of [[9, 1, -0.5, 1.7], [9, 8, -0.5, 1.7], [6, 15.2, -4.5, 1.6]]) arcade(s, n, 2.9, w, w * 2, 0, y, z0, 0x2c2622, PANE);
    for (const side of [1, -1]) for (const y of [1, 8]) arcade(s, 5, 3, 1.7, 3.4, side * 14, y, -9, 0x2c2622, PANE, (side * Math.PI) / 2);
    for (const [x, d] of [[-13, -1.5], [13, -1.5], [-13, -16.5], [13, -16.5]]) s.with(pavilion(1.9, 0xe0c090, PLASTER), x, 13.6, d);
    for (const x of [-8.2, 8.2]) s.with(pavilion(1.3, 0xe0c090, PLASTER), x, 21.8, -5);
    s.drum(4.4, 4.4, 1.8, palace, 0, 21.8, -10, { skin: PLASTER, n: 14 }).dome(4.6, 1.02, 0xe4c898, 0, 23.6, -10, { skin: PLASTER, n: 16 }).drum(0.05, 0.35, 2.6, GOLD, 0, 28.1, -10, { n: 6 });
    // The watchtower, and its flag.
    s.turned([[5, -2], [4.3, 6], [3.5, 27], [4.2, 28], [4.2, 29.2], [0, 29.2]], SANDSTONE, -21, 0, -17, { skin: STONE, n: 14 });
    crownOf(s, -21, 29.2, -17, 3.9, 10, SANDSTONE);
    s.with(pavilion(2.1, 0xe0c090, PLASTER), -21, 29.2, -17).drum(0.07, 0.1, 8, STEEL, -21, 35, -17, { n: 6 });
    s.add(new THREE.PlaneGeometry(3.4, 1.9, 5, 1), SAFFRON, -19.2, 41.8, -17, { both: true, skin: FLUTTER, glow: 1 });
    s.box(12, 1, 7, 0xb99a6c, 15, 0, 14, { skin: STONE }).box(9, 7, 5, palace, -17, 0, 10, { skin: PLASTER }).box(10, 0.5, 6, SANDSTONE, -17, 7, 10, { skin: STONE });
    for (const x of [-4.6, 4.6]) s.ball(0.28, BULB, x, 4.4, z + 4.9, { glow: 6, n: 6 }).lamp(x, 4.4, z + 6, 5);
    s.lamp(0, 3.5, 6, 34).lamp(-13, 5, 4, 16).lamp(13, 5, 4, 16).lamp(0, 17, -1, 16, false);
    for (const k of [1, 3, 5, 7]) s.lamp(Math.sin((k / 8) * Math.PI * 2) * 47, -4, Math.cos((k / 8) * Math.PI * 2) * 47, 17, false); // lights at the foot of the walls
    for (const x of [-15, 15]) s.lamp(x, 1, z + 11, 15, false);
    return s;
  },

  // A lighthouse in red and white bands, and its keeper's cottage.
  lighthouse() {
    const s = new Shape();
    s.turned([[5.4, -6], [5, 0], [4.8, 0.7], [0, 0.7]], WHITE, 0, 0, 0, { skin: PLASTER, n: 20 });
    const r = (y: number) => 3.4 - y * 0.052;
    for (let k = 0; k < 6; k++) s.add(new THREE.CylinderGeometry(r(k * 4 + 4), r(k * 4), 4, 20, 1, true), k % 2 ? WHITE : RED, 0, 0.7 + k * 4 + 2, 0);
    for (const [y, a] of [[3.4, 0], [9, 0.9], [14.6, -0.7], [20, 0.4]]) s.box(0.7, 1.1, 0.3, 0x23282b, Math.sin(a) * (r(y) - 0.02), 0.7 + y, Math.cos(a) * (r(y) - 0.02), { turn: [0, a, 0] });
    s.slab(arch(1.3, 2.5, false), 0.3, 0x2f5f6c, 0, 0.7, r(1) + 0.16);
    s.turned([[2.1, 24.4], [3.2, 25], [3.2, 25.5], [0, 25.5]], 0x2b3033, 0, 0, 0, { n: 20 });
    for (let k = 0; k < 14; k++) s.drum(0.035, 0.035, 1.1, 0xdedbd2, Math.sin(k * 0.4488) * 3.05, 25.5, Math.cos(k * 0.4488) * 3.05, { n: 4 });
    for (const y of [26.05, 26.6]) s.add(new THREE.TorusGeometry(3.05, 0.035, 4, 28), 0xdedbd2, 0, y, 0, { turn: [Math.PI / 2, 0, 0] });
    s.drum(1.5, 1.5, 2.7, 0xfff2cf, 0, 25.6, 0, { glow: 2.6, n: 12 });
    for (let k = 0; k < 8; k++) s.box(0.09, 2.7, 0.09, 0x2b3033, Math.sin(k * 0.7854) * 1.56, 25.6, Math.cos(k * 0.7854) * 1.56);
    s.add(new THREE.ConeGeometry(2.1, 1.7, 16), RED, 0, 29.1, 0).ball(0.3, DARK, 0, 30.1, 0).drum(0.03, 0.03, 1.6, DARK, 0, 30.2, 0, { n: 4 });
    // The cottage.
    s.box(8.4, 3.4, 5, WHITE, 8.4, -0.2, -1.4, { skin: PLASTER }).box(8.4, 3.4, 5, WHITE, 8.4, -3.6, -1.4, { skin: STONE });
    gable(s, 8.4, 5, 1.9, 0xa8412e, 8.4, 3.2, -1.4);
    ends(s, 8.4, 5, 1.9, WHITE, 8.4, 3.2, -1.4, PLASTER);
    for (const x of [6, 10.6]) s.box(1.1, 1.2, 0.1, 0x39474c, x, 1.2, 1.12, { skin: PANE });
    s.box(1, 2.1, 0.1, 0x2f5f6c, 8.3, 0, 1.12, { skin: PLANK }).box(0.7, 1.6, 0.7, 0x9b8f80, 11, 4, -1.4, { skin: STONE });
    s.ball(0.09, BULB, 8.3, 2.5, 1.35, { glow: 6, n: 6 }).lamp(8.3, 2.4, 1.7, 1.4).vent(11, 5.7, -1.4, 0.7);
    return s.beacon(0, 27, 0, 0xfff0c8, 6, true);
  },

  // A wind turbine's tower; its rotor turns by itself.
  turbine() {
    const s = new Shape();
    const white = 0xe4e6e4;
    s.turned([[2.5, -5], [2.3, 0], [1.35, 76], [0, 76]], white, 0, 0, 0, { n: 14 });
    s.box(3.1, 3.3, 9.6, white, 0, 76, 0.1).box(1.6, 0.6, 2, white, 0, 79.3, -2.4).box(1, 2.2, 0.2, 0x59646a, 0, 0.4, 2.25);
    return s.drum(3.2, 3.6, 0.7, CONCRETE, 0, -0.35, 0, { n: 14 }).beacon(0, 80.4, -2.4, 0xff2a18, 2.6);
  },
  rotor() {
    const s = new Shape();
    const white = 0xe9ebe9;
    s.add(new THREE.CylinderGeometry(1.5, 1.6, 1.6, 12), white, 0, 0, 0, { turn: [Math.PI / 2, 0, 0], skin: SPIN }).add(new THREE.SphereGeometry(1.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, 0, 0.7, { turn: [Math.PI / 2, 0, 0], skin: SPIN });
    const blade = new THREE.ExtrudeGeometry(new THREE.Shape([[-0.6, 0.8], [0.6, 0.8], [2.1, 6.5], [1.5, 16], [0.35, 38], [-0.25, 38.4], [-0.75, 16], [-0.8, 6]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.34, bevelEnabled: false });
    for (let k = 0; k < 3; k++) s.add(blade, white, 0, 0, -0.1, { turn: [0, 0, (k * Math.PI * 2) / 3], skin: SPIN });
    return s;
  },

  // An observatory: three white domes, the great one's shutter open.
  observatory() {
    const s = new Shape();
    const dome = (r: number, wall: number, x: number, z: number, open: number) => {
      s.drum(r * 0.98, r, wall + 5, WHITE, x, -5, z, { skin: PLASTER, n: 24 }).drum(r * 1.05, r * 1.05, 0.6, 0x9aa1a4, x, wall, z, { n: 24 });
      s.dome(r, 0.97, 0xd3d9dc, x, wall + 0.6, z, { n: 26 });
      s.add(new THREE.SphereGeometry(r * 1.012, 5, 14, open, 0.32, 0.05, 1.35), 0x2a221a, x, wall + 0.6, z, { glow: 0.45 });
      for (const side of [-0.05, 0.37]) s.add(new THREE.SphereGeometry(r * 1.03, 1, 14, open + side - 0.03, 0.06, 0, 1.42), 0xaab1b5, x, wall + 0.6, z, { both: true });
    };
    dome(9.2, 8.4, 0, -5, 1.1);
    dome(5, 5.2, 15.5, 3.5, 2.2);
    dome(3.5, 4, -14.5, 5.5, 0.6);
    s.box(20, 9, 7.4, 0xd8d3c6, -1.5, -5, 9.5, { skin: PLASTER }).box(21, 0.45, 8.4, 0x9aa1a4, -1.5, 4, 9.5);
    for (let k = 0; k < 6; k++) s.box(1.9, 1.5, 0.12, 0x2c3a42, -9.4 + k * 3.1, 1.5, 13.22, { skin: PANE });
    s.box(1.5, 2.5, 0.14, 0x4b3322, 8, 0, 13.24, { skin: PLANK }).drum(0.05, 0.08, 7, STEEL, -9, 4.4, 8, { n: 5 }).box(1.6, 0.06, 0.06, STEEL, -9, 10.6, 8);
    s.ball(0.12, BULB, 8, 3, 13.6, { glow: 5, n: 6 }).lamp(8, 2.9, 14, 1.6).lamp(-5, 2.6, 15, 1.2);
    return s.beacon(-9, 11.6, 8, 0xff2a18, 1.4);
  },

  // A radio telescope: a dish 25 m across, tipped at the sky.
  dish() {
    const s = new Shape();
    const [lean, focus, up] = [0.66, 5.6, 11];
    const at = (x: number, y: number, z: number): [number, number, number] => [x, up + y * Math.cos(lean) - z * Math.sin(lean), 0.6 + y * Math.sin(lean) + z * Math.cos(lean)]; // from the dish's own frame
    const bowl = (r: number) => (r * r) / (4 * focus);
    const profile = Array.from({ length: 8 }, (_, k): [number, number] => [(k / 7) * 12.4, bowl((k / 7) * 12.4)]);
    s.turned(profile, 0xe2e4e2, ...at(0, 0, 0), { n: 28, both: true, turn: [lean, 0, 0] });
    s.add(new THREE.TorusGeometry(12.4, 0.14, 5, 32).rotateX(Math.PI / 2), 0xb4b9ba, ...at(0, bowl(12.4), 0), { turn: [lean, 0, 0] });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const rib = (r: number, down: number) => at(Math.sin(a) * r, bowl(r) - down, Math.cos(a) * r);
      s.bar(rib(1.5, 1.5), rib(7.5, 1), 0.16, 0x9ba2a4).bar(rib(7.5, 1), rib(12.2, 0.1), 0.13, 0x9ba2a4);
    }
    for (const a of [0.3, 2.4, 4.5]) s.bar(at(Math.sin(a) * 10.5, bowl(10.5), Math.cos(a) * 10.5), at(0, focus + 0.6, 0), 0.16, 0xc9cdcd);
    s.add(new THREE.CylinderGeometry(0.75, 0.95, 1.5, 10), 0xc9cdcd, ...at(0, focus + 0.5, 0), { turn: [lean, 0, 0] });
    s.turned([[4, -5], [3.6, 0.4], [2.5, 1.6], [2.3, 7.4], [2.8, 7.8], [0, 7.8]], 0xcfcabf, 0, 0, 0, { skin: PLASTER, n: 16 });
    s.box(5.2, 3.2, 4.4, 0xaeb4b5, 0, 7.8, -0.8).box(1.1, 2.6, 6, 0x8f9698, -2, 9, -3).box(1.1, 2.6, 6, 0x8f9698, 2, 9, -3).box(1, 2.1, 0.14, 0x59646a, 0, 0.4, 3.2);
    return s.beacon(...at(0, focus + 1.7, 0), 0xff2a18, 1.4);
  },

  // A monastery on its shelf: whitewashed blocks one above the other, banded in red, a golden roof on top.
  monastery() {
    const s = new Shape();
    s.fine = 3;
    const wash = 0xece7dc;
    const block = (w: number, h: number, d: number, x: number, z: number, hex = wash, foot = -18) => {
      s.box(w, h - foot, d, hex, x, foot, z, { skin: PLASTER });
      s.box(w + 0.3, 1.7, d + 0.3, MAROON, x, h - 1.9, z, { skin: PLASTER }).box(w + 0.9, 0.3, d + 0.9, 0xf2eee4, x, h - 0.2, z);
    };
    block(24, 13.5, 12, 0, -7);
    block(11, 8.4, 9, -16.5, -3.4);
    block(10, 10, 8.6, 16, -4.6, 0xd9b36a);
    block(14, 21.5, 9, 0, -8, 0xb4552f, 13);
    s.box(30, 19, 9, 0xd9d2c3, 0, -18, 2.5, { skin: STONE }).box(30, 0.9, 0.5, wash, 0, 1, 6.9, { skin: PLASTER });
    for (const [n, gap, x, y, z] of [[6, 3.7, 0, 3.4, -1], [6, 3.7, 0, 7.6, -1], [3, 3.2, -16.5, 2.6, 1.1], [3, 2.9, 16, 3.2, -0.3], [2, 3, 16, 6.4, -0.3], [4, 3.2, 0, 15.6, -3.5]]) for (let k = 0; k < n; k++) gompaWindow(s, x + (k - (n - 1) / 2) * gap, y, z, 0.9);
    s.slab([[-2, 0], [2, 0], [1.7, 3.6], [-1.7, 3.6]], 0.2, DARK, 0, 1, -0.85).box(2.2, 2.9, 0.1, 0x8c3a2c, 0, 1, -0.78, { skin: PLANK }).box(5, 0.35, 1.8, 0x8c3a2c, 0, 4.7, -0.3);
    const roof = (w: number, y: number, z: number, x = 0) => s.add(new THREE.CylinderGeometry(w * 0.36, w * 0.8, w * 0.26, 4, 1).rotateY(Math.PI / 4), GOLD, x, y + w * 0.13, z).drum(0.05, 0.3, w * 0.3, GOLD, x, y + w * 0.26, z, { n: 6 });
    roof(9.5, 21.6, -8);
    roof(3.8, 24.1, -8);
    for (const x of [-11, 11]) s.drum(0.35, 0.45, 1.6, GOLD, x, 13.5, -2, { n: 8 }).drum(0.02, 0.2, 0.7, GOLD, x, 15.1, -2, { n: 6 });
    for (let k = 0; k < 12; k++) s.box(2.6, 1, 0.75, 0xcfc7b6, -11.5 - k * 0.55, 0.4 - k * 0.75, 7.4 + k * 0.5, { skin: STONE });
    prayers(s, [0, 25.5, -8], [-25, 4, 6], 3.5, 22);
    prayers(s, [0, 25.5, -8], [25, 3, 7], 3.5, 22);
    for (const x of [-9, 9]) s.ball(0.13, BULB, x, 3.6, 0.2, { glow: 5, n: 6 }).lamp(x, 3.5, 1, 5);
    return s.lamp(0, 16, 0, 9, false).lamp(-16.5, 4, 6, 6, false).lamp(16, 4, 6, 6, false).vent(-19, 9, -4, 0.9);
  },

  // A solar tower: the mirrors in rings round it send it the sun, and its head shines white with it.
  suntower() {
    const s = new Shape();
    s.turned([[5, -6], [4.4, 0], [3, 30], [2.7, 62], [3.6, 63], [3.6, 64.4], [2.9, 64.4], [0, 64.4]], 0xd9d4c8, 0, 0, 0, { skin: PLASTER, n: 18 });
    s.drum(3.1, 3.1, 8, 0xfff3da, 0, 64.4, 0, { skin: SUNLIT, n: 18 }).drum(3.6, 3.6, 2.2, 0xc9c4b8, 0, 72.4, 0, { n: 18 }).drum(0.06, 0.1, 5, STEEL, 0, 74.6, 0, { n: 5 });
    s.box(16, 4.6, 9, 0xd9d4c8, 0, -0.3, 8, { skin: PLASTER }).box(16.6, 0.4, 9.6, CONCRETE, 0, 4.3, 8);
    for (const x of [-5.4, -1.8, 1.8, 5.4]) s.box(1.8, 1.3, 0.12, 0x2c3a42, x, 1.6, 12.5, { skin: PANE });
    s.lamp(0, 3.4, 14, 3);
    return s.beacon(0, 79.8, 0, 0xff2a18, 2.6).beacon(0, 40, 3, 0xff2a18, 1.8);
  },
  // One of its mirrors, on a post.
  mirror() {
    const s = new Shape();
    s.drum(0.16, 0.2, 3.6, STEEL, 0, -0.6, -0.1, { n: 6 });
    return s.add(new THREE.BoxGeometry(7.4, 0.1, 5.6), 0x9fc4e6, 0, 3.2, 0.2, { skin: SOLAR, turn: [0.62, 0, 0] });
  },

  // A brick kiln: an oval of arches burning round and round, its tall chimney in the middle.
  kiln() {
    const s = new Shape();
    const clay = 0x87513c;
    s.add(new THREE.CylinderGeometry(1, 1.06, 5, 32).scale(21, 1, 12), clay, 0, 0.7, 0, { skin: BRICK }).add(new THREE.CylinderGeometry(1, 1, 0.3, 32).scale(19.6, 1, 10.8), 0x8d7358, 0, 3.3, 0, { skin: EARTH });
    for (let k = 0; k < 22; k++) {
      const a = ((k + 0.5) / 22) * Math.PI * 2;
      const [x, z] = [Math.sin(a) * 21, Math.cos(a) * 12];
      const yaw = Math.atan2(Math.sin(a) / 21, Math.cos(a) / 12);
      s.add(new THREE.ExtrudeGeometry(new THREE.Shape(arch(1.5, 2.1, false).map(([u, v]) => new THREE.Vector2(u, v))), { depth: 0.5, bevelEnabled: false }).rotateY(yaw), k % 9 === 2 ? 0xff7a2a : 0x241813, x * 0.995, 0.1, z * 0.995, { glow: k % 9 === 2 ? 1.6 : 0 });
    }
    s.turned([[3, -1], [2.5, 4], [1.45, 32], [1.75, 32.6], [1.75, 33.6], [1.2, 33.6]], clay, 0, 0, 0, { skin: BRICK, n: 16 });
    for (const y of [12, 20, 27]) s.drum(2.5 - y * 0.036, 2.55 - y * 0.036, 0.3, RUST, 0, y, 0, { n: 16 });
    s.box(3, 1.2, 9, 0x8d7358, 0, -0.2, 15.6, { skin: EARTH, turn: [0.36, 0, 0] });
    for (const [x, z] of [[-9, 2], [8, -3], [4, 5]]) s.box(2.6, 0.9, 1.3, 0xb0603e, x, 3.4, z, { skin: BRICK });
    return s.vent(0, 34, 0, 3.4).beacon(0, 34.4, 1, 0xff2a18, 1.2);
  },
  // Bricks stacked to dry, under straw.
  bricks() {
    const s = new Shape();
    s.box(4, 1.5, 1.3, 0xad5c3c, 0, -0.2, 0, { skin: BRICK });
    return s.box(4.3, 0.16, 1.7, 0xc2a25c, 0, 1.3, 0, { skin: THATCH });
  },

  // A mill that has stopped: saw-toothed roofs, a broken chimney, creepers up its walls.
  mill() {
    const s = new Shape();
    const wall = 0x805140;
    s.box(44, 11, 20, wall, 0, -3, 0, { skin: BRICK }).box(30, 4.4, 0.7, wall, 0, 5, 9.75, { skin: BRICK }).box(31, 0.4, 1, 0xb9a88c, 0, 9.4, 9.8, { skin: STONE });
    for (let k = 0; k < 5; k++) {
      const x = -22 + k * 8.8;
      s.slab([[0, 0], [8.8, 0], [0, 3.6]], 20, k === 3 ? RUST : 0x7d7468, x, 8, 10, { skin: TIN });
      s.box(0.12, 3.2, 18.6, 0x1d272b, x - 0.05, 8.2, 0);
      for (let m = 0; m < 6; m++) s.box(0.16, 3.2, 0.14, 0xb9b2a0, x - 0.08, 8.2, -8 + m * 3.2);
    }
    for (let k = 0; k < 9; k++) if (k !== 4) s.slab(arch(2.2, 4, false), 0.12, 0x1b2022, -18.4 + k * 4.6, 0.8, 10.12).box(2.7, 0.3, 0.4, 0xb9a88c, -18.4 + k * 4.6, 0.5, 10.1, { skin: STONE }).box(2.2, 0.1, 0.18, 0xa39b88, -18.4 + k * 4.6, 2.4, 10.1).box(0.1, 3, 0.18, 0xa39b88, -18.4 + k * 4.6, 0.8, 10.1);
    s.slab(arch(4, 4.6, false), 0.12, 0x120f0d, 0, 0, 10.12).box(1.9, 3.7, 0.12, 0x6b5138, -1.2, 0, 10.5, { skin: PLANK, turn: [0, -0.7, 0] });
    // The chimney has lost its top, the end wall a corner.
    s.turned([[2.8, -2], [2.3, 2], [1.7, 25], [1.2, 25]], wall, 27.5, 0, -5, { skin: BRICK, n: 14 });
    for (const [a, h] of [[0.3, 1.8], [1.2, 0.8], [2.6, 2.6], [3.6, 1.3]]) s.box(1, h, 0.45, wall, 27.5 + Math.sin(a) * 1.45, 25, -5 + Math.cos(a) * 1.45, { skin: BRICK, turn: [0, a, 0] });
    for (let k = 0; k < 16; k++) s.box(0.7 + (k % 3) * 0.4, 0.5 + (k % 4) * 0.2, 0.7, wall, -24.5 - ((k * 7) % 5) * 0.8, -0.1 + (k % 3) * 0.25, -8 + ((k * 5) % 9), { skin: BRICK, turn: [k * 0.4, k, k * 0.3] });
    // A tank on rusted legs.
    for (const [x, z] of [[1.6, 1.6], [1.6, -1.6], [-1.6, 1.6], [-1.6, -1.6]]) s.bar([-31 + x * 1.3, -0.4, 4 + z * 1.3], [-31 + x, 9, 4 + z], 0.22, RUST);
    for (const y of [3, 6]) for (const x of [-1.8, 1.8]) s.bar([-31 + x, y, 2.2], [-31 + x, y, 5.8], 0.1, RUST).bar([-32.8, y, 4 + x], [-29.2, y, 4 + x], 0.1, RUST);
    s.drum(2.6, 2.6, 3.6, RUST, -31, 9, 4, { skin: TIN, n: 14 }).add(new THREE.ConeGeometry(2.8, 1, 14), RUST, -31, 13.1, 4, { skin: TIN });
    for (const [x, w, h] of [[-19.5, 5, 8.6], [-9.2, 3, 3.4], [14, 3.4, 5], [19.6, 4.6, 9.2]]) creeper(s, x, 0, 10.1, w, h);
    creeper(s, -22.1, 0, 3, 7, 8, -1);
    creeper(s, 22.1, 0, -3, 8, 9, 1);
    for (const [x, y, z] of [[-12, 10.6, 2], [4, 11, -4], [18, 10.2, 5]]) leaves(s, 9, x, y, z, 2.6, 1.8, 2.2, 0.6); // saplings in its gutters
    return s;
  },

  // A tea factory: three long floors of windows for the leaf to wither behind, under a green roof; a boiler house and its
  // chimney, a glasshouse for drying.
  teafactory() {
    const s = new Shape();
    const [wall, roof, trim] = [0xe6e0cf, 0x4f6e58, 0x8f9a86];
    s.box(40, 11.4, 12, wall, 0, -2, 0, { skin: PLASTER }).box(40.4, 2.6, 12.4, 0x8d8577, 0, -2.2, 0, { skin: STONE });
    gable(s, 40, 12, 4.2, roof, 0, 9.4, 0, TIN, 0.8);
    ends(s, 40, 12, 4.2, wall, 0, 9.4, 0, PLASTER);
    for (const side of [1, -1]) {
      for (const y of [1.1, 4.1, 7]) {
        s.box(38, 1.75, 0.1, 0x2a3236, 0, y, side * 6.02, { skin: PANE });
        for (let k = 0; k <= 19; k++) s.box(0.14, 1.75, 0.2, k % 4 ? trim : wall, -19 + k * 2, y, side * 6.04);
        s.box(38.4, 0.12, 0.24, trim, 0, y + 0.86, side * 6.04).box(38.4, 0.16, 0.5, wall, 0, y - 0.16, side * 6.1, { skin: PLASTER });
      }
    }
    // The front's own gable, with the name on it, over the way in.
    s.box(12, 12, 1.6, wall, 0, -2, 5.8, { skin: PLASTER }).slab([[-6, 0], [6, 0], [0, 3.6]], 1.6, wall, 0, 10, 6.6, { skin: PLASTER });
    for (const side of [1, -1]) s.add(new THREE.BoxGeometry(7.4, 0.14, 3), roof, side * 3.15, 11.85, 5.6, { skin: TIN, turn: [0, 0, -side * 0.54] });
    s.box(23, 1.1, 0.12, 0x2f5140, 0, 8.4, 6.58).box(3.6, 3.4, 0.14, 0x3c5a49, 0, 0, 6.6, { skin: PLANK }).box(5, 0.16, 2.4, roof, 0, 3.75, 7.6, { skin: TIN });
    for (const x of [-3.8, 3.8]) for (const y of [1, 4.6]) s.box(1.7, 1.9, 0.12, 0x2a3236, x, y, 6.6, { skin: PANE }).box(1.95, 0.16, 0.3, trim, x, y - 0.18, 6.64);
    for (const x of [-2.3, 2.3]) s.drum(0.07, 0.07, 3.7, 0x5c6a60, x, 0, 8.6, { n: 6 });
    for (const x of [-14, 0, 14]) s.box(2.2, 1.5, 2.2, wall, x, 12.2, 0, { skin: PLASTER }).box(2.8, 0.14, 2.8, roof, x, 13.7, 0, { skin: TIN });
    // The boiler house.
    s.box(14, 5.4, 9, 0x9a5c44, 27, -0.8, 1, { skin: BRICK });
    gable(s, 14, 9, 2.2, 0x6f6a60, 27, 4.6, 1, TIN, 0.4);
    ends(s, 14, 9, 2.2, 0x9a5c44, 27, 4.6, 1, BRICK);
    s.turned([[1.3, -1], [1.1, 1], [0.75, 19], [0.95, 19.3], [0.95, 19.9], [0.7, 19.9]], 0x9a5c44, 30, 0, -5.6, { skin: BRICK, n: 12 }).vent(30, 20.2, -5.6, 1.5);
    for (const x of [22.6, 26, 30.6]) s.box(1.5, 1.7, 0.12, 0x2a3236, x, 1.4, 5.54, { skin: PANE });
    // The glasshouse.
    s.box(13, 1.7, 6, wall, -27, -0.8, 0, { skin: PLASTER }).box(12.8, 1.7, 5.8, 0x9fb7b5, -27, 0.9, 0, { skin: PANE });
    gable(s, 13, 6, 1.7, 0xa9c0bd, -27, 2.6, 0, PANE, 0.1);
    for (let k = 0; k <= 8; k++) for (const side of [1, -1]) s.box(0.09, 1.75, 0.09, WHITE, -33.4 + k * 1.6, 0.9, side * 3).bar([-33.4 + k * 1.6, 2.62, side * 3.1], [-33.4 + k * 1.6, 4.36, 0], 0.09, WHITE);
    s.fine = 3;
    for (const x of [-3, 3]) s.ball(0.1, BULB, x, 3.55, 7.9, { glow: 6, n: 6 }).lamp(x, 3.5, 7.9, 1.6);
    return s.lamp(27, 4.4, 6.4, 1.6).ball(0.1, BULB, 27, 4.4, 5.8, { glow: 6, n: 6 });
  },

  // The manager's bungalow: white walls and a red roof, a veranda round it with a chair out.
  bungalow() {
    const s = new Shape();
    const [wall, roof] = [0xece7da, 0x99402c];
    s.box(13, 4.6, 8, wall, 0, -1.2, 0, { skin: PLASTER }).box(16.4, 1.7, 11.4, 0x958c7c, 0, -1.4, 0, { skin: STONE });
    // A hipped roof, standing out over the veranda.
    s.add(new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4), roof, 0, 4.5, 0, { skin: TIN, scale: [12.4, 3, 8.6] });
    s.box(1, 3.6, 1, 0x8a4a38, 3.4, 3.6, -1, { skin: BRICK }).vent(3.4, 7.4, -1, 0.6);
    for (let k = 0; k < 7; k++) for (const z of [-5.3, 5.3]) s.drum(0.09, 0.11, 2.8, WHITE, -7.8 + k * 2.6, 0.3, z, { n: 6 });
    for (const x of [-7.8, 7.8]) for (const z of [-1.8, 1.8]) s.drum(0.09, 0.11, 2.8, WHITE, x, 0.3, z, { n: 6 });
    for (const x of [-4.6, -2, 2, 4.6]) s.box(1.2, 1.5, 0.12, 0x2a3236, x, 1.2, 4.02, { skin: PANE }).box(0.45, 1.6, 0.1, 0x4d6e5c, x - 0.85, 1.15, 4.06, { skin: PLANK }).box(0.45, 1.6, 0.1, 0x4d6e5c, x + 0.85, 1.15, 4.06, { skin: PLANK });
    s.box(1.3, 2.3, 0.12, 0x5a4030, 0, 0.3, 4.03, { skin: PLANK }).box(2.6, 0.5, 1.6, 0x958c7c, 0, -0.3, 6.1, { skin: STONE });
    s.box(0.62, 0.08, 0.6, 0x9c7f4e, -4.6, 0.72, 5, { skin: PLANK }).box(0.62, 0.7, 0.07, 0x9c7f4e, -4.6, 0.75, 4.72, { skin: PLANK, turn: [-0.2, 0, 0] });
    leaves(s, 12, -8.6, 1, 6.6, 2.2, 1.6, 1.8, 0.45);
    leaves(s, 12, 8.7, 0.9, 6.4, 2.4, 1.5, 1.8, 0.45);
    s.ball(0.09, BULB, 0, 2.75, 5, { glow: 5, n: 6 });
    return s.lamp(0, 2.7, 5, 1.1);
  },

  // A hotel nobody stays at any more: two floors of verandas, gables, a turret, boards over its windows, a hole in its roof.
  hotel() {
    const s = new Shape();
    const [cream, beam, roof] = [0xb9ad92, 0x3f3126, 0x58685c];
    s.box(34, 8.6, 12, cream, 0, -1.6, 0, { skin: PLASTER }).box(34.4, 1.8, 12.4, 0x857a6b, 0, -1.6, 0, { skin: STONE });
    gable(s, 34, 12, 4.4, roof, 0, 7, 0);
    ends(s, 34, 12, 4.4, cream, 0, 7, 0, PLASTER);
    for (const x of [-11.5, 11.5]) {
      // A gabled bay at each end of the front, half-timbered.
      s.box(7, 8.6, 3, cream, x, -1.6, 7, { skin: PLASTER });
      s.slab([[-4, 0], [4, 0], [0, 4.2]], 0.3, cream, x, 7, 8.6, { skin: PLASTER });
      for (const side of [1, -1]) s.bar([x + side * 4.3, 6.8, 8.8], [x, 11.4, 8.8], 0.3, beam).add(new THREE.BoxGeometry(6, 0.12, 8), roof, x + side * 2.1, 9.1, 5, { skin: TIN, turn: [0, 0, -side * 0.815] });
      for (const y of [0.4, 3.5, 6.8]) s.box(7.1, 0.25, 0.16, beam, x, y, 8.56);
      for (const u of [-3.4, 0, 3.4]) s.box(0.25, 7, 0.16, beam, x + u, 0.2, 8.56);
      for (const y of [1, 4.2]) for (const u of [-1.7, 1.7]) s.box(1.5, 1.8, 0.12, 0x17191a, x + u, y, 8.54).add(new THREE.BoxGeometry(2.1, 0.26, 0.08), 0x8a7455, x + u, y + 0.9, 8.68, { skin: PLANK, turn: [0, 0, y > 2 ? 0.4 : -0.35] });
    }
    // The veranda between them, on two floors, and its rails, some gone.
    s.box(16, 0.24, 3.4, 0x6e5a42, 0, 0, 7.4, { skin: PLANK }).box(16, 0.24, 3.4, 0x6e5a42, 0, 3.4, 7.4, { skin: PLANK }).add(new THREE.BoxGeometry(16.4, 0.12, 3.9), roof, 0, 6.95, 7.6, { skin: TIN, turn: [0.16, 0, 0] });
    for (let k = 0; k < 7; k++) s.box(0.2, 6.8, 0.2, 0x9c9079, -7.8 + k * 2.6, 0.1, 8.9);
    for (let k = 0; k < 6; k++) for (const y of [0.3, 3.65]) if ((k * 5 + (y > 2 ? 2 : 0)) % 7) s.box(2.5, 0.08, 0.08, 0x9c9079, -6.5 + k * 2.6, y + 0.85, 8.9).box(2.5, 0.08, 0.08, 0x9c9079, -6.5 + k * 2.6, y + 0.3, 8.9);
    for (const y of [0.3, 3.7]) for (let k = 0; k < 5; k++) s.box(1.3, k === 2 && y < 2 ? 2.6 : 1.9, 0.12, 0x17191a, -6 + k * 3, y + (k === 2 && y < 2 ? 0 : 0.6), 6.04);
    s.box(14, 1.15, 0.2, 0x4c2a22, 0, 7.16, 9.5);
    for (const x of [-6.6, 6.6]) s.bar([x, 6.8, 8.9], [x, 7.2, 9.45], 0.1, beam);
    // The turret, a light still in some hotels' top window.
    s.drum(2.7, 2.7, 12.4, cream, 17.4, -1.6, 4.6, { skin: PLASTER, n: 8 }).add(new THREE.ConeGeometry(3.5, 4.4, 8), roof, 17.4, 13, 4.6, { skin: TIN }).drum(0.03, 0.1, 1.4, DARK, 17.4, 15.1, 4.6, { n: 5 });
    s.box(1.1, 1.7, 0.2, 0x17191a, 17.4, 7.6, 7.05).box(0.8, 1.3, 0.24, 0xffc27a, 17.4, 7.8, 7.08, { skin: SOME, glow: 3 });
    for (const x of [-9, 6]) s.box(1.3, 5, 1.3, 0x7d5140, x, 8, -2.4, { skin: BRICK }).box(1.6, 0.3, 1.6, 0x7d5140, x, 13, -2.4, { skin: BRICK });
    s.add(new THREE.CircleGeometry(1.7, 7), 0x0d0c0b, 3.4, 9.36, 3.5, { turn: [-Math.PI / 2 + 0.6, 0, 0], both: true });
    for (const k of [0, 1, 2]) s.bar([2.4 + k, 8.6, 4.5], [2.7 + k * 0.8, 10.2, 2.3], 0.12, beam);
    creeper(s, -15.4, -0.4, 6.1, 3.4, 7);
    creeper(s, -17.1, -0.4, 0, 6, 9, -1);
    creeper(s, 17.1, -0.4, -2, 5, 6, 1);
    return s;
  },
  // A cottage of the hill station, shut up.
  cottage() {
    const s = new Shape();
    s.box(8, 4.8, 6, 0xb3a78e, 0, -1.6, 0, { skin: PLASTER }).box(8.3, 1.7, 6.3, 0x857a6b, 0, -1.5, 0, { skin: STONE });
    gable(s, 8, 6, 3.2, 0x6b4638, 0, 3.2, 0);
    ends(s, 8, 6, 3.2, 0xb3a78e, 0, 3.2, 0, PLASTER);
    for (const x of [-2.4, 2.4]) s.box(1.2, 1.3, 0.1, 0x17191a, x, 1.1, 3.04).add(new THREE.BoxGeometry(1.7, 0.24, 0.07), 0x8a7455, x, 1.75, 3.12, { skin: PLANK, turn: [0, 0, x * 0.16] });
    s.box(1.1, 2.2, 0.1, 0x5a4634, 0, 0.2, 3.04, { skin: PLANK }).box(3, 0.1, 1.6, 0x6b4638, 0, 2.7, 3.8, { skin: TIN }).box(1, 4, 1, 0x7d5140, -2.6, 3.6, -1, { skin: BRICK });
    for (const x of [-1.4, 1.4]) s.box(0.14, 2.7, 0.14, 0x8f8470, x, 0, 4.5);
    return s;
  },
  // Its amusement park's wheel, rusted where it stopped.
  bigwheel() {
    const s = new Shape();
    const [r, hub] = [9, 10.8];
    const [ca, sa] = [Math.cos(0.05), Math.sin(0.05)];
    const at = (a: number, d: number, z: number): [number, number, number] => [Math.sin(a) * d * ca, hub + Math.cos(a) * d + Math.sin(a) * d * sa, z];
    for (const z of [-0.8, 0.8]) {
      s.add(new THREE.TorusGeometry(r, 0.11, 4, 36), RUST, 0, hub, z, { skin: TIN, turn: [0, 0, 0.05] }).add(new THREE.TorusGeometry(r * 0.55, 0.07, 4, 24), RUST, 0, hub, z, { skin: TIN });
      for (let k = 0; k < 12; k++) s.bar(at((k / 12) * Math.PI * 2, 0.4, z), at((k / 12) * Math.PI * 2, r, z), 0.09, RUST, { skin: TIN });
      for (const x of [-1, 1]) s.bar([x * 5.2, -0.5, z * 3], [0, hub, z * 1.3], 0.32, 0x5f6e64, { skin: TIN });
    }
    for (let k = 0; k < 12; k++) {
      const [x, y] = at((k / 12) * Math.PI * 2, r, 0);
      s.bar([x, y, -0.8], [x, y, 0.8], 0.08, RUST);
      if (k === 2 || k === 7) continue; // two have come down
      s.box(1.4, 0.75, 1.2, [0x8a4a3c, 0x4f6a72, 0x9a8248][k % 3], x, y - 1.75, 0).add(new THREE.ConeGeometry(1.05, 0.5, 6), [0x9a8248, 0x8a4a3c, 0x4f6a72][k % 3], x, y - 0.15, 0);
      for (const u of [-0.6, 0.6]) s.box(0.05, 1.2, 0.05, RUST, x + u, y - 1.2, 0);
    }
    s.box(1.4, 0.75, 1.2, 0x8a4a3c, 6.4, -0.12, 3.2, { turn: [0.3, 0.8, 1.2] }).box(2.2, 2.3, 1.8, 0x7e8a78, -5.4, 0, 4, { skin: PLANK }).box(2.6, 0.14, 2.2, 0x8a4a3c, -5.4, 2.3, 4, { skin: TIN });
    return s;
  },
  bandstand() {
    const s = new Shape();
    s.drum(4.4, 4.5, 1.5, 0x9b9080, 0, -0.6, 0, { skin: STONE, n: 8 }).add(new THREE.ConeGeometry(5.4, 2.2, 8, 1, true), 0x58685c, 0, 5.1, 0, { skin: TIN, both: true }).drum(0.9, 1, 0.7, 0x58685c, 0, 5.8, 0, { n: 8 }).add(new THREE.ConeGeometry(1.2, 0.9, 8), 0x58685c, 0, 6.9, 0);
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      const [x, z] = [Math.sin(a) * 4, Math.cos(a) * 4];
      s.drum(0.08, 0.1, 3.4, 0x9c9079, x, 0.8, z, { n: 6 });
      const [u, v] = [Math.sin(a + Math.PI / 4) * 4, Math.cos(a + Math.PI / 4) * 4];
      if (k !== 7 && k !== 3) s.bar([x, 1.7, z], [u, 1.7, v], 0.07, 0x9c9079);
    }
    return s.box(2, 0.3, 1.2, 0x9b9080, 0, -0.1, 4.8, { skin: STONE });
  },
  // An old street lamp; the bulb is there only in some (see SOME).
  oldlamp() {
    const s = new Shape();
    s.turned([[0.3, -0.3], [0.26, 0.3], [0.1, 0.6], [0.07, 3.1], [0.13, 3.2]], 0x23302b, 0, 0, 0, { n: 8 });
    s.turned([[0.12, 3.2], [0.24, 3.75], [0.02, 4.05]], 0x3a443f, 0, 0, 0, { n: 6 });
    return s.add(new THREE.CylinderGeometry(0.25, 0.16, 0.44, 6), 0xffc27a, 0, 3.47, 0, { skin: SOME, glow: 7 }).lamp(0, 3.4, 0, 2.4, 'only');
  },

  // A palace on its island in a lake: arcades over the water, a pavilion at every corner, a dome.
  palace() {
    const s = new Shape();
    s.fine = 3.4;
    s.box(43, 15.6, 43, 0xcfc3ae, 0, -14.2, 0, { skin: STONE }).box(44, 0.4, 44, MARBLE, 0, 1.4, 0, { skin: PLASTER });
    for (const [x, z, w, d] of [[0, 21.7, 44, 0.3], [0, -21.7, 44, 0.3], [21.7, 0, 0.3, 44], [-21.7, 0, 0.3, 44]]) if (z !== 21.7) s.box(w, 0.8, d, MARBLE, x, 1.8, z, { skin: PLASTER });
    for (const x of [-13, 13]) s.box(17.5, 0.8, 0.3, MARBLE, x, 1.8, 21.7, { skin: PLASTER });
    for (let k = 0; k < 5; k++) s.box(8 + k * 0.8, 0.36, 1, 0xd9cfbd, 0, 1.45 - k * 0.32, 22 + k * 0.8, { skin: STONE });
    s.box(30, 7, 22, MARBLE, 0, 1.8, -3, { skin: PLASTER }).box(32, 0.5, 24, 0xf3ede2, 0, 8.8, -3).box(30.6, 0.35, 22.6, 0xd9cfbd, 0, 5.4, -3);
    s.box(19, 6, 12, MARBLE, 0, 9.3, -4, { skin: PLASTER }).box(21, 0.5, 14, 0xf3ede2, 0, 15.3, -4);
    arcade(s, 9, 3.2, 2.3, 3.2, 0, 1.9, 8, 0x3b3128, PANE);
    arcade(s, 9, 3.2, 1.3, 2.4, 0, 5.9, 8, 0x3b3128, PANE);
    arcade(s, 6, 3, 1.8, 3.6, 0, 10.2, 2, 0x3b3128, PANE);
    for (const side of [1, -1]) for (const [y, w, h] of [[1.9, 2.3, 3.2], [5.9, 1.3, 2.4]]) arcade(s, 6, 3.4, w, h, side * 15, y, -3, 0x3b3128, PANE, (side * Math.PI) / 2);
    arcade(s, 9, 3.2, 1.8, 3.2, 0, 3, -14, 0x3b3128, PANE, Math.PI);
    for (const [x, z, r, y] of [[-20, 20, 2, 1.7], [20, 20, 2, 1.7], [-20, -20, 2, 1.7], [20, -20, 2, 1.7], [-13.6, 6.6, 1.8, 9.2], [13.6, 6.6, 1.8, 9.2], [-13.6, -12.6, 1.8, 9.2], [13.6, -12.6, 1.8, 9.2], [-8.4, 1, 1.2, 15.7], [8.4, 1, 1.2, 15.7]]) s.with(pavilion(r, MARBLE, PLASTER), x, y, z);
    s.drum(4, 4, 1.8, MARBLE, 0, 15.8, -4, { skin: PLASTER, n: 16 }).dome(4.4, 1.1, 0xf3ede2, 0, 17.6, -4, { n: 18 }).drum(0.05, 0.32, 2.6, GOLD, 0, 22.3, -4, { n: 6 });
    for (const [x, z] of [[-18, 6], [18, 6], [-18, -8], [18, -8]]) leaves(s.drum(0.16, 0.2, 2, 0x5d4c3a, x, 1.8, z, { n: 6 }), 22, x, 4.4, z, 3.2, 3, 3.2, 0.6);
    for (const x of [-3.4, 3.4]) s.ball(0.16, BULB, x, 4.6, 8.4, { glow: 6, n: 6 });
    s.lamp(-9, 3.4, 13, 5).lamp(9, 3.4, 13, 5).lamp(0, 11.4, 6, 5, false).lamp(-20, 3.6, 0, 3.4).lamp(20, 3.6, 0, 3.4).lamp(0, 17, 3, 3.4, false);
    for (const x of [-20, 20]) s.lamp(x, 2.8, 20, 1.2, false);
    return s;
  },

  // A temple the forest has taken: a broken tower, a hall of pillars half down, roots over all of it.
  temple() {
    const s = new Shape();
    const [stone, moss] = [0x8f8672, 0x6f7f4c];
    s.box(30, 5.6, 21, stone, 0, -4, 0, { skin: STONE }).box(26, 1.1, 17, stone, 0, 1.6, 0, { skin: STONE });
    for (let k = 0; k < 6; k++) s.box(6, 0.4, 0.7, stone, 0, 1.3 - k * 0.38, 10.7 + k * 0.6, { skin: STONE });
    for (let k = 0; k < 10; k++) {
      const w = 9.6 - k * 0.62;
      const off = k > 7 ? (k - 7) * 0.35 : 0; // its top has slipped
      s.box(w, 1.55, w, k % 3 === 2 ? moss : stone, off, 2.7 + k * 1.62, -3 - off, { skin: k % 3 === 2 ? MOSSY : STONE, turn: [0, k > 7 ? 0.12 : 0, k > 7 ? 0.05 : 0] }).box(w + 0.7, 0.3, w + 0.7, stone, off, 4.05 + k * 1.62, -3 - off, { skin: STONE });
      if (k < 7) for (const side of [-1, 1]) s.box(w * 0.32, 1.2, 0.5, stone, side * w * 0.22, 2.8 + k * 1.62, -3 + w / 2 + 0.1, { skin: STONE });
    }
    s.slab(arch(2.4, 4), 0.2, 0x15130f, 0, 2.7, 2);
    [4.2, 4.2, 1.6, 4.2, 4.2, 4.2, 2.6, 0.9, 4.2, 3.1].forEach((h, k) => {
      const [x, z] = [(k % 5) * 4.4 - 8.8, k < 5 ? 7.4 : 3.6];
      s.box(0.9, h, 0.9, stone, x, 2.7, z, { skin: STONE }).box(1.3, 0.5, 1.3, stone, x, 2.7, z, { skin: STONE });
      if (h > 4) s.box(1.5, 0.5, 1.5, stone, x, 6.8, z, { skin: STONE });
    });
    s.box(6.2, 0.7, 6, stone, -6.6, 7.3, 5.4, { skin: STONE }).add(new THREE.BoxGeometry(5, 0.7, 5), moss, 6.6, 5.2, 5.6, { skin: MOSSY, turn: [0.1, 0.1, -0.5] });
    for (let k = 0; k < 18; k++) s.box(0.8 + (k % 3) * 0.5, 0.7 + (k % 2) * 0.3, 0.9 + (k % 4) * 0.3, k % 4 ? stone : moss, ((k * 37) % 31) - 15, -0.2 + (k % 3) * 0.1, 11 + ((k * 13) % 9), { skin: k % 4 ? STONE : MOSSY, turn: [k * 0.17, k, k * 0.1] });
    // Roots down the tower from a tree on its shoulder.
    for (let k = 0; k < 9; k++) {
      const a = -1.1 + k * 0.34;
      const p = (t: number): [number, number, number] => [Math.sin(a) * (2 + t * 4.4) + Math.sin(t * 7 + k) * 0.35, 17.6 - t * 15.6, -3 + Math.cos(a) * (2 + t * 4.4)];
      for (let m = 0; m < 5; m++) s.bar(p(m / 5), p((m + 1) / 5), 0.34 - m * 0.03, 0x7b6d58);
    }
    s.drum(0.5, 0.9, 4, 0x7b6d58, 0.6, 17, -3.4, { n: 7 });
    for (const [x, y, z, w, n] of [[0.6, 23.4, -3.4, 8, 46], [3.6, 21.6, -1.6, 5, 20], [-2.8, 21.8, -4.8, 5.4, 22]]) leaves(s, n, x, y, z, w, w * 0.6, w, 1.05);
    creeper(s, -4, 2.7, 0.4, 3, 7);
    return s;
  },

  // A stepwell: a square pit whose sides are zigzags of little stairs, floor below floor down to dark water; along the
  // back, pillared rooms one above the other.
  stepwell() {
    const s = new Shape();
    const [stone, pale] = [0xb98f5e, 0xd2aa76];
    const [FLOORS, TOP, IN, DOWN] = [7, 13.4, 1.4, 1.35]; // floors, half the pit's width at its top, and how far each steps in and down
    for (const [x, z, w, d] of [[0, TOP + 2.4, 36.4, 4.8], [0, -TOP - 2.4, 36.4, 4.8], [TOP + 2.4, 0, 4.8, 26.8], [-TOP - 2.4, 0, 4.8, 26.8]]) s.box(w, 1.6, d, pale, x, -1.35, z, { skin: STONE });
    s.box(9, 0.3, 9, 0x16281e, 0, -9.7, 0, { skin: WATER });
    for (let k = 0; k < FLOORS; k++) {
      const [half, y] = [TOP - k * IN, 0.25 - (k + 1) * DOWN]; // this floor's outer edge, and its height
      for (const [a, back] of [[0, 0], [Math.PI / 2, 0], [-Math.PI / 2, 0], [Math.PI, 1]]) {
        const [c, q] = [Math.cos(a), Math.sin(a)];
        const at = (u: number, out: number): [number, number] => [u * c + out * q, out * c - u * q];
        const [fx, fz] = at(0, half - IN / 2);
        const [wx, wz] = at(0, half + 0.1);
        s.box(half * 2, 0.4, IN + 0.1, stone, fx, y - 0.4, fz, { skin: STONE, turn: [0, a, 0] }).box(half * 2, DOWN, 0.2, stone, wx, y, wz, { skin: STONE, turn: [0, a, 0] });
        if (back) continue;
        // Each stair climbs from both its ends to its middle, half way along from those above and below it.
        const n = Math.floor((2 * half) / 2.75) - (k % 2);
        for (let m = 0; m < n; m++) {
          for (let e = 0; e < 4; e++) {
            const [sx, sz] = at((m - (n - 1) / 2) * 2.75, half - 0.36);
            s.box(2.6 - e * 0.62, DOWN / 4, 0.72, e % 2 ? pale : 0xc49b69, sx, y + (e * DOWN) / 4, sz, { skin: STONE, turn: [0, a, 0] });
          }
        }
      }
    }
    for (let k = 0; k < 3; k++) {
      const [y, z] = [-9.2 + k * 3.15, -4.2 - k * 3.1];
      s.box(12, 0.4, 3.6, pale, 0, y + 2.75, z - 1.5, { skin: STONE }).box(12, 2.8, 0.4, 0x3f2d1d, 0, y, z - 3, { skin: STONE });
      for (let m = 0; m < 6; m++) s.box(0.42, 2.8, 0.42, pale, -5.5 + m * 2.2, y, z, { skin: STONE });
    }
    for (const x of [-4.4, 4.4]) s.with(pavilion(1.2, pale, STONE), x, 0.25, -TOP - 1.4);
    // Oil lamps in the rooms, after dark.
    s.fine = 5;
    for (const [x, y, z] of [[-3.3, -7.2, -4.9], [3.3, -7.2, -4.9], [0, -4, -8], [-3.3, -0.9, -11.1], [3.3, -0.9, -11.1]]) s.ball(0.12, BULB, x, y, z, { glow: 6, n: 6 }).lamp(x, y, z + 0.8, 3.2, false);
    // A low wall round it, with a gap at the front for people, not for cars.
    for (const [x, z, w, turn] of [[0, -16.4, 33, 0], [16.4, 0, 33, Math.PI / 2], [-16.4, 0, 33, Math.PI / 2], [-8.7, 16.4, 15.6, 0], [8.7, 16.4, 15.6, 0]]) s.box(w, 0.95, 0.45, stone, x, 0.2, z, { skin: STONE, turn: [0, turn, 0] });
    return s;
  },

  // A lattice mast on a peak, red lights up it.
  radiomast() {
    const s = new Shape();
    const [high, n] = [58, 13];
    const at = (k: number, y: number): [number, number, number] => {
      const r = 1.9 - (1.45 * y) / high;
      return [Math.sin((k / 3) * Math.PI * 2) * r, y, Math.cos((k / 3) * Math.PI * 2) * r];
    };
    for (let m = 0; m < n; m++) {
      const [y0, y1] = [(m / n) * high, ((m + 1) / n) * high];
      const hex = m % 2 ? 0xe2ddd2 : 0xb8392a;
      for (let k = 0; k < 3; k++) s.bar(at(k, m ? y0 : -2), at(k, y1), 0.17, hex).bar(at(k, y0), at(k + (m % 2 ? 1 : 2), y1), 0.08, hex);
    }
    for (let k = 0; k < 3; k++) s.line(at(k, 44), [Math.sin((k / 3) * Math.PI * 2) * 24, -4, Math.cos((k / 3) * Math.PI * 2) * 24], 1.4, 0.045, STEEL, 5);
    s.drum(0.04, 0.09, 6, 0xb8392a, 0, high, 0, { n: 5 }).add(new THREE.CylinderGeometry(1.2, 1.2, 0.5, 14), 0xdedbd2, 1.1, 40, 0.6, { turn: [Math.PI / 2, 0.8, 0] }).add(new THREE.CylinderGeometry(0.9, 0.9, 0.4, 14), 0xdedbd2, -1, 34, -0.4, { turn: [Math.PI / 2, 2.4, 0] });
    s.box(3.2, 3.6, 2.6, 0xa8a398, 4.6, -1.2, 0, { skin: PLASTER }).box(3.5, 0.2, 2.9, CONCRETE, 4.6, 2.4, 0);
    return s.beacon(0, high + 6, 0, 0xff2a18, 3).beacon(0, 32, 1.2, 0xff2a18, 2.2);
  },
};
