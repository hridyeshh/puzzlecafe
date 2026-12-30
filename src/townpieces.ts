// What the harbour, the hill town and the white town have of their own (world/towns.ts places it), shaped in code like
// the rest of pieces.ts: their landmarks, the port across the lagoon, the boats on it, what stands along its quay. Fronts
// and bows are toward +z; y is 0 on the ground, or at the water.
import * as THREE from 'three';
import { ROCK, SAND } from './groundlayers.ts';
import { ends, gable, leaves } from './landmarkpieces.ts';
import { afloat } from './seapieces.ts';
import { CLOTH, FLUTTER, PAINT, PANE, PLANK, Shape, TIN, WEAVE, arch } from './shape.ts';
import { folk, hull, sail, windows } from './wonderpieces.ts';

const [STONE, PLASTER] = [ROCK, SAND].map((layer) => layer + 1);
const [WHITE, LIME, DARK, STEEL, CONCRETE, GOLD, BULB] = [0xf0ebe0, 0xf6f1e6, 0x1f1c1a, 0x8d9296, 0xa39e93, 0xc9962e, 0xffd9a0];
const GLASS = 0x2b3a42;

/** `n` pointed openings on a wall facing `yaw`, `gap` m apart, (x, y, z) the middle of the row's foot; each in a raised frame. */
function lancets(s: Shape, n: number, gap: number, w: number, h: number, x: number, y: number, z: number, frame: number, yaw = 0, pointed = true) {
  for (let k = 0; k < n; k++) {
    const o = (k - (n - 1) / 2) * gap;
    const [px, pz] = [x + Math.cos(yaw) * o, z - Math.sin(yaw) * o];
    const [nx, nz] = [Math.sin(yaw), Math.cos(yaw)];
    s.slab(arch(w + 0.5, h + 0.35, pointed), 0.24, frame, 0, 0, 0, { turn: [0, yaw, 0] });
    s.parts.at(-1)!.translate(px + nx * 0.1, y - 0.1, pz + nz * 0.1);
    s.add(new THREE.ShapeGeometry(new THREE.Shape(arch(w, h, pointed).map(([a, b]) => new THREE.Vector2(a, b)))), GLASS, 0, 0, 0, { turn: [0, yaw, 0], skin: PANE });
    s.parts.at(-1)!.translate(px + nx * 0.15, y, pz + nz * 0.15);
  }
}
/** A neck or a leg: a round limb `r` m thick through these points. */
const limb = (s: Shape, at: [number, number, number][], r: number, hex: number) => s.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(at.map((p) => new THREE.Vector3(...p))), at.length * 3, r, 7), hex, 0, 0, 0);
/** A cross `h` m tall. */
const cross = (s: Shape, h: number, hex: number, x: number, y: number, z: number) => s.box(h * 0.11, h, h * 0.11, hex, x, y, z).box(h * 0.58, h * 0.11, h * 0.11, hex, x, y + h * 0.62, z);
/** A clock's face looking along `yaw`, r m round. */
function clock(s: Shape, r: number, x: number, y: number, z: number, yaw: number) {
  const at = (a: number, b: number): [number, number, number] => [x + Math.cos(yaw) * a + Math.sin(yaw) * 0.12, y + b, z - Math.sin(yaw) * a + Math.cos(yaw) * 0.12];
  s.add(new THREE.CylinderGeometry(r, r, 0.16, 20).rotateX(Math.PI / 2).rotateY(yaw), 0xf4eedd, x, y, z, { glow: 0.9 }).add(new THREE.TorusGeometry(r, r * 0.08, 5, 20).rotateY(yaw), 0x4a3b2c, x, y, z);
  s.bar(at(0, 0), at(r * 0.42, r * 0.36), r * 0.1, DARK).bar(at(0, 0), at(-r * 0.3, r * 0.7), r * 0.07, DARK);
}

