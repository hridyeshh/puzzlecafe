// The shapes of what stands along the country's roads and about its villages (world/things.ts places them): one per
// kind, its foot at the origin and its front toward +z, sized in metres.
import * as THREE from 'three';
import { MUD, ROCK, SAND, SNOW, STRAW } from './groundlayers.ts';
import { LANDMARKS } from './landmarkpieces.ts';
import { LAUNCHSITE } from './launchpieces.ts';
import { BRICK, CLOTH, FLUTTER, HIDE, PAINT, PANE, PLANK, SCREEN, SHY, SOME, Shape, TIN, WATER, WEAVE, WIRE, arch, pavilion } from './shape.ts';
import { SEASIDE } from './seapieces.ts';
import { TOWNS } from './townpieces.ts';
import { WONDERLAND } from './wonderpieces.ts';
import type { Kind } from './world/things.ts';

/** A ground texture's skin. */
const of = (layer: number) => layer + 1;
const [STONE, PLASTER, THATCH, EARTH] = [of(ROCK), of(SAND), of(STRAW), of(MUD)];

const WHITE = 0xe9e4d8;
const CONCRETE = 0xa8a398;
const IRON = 0x3a3d41;
const STEEL = 0x8c9196;
const BAMBOO = 0x9c7f4e;
const TIMBER = 0x7a5a3c;
const DARK = 0x1c1a18;
const SANDSTONE = 0xc9a271;
const GOLD = 0xc9962e;
const BULB = 0xffd28a;
const SAFFRON = 0xe07a1f;
const LEAF = 0x5d7a35;

/** Bulbs on a line from a to b. */
function lights(s: Shape, a: [number, number, number], b: [number, number, number], sag: number, every = 0.8) {
  const at = s.line(a, b, sag, 0.02, DARK, 8);
  const n = Math.floor(Math.hypot(b[0] - a[0], b[2] - a[2]) / every);
  for (let i = 1; i < n; i++) {
    const [x, y, z] = at(i / n);
    s.ball(0.055, BULB, x, y - 0.06, z, { glow: 5, n: 6 });
  }
}
/** A heap of fruit: round things piled w by d. */
function heap(s: Shape, x: number, y: number, z: number, w: number, d: number, hexes: number[], r = 0.075) {
  for (let layer = 0; layer < 3; layer++) {
    const [nx, nz] = [Math.floor(w / (r * 2)) - layer, Math.floor(d / (r * 2)) - layer];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        if (layer < 2 && i > 0 && j > 0 && i < nx - 1 && j < nz - 1) continue; // buried
        s.add(new THREE.IcosahedronGeometry(r, 0), hexes[(i * 7 + j * 3 + layer) % hexes.length], x + (i - (nx - 1) / 2) * r * 2, y + r + layer * r * 1.5, z + (j - (nz - 1) / 2) * r * 2);
      }
    }
  }
}
function wheel(s: Shape, x: number, y: number, z: number, r: number, w: number, hub = STEEL) {
  s.add(new THREE.CylinderGeometry(r, r, w, 14), 0x1d1d1e, x, y, z, { turn: [0, 0, Math.PI / 2] });
  s.add(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.03, 10), hub, x, y, z, { turn: [0, 0, Math.PI / 2] });
}
/** A wheel of spokes, as a handcart has. */
function spoked(s: Shape, x: number, y: number, z: number, r: number) {
  s.add(new THREE.TorusGeometry(r, 0.025, 4, 16), DARK, x, y, z, { turn: [0, Math.PI / 2, 0] });
  for (let k = 0; k < 4; k++) s.box(0.015, r * 1.94, 0.015, STEEL, x, y - r * 0.97, z, { turn: [(k * Math.PI) / 4, 0, 0] });
}

/** A long-legged pink bird, its neck through these points to its head. */
function wader(neck: [number, number, number][], head: [number, number, number]): Shape {
  const s = new Shape();
  const [pink, rose] = [0xe7a59b, 0xd0564f];
  const look = { skin: SHY };
  s.ball(0.2, pink, 0, 0.93, 0, { ...look, scale: [0.72, 0.8, 1.5], n: 8 }).ball(0.1, 0xecb8af, 0, 0.95, -0.3, { ...look, scale: [0.8, 0.6, 1.5], n: 6 });
  for (let k = 0; k + 1 < neck.length; k++) s.bar(neck[k], neck[k + 1], 0.062 - k * 0.006, pink, look);
  s.ball(0.052, pink, ...head, { ...look, n: 6 });
  const down = head[1] < 0.5 ? -1 : 1;
  s.bar([head[0], head[1], head[2] + 0.03 * down], [head[0], head[1] - 0.05, head[2] + 0.1 * down], 0.034, 0xe3c9bd, look).bar([head[0], head[1] - 0.05, head[2] + 0.1 * down], [head[0], head[1] - 0.11, head[2] + 0.105 * down], 0.028, 0x1b1718, look);
  for (const x of [-0.055, 0.055]) s.bar([x, 0.84, 0], [x, 0.46, -0.05 - x * 0.4], 0.024, 0xd98f8a, look).bar([x, 0.46, -0.05 - x * 0.4], [x, 0, x * 0.5], 0.02, 0xd98f8a, look);
  // Its wings, spread: the shader folds them away (glow 1) until it flies.
  for (const x of [-1, 1]) {
    s.box(0.42, 0.02, 0.3, rose, x * 0.31, 0.99, 0.02, { skin: SHY, glow: 1 });
    s.box(0.3, 0.018, 0.24, 0x1d191a, x * 0.66, 0.99, -0.03, { skin: SHY, glow: 1, turn: [0, -x * 0.25, 0] });
  }
  return s;
}