export const TOWNS = {
  // ---------- the harbour

  // A white basilica: a gabled front between two towers, their spires over every palm in the town.
  basilica() {
    const s = new Shape();
    s.fine = 3;
    const [trim, tile] = [0xd9c08a, 0x8f4a33];
    s.box(24, 0.9, 44, 0xb7ab97, 0, -0.5, -6, { skin: STONE });
    for (let k = 0; k < 4; k++) s.box(13 - k * 0.8, 0.24, 0.9, 0xc9bda8, 0, -0.1 + k * 0.16, 18.8 - k * 0.8, { skin: STONE });
    // The nave, its aisles, and what holds up its walls.
    s.box(12, 14.5, 32, WHITE, 0, 0.4, -8, { skin: PLASTER }).box(20, 7, 30, WHITE, 0, 0.4, -9, { skin: PLASTER });
    s.with(gable(new Shape(), 32, 12, 5.4, tile, 0, 0, 0, TIN, 0.6), 0, 14.9, -8, Math.PI / 2);
    for (const side of [1, -1]) {
      s.add(new THREE.BoxGeometry(5.2, 0.16, 31), tile, side * 8, 8.7, -9, { skin: TIN, turn: [0, 0, -side * 0.5] });
      lancets(s, 6, 4.8, 1.5, 3.8, side * 10, 1.8, -9, trim, (side * Math.PI) / 2);
      lancets(s, 6, 4.8, 1.2, 2.9, side * 6, 10.4, -9, trim, (side * Math.PI) / 2);
      for (let k = 0; k <= 6; k++) s.box(1.3, 6.6, 0.8, WHITE, side * 10.6, 0.4, -23.4 + k * 4.8, { skin: PLASTER }).add(new THREE.ConeGeometry(0.62, 1.7, 4).rotateY(Math.PI / 4), trim, side * 10.6, 7.8, -23.4 + k * 4.8);
      // A tower and its spire.
      const x = side * 8.2;
      s.box(6.4, 23, 6.4, LIME, x, 0.4, 10.6, { skin: PLASTER });
      for (const y of [7.6, 15.2, 23]) s.box(7, 0.45, 7, trim, x, y, 10.6);
      for (const [w, h, y] of [[1.7, 4.2, 1.9], [1.7, 4.6, 9.2], [2.1, 5, 16.8]]) {
        lancets(s, 1, 0, w, h, x, y, 13.8, trim);
        lancets(s, 1, 0, w, h, x + side * 3.2, y, 10.6, trim, (side * Math.PI) / 2);
      }
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.box(1, 3, 1, LIME, x + a * 2.8, 23.4, 10.6 + b * 2.8).add(new THREE.ConeGeometry(0.8, 2.4, 4).rotateY(Math.PI / 4), trim, x + a * 2.8, 27.6, 10.6 + b * 2.8);
      s.drum(2.5, 2.7, 2, LIME, x, 23.4, 10.6, { n: 8, skin: PLASTER }).add(new THREE.ConeGeometry(2.7, 13.5, 8), LIME, x, 32.1, 10.6, { skin: PLASTER });
      cross(s, 2.2, GOLD, x, 38.6, 10.6);
    }
    // The front between them.
    s.box(10.2, 16, 4, LIME, 0, 0.4, 10.4, { skin: PLASTER }).slab([[-5.1, 0], [5.1, 0], [0, 6]], 1, LIME, 0, 16.4, 12.4, { skin: PLASTER });
    s.slab(arch(4.6, 7), 0.5, trim, 0, 0.5, 12.8).slab(arch(3.7, 6.2), 0.2, 0x5a3520, 0, 0.5, 12.95, { skin: PLANK });
    s.add(new THREE.TorusGeometry(2.1, 0.3, 6, 24), trim, 0, 11.4, 12.5).add(new THREE.CircleGeometry(2.1, 24), 0x33506e, 0, 11.4, 12.56, { skin: PANE });
    for (let k = 0; k < 6; k++) s.box(0.12, 4.1, 0.1, trim, 0, 9.35, 12.6, { turn: [0, 0, 0] });
    s.box(10.6, 0.4, 0.8, trim, 0, 8.2, 12.5).box(10.6, 0.4, 0.8, trim, 0, 16.2, 12.5);
    cross(s, 2.6, GOLD, 0, 22.3, 11.9);
    // The apse.
    s.add(new THREE.CylinderGeometry(5, 5, 9, 12, 1, false, Math.PI / 2, Math.PI), WHITE, 0, 4.9, -24, { skin: PLASTER }).add(new THREE.ConeGeometry(5.5, 3.6, 12, 1), tile, 0, 11.2, -24, { skin: TIN });
    for (const x of [-2.4, 2.4]) s.ball(0.16, BULB, x, 5.4, 13.2, { glow: 6, n: 6 });
    return s.lamp(0, 5, 14.4, 4).lamp(-8.2, 3, 17, 5, false).lamp(8.2, 3, 17, 5, false).lamp(-8.2, 20, 16, 7, false).lamp(8.2, 20, 16, 7, false).lamp(-14, 4, -9, 4, false).lamp(14, 4, -9, 4, false);
  },
  // A houseboat of the backwaters: a rice barge's black hull, and over it a house of matting on bamboo ribs.
  houseboat() {
    const s = new Shape();
    const [mat, rib] = [0xb08b55, 0x6f5230];
    hull(s, 23, 4.7, 0.85, 0.6, 0x2b211b, { rise: [1.7, 1.1], stern: 0.4, skin: PLANK, deck: 0x9a7850 });
    // The house in three swells of matting, higher toward the bow.
    for (const [z, long, r] of [[-5.6, 5.4, 1.95], [-0.9, 5, 2.15], [3.6, 4.6, 2.3]]) {
      s.box(r * 2 - 0.1, 1.35, long, mat, 0, 0.8, z, { skin: WEAVE });
      s.add(new THREE.CylinderGeometry(r, r, long, 14, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), mat, 0, 2.1, z, { skin: WEAVE });
      for (const e of [-1, 1]) s.add(new THREE.CircleGeometry(r, 14, 0, Math.PI), mat, 0, 2.1, z + e * (long / 2), { both: true, skin: WEAVE });
      for (let k = 0; k <= 3; k++) s.add(new THREE.TorusGeometry(r + 0.03, 0.05, 4, 14, Math.PI), rib, 0, 2.1, z + (k / 3 - 0.5) * long);
      for (const side of [1, -1]) s.box(0.06, 0.9, long * 0.5, 0x1c1a18, side * r, 1.35, z, { skin: PANE }).box(0.1, 0.1, long * 0.56, rib, side * r, 2.26, z).box(0.1, 0.1, long * 0.56, rib, side * r, 1.28, z);
    }
    // The deck in front, under an awning: two in its chairs, one at the pole.
    for (const x of [-1.5, 1.5]) s.drum(0.05, 0.05, 2.2, rib, x, 1.1, 8.2, { n: 4 });
    s.add(new THREE.CylinderGeometry(1.95, 1.95, 2.6, 12, 1, true, -Math.PI / 2.4, Math.PI / 1.2).rotateX(-Math.PI / 2), mat, 0, 1.55, 7.2, { both: true, skin: WEAVE });
    for (const x of [-0.7, 0.7]) s.box(0.6, 0.1, 0.6, 0x9c7f4e, x, 1.35, 6.7, { skin: PLANK }).box(0.6, 0.7, 0.08, 0x9c7f4e, x, 1.4, 6.4, { skin: PLANK });
    folk(s, -0.7, 1, 6.75, 0xc9503a);
    folk(s, 0.4, 1.35, -9.4, 0xe6e0d2);
    s.bar([0.7, 2.2, -9.2], [1.7, -0.8, -11.6], 0.06, 0x9c7f4e);
    s.ball(0.13, BULB, 0, 2.9, 8.1, { glow: 6, n: 6 });
    return afloat(s).lamp(0, 2.8, 7.8, 2.4, false).beacon(0, 3, 8.1, BULB, 0.45, 'afloat').beacon(0, 2.2, -4, BULB, 0.4, 'afloat');
  },
  // The ferry across the lagoon: a long open deck under a roof, benches, people on them.
  ferry() {
    const s = new Shape();
    hull(s, 17, 4.6, 1.1, 0.6, 0x2f6f8f, { rise: [0.9, 0.2], stern: 0.82, deck: 0xb5a88c });
    s.box(4.5, 0.16, 13.6, WHITE, 0, 1.05, -0.8).box(4.7, 0.18, 13.2, 0xffffff, 0, 3.4, -1, { skin: PAINT }).box(4.74, 0.3, 13.24, WHITE, 0, 3.24, -1);
    for (let k = 0; k <= 6; k++) for (const x of [-2.1, 2.1]) s.drum(0.05, 0.05, 2.2, WHITE, x, 1.1, -7 + k * 2, { n: 5 });
    for (const x of [-2.12, 2.12]) s.box(0.06, 0.62, 12.4, 0xd9a43a, x, 1.2, -1).box(0.07, 0.07, 12.6, WHITE, x, 1.98, -1);
    for (let k = 0; k < 5; k++) {
      const z = -6 + k * 2;
      s.box(3.4, 0.08, 0.42, 0x8a6a48, 0, 1.6, z, { skin: PLANK }).box(3.4, 0.45, 0.06, 0x8a6a48, 0, 1.7, z - 0.22, { skin: PLANK });
      for (let j = 0; j < 4; j++) if ((k * 3 + j * 5) % 4) s.box(0.36, 0.62, 0.26, [0xc9503a, 0xe6d9bd, 0x3f7a8c, 0xd9a43a, 0x6f4a7a][(k + j * 2) % 5], -1.25 + j * 0.84, 1.66, z).ball(0.12, 0x6f4a33, -1.25 + j * 0.84, 2.42, z, { n: 6 });
    }
    s.box(1.7, 1.5, 1.4, WHITE, 0, 1.2, 4.6).box(1.9, 0.12, 1.7, 0x2f6f8f, 0, 2.7, 4.6);
    windows(s, 1, 0, 1.3, 0.6, 0, 1.9, 5.32);
    s.drum(0.03, 0.04, 2.2, STEEL, 0, 3.5, 4.4, { n: 5 });
    sail(s, [[0, 0], [1.1, 0], [1.1, 0.62], [0, 0.62]], 0xe0862a, 0, 5, 4.4, Math.PI / 2 + 0.3, { skin: FLUTTER, glow: 0.7 });
    s.ball(0.11, BULB, 0, 3.1, 1, { glow: 6, n: 6 }).ball(0.11, BULB, 0, 3.1, -4, { glow: 6, n: 6 });
    return afloat(s).lamp(0, 3, 1, 2.4, false).lamp(0, 3, -4, 2.4, false).beacon(0, 5.7, 4.4, BULB, 0.5, 'afloat').beacon(0, 3.1, -4, BULB, 0.5, 'afloat');
  },
  // A length of the port's wharf: a deck on piles, a kerb and fenders along its front, rails for the cranes. Its top at y 0.
  dock() {
    const s = new Shape();
    s.box(80.4, 1.4, 44, CONCRETE, 0, -1.4, 0, { skin: STONE }).box(80.4, 0.5, 0.7, 0x8f897d, 0, 0, 21.6);
    for (let k = 0; k < 10; k++) {
      const x = -36 + k * 8;
      for (const z of [20.4, 12, 3]) s.drum(0.7, 0.7, 8, 0x7f7a70, x, -9.2, z, { n: 7 });
      s.drum(0.55, 0.55, 2.6, DARK, x + 4, -2.7, 22.2, { n: 7 });
      if (k % 2) s.drum(0.42, 0.3, 0.8, 0x2f2c2a, x, 0.4, 20.6, { n: 8 }).drum(0.55, 0.5, 0.16, 0x2f2c2a, x, 1.2, 20.6, { n: 8 });
    }
    for (const z of [18.8, 1.2]) s.box(80.4, 0.08, 0.5, 0x4a4744, 0, 0, z);
    return s.box(80.4, 0.02, 0.35, 0xd9a43a, 0, 0.01, 16.6);
  },
  // A crane that empties ships: a gate on legs astride the rails, its boom out over the hold.
  portcrane() {
    const s = new Shape();
    s.fine = 8;
    const [blue, pale] = [0x2f5f8c, 0xd9d6cc];
    for (const x of [-7.5, 7.5]) {
      for (const z of [8.8, -8.8]) s.box(1.5, 31, 1.5, blue, x, 1.2, z).box(3.4, 1.2, 1.4, DARK, x, 0, z);
      s.box(1.3, 1.6, 17.6, blue, x, 12, 0).box(1.2, 1.5, 19, blue, x, 31, 0).bar([x, 13, -8.6], [x, 31, 8.4], 0.7, blue);
      s.box(1.3, 2.2, 66, pale, x * 0.32, 32.4, 11); // the boom's two beams
      s.bar([x * 0.6, 33, 8.6], [0, 49, 5], 0.8, blue).bar([x * 0.6, 33, -8.6], [0, 49, 5], 0.6, blue);
      s.bar([0, 49, 5], [x * 0.32, 34.4, 42], 0.24, STEEL).bar([0, 49, 5], [x * 0.32, 34.4, 24], 0.2, STEEL).bar([0, 49, 5], [x * 0.32, 34.4, -21], 0.24, STEEL);
    }
    for (const z of [8.8, -8.8]) s.box(16, 1.6, 1.3, blue, 0, 30.4, z).box(16, 1.2, 1.2, blue, 0, 12.2, z);
    for (let k = 0; k < 9; k++) s.box(5, 0.5, 0.5, pale, 0, 33, -20 + k * 7.8);
    s.box(6, 4, 9, pale, 0, 34.6, -14).box(2.4, 2.6, 2.8, WHITE, 0, 29.6, 20);
    windows(s, 1, 0, 2, 1.2, 0, 30.4, 21.42);
    s.box(2.6, 0.9, 4, 0xd9a43a, 0, 31.4, 26).box(2.5, 0.5, 12.2, 0xd9a43a, 0, 16.6, 26);
    for (const [x, z] of [[-1, 21], [1, 21], [-1, 31], [1, 31]]) s.line([x, 17, z], [x * 0.9, 31.4, 26 + (z - 26) * 0.3], 0, 0.1, DARK, 1);
    s.box(2.44, 2.59, 12, 0x9c3128, 0, 14, 26);
    for (const z of [3, 12, 34]) s.ball(0.4, BULB, 0, 32, z, { glow: 7, n: 6 });
    return s.lamp(0, 30, 3, 60).lamp(0, 30, 14, 50, false).lamp(0, 34, 34, 30, false).beacon(0, 49.8, 5, 0xff3a22, 1.5).beacon(0, 34.4, 43.6, 0xff3a22, 1.2);
  },
  // Boxes waiting for the next ship.
  containers() {
    const s = new Shape();
    const hues = [0x9c3128, 0x2f5f8c, 0xb7702f, 0x3c6f4a, 0xb9b4a6, 0x7a3b4a, 0x35707a];
    for (const [bay, z] of [-6.4, 6.4].entries()) {
      for (let row = 0; row < 6; row++) {
        const high = 1 + ((bay * 5 + row * 3) % 4);
        for (let k = 0; k < high; k++) s.box(2.4, 2.55, 12.1, hues[(bay * 7 + row * 5 + k * 3) % 7], (row - 2.5) * 2.7, k * 2.6, z, { skin: TIN });
      }
    }
    return s;
  },
  // The day's spices out to dry on mats: chillies, turmeric, pepper, ginger, and the sacks they go into.
  spices() {
    const s = new Shape();
    for (const [k, hex] of [0xa8261c, 0xd19a1e, 0x2f2a26, 0xb98a5a, 0xc23a22, 0x6f7a34].entries()) {
      const [x, z] = [(k % 3) * 3.7 - 3.7, k < 3 ? -1.7 : 1.7];
      s.box(3.4, 0.05, 3, 0xb79a68, x, -0.02, z, { skin: WEAVE });
      const g = new THREE.PlaneGeometry(3, 2.6, 8, 6).rotateX(-Math.PI / 2);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const edge = (1 - Math.abs(p.getX(i) / 1.5) ** 6) * (1 - Math.abs(p.getZ(i) / 1.3) ** 6);
        p.setY(i, edge * (0.07 + 0.045 * Math.sin(p.getZ(i) * 9 + k))); // raked in furrows
      }
      g.computeVertexNormals();
      s.add(g, hex, x, 0.035, z);
    }
    for (let k = 0; k < 7; k++) {
      const [x, z] = [5.9 + (k % 2) * 0.8, -2 + Math.floor(k / 2) * 0.95];
      s.turned([[0.3, 0], [0.36, 0.35], [0.3, 0.7], [0.2, 0.78]], 0xb8a27a, x, 0, z, { n: 8, skin: WEAVE }).ball(0.27, [0xa8261c, 0xd19a1e, 0x2f2a26, 0xb98a5a][k % 4], x, 0.72, z, { n: 8, scale: [1, 0.5, 1] });
    }
    folk(s, -1.8, 0, 0, 0xc9503a);
    return s.bar([-1.6, 1.1, 0.2], [-0.4, 0.12, 1.2], 0.04, 0x9c7f4e).box(0.7, 0.05, 0.16, 0x9c7f4e, -0.4, 0.1, 1.2);
  },
  // A bench to look at the water from.
  bench() {
    const s = new Shape();
    for (const x of [-0.8, 0.8]) s.box(0.08, 0.45, 0.5, 0x2a322e, x, 0, 0).bar([x, 0.45, -0.22], [x, 0.95, -0.36], 0.07, 0x2a322e);
    for (const z of [-0.16, 0, 0.16]) s.box(1.9, 0.04, 0.13, 0x8a6240, 0, 0.45, z, { skin: PLANK });
    for (const y of [0.62, 0.8]) s.add(new THREE.BoxGeometry(1.9, 0.12, 0.04), 0x8a6240, 0, y, -0.28 - (y - 0.62) * 0.3, { skin: PLANK, turn: [-0.26, 0, 0] });
    return s;
  },

  // ---------- the hill town

  // A hill church of grey stone, its spire over the pines.
  kirk() {
    const s = new Shape();
    s.fine = 2.4;
    const [stone, trim, slate] = [0x9a9486, 0xc6bca8, 0x4f5a5c];
    s.box(9.4, 8.4, 22, stone, 0, -1.4, -5, { skin: STONE }).box(10.2, 1.4, 22.8, 0x7f7a6d, 0, -1.4, -5, { skin: STONE });
    s.with(ends0(gable(new Shape(), 22, 9.4, 6.4, slate, 0, 0, 0, TIN, 0.4), stone), 0, 7, -5, Math.PI / 2);
    s.box(6, 7, 7.4, stone, 0, -1.4, -18.6, { skin: STONE }).with(ends0(gable(new Shape(), 7.4, 6, 4, slate, 0, 0, 0, TIN, 0.3), stone, 7.4, 6, 4), 0, 5.6, -18.6, Math.PI / 2);
    for (const side of [1, -1]) {
      lancets(s, 5, 4, 1.05, 3.6, side * 4.7, 1.6, -5, trim, (side * Math.PI) / 2);
      for (let k = 0; k <= 5; k++) s.box(1.2, 5.6, 0.7, stone, side * 5.1, -1.4, -15 + k * 4, { skin: STONE });
    }
    lancets(s, 1, 0, 1.7, 3.8, 0, 1, -22.3, trim, Math.PI);
    // The tower, its clock, its spire.
    s.box(5.6, 18.4, 5.6, stone, 0, -1.4, 8.4, { skin: STONE });
    for (const y of [5.8, 11.4, 16.7]) s.box(6.1, 0.36, 6.1, trim, 0, y, 8.4, { skin: STONE });
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.box(1.1, 13, 1.1, stone, a * 2.75, -1.4, 8.4 + b * 2.75, { skin: STONE }).add(new THREE.ConeGeometry(0.6, 2.4, 4).rotateY(Math.PI / 4), trim, a * 2.4, 18.2, 8.4 + b * 2.4, { skin: STONE });
    for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const [x, z] = [Math.sin(yaw) * 2.8, 8.4 + Math.cos(yaw) * 2.8];
      lancets(s, 2, 1.7, 0.95, 3.4, x, 12.5, z, trim, yaw);
      clock(s, 1.05, x, 9.4, z, yaw);
    }
    s.add(new THREE.ConeGeometry(3.6, 13.4, 8).rotateY(Math.PI / 8), slate, 0, 23.7, 8.4, { skin: TIN });
    cross(s, 1.8, GOLD, 0, 30.2, 8.4);
    // The porch.
    s.slab(arch(2.2, 3.7), 0.4, trim, 0, 0, 11.5).slab(arch(1.7, 3.2), 0.12, 0x6a3a26, 0, 0, 11.6, { skin: PLANK }).box(4.4, 0.3, 2.4, 0x8d8577, 0, -0.35, 12.3, { skin: STONE }).box(5, 0.3, 1, 0x8d8577, 0, -0.6, 13.9, { skin: STONE });
    leaves(s, 14, -4.8, 0.7, 10.4, 2.6, 1.7, 2.2, 0.5);
    leaves(s, 14, 4.8, 0.7, 10.6, 2.6, 1.6, 2.2, 0.5);
    s.ball(0.12, BULB, 0, 4.2, 11.8, { glow: 6, n: 6 });
    return s.lamp(0, 4, 12.4, 2.6).lamp(-6.4, 2, 12.6, 5, false).lamp(6.4, 2, 12.6, 5, false).lamp(8, 2.4, -5, 4, false).lamp(-8, 2.4, -5, 4, false);
  },
  // A boat to pedal, in the shape of a swan.
  swanboat() {
    const s = new Shape();
    s.ball(1, 0xf4f1ea, 0, 0.3, 0, { scale: [0.86, 0.5, 1.5], n: 14 }).add(new THREE.ConeGeometry(0.42, 1.1, 8), 0xf4f1ea, 0, 0.78, -1.45, { turn: [-1.0, 0, 0], scale: [1.2, 1, 0.6] });
    for (const x of [-1, 1]) s.ball(0.62, 0xe9e4da, x * 0.78, 0.55, -0.2, { scale: [0.3, 0.6, 1.5], n: 10 });
    const [y, z] = [2.2, 1.24];
    limb(s, [[0, 0.35, 0.95], [0, 0.72, 1.42], [0, 1.3, 1.36], [0, 1.85, 1.1], [0, y, z]], 0.17, 0xf4f1ea);
    s.ball(0.23, 0xf4f1ea, 0, y + 0.05, z + 0.06, { scale: [0.85, 0.9, 1.3], n: 9 }).add(new THREE.ConeGeometry(0.1, 0.42, 6), 0xe07a1f, 0, y - 0.02, z + 0.46, { turn: [Math.PI / 2 + 0.15, 0, 0] });
    for (const x of [-0.15, 0.15]) s.ball(0.035, DARK, x, y + 0.11, z + 0.2, { n: 5 });
    s.box(1.05, 0.1, 0.5, 0x3f7f9c, 0, 0.72, -0.35).box(1.05, 0.5, 0.1, 0x3f7f9c, 0, 0.78, -0.62);
    for (const [a, b] of [[0.55, 0.35], [-0.55, 0.35], [0.55, -0.7], [-0.55, -0.7]]) s.drum(0.025, 0.025, 1.4, STEEL, a, 0.7, b, { n: 4 });
    s.sheet(1.4, 1.5, 0.08, 0xffffff, 0, 2.14, -0.18, { skin: CLOTH });
    for (const x of [-0.26, 0.26]) s.box(0.34, 0.6, 0.24, x < 0 ? 0xc9503a : 0x3f7a4c, x, 0.78, -0.36).ball(0.12, 0x6f4a33, x, 1.54, -0.34, { n: 6 });
    return afloat(s);
  },

  // ---------- the white town

  // A palace in the Venetian manner, two floors of arches, and beside its door a clock tower four times its height.
  clockpalace() {
    const s = new Shape();
    s.fine = 4;
    const [wall, band] = [0xf0e7d6, 0xb9654a];
    s.box(50, 1.6, 26, 0xc9b999, 0, -0.9, 0, { skin: STONE });
    for (let k = 0; k < 5; k++) s.box(9 - k * 0.4, 0.22, 0.8, 0xd6c8ac, 9, 0.5 - k * 0.18, 13.2 + k * 0.7, { skin: STONE });
    s.box(44, 12.4, 17, wall, 0, 0.7, -1.4, { skin: PLASTER });
    for (const y of [6.6, 12.8]) s.box(45.2, 0.5, 18.2, band, 0, y, -1.4).box(45.8, 0.22, 18.8, LIME, 0, y + 0.5, -1.4);
    for (const [y, h] of [[1.4, 4.4], [7.8, 4.2]]) {
      lancets(s, 13, 3.3, 1.9, h, 0, y, 7.1, band, 0);
      lancets(s, 13, 3.3, 1.9, h, 0, y, -9.9, band, Math.PI);
      for (const side of [1, -1]) lancets(s, 4, 3.9, 1.9, h, side * 22, y, -1.4, band, (side * Math.PI) / 2);
    }
    // Stripes of red stone over the arches, a parapet with urns.
    for (let k = 0; k < 15; k++) s.box(0.5, 1.3, 0.5, LIME, -21.7 + k * 3.1, 13.5, 7.4).ball(0.34, band, -21.7 + k * 3.1, 15.1, 7.4, { n: 7 });
    s.box(44, 0.3, 0.3, LIME, 0, 14.4, 7.4);
    for (const side of [1, -1]) {
      s.drum(2.7, 2.7, 15.6, wall, side * 21.4, 0.7, 6.4, { n: 8, skin: PLASTER }).drum(3, 3, 0.5, band, side * 21.4, 15.8, 6.4, { n: 8 }).drum(2.2, 2.4, 2.4, LIME, side * 21.4, 16.3, 6.4, { n: 8 }).dome(2.6, 1.15, 0xb5a07c, side * 21.4, 18.7, 6.4, { n: 14 }).drum(0.04, 0.2, 1.6, GOLD, side * 21.4, 21.6, 6.4, { n: 6 });
    }
    // The tower.
    const x = -9;
    s.box(8.4, 36, 8.4, wall, x, -0.6, 7.2, { skin: PLASTER });
    for (const y of [7, 13.4, 20.6, 27.6, 35.2]) s.box(9.2, 0.6, 9.2, band, x, y, 7.2).box(9.6, 0.24, 9.6, LIME, x, y + 0.6, 7.2);
    for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const [cx, cz] = [x + Math.sin(yaw) * 4.2, 7.2 + Math.cos(yaw) * 4.2];
      for (const y of [8.4, 15]) lancets(s, 2, 3.2, 1.7, 4, cx, y, cz, band, yaw);
      lancets(s, 3, 2.3, 1.3, 4.6, cx, 21.9, cz, band, yaw);
      clock(s, 2.3, cx, 31.7, cz, yaw);
    }
    lancets(s, 1, 0, 2.6, 5, x, 0.7, 11.4, band);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.box(1.5, 5, 1.5, LIME, x + a * 3.7, 36, 7.2 + b * 3.7).add(new THREE.ConeGeometry(1.2, 3, 4).rotateY(Math.PI / 4), band, x + a * 3.7, 42.5, 7.2 + b * 3.7);
    s.box(5.6, 4.4, 5.6, wall, x, 36, 7.2, { skin: PLASTER });
    for (const yaw of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) lancets(s, 2, 2.1, 1.2, 3.2, x + Math.sin(yaw) * 2.8, 36.6, 7.2 + Math.cos(yaw) * 2.8, band, yaw);
    s.box(6.6, 0.4, 6.6, band, x, 40.4, 7.2).add(new THREE.CylinderGeometry(1.1, 4.4, 5, 4, 1).rotateY(Math.PI / 4), 0xb5a07c, x, 43.3, 7.2, { skin: TIN }).drum(0.05, 0.3, 3, GOLD, x, 45.8, 7.2, { n: 6 });
    for (const k of [-15, 0, 15]) s.lamp(k, 3, 11.6, 2.6, k === 0);
    return s.lamp(x, 5, 16, 3.6).lamp(x, 24, 14, 6, false).lamp(x, 39, 13, 3.4, false).lamp(20, 9, 14, 2.6, false).lamp(-20, 9, 14, 2.6, false);
  },
  // A camel, dressed for the salt: a patterned cloth over its back and hump, tassels, a bell.
  camel() {
    const s = new Shape();
    const [coat, red] = [0xb08c5c, 0xa8302a];
    s.ball(0.56, coat, 0, 1.55, -0.1, { scale: [0.72, 0.8, 1.55], n: 12 }).ball(0.4, coat, 0, 1.98, -0.12, { scale: [0.6, 0.85, 1.05], n: 10 });
    limb(s, [[0, 1.6, 0.5], [0, 1.4, 0.92], [0, 1.5, 1.3], [0, 1.95, 1.5], [0, 2.46, 1.52]], 0.14, coat);
    s.ball(0.15, coat, 0, 2.5, 1.66, { scale: [0.85, 0.85, 1.7], n: 9 }).ball(0.1, 0x8a6a48, 0, 2.44, 1.9, { scale: [0.9, 0.8, 1], n: 7 });
    for (const x of [-1, 1]) {
      s.ball(0.05, coat, x * 0.11, 2.64, 1.52, { scale: [0.6, 1.3, 0.6], n: 5 }).ball(0.022, DARK, x * 0.12, 2.54, 1.72, { n: 5 });
      for (const [z, knee] of [[0.42, 0.03], [-0.68, -0.07]]) limb(s, [[x * 0.22, 1.45, z], [x * 0.24, 0.74, z + knee], [x * 0.24, 0.06, z]], 0.078, coat).ball(0.13, coat, x * 0.23, 1.32, z, { scale: [0.8, 1.7, 1.1], n: 7 }).ball(0.11, 0x8a6a48, x * 0.24, 0.05, z + 0.04, { scale: [1, 0.5, 1.2], n: 7 });
    }
    // The cloth: over the back, a band along its edges, tassels; and a cap over the hump.
    const over = (r: number, long: number, hex: number, z = -0.12) => s.add(new THREE.CylinderGeometry(r, r, long, 14, 1, true, Math.PI * -0.58, Math.PI * 1.16).rotateX(-Math.PI / 2).scale(0.92, 1.05, 1), hex, 0, 1.56, z, { both: true });
    over(0.475, 1.15, red);
    for (const z of [-0.66, 0.42]) over(0.482, 0.09, 0xe0a030, z);
    for (const z of [-0.36, 0.12]) over(0.482, 0.06, 0x2f5f8a, z);
    s.dome(0.33, 1.05, red, 0, 1.98, -0.12, { scale: [0.88, 1.06, 1.38] }).ball(0.07, 0xe0a030, 0, 2.37, -0.12, { n: 6 });
    for (const x of [-1, 1]) for (let k = 0; k < 7; k++) s.box(0.03, 0.17, 0.05, [0xe0a030, 0x2f7f6a, 0xd8508f][k % 3], x * 0.425, 1.27, -0.64 + k * 0.175);
    limb(s, [[0, 1.6, -0.92], [0, 1.3, -1.06], [0, 0.98, -1.02]], 0.025, coat);
    return s.ball(0.06, GOLD, 0, 1.24, 1.12, { n: 6 });
  },
};

/** A gabled roof made by `gable`, its two ends walled up to the ridge. */
function ends0(roof: Shape, hex: number, w = 22, d = 9.4, rise = 6.4): Shape {
  ends(roof, w, d, rise, hex, 0, 0, 0, STONE);
  return roof;
}