const PIECES: Record<Kind, () => Shape> = {
  ...LANDMARKS,
  ...WONDERLAND,
  ...SEASIDE,
  ...TOWNS,
  ...LAUNCHSITE,
  // A kilometre stone: white with a yellow head, painted afresh now and then.
  stone() {
    const s = new Shape();
    s.box(0.92, 0.42, 0.46, CONCRETE, 0, -0.3, 0, { skin: STONE });
    s.box(0.72, 1.09, 0.26, 0xf0ece0, 0, -0.3, 0);
    const head: [number, number][] = [[-0.36, 0], [0.36, 0]];
    for (let i = 0; i <= 12; i++) head.push([0.36 * Math.cos((i / 12) * Math.PI), 0.04 + 0.36 * Math.sin((i / 12) * Math.PI)]);
    return s.slab(head, 0.26, 0xe3ae1c, 0, 0.79, 0.13);
  },

  // A concrete pole of a power line; here and there a transformer hangs on it.
  pole() {
    const s = new Shape();
    s.drum(0.1, 0.17, 8.4, 0xb3aea3, 0, -0.4, 0, { n: 6 });
    for (const [w, y] of [[1.8, 7.7], [1.1, 7]]) {
      s.box(w, 0.1, 0.1, IRON, 0, y, 0);
      for (const x of w > 1.5 ? [-0.82, 0.82] : [-0.48, 0.48]) s.drum(0.03, 0.05, 0.18, 0xe8e6df, x, y + 0.1, 0, { n: 6 });
    }
    s.drum(0.03, 0.05, 0.18, 0xe8e6df, 0, 8, 0, { n: 6 });
    s.box(0.95, 1.05, 0.62, 0x6d7672, 0, 4.4, 0.5, { skin: SOME });
    for (const x of [-0.28, 0, 0.28]) s.drum(0.04, 0.06, 0.3, 0x7a3b22, x, 5.45, 0.5, { n: 6, skin: SOME });
    for (const x of [-0.5, 0.5]) s.box(0.06, 1.1, 0.06, STEEL, x, 4.4, 0.16, { skin: SOME });
    return s;
  },
  // Its wires to the next one, 40 m off along +z.
  wire() {
    const s = new Shape();
    for (const [x, y] of [[-0.82, 7.98], [0, 8.18], [0.82, 7.98], [-0.48, 7.28], [0.48, 7.28]]) s.line([x, y, 0], [x, y, 40], 0.75, 0.035, 0x26272a, 8, { skin: WIRE });
    return s;
  },

  // The gate over a road into a city: two sandstone piers, a beam with the city's name, three pavilions along the top.
  gate() {
    const s = new Shape();
    const skin = PLASTER;
    for (const x of [-9.4, 9.4]) {
      s.box(3, 1.1, 3, 0xa87d50, x, -0.4, 0, { skin: STONE });
      s.box(2.5, 5.7, 2.5, SANDSTONE, x, 0.7, 0, { skin, glow: (_x, y) => 0.55 * (1 - Math.min(1, y / 5)) });
      for (const z of [1, -1]) {
        s.slab(arch(1.5, 3.6), 0.12, 0x9a6b42, x, 1.4, z > 0 ? 1.33 : -1.21, { skin });
        s.slab(arch(1, 2.8), 0.1, 0x5a3a26, x, 1.5, z > 0 ? 1.38 : -1.28, { skin, glow: 0.5 });
      }
      s.box(3, 0.3, 3, 0xb58c5c, x, 6.1, 0, { skin });
      s.with(pavilion(1, SANDSTONE, skin), x, 8.85, 0);
    }
    s.box(21.6, 2.2, 1.7, SANDSTONE, 0, 6.4, 0, { skin });
    s.box(22.2, 0.25, 2.1, 0xb58c5c, 0, 8.6, 0, { skin });
    for (const z of [0.86, -0.86]) s.box(15.4, 1.5, 0.08, 0x6d241d, 0, 6.75, z);
    for (let x = -8; x <= 8; x += 0.8) if (Math.abs(x) > 1.8) for (const z of [0.85, -0.85]) s.slab(arch(0.62, 0.62), 0.14, SANDSTONE, x, 8.85, z + 0.07, { skin });
    s.with(pavilion(1.35, SANDSTONE, skin), 0, 8.85, 0);
    for (const x of [-7.6, 7.6]) s.box(0.3, 0.42, 0.3, BULB, x, 5.75, 0, { glow: 4 }).box(0.04, 0.3, 0.04, DARK, x, 6.15, 0).lamp(x, 5.7, 0, 4);
    return s;
  },

  // A highway eatery: a kitchen behind a tin veranda, its name over the front, tables, a clay oven, strings of bulbs.
  dhaba() {
    const s = new Shape();
    s.box(12.6, 0.4, 9.6, 0x9d9484, 0, -0.28, -5.4, { skin: PLASTER });
    s.box(11.2, 3.5, 4.2, 0x5f9a94, 0, 0, -7.4, { skin: PLASTER });
    s.box(11.24, 0.9, 4.24, 0x2f6d6e, 0, 0.1, -7.4, { skin: PLASTER });
    for (const [w, d, x, z] of [[11.6, 0.25, 0, -5.35], [11.6, 0.25, 0, -9.45], [0.25, 4.3, -5.68, -7.4], [0.25, 4.3, 5.68, -7.4]]) s.box(w, 0.5, d, WHITE, x, 3.5, z, { skin: PLASTER });
    // The kitchen, open to the front and lit; a door; shelves of jars.
    s.box(4.6, 1.7, 0.1, 0xe8a85a, -2.3, 1.05, -5.28, { glow: 0.9 });
    for (let k = 0; k < 9; k++) s.drum(0.11, 0.13, 0.3, [0x8a4a2a, 0xc9a24a, 0x6d7f3c, 0xb9b2a2][k % 4], -4.2 + k * 0.47, 1.9, -5.2, { n: 6 });
    s.box(4.6, 0.06, 0.34, TIMBER, -2.3, 1.84, -5.15, { skin: PLANK });
    s.box(1.1, 2.2, 0.08, 0x4b2f22, 2.4, 0.1, -5.28, { skin: PLANK });
    s.box(1.3, 1, 0.08, 0x2a3034, 4.4, 1.2, -5.28, { skin: PANE });
    // The counter, pots on it, and the tandoor with its fire.
    s.box(4.8, 1, 0.8, 0xb7a183, -2.3, 0.1, -4.3, { skin: BRICK });
    s.box(5, 0.08, 1, 0x6c675f, -2.3, 1.1, -4.3);
    for (const [x, r] of [[-3.9, 0.3], [-3.1, 0.24], [-2.4, 0.3]]) s.drum(r, r * 0.8, r * 1.1, 0x9a9c9d, x, 1.18, -4.3, { n: 10 }).drum(r * 1.05, r * 1.05, 0.03, 0x7c7e80, x, 1.18 + r * 1.1, -4.3, { n: 10 });
    s.turned([[0.62, 0], [0.7, 0.4], [0.62, 0.85], [0.4, 1.05]], 0xa8714a, -0.1, 0.1, -4.1, { skin: EARTH });
    s.drum(0.38, 0.38, 0.05, 0xff7a2a, -0.1, 1.08, -4.1, { glow: 3, n: 10 });
    // The veranda: tin on bamboo posts, sloping to the front.
    s.box(12, 0.06, 4.6, 0x9aa0a3, 0, 2.86, -3.1, { skin: TIN, turn: [0.13, 0, 0] });
    for (const x of [-5.6, -1.9, 1.9, 5.6]) s.drum(0.06, 0.07, 2.65, BAMBOO, x, 0, -1.1, { n: 6 });
    s.box(11.6, 0.1, 0.1, BAMBOO, 0, 2.6, -1.1);
    // Its name, along the top of the front (the letters are painted on: see stop()).
    s.box(8.6, 1.1, 0.12, 0x9c2a20, 0, 3.6, -5.02, { glow: 0.25 });
    for (const y of [3.56, 4.66]) s.box(8.8, 0.08, 0.16, 0xd9a83e, 0, y, -5.02);
    // Tables and benches under it, a stack of crates, water in clay pots.
    for (const x of [2, 4.4]) {
      s.box(1.5, 0.05, 0.75, 0xb9b0a0, x, 0.76, -2.8).box(0.08, 0.7, 0.5, IRON, x, 0.1, -2.8);
      for (const z of [-3.5, -2.1]) s.box(1.5, 0.05, 0.28, TIMBER, x, 0.46, z, { skin: PLANK }).box(1.2, 0.36, 0.06, IRON, x, 0.1, z);
    }
    for (let k = 0; k < 5; k++) s.box(0.5, 0.3, 0.36, [0xb03a2e, 0x2f6d8a, 0xc9a02f][k % 3], 5.35 - (k % 2) * 0.04, 0.12 + 0.3 * k, -4.6);
    s.box(1.5, 0.5, 0.5, TIMBER, -5.2, 0, -0.4, { skin: PLANK });
    for (const x of [-5.6, -5.15, -4.7]) s.turned([[0, 0], [0.17, 0.05], [0.24, 0.22], [0.13, 0.4], [0.16, 0.46]], 0xa9583a, x, 0.5, -0.4, { n: 8 });
    // Strings of bulbs out to two poles over the yard.
    for (const x of [-6.6, 6.6]) {
      s.drum(0.05, 0.06, 3.3, BAMBOO, x, 0, 4.4, { n: 6 });
      lights(s, [x * 0.87, 2.7, -0.9], [x, 3.2, 4.4], 0.25);
      lights(s, [x * 0.87, 2.7, -0.9], [-x, 3.2, 4.4], 0.5);
    }
    lights(s, [-6.6, 3.2, 4.4], [6.6, 3.2, 4.4], 0.5);
    for (const x of [-3.7, 0, 3.7]) s.ball(0.09, BULB, x, 2.45, -2.6, { glow: 5, n: 6 }).box(0.015, 0.3, 0.015, DARK, x, 2.5, -2.6).lamp(x, 2.4, -2.6, 0.9);
    for (const x of [-3.5, 3.5]) s.lamp(x, 2.9, 2.6, 0.7); // the strings, together
    for (let k = 0; k < 5; k++) for (const side of [-1, 1]) s.add(new THREE.TorusGeometry(0.34, 0.12, 6, 14), k % 2 ? 0xc0392f : WHITE, side * (4.6 + k * 1.05), 0.02, 8.4 - k * 0.16, { turn: [0, side * 0.15, 0] }); // old tyres sunk along the yard's edge, painted
    return s;
  },

  // A goods carrier, its cab painted and crowned, a wooden body behind under a tarpaulin.
  truck() {
    const s = new Shape();
    const body = 0x8a5a33;
    s.box(1, 0.3, 6.8, IRON, 0, 0.72, 0);
    for (const z of [2.35, -1.5, -2.6]) for (const x of [-1.02, 1.02]) wheel(s, x, 0.5, z, 0.5, 0.32, 0xb9a23a);
    // The cab.
    s.box(2.34, 1.05, 1.95, 0xffffff, 0, 0.86, 2.45, { skin: PAINT });
    s.box(2.2, 0.95, 1.7, 0xffffff, 0, 1.9, 2.35, { skin: PAINT });
    s.box(2, 0.72, 0.06, 0x20282c, 0, 1.98, 3.2, { skin: PANE });
    for (const x of [-1.11, 1.11]) s.box(0.05, 0.6, 0.85, 0x20282c, x, 2.02, 2.5, { skin: PANE });
    s.slab([[-1.2, 0], [1.2, 0], [1.3, 0.5], [0.7, 0.62], [0, 0.95], [-0.7, 0.62], [-1.3, 0.5]], 0.5, 0xd9b04a, 0, 2.82, 3.42);
    for (let k = -2; k <= 2; k++) s.ball(0.13, [0xb0302a, 0x2f6d8a, 0x3f7f4f][(k + 2) % 3], k * 0.44, 3.08, 3.44, { scale: [1, 1, 0.3], n: 8 });
    s.box(1.5, 0.5, 0.07, 0x2b2b2b, 0, 1.12, 3.43).box(2.4, 0.22, 0.2, 0xd8b53a, 0, 0.62, 3.46);
    for (const x of [-0.92, 0.92]) s.drum(0.14, 0.14, 0.08, 0xfff1cf, x, 1.32, 3.46, { turn: [Math.PI / 2, 0, 0], glow: 0.6, n: 10 }).box(0.24, 0.12, 0.1, SAFFRON, x, 1.68, 3.42);
    for (const x of [-1.36, 1.36]) s.box(0.1, 0.42, 0.2, IRON, x, 1.9, 3.1).box(0.2, 0.03, 0.03, IRON, x * 0.92, 2.2, 3.1);
    // The body: planks between posts, a painted band, a tarpaulin roped over the load.
    s.box(2.46, 0.12, 4.75, body, 0, 1, -1.1, { skin: PLANK });
    for (const x of [-1.2, 1.2]) {
      s.box(0.07, 1.35, 4.7, body, x, 1.12, -1.1, { skin: PLANK });
      s.box(0.09, 0.3, 4.72, 0xffffff, x, 1.5, -1.1, { skin: PAINT });
      for (let k = 0; k <= 5; k++) s.box(0.12, 1.5, 0.1, 0x5e3b20, x * 1.02, 1.05, -3.4 + k * 0.92);
    }
    for (const z of [-3.46, 1.24]) s.box(2.4, 1.35, 0.08, body, 0, 1.12, z, { skin: PLANK });
    s.box(2.2, 0.5, 0.06, 0x2f5a37, 0, 1.38, -3.52); // where its words go
    s.add(new THREE.CylinderGeometry(1.18, 1.18, 4.5, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.55, 1), 0x4a5b6b, 0, 2.42, -1.1);
    for (const z of [-2.6, -1.1, 0.4]) s.add(new THREE.CylinderGeometry(1.2, 1.2, 0.04, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.56, 1), 0xb3a588, 0, 2.42, z);
    for (const x of [-1, 1]) s.box(0.22, 0.14, 0.06, 0xb3261c, x, 1.1, -3.54, { glow: 0.5 });
    return s;
  },

  // A rope bed.
  charpai() {
    const s = new Shape();
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.turned([[0.03, 0], [0.045, 0.12], [0.03, 0.2], [0.05, 0.34], [0.045, 0.5]], 0x6b3f24, x * 0.92, 0, z * 0.42, { n: 6 });
    for (const z of [-0.42, 0.42]) s.box(1.84, 0.06, 0.06, 0x6b3f24, 0, 0.4, z);
    for (const x of [-0.92, 0.92]) s.box(0.06, 0.06, 0.84, 0x6b3f24, x, 0.4, 0);
    return s.sheet(1.8, 0.8, 0.05, 0xcdb88c, 0, 0.45, 0, { skin: WEAVE });
  },

  // A tea stall: a plank counter under a sagging awning, a kettle on the stove, jars, a bulb, a bench.
  chai() {
    const s = new Shape();
    s.box(2.5, 1.2, 0.5, 0x37707c, 0, -0.25, 0.62, { skin: PLANK }).box(2.7, 0.06, 0.72, 0x8c7a5e, 0, 0.95, 0.62, { skin: PLANK });
    for (const x of [-1.2, 1.2]) s.box(0.06, 0.95, 1.3, 0x37707c, x, 0, -0.1, { skin: PLANK });
    s.box(2.5, 1.9, 0.06, 0x6f5a41, 0, 0, -0.78, { skin: PLANK }).box(2.3, 0.05, 0.3, TIMBER, 0, 1.45, -0.6, { skin: PLANK });
    for (const [x, z, h] of [[-1.35, 1, 2.75], [1.35, 1, 2.75], [-1.35, -0.85, 2.35], [1.35, -0.85, 2.35]]) s.drum(0.035, 0.045, h, BAMBOO, x, -0.3, z, { n: 5 });
    s.sheet(3.3, 2.7, 0.16, 0xffffff, 0, 2.32, 0.18, { skin: CLOTH, turn: [-0.2, 0, 0] });
    s.box(2.2, 0.42, 0.05, 0x9c2a20, 0, 2.13, 1.5, { glow: 0.2 }); // hung from the awning's edge
    // The stove, its kettle, a pan of milk.
    s.box(0.5, 0.22, 0.4, IRON, 0.75, 1.01, 0.6).drum(0.15, 0.15, 0.03, 0xff8a3a, 0.75, 1.23, 0.6, { glow: 3.5, n: 8 });
    s.turned([[0, 0], [0.17, 0.02], [0.19, 0.1], [0.09, 0.22], [0.03, 0.26], [0.02, 0.29]], 0x9da1a3, 0.75, 1.26, 0.6, { n: 10 }).bar([0.9, 1.34, 0.6], [1.05, 1.46, 0.6], 0.035, 0x9da1a3);
    s.drum(0.17, 0.13, 0.14, 0xa9adaf, 0.3, 1.01, 0.6, { n: 10 });
    for (let k = 0; k < 4; k++) s.drum(0.09, 0.09, 0.24, [0xc9a24a, 0xa05a2c, 0xd8c9a0, 0x7c3f22][k], -0.95 + k * 0.25, 1.01, 0.68, { n: 8 }).drum(0.095, 0.095, 0.03, 0xa03a2c, -0.95 + k * 0.25, 1.25, 0.68, { n: 8 });
    for (let k = 0; k < 7; k++) s.drum(0.07, 0.07, 0.2, [0xb03a2e, 0xe0b13a, 0x3f7f4f][k % 3], -0.9 + k * 0.3, 1.5, -0.6, { n: 6 });
    s.ball(0.07, BULB, 0, 2.0, 0.55, { glow: 6, n: 6 }).box(0.012, 0.25, 0.012, DARK, 0, 2.05, 0.55).lamp(0, 1.95, 0.75, 0.9);
    // Benches out in front, a stool, clay cups by the dozen.
    for (const [x, z, t] of [[-0.6, 1.9, 0.05], [1.5, 1.7, 0.5]]) {
      const bench = new Shape().box(1.5, 0.05, 0.3, TIMBER, 0, 0.42, 0, { skin: PLANK });
      for (const e of [-0.6, 0.6]) bench.box(0.06, 0.42, 0.26, TIMBER, e, 0, 0);
      s.with(bench, x, 0, z, t);
    }
    for (let k = 0; k < 10; k++) s.drum(0.045, 0.03, 0.08, 0xa9583a, -0.15 + (k % 5) * 0.1 - 0.5, 1.01 + 0.08 * Math.floor(k / 5), 0.42, { n: 6 });
    return s;
  },

  // An old concrete bus shelter, its paint in two bands, a bench inside.
  bus() {
    const s = new Shape();
    s.box(5.8, 0.4, 2.8, CONCRETE, 0, -0.26, 0.1, { skin: PLASTER });
    for (const [w, d, x, z] of [[5.2, 0.16, 0, -0.85], [0.16, 1.7, -2.52, -0.05], [0.16, 1.7, 2.52, -0.05]]) {
      s.box(w, 2.5, d, 0xe2d3ae, x, 0.1, z, { skin: PLASTER });
      s.box(w + 0.02, 0.95, d + 0.02, 0x3f7a86, x, 0.1, z, { skin: PLASTER });
      s.box(w + 0.03, 0.07, d + 0.03, 0x9c3128, x, 1.05, z);
    }
    s.box(6, 0.18, 2.7, 0xb8b1a2, 0, 2.6, 0.1, { skin: PLASTER });
    s.box(4.4, 0.36, 0.06, 0x2d5f73, 0, 2.6, 1.46, { glow: 0.2 });
    s.box(4.2, 0.08, 0.5, 0xa39c8e, 0, 0.52, -0.45, { skin: PLASTER });
    for (const x of [-1.8, 0, 1.8]) s.box(0.16, 0.42, 0.44, 0xa39c8e, x, 0.1, -0.45, { skin: PLASTER });
    for (const [x, hex] of [[-1.7, 0xd9c98f], [-0.7, 0xb9c4c0], [1.4, 0xd8b0a0]] as const) s.box(0.55, 0.75, 0.02, hex, x, 1.35, -0.75); // old posters
    s.drum(0.05, 0.05, 2.6, IRON, 3.7, 0, 0.8, { n: 6 }).drum(0.36, 0.36, 0.05, 0xc7372c, 3.7, 2.3, 0.8, { turn: [Math.PI / 2, 0, 0], n: 16 }).drum(0.24, 0.24, 0.07, WHITE, 3.7, 2.3, 0.8, { turn: [Math.PI / 2, 0, 0], n: 16 });
    s.ball(0.07, BULB, 0, 2.46, 0.2, { glow: 5, n: 6 }).lamp(0, 2.4, 0.25, 0.9);
    return s;
  },

  // A wayside shrine: whitewashed steps, a lamp in the niche, a stepped spire, a saffron flag.
  shrine() {
    const s = new Shape();
    s.box(2.7, 0.55, 2.7, WHITE, 0, -0.3, 0, { skin: PLASTER }).box(2.2, 0.22, 2.2, 0xd98a4a, 0, 0.25, 0, { skin: PLASTER });
    s.box(1.5, 1.5, 1.4, WHITE, 0, 0.47, -0.1, { skin: PLASTER });
    s.slab(arch(0.95, 1.25), 0.1, 0xd98a4a, 0, 0.5, 0.67).slab(arch(0.72, 1.05), 0.08, 0xc06a2a, 0, 0.52, 0.7, { glow: 1.1 });
    s.box(0.2, 0.34, 0.14, 0xe8762a, 0, 0.6, 0.72, { glow: 0.5 }).ball(0.05, 0xffc060, 0.22, 0.6, 0.76, { glow: 6, n: 6 });
    s.box(1.8, 0.14, 1.7, 0xd98a4a, 0, 1.97, -0.1);
    for (let k = 0; k < 6; k++) s.box(1.45 - k * 0.2, 0.26, 1.35 - k * 0.19, k % 2 ? 0xe6d6b8 : WHITE, 0, 2.11 + k * 0.24, -0.1, { skin: PLASTER });
    s.ball(0.16, GOLD, 0, 3.66, -0.1, { scale: [1, 0.8, 1], n: 8 }).drum(0.01, 0.05, 0.3, GOLD, 0, 3.72, -0.1, { n: 5 });
    s.drum(0.02, 0.025, 2.9, BAMBOO, 0.95, 0.4, -0.7, { n: 5 });
    s.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0.55, 0, 0.85, 0.24, 0], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)), SAFFRON, 0.96, 2.7, -0.7, { both: true, skin: FLUTTER, glow: (x) => Math.max(0, x - 0.96) });
    for (let k = 0; k < 13; k++) s.ball(0.045, k % 3 ? SAFFRON : 0xf0c03a, -0.62 + k * 0.103, 1.9 - 0.16 * Math.sin((k / 12) * Math.PI), 0.72, { n: 5 }); // marigolds
    s.turned([[0.12, 0], [0.09, 0.1], [0.03, 0.16]], GOLD, 0, 1.62, 0.8, { n: 8 });
    for (const x of [-0.8, -0.4, 0.4, 0.8]) s.drum(0.05, 0.03, 0.04, 0x9a4f30, x, 0.25, 1.2, { n: 6 }).ball(0.028, 0xffc060, x, 0.31, 1.2, { glow: 7, n: 5 });
    return s.lamp(0, 0.75, 1.5, 0.35);
  },

  // A chorten by a mountain road: whitewashed steps, a dome, thirteen gilded rings.
  chorten() {
    const s = new Shape();
    for (let k = 0; k < 4; k++) s.box(2.6 - k * 0.32, 0.34, 2.6 - k * 0.32, WHITE, 0, -0.1 + k * 0.32, 0, { skin: PLASTER });
    s.box(2.65, 0.1, 2.65, 0x8c2f25, 0, 0.16, 0);
    s.turned([[0.62, 0], [0.8, 0.3], [0.82, 0.62], [0.62, 0.95], [0.3, 1.08]], WHITE, 0, 1.2, 0, { skin: PLASTER, n: 16 });
    s.slab(arch(0.4, 0.55, false), 0.08, 0x8c2f25, 0, 1.45, 0.86, { glow: 0.6 });
    s.box(0.5, 0.3, 0.5, WHITE, 0, 2.24, 0, { skin: PLASTER });
    for (let k = 0; k < 7; k++) s.drum(0.2 - k * 0.022, 0.22 - k * 0.022, 0.1, k % 2 ? 0x9c5a2a : GOLD, 0, 2.54 + k * 0.11, 0, { n: 10 });
    return s.ball(0.09, GOLD, 0, 3.42, 0, { n: 8 });
  },

  // A pavilion of the dry country, for shade by the road.
  chhatri: () => pavilion(1.45, SANDSTONE, PLASTER),

  // A long low wall of stones carved with prayers, one laid on another, capped with the best of them.
  mani() {
    const s = new Shape();
    s.box(13, 0.95, 1.7, 0x8f8373, 0, -0.25, 0, { skin: STONE }).box(13.3, 0.16, 2, 0x6f6558, 0, 0.7, 0);
    for (let k = 0; k < 34; k++) {
      const [u, v] = [((k * 0.618) % 1) * 12.2 - 6.1, ((k * 0.37) % 1) * 1.3 - 0.65];
      const tilt = new THREE.BoxGeometry(0.5 + ((k * 0.29) % 0.3), 0.09, 0.42 + ((k * 0.41) % 0.2)).rotateY(k * 2.4).rotateX(((k * 0.53) % 1) * 0.5 - 0.25);
      s.add(tilt, [0xa89c8a, 0x8a7f70, 0xb9ad9a, 0x77705f][k % 4], u, 0.92 + ((k * 0.71) % 0.12), v);
    }
    for (let k = 0; k < 9; k++) s.box(0.62, 0.5, 0.06, k % 3 ? 0xb3a793 : 0x9d9180, -5.4 + k * 1.35, 0.1, 0.88).box(0.62, 0.5, 0.06, k % 3 ? 0xa89c88 : 0x94897a, -5.1 + k * 1.3, 0.1, -0.88);
    return s;
  },
  // Prayer flags on a line, 12 m of them.
  flags() {
    const s = new Shape();
    for (const z of [0, 12]) s.drum(0.035, 0.05, 4.2, 0x6b4a30, 0, -0.2, z, { n: 5 });
    const at = s.line([0, 3.9, 0], [0, 3.9, 12], 0.8, 0.015, DARK, 10);
    for (let k = 0; k < 26; k++) {
      const [, y, z] = at((k + 0.5) / 26);
      s.add(new THREE.PlaneGeometry(0.36, 0.42, 2, 3).rotateY(Math.PI / 2), [0x2f5fa8, 0xeee9dc, 0xb5352a, 0x3f7f4f, 0xe0b13a][k % 5], 0, y - 0.22, z, { both: true, skin: FLUTTER, glow: (_x, py) => Math.min(1, Math.max(0, (y - py) / 0.42)) });
    }
    return s;
  },

  // A market stall: a bright awning on bamboo, fruit heaped on a sloping table.
  stall() {
    const s = new Shape();
    for (const [x, z, h] of [[-1.6, 0.95, 2.6], [1.6, 0.95, 2.6], [-1.6, -0.95, 2.35], [1.6, -0.95, 2.35]]) s.drum(0.035, 0.045, h, BAMBOO, x, -0.3, z, { n: 5 });
    s.sheet(3.7, 2.5, 0.14, 0xffffff, 0, 2.26, 0, { skin: CLOTH, turn: [-0.12, 0, 0] });
    for (let k = 0; k < 9; k++) s.box(0.41, 0.2, 0.02, k % 2 ? 0xe9e4d8 : 0xffffff, -1.64 + k * 0.41, 2.2, 1.24, { skin: k % 2 ? 0 : CLOTH });
    s.box(3.1, 1, 1.1, 0x8a6a48, 0, -0.3, 0, { skin: PLANK });
    for (let k = 0; k < 4; k++) {
      const x = -1.14 + k * 0.76;
      s.box(0.7, 0.16, 1, 0xa8804f, x, 0.7, 0.02, { skin: PLANK });
      heap(s, x, 0.82, 0.02, 0.62, 0.9, [[0xe0862a, 0xd9741f], [0xc9a02f, 0xd8b440], [0x6f8f3a, 0x587a2e], [0xb03a2e, 0xc24b38]][k], k === 2 ? 0.1 : 0.07);
    }
    s.ball(0.06, BULB, 0, 1.95, 0.3, { glow: 5, n: 6 }).lamp(0, 1.9, 0.35, 0.8);
    for (const x of [-1.2, 1.3]) s.turned([[0.28, 0], [0.36, 0.3]], 0xa8804f, x, 0, 1.3, { n: 8, skin: WEAVE }).ball(0.3, x < 0 ? LEAF : 0x8fa34a, x, 0.3, 1.3, { scale: [1, 0.5, 1], n: 8 });
    return s;
  },

  // A handcart, bananas and greens on it.
  cart() {
    const s = new Shape();
    for (const [x, z] of [[0.62, 0.45], [0.62, -0.45], [-0.62, 0.45], [-0.62, -0.45]]) spoked(s, x, 0.34, z, 0.33);
    s.box(1.9, 0.08, 1.05, 0x4d7d8c, 0, 0.72, 0, { skin: PLANK }).box(1.5, 0.05, 0.05, IRON, 0, 0.55, 0.4).box(1.5, 0.05, 0.05, IRON, 0, 0.55, -0.4);
    for (const z of [-0.5, 0.5]) s.box(1.9, 0.12, 0.04, 0xffffff, 0, 0.8, z, { skin: PAINT });
    for (let k = 0; k < 12; k++) s.add(new THREE.TorusGeometry(0.14, 0.045, 5, 6, 2.2), k % 3 ? 0xe0b93a : 0xb9b03a, -0.6 + (k % 4) * 0.26, 0.84 + Math.floor(k / 4) * 0.07, -0.2 + (k % 3) * 0.2, { turn: [1.3, k, 0] });
    s.ball(0.3, LEAF, 0.62, 0.86, 0, { scale: [0.9, 0.55, 1.3], n: 7 });
    s.bar([-0.95, 0.76, 0.4], [-1.35, 0.95, 0.4], 0.04, TIMBER).bar([-0.95, 0.76, -0.4], [-1.35, 0.95, -0.4], 0.04, TIMBER).bar([-1.35, 0.95, -0.45], [-1.35, 0.95, 0.45], 0.04, TIMBER);
    return s;
  },

  // A check post: a booth, its barrier up, drums in red and white.
  post() {
    const s = new Shape();
    s.box(2.4, 0.4, 2.4, CONCRETE, 0, -0.28, 0, { skin: PLASTER }).box(2, 2.5, 2, WHITE, 0, 0.1, 0, { skin: PLASTER }).box(2.02, 0.7, 2.02, 0x2f5f8c, 0, 0.1, 0, { skin: PLASTER });
    for (const [x, z, t] of [[0, 1.01, 0], [1.01, 0, 1], [-1.01, 0, 1]]) s.box(t ? 0.06 : 1.3, 0.85, t ? 1.3 : 0.06, 0x20282c, x, 1.15, z, { skin: PANE });
    s.box(2.8, 0.14, 2.8, 0xb8b1a2, 0, 2.6, 0).box(2.1, 0.36, 0.08, 0x9c2a20, 0, 2.7, 1.08, { glow: 0.25 });
    s.box(0.36, 1.1, 0.36, 0x9c3128, 2.2, 0, 1.2);
    const pole: [number, number, number][] = Array.from({ length: 9 }, (_, k) => [2.2 + k * 0.12, 1.05 + k * 0.6, 1.2]);
    for (let k = 0; k + 1 < pole.length; k++) s.bar(pole[k], pole[k + 1], 0.09, k % 2 ? 0xc0342a : WHITE);
    for (const [x, z] of [[-1.9, 1.6], [3.3, 1.4], [-2.6, 0.9]]) for (let k = 0; k < 3; k++) s.drum(0.28, 0.28, 0.29, k % 2 ? WHITE : 0xc0342a, x, k * 0.29, z, { n: 10 });
    return s.ball(0.08, BULB, 0, 2.45, 1.25, { glow: 5, n: 6 }).lamp(0, 2.4, 1.4, 1);
  },

  // A floodlight mast over a lay-by.
  mast() {
    const s = new Shape().drum(0.09, 0.2, 13, STEEL, 0, -0.3, 0, { n: 8 }).box(2.4, 0.12, 0.12, IRON, 0, 12.5, 0);
    for (const x of [-1, -0.35, 0.35, 1]) s.box(0.5, 0.4, 0.14, 0xfff0d0, x, 12.65, 0.12, { glow: 6, turn: [0.6, 0, 0] });
    return s.lamp(0, 12.5, 4, 9);
  },

  // A viewpoint: a timber rail along the drop (at −z), benches facing it, a coin telescope, a pinboard of sticky notes.
  view() {
    const s = new Shape();
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.85);
      for (let k = 0; k <= n; k++) s.box(0.14, 1.35, 0.14, TIMBER, x0 + ((x1 - x0) * k) / n, -0.3, z0 + ((z1 - z0) * k) / n, { skin: PLANK });
      for (const y of [0.45, 0.95]) s.bar([x0, y, z0], [x1, y, z1], 0.1, 0x86694a, { skin: PLANK });
    };
    rail(-7.4, -7, 7.4, -7);
    rail(-7.4, -7, -7.4, -2.2);
    rail(7.4, -7, 7.4, -2.2);
    for (const x of [-3.4, 1.4]) {
      for (const y of [0.42, 0.72, 0.92]) s.box(1.9, y > 0.5 ? 0.13 : 0.06, y > 0.5 ? 0.05 : 0.46, 0x8b6b48, x, y, y > 0.5 ? -4.42 : -4.7, { skin: PLANK });
      for (const e of [-0.75, 0.75]) s.box(0.08, 0.95, 0.08, IRON, x + e, 0, -4.38).box(0.08, 0.42, 0.42, IRON, x + e, 0, -4.7);
    }
    s.drum(0.05, 0.13, 1.2, 0x3b6c78, 4.4, 0, -5.7, { n: 8 }).box(0.24, 0.24, 0.24, 0x3b6c78, 4.4, 1.2, -5.7).drum(0.09, 0.11, 0.6, 0x3b6c78, 4.4, 1.2, -5.85, { turn: [Math.PI / 2 - 0.1, 0, 0], n: 10 });
    // The board: cork under a little gable roof, notes in rows, facing whoever pulls in.
    for (const x of [4.25, 6.15]) s.box(0.1, 2.3, 0.1, TIMBER, x, 0, -1.2, { skin: PLANK });
    s.box(1.9, 1.15, 0.07, 0xb98a55, 5.2, 0.95, -1.2, { skin: EARTH }).box(2, 0.06, 0.1, TIMBER, 5.2, 0.9, -1.2).box(2, 0.06, 0.1, TIMBER, 5.2, 2.1, -1.2);
    for (const t of [-1, 1]) s.box(2.4, 0.05, 0.42, 0x4e5a4a, 5.2, 2.38, -1.2 + t * 0.17, { turn: [t * 0.45, 0, 0] });
    for (let k = 0; k < 24; k++) {
      if (k % 7 === 4) continue;
      s.box(0.17, 0.17, 0.012, [0xf4d95b, 0xf2a6b8, 0x9fd3e6, 0xb8dc8a, 0xf4b36a][(k * 5 + (k >> 3)) % 5], 4.46 + (k % 8) * 0.212, 1.72 - Math.floor(k / 8) * 0.31, -1.15, { turn: [0, 0, ((k * 37) % 11) / 40 - 0.12] });
    }
    // Stones set along the edge of the turning.
    for (let k = 0; k < 7; k++) s.ball(0.3, 0xb8b0a0, -6.6 + k * 2.2, 0.05, 4.6 + (k % 2) * 0.12, { scale: [1.1, 0.75, 0.9], n: 6, skin: STONE });
    return s;
  },

  // A box on a post to leave a book in or take one from.
  kiosk() {
    const s = new Shape();
    s.box(0.14, 1.15, 0.14, TIMBER, 0, -0.15, 0, { skin: PLANK });
    s.box(0.74, 0.8, 0.5, 0x2f5d46, 0, 0.98, 0).box(0.58, 0.58, 0.02, 0x3a2f24, 0, 1.12, 0.245, { glow: 0.5 });
    s.box(0.78, 0.2, 0.05, 0x16181c, 0, 0.76, 0.265);
    for (let k = 0; k < 9; k++) for (const y of [1.14, 1.42]) s.box(0.045, 0.2 + ((k * 7) % 5) * 0.01, 0.04, [0xb5432f, 0xd9b04a, 0x3f6f8a, 0xe6ddc6, 0x7a4a6a][(k + (y > 1.3 ? 2 : 0)) % 5], -0.24 + k * 0.06, y, 0.25, { glow: 0.35 });
    s.box(0.6, 0.02, 0.05, 0x23483a, 0, 1.39, 0.25);
    for (const t of [-1, 1]) s.box(0.94, 0.05, 0.46, 0x9c4a30, 0, 1.86, t * 0.17, { turn: [t * 0.5, 0, 0] });
    return s;
  },

  // The platform round a banyan's trunk, whitewashed, a niche with a lamp, red threads and marigolds.
  plinth() {
    const s = new Shape();
    s.drum(3.2, 3.3, 0.95, WHITE, 0, -0.3, 0, { n: 8, skin: PLASTER }).drum(3.34, 3.34, 0.12, 0x9c3128, 0, 0.42, 0, { n: 8 });
    s.box(0.95, 0.95, 0.7, WHITE, 0.3, 0.6, 2.2, { skin: PLASTER }).slab(arch(0.55, 0.7), 0.06, 0xc06a2a, 0.3, 0.68, 2.58, { glow: 1.2 });
    for (let k = 0; k < 3; k++) s.box(0.8 - k * 0.22, 0.2, 0.6 - k * 0.16, 0xd98a4a, 0.3, 1.55 + k * 0.19, 2.2);
    for (const x of [-0.5, 0.05, 0.6, 1.1]) s.ball(0.03, 0xffc060, x, 0.66, 2.85, { glow: 7, n: 5 });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.39;
      s.drum(0.05, 0.05, 0.02, SAFFRON, Math.cos(a) * 2.9, 0.66, Math.sin(a) * 2.9, { n: 6 });
    }
    return s.lamp(0.3, 1.1, 3.2, 0.5);
  },

  // A drive-in: the screen far back facing the road, a booth, posts for the sound, strings of bulbs over the yard.
  screen() {
    const s = new Shape();
    for (const x of [-8, -2.7, 2.7, 8]) s.box(0.35, 13.4, 0.35, IRON, x, -0.5, -20.4).bar([x, 0, -23.6], [x, 9, -20.5], 0.22, IRON);
    s.box(18.6, 10.2, 0.3, 0x2b2d30, 0, 3, -20).add(new THREE.PlaneGeometry(17.6, 9.4), 0xdedbd2, 0, 8.1, -19.82, { skin: SCREEN });
    s.box(2.6, 2.5, 2.2, 0xc8573a, -12, 0, 8, { skin: PLASTER }).box(3, 0.16, 2.6, WHITE, -12, 2.5, 8).box(1.4, 0.8, 0.06, 0xffdf9a, -12, 1.1, 9.12, { glow: 1.6 }).box(2.8, 0.72, 0.1, 0x1f3a4a, -12, 2.75, 9.1, { glow: 0.4 });
    for (let i = 0; i < 3; i++) for (let j = -2; j <= 2; j++) s.drum(0.04, 0.05, 1.1, STEEL, j * 4.4, 0, 3 - i * 6, { n: 5 }).box(0.2, 0.28, 0.14, 0x9a9f86, j * 4.4, 1, 3 - i * 6);
    for (const x of [-13, 13]) {
      for (const z of [10, -8]) s.drum(0.06, 0.08, 4.6, 0x6b5a46, x, -0.2, z, { n: 5 });
      lights(s, [x, 4.3, 10], [x, 4.3, -8], 0.6, 1.2);
    }
    lights(s, [-13, 4.3, 10], [13, 4.3, 10], 0.8, 1.2);
    return s.lamp(-12, 2.6, 10.4, 1).lamp(-7, 3.8, 9.5, 0.8).lamp(7, 3.8, 9.5, 0.8).lamp(0, 7, -12, 5); // and the screen's own light on the grass
  },

  // A village's name, black on yellow.
  nameboard() {
    const s = new Shape();
    for (const x of [-1.1, 1.1]) s.box(0.09, 2.1, 0.07, 0x4b4d4f, x, -0.2, -0.03);
    s.box(2.6, 0.72, 0.05, 0xe2b11e, 0, 1.2, 0);
    for (const [w, h, x, y] of [[2.52, 0.03, 0, 1.24], [2.52, 0.03, 0, 1.85], [0.03, 0.62, -1.25, 1.25], [0.03, 0.62, 1.25, 1.25]]) s.box(w, h, 0.06, DARK, x, y, 0);
    return s;
  },

  // An overhead water tank on its legs, seen from the next village.
  tank() {
    const s = new Shape();
    for (let k = 0; k < 8; k++) {
      const [a, b] = [(k / 8) * Math.PI * 2, ((k + 1) / 8) * Math.PI * 2];
      const p = (t: number, y: number): [number, number, number] => [Math.cos(t) * 2.7, y, Math.sin(t) * 2.7];
      s.box(0.42, 12, 0.42, 0xb9b3a4, Math.cos(a) * 2.7, -0.6, Math.sin(a) * 2.7, { skin: PLASTER, turn: [0, -a, 0] });
      for (const y of [4, 7.8]) s.bar(p(a, y), p(b, y), 0.32, 0xb0aa9b, { skin: PLASTER });
    }
    s.turned([[2.6, 0], [3.1, 0.35], [4.1, 1.5], [4.2, 1.7], [4.2, 4.2], [4.35, 4.3], [4.35, 4.5], [2.4, 5.35], [0.5, 5.7], [0, 5.7]], 0xd9d3c3, 0, 11.2, 0, { n: 20, skin: PLASTER });
    s.drum(4.24, 4.24, 0.7, 0x4a7f96, 0, 13.7, 0, { n: 20 });
    s.drum(0.09, 0.09, 11.6, 0x5a6a72, 0, 0, 0, { n: 6 }).drum(0.35, 0.35, 0.4, 0xc8c2b2, 0, 16.8, 0, { n: 8 });
    for (const x of [-0.22, 0.22]) s.box(0.05, 16, 0.05, 0x7a5236, 4.38, 0, x);
    for (let y = 0.6; y < 16; y += 0.8) s.box(0.04, 0.04, 0.44, 0x7a5236, 4.38, y, 0);
    return s;
  },

  // A draw-well: a stone ring, a beam and a wheel over it, a bucket.
  well() {
    const s = new Shape();
    s.drum(2, 2.1, 0.4, CONCRETE, 0, -0.28, 0, { n: 16, skin: STONE });
    s.turned([[1.2, 0], [1.15, 0.85], [0.85, 0.85], [0.82, 0.2], [0, 0.2]], 0xb7ab95, 0, 0.1, 0, { n: 16, skin: STONE });
    s.drum(0.8, 0.8, 0.03, 0x16211f, 0, 0.42, 0, { n: 14 });
    for (const x of [-1.05, 1.05]) s.box(0.2, 2.1, 0.2, 0xcfc4ad, x, 0.1, 0, { skin: PLASTER });
    s.bar([-1.3, 2.25, 0], [1.3, 2.25, 0], 0.12, TIMBER, { skin: PLANK });
    s.add(new THREE.TorusGeometry(0.2, 0.04, 5, 12), IRON, 0, 1.95, 0, { turn: [0, Math.PI / 2, 0] }).box(0.015, 0.9, 0.015, 0xc8b88f, 0, 1.05, 0.2);
    return s.drum(0.16, 0.12, 0.24, 0x9a9c9d, 0.75, 0.95, 0.35, { n: 8 });
  },

  // A hand pump.
  pump() {
    const s = new Shape();
    s.drum(1, 1.05, 0.3, CONCRETE, 0, -0.18, 0, { n: 12, skin: PLASTER }).box(0.3, 0.12, 1.1, CONCRETE, 0, 0, 1.1, { skin: PLASTER });
    s.drum(0.09, 0.1, 0.95, 0x3f6f8f, 0, 0.1, 0, { n: 8 }).box(0.24, 0.26, 0.34, 0x3f6f8f, 0, 1.02, 0.03).bar([0, 0.72, 0.05], [0, 0.6, 0.42], 0.075, 0x3f6f8f);
    return s.bar([0, 1.2, -0.05], [0, 0.78, -1.05], 0.045, 0x3f6f8f);
  },

  // A haystack round a pole.
  stack() {
    const s = new Shape();
    s.turned([[1.5, 0], [1.85, 0.7], [1.75, 1.5], [1.15, 2.4], [0.35, 3.05], [0.06, 3.2]], 0xb89a55, 0, -0.35, 0, { n: 12, skin: THATCH });
    s.drum(0.04, 0.05, 1, TIMBER, 0, 2.5, 0, { n: 5 });
    s.add(new THREE.TorusGeometry(1.45, 0.05, 4, 14), 0x8f7a45, 0, 1.75, 0, { turn: [Math.PI / 2, 0, 0] });
    return s;
  },

  // Six pools that brine dries in, 14 by 10 m each, between low banks: each saltier than the last, and so another colour.
  saltpans() {
    const s = new Shape();
    const brines = [0x8fa9a6, 0xb9a79b, 0xb0625c, 0xc99a90, 0xcfc4ba, 0x9a4f4c];
    for (let k = 0; k < 6; k++) {
      const [x, z] = [((k % 3) - 1) * 9, k < 3 ? -6.6 : 6.6];
      s.add(new THREE.PlaneGeometry(8.4, 12.6).rotateX(-Math.PI / 2), brines[(k * 5) % 6], x, 0.17, z, { skin: WATER });
      // What has been raked to the side so far.
      for (let n = 0; n < 3; n++) if ((k * 7 + n * 5) % 4) s.drum(0.05, 0.62, 0.5, 0xf0ede6, x - 2.6 + n * 2.6, 0.1, z + (k < 3 ? 5.2 : -5.2), { n: 8, skin: of(SNOW) });
    }
    for (const x of [-13.4, -4.5, 4.5, 13.4]) s.slab([[-0.75, -0.2], [0.75, -0.2], [0.28, 0.3], [-0.28, 0.3]], 27, 0xa49a88, x, 0, 13.5, { skin: EARTH });
    for (const z of [-13.4, 0, 13.4]) s.add(new THREE.CylinderGeometry(0.28, 0.75, 26.8, 4, 1).rotateY(Math.PI / 4).rotateZ(Math.PI / 2), 0xa49a88, 0, 0, z, { skin: EARTH, scale: [1, 0.55, 1] });
    s.bar([13.2, 0.3, 4], [12.4, 1.7, 4.6], 0.05, TIMBER).box(0.9, 0.05, 0.2, TIMBER, 12.4, 1.68, 4.6); // a rake left standing
    return s;
  },
  // What is raked out of them, piled to drain.
  saltheap() {
    const s = new Shape();
    s.turned([[2.7, 0], [2.35, 0.32], [1.45, 1.22], [0.6, 1.98], [0.22, 2.22], [0, 2.26]], 0xf3f0ea, 0, -0.05, 0, { n: 14, skin: of(SNOW) });
    return s.turned([[1.6, 0], [1.3, 0.3], [0.6, 0.95], [0, 1.2]], 0xeae6df, 1.7, -0.05, 1.1, { n: 11, skin: of(SNOW) });
  },
  // The hut of those who work them: mats on poles, a blue sheet over the thatch, weighed down with sacks.
  salthut() {
    const s = new Shape();
    for (const [x, z] of [[-2, -1.4], [2, -1.4], [-2, 1.4], [2, 1.4], [-2, 2.9], [2, 2.9]]) s.drum(0.05, 0.06, z > 2 ? 1.95 : 2.2, BAMBOO, x, 0, z, { n: 6 });
    s.box(4, 1.95, 0.08, 0xa98c58, 0, 0, -1.4, { skin: WEAVE });
    for (const x of [-2, 2]) s.box(0.08, 1.95, 2.8, 0xa98c58, x, 0, 0, { skin: WEAVE });
    for (const x of [-1.35, 1.35]) s.box(1.3, 1.95, 0.08, 0xb19662, x, 0, 1.4, { skin: WEAVE });
    for (const side of [1, -1]) {
      s.box(4.7, 0.16, 1.9, 0x8f7a45, 0, 2.2, side * 0.82, { skin: THATCH, turn: [side * 0.42, 0, 0] });
      s.box(4.3, 0.03, 1.5, 0x2e63a0, 0, 2.38, side * 0.78, { turn: [side * 0.42, 0, 0] });
      for (const x of [-1.5, 0.1, 1.6]) s.ball(0.17, 0xc9bfa8, x, 2.24, side * 1.42, { scale: [1.5, 0.7, 1], n: 7 });
    }
    s.sheet(4.4, 1.7, 0.12, 0xb7a77f, 0, 1.98, 2.2, { skin: WEAVE });
    s.drum(0.3, 0.3, 0.85, 0x2f6d8a, 2.7, 0, 1, { n: 12 }).drum(0.26, 0.26, 0.02, WHITE, 2.7, 0.84, 1, { n: 12 });
    for (const [x, turn] of [[-2.6, 0.2], [-2.9, 0.34]]) s.bar([x, 0, 0.6], [x + 0.1, 2.3, 0.6 - turn * 3], 0.045, TIMBER);
    s.ball(0.07, BULB, 0.2, 1.72, 1.9, { glow: 5, n: 7 });
    return s.lamp(0.2, 1.72, 1.9, 0.8);
  },
  // A flamingo, looking about; and one with its bill in the water. Come near and they take wing (SHY).
  flamingo: () => wader([[0, 0.98, 0.2], [0, 1.02, 0.36], [0, 1.18, 0.42], [0, 1.34, 0.36], [0, 1.47, 0.34], [0, 1.54, 0.42]], [0, 1.53, 0.48]),
  wader: () => wader([[0, 0.98, 0.2], [0, 1.0, 0.36], [0, 0.86, 0.47], [0, 0.62, 0.47], [0, 0.36, 0.42], [0, 0.17, 0.44]], [0, 0.13, 0.44]),

  // A tractor and its plough (its bonnet at +z).
  tractor() {
    const s = new Shape();
    const red = 0xa5301f;
    for (const x of [-0.82, 0.82]) {
      wheel(s, x, 0.78, -0.75, 0.8, 0.42, 0xd8c04a);
      wheel(s, x * 0.86, 0.44, 1.35, 0.46, 0.24, 0xd8c04a);
      s.box(0.5, 0.08, 1.35, red, x, 1.6, -0.75).box(0.5, 0.5, 0.08, red, x, 1.12, -0.04, { turn: [0.25, 0, 0] });
    }
    s.box(0.72, 0.5, 1.9, red, 0, 0.92, 0.95).box(0.6, 0.3, 2.6, IRON, 0, 0.62, 0.3).box(0.64, 0.42, 0.06, DARK, 0, 0.96, 1.92);
    for (const x of [-0.2, 0.2]) s.ball(0.09, 0xf2ead0, x, 1.2, 1.94, { n: 8, glow: 2 });
    s.box(0.8, 0.5, 0.7, IRON, 0, 0.7, -0.6).box(0.5, 0.1, 0.45, DARK, 0, 1.3, -0.72).box(0.5, 0.42, 0.08, DARK, 0, 1.36, -0.96);
    s.bar([0, 1.4, 0.1], [0, 1.72, -0.18], 0.05, IRON).add(new THREE.TorusGeometry(0.2, 0.025, 5, 14), DARK, 0, 1.74, -0.2, { turn: [Math.PI / 2 - 0.7, 0, 0] });
    s.drum(0.04, 0.045, 0.85, IRON, 0.26, 1.42, 1.2, { n: 6 });
    // The plough, on its two arms.
    s.box(1.9, 0.12, 0.12, 0x3f5f82, 0, 0.72, -1.95).bar([-0.3, 0.6, -0.9], [-0.6, 0.74, -1.95], 0.07, IRON).bar([0.3, 0.6, -0.9], [0.6, 0.74, -1.95], 0.07, IRON);
    for (let k = 0; k < 5; k++) s.bar([-0.8 + k * 0.4, 0.75, -1.95], [-0.8 + k * 0.4, 0.05, -2.15 + (k % 2) * 0.25], 0.06, STEEL);
    return s;
  },

  // A scarecrow: an old shirt on crossed sticks, a clay pot with a face for a head.
  scarecrow() {
    const s = new Shape();
    s.drum(0.035, 0.04, 2.1, TIMBER, 0, -0.25, 0, { n: 5 }).bar([-0.75, 1.42, 0], [0.75, 1.38, 0], 0.045, TIMBER);
    s.box(0.5, 0.72, 0.2, 0xffffff, 0, 0.78, 0, { skin: CLOTH });
    for (const x of [-1, 1]) s.box(0.42, 0.2, 0.16, 0xffffff, x * 0.44, 1.3, 0, { skin: CLOTH }).ball(0.09, 0xc8a95c, x * 0.72, 1.4, 0, { n: 5, skin: THATCH });
    s.add(new THREE.PlaneGeometry(0.52, 0.5, 2, 3), 0xffffff, 0, 0.6, 0.02, { both: true, skin: FLUTTER + CLOTH, glow: (_x, y) => Math.min(1, Math.max(0, (0.85 - y) * 1.6)) });
    s.ball(0.17, 0x3a2f2a, 0, 1.68, 0, { n: 10 }).ball(0.035, WHITE, -0.06, 1.72, 0.15, { n: 5 }).ball(0.035, WHITE, 0.06, 1.72, 0.15, { n: 5 }).box(0.12, 0.02, 0.03, WHITE, 0, 1.61, 0.155);
    return s;
  },

  // A tube well: a brick pump house, its pipe running into a tank the fields are watered from.
  tubewell() {
    const s = new Shape();
    s.box(2.6, 2.3, 2.2, 0xa8583c, 0, -0.2, -1.2, { skin: BRICK }).box(3, 0.16, 2.6, CONCRETE, 0, 2.1, -1.2, { skin: PLASTER }).box(0.8, 1.7, 0.08, 0x3f6f8f, -0.6, 0, -0.08, { skin: PLANK });
    for (const [x, z, w, d] of [[0.2, 0.55, 2.2, 0.16], [0.2, 2.05, 2.2, 0.16], [-0.82, 1.3, 0.16, 1.6], [1.22, 1.3, 0.16, 1.6]]) s.box(w, 0.95, d, CONCRETE, x, -0.2, z, { skin: PLASTER });
    s.add(new THREE.PlaneGeometry(1.9, 1.4).rotateX(-Math.PI / 2), 0x6f8f94, 0.2, 0.62, 1.3, { skin: WATER });
    s.bar([0.6, 1.15, -0.2], [0.6, 1.15, 0.8], 0.16, 0x49708a).box(0.17, 0.5, 0.15, 0xdfeaec, 0.6, 0.62, 0.86).ball(0.2, 0xe8f0f0, 0.6, 0.63, 0.9, { n: 7, scale: [1.3, 0.4, 1.3] });
    s.drum(0.04, 0.05, 3.4, TIMBER, 1.15, -0.2, -2.1, { n: 5 }).ball(0.07, BULB, 0, 1.95, 0.05, { glow: 5, n: 6 });
    return s.lamp(0, 1.9, 0.2, 0.7);
  },

  // A cattle shed: thatch over mud walls and posts, a trough along the front.
  shed() {
    const s = new Shape();
    s.box(6.4, 1.9, 0.3, 0xa07a55, 0, -0.4, -1.4, { skin: EARTH });
    for (const x of [-3.1, 3.1]) s.box(0.3, 1.5, 1.6, 0xa07a55, x, -0.4, -0.7, { skin: EARTH });
    for (const x of [-3.1, 0, 3.1]) s.drum(0.07, 0.09, 2.2, TIMBER, x, -0.3, 1.4, { n: 5 });
    for (const t of [-1, 1]) s.box(7.4, 0.24, 2.3, 0xa58a50, 0, 2.2, t * 0.98, { skin: THATCH, turn: [t * 0.52, 0, 0] });
    s.bar([-3.8, 2.86, 0], [3.8, 2.86, 0], 0.26, 0x8f7643, { skin: THATCH });
    s.box(3.4, 0.45, 0.6, 0xb3a891, 0, -0.05, 2.2, { skin: PLASTER }).box(3.2, 0.05, 0.42, 0x9aa04a, 0, 0.4, 2.2, { skin: THATCH });
    return s;
  },

  // A zebu cow, humped and long-eared, standing (its head at +z).
  cow() {
    const s = new Shape();
    const skin = HIDE;
    s.ball(0.42, 0xffffff, 0, 1.02, -0.12, { scale: [0.82, 0.92, 1.75], n: 12, skin });
    s.ball(0.3, 0xffffff, 0, 1.0, 0.45, { scale: [0.9, 1.1, 1], n: 10, skin }).ball(0.17, 0xffffff, 0, 1.45, 0.36, { scale: [0.8, 0.9, 1.1], n: 8, skin });
    s.add(new THREE.CylinderGeometry(0.14, 0.22, 0.6, 8), 0xffffff, 0, 1.22, 0.78, { turn: [0.95, 0, 0], skin });
    s.add(new THREE.CylinderGeometry(0.075, 0.14, 0.46, 8), 0xffffff, 0, 1.32, 1.18, { turn: [1.95, 0, 0], skin });
    s.ball(0.08, 0x4a3b34, 0, 1.24, 1.4, { n: 7, scale: [1, 0.85, 0.8] });
    for (const x of [-1, 1]) {
      s.bar([x * 0.1, 1.44, 1], [x * 0.2, 1.74, 0.96], 0.045, 0xb8ad97).add(new THREE.SphereGeometry(0.09, 6, 4), 0xffffff, x * 0.23, 1.36, 0.98, { scale: [1.5, 0.45, 0.7], skin });
      for (const z of [0.42, -0.68]) s.drum(0.09, 0.05, 0.75, 0xffffff, x * 0.2, 0, z, { n: 6, skin }).drum(0.055, 0.06, 0.08, 0x2b2420, x * 0.2, 0, z, { n: 6 });
    }
    s.bar([0, 1.12, -0.85], [0, 0.55, -0.98], 0.04, 0xffffff, { skin }).ball(0.06, 0x2b2420, 0, 0.5, -0.99, { scale: [0.8, 1.8, 0.8], n: 5 });
    return s.box(0.05, 0.22, 0.5, 0xffffff, 0, 0.62, 0.62, { skin });
  },

  // Washing on a line.
  wash() {
    const s = new Shape();
    for (const x of [-2.6, 2.6]) s.drum(0.035, 0.05, 2.3, TIMBER, x, -0.2, 0, { n: 5 });
    const at = s.line([-2.6, 2, 0], [2.6, 2, 0], 0.18, 0.015, DARK, 8);
    const sizes = [[0.8, 1.15, 0xffffff], [0.5, 0.6, 0xe9e4d8], [0.95, 1.3, 0xd98a4a], [0.42, 0.55, 0x4d7f9c], [0.7, 1, 0xffffff]] as const;
    sizes.forEach(([w, h, hex], k) => {
      const [x, y] = at((k + 0.6) / 5.2);
      s.add(new THREE.PlaneGeometry(w, h, 2, 4), hex, x, y - h / 2, 0, { both: true, skin: FLUTTER + (hex === 0xffffff ? CLOTH : 0), glow: (_x, py) => Math.min(1, Math.max(0, (y - py) / h)) * 0.8 });
    });
    return s;
  },

  // A street lamp of a village: a tube on a bracket, on a painted iron post.
  lamp() {
    const s = new Shape();
    s.drum(0.2, 0.24, 0.3, CONCRETE, 0, -0.15, 0, { n: 8 }).drum(0.045, 0.075, 5.2, 0x3f5a50, 0, 0, 0, { n: 6 }).bar([0, 5.05, 0], [0, 5.35, 0.95], 0.05, 0x3f5a50);
    s.add(new THREE.ConeGeometry(0.3, 0.2, 10, 1, true), 0x2f423b, 0, 5.36, 1.05, { both: true }).ball(0.1, BULB, 0, 5.26, 1.05, { glow: 7, n: 8 });
    return s.lamp(0, 5.2, 1.1, 2.6);
  },

  // Swings and a slide.
  swing() {
    const s = new Shape();
    const [red, blue, yellow] = [0xb5402f, 0x2f6f9c, 0xd9ad3a];
    for (const x of [-1.6, 1.6]) for (const z of [-0.9, 0.9]) s.bar([x, -0.1, z], [x, 2.3, 0], 0.09, red);
    s.bar([-1.75, 2.3, 0], [1.75, 2.3, 0], 0.09, red);
    for (const [x, a] of [[-0.75, 0.12], [0.75, -0.2]]) {
      for (const e of [-0.2, 0.2]) s.bar([x + e, 2.28, 0], [x + e, 0.5, a * 1.8], 0.02, IRON);
      s.box(0.5, 0.05, 0.22, yellow, x, 0.46, a * 1.8);
    }
    for (const e of [-0.32, 0.32]) s.bar([4 + e, 0, -1.5], [4 + e, 1.85, -1.05], 0.06, blue).bar([4 + e, 1.95, -0.9], [4 + e, 0.35, 1.5], 0.06, yellow);
    for (let k = 1; k < 6; k++) s.box(0.62, 0.04, 0.05, blue, 4, k * 0.32, -1.5 + k * 0.078);
    s.bar([4, 1.85, -0.95], [4, 0.25, 1.5], 0.04, 0xb9bdc0);
    s.add(new THREE.BoxGeometry(0.58, 0.03, 2.95), 0xb9bdc0, 4, 1.05, 0.28, { turn: [0.575, 0, 0] });
    return s;
  },
};

type Piece = Pick<Shape, 'lamps' | 'beacons' | 'vents'> & { shape: THREE.BufferGeometry };
const made = new Map<Kind, Piece>();
/** What shapeworker.ts sends of each kind. */
export type Sent = Omit<Piece, 'shape'> & { kind: Kind; arrays: [name: string, array: Float32Array, size: number][] };
/** Take in a shape made on another thread. */
export function learnPiece({ kind, arrays, ...rest }: Sent) {
  if (made.has(kind)) return;
  const shape = new THREE.BufferGeometry();
  for (const [name, array, size] of arrays) shape.setAttribute(name, new THREE.BufferAttribute(array, size));
  made.set(kind, { ...rest, shape });
}
export const isMade = (kind: Kind) => made.has(kind);
/** The shape of a kind, its lamps, beacons and smoke; made here if it is asked for before it was sent. */
export function pieceOf(kind: Kind) {
  let it = made.get(kind);
  if (!it) {
    const s = PIECES[kind]();
    const { lamps, beacons, vents } = s;
    made.set(kind, (it = { shape: s.geometry(), lamps, beacons, vents }));
  }
  return it;
}
