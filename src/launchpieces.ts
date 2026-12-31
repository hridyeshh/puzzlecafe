// The launch centre's shapes (world/launch.ts says where each stands and how much ground it has): its offices and
// laboratories, what the rockets are built in, tested in and watched from. One per kind, its foot at the origin and its front
// toward +z, sized in metres. Much of it is as it is at Sriharikota, at Thumba and at Cape Canaveral.
import * as THREE from 'three';
import { MOSS, MUD, ROCK, SAND } from './groundlayers.ts';
import { ends, gable, leaves } from './landmarkpieces.ts';
import { BRICK, CAR, CLAD, FINS, FLUTTER, GLASS, JAALI, type Look, PANE, PANELS, PLANK, RIBBON, SOLAR, STOREY, Shape, WATER, arch } from './shape.ts';
import type { LaunchKind } from './world/launch.ts';

const [STONE, PLASTER, EARTH, MOSSY] = [ROCK, SAND, MUD, MOSS].map((layer) => layer + 1);
const WHITE = 0xe9e6dd;
const TRIM = 0xd8d3c7;
const SANDSTONE = 0xcfae7f;
const CLAY = 0xb5623f;
const CONCRETE = 0xa8a49a;
const STEEL = 0x8c9196;
const DARK = 0x23272b;
const NAVY = 0x21456d;
const ORANGE = 0xd9722b;
const YELLOW = 0xe3b233;
const RED = 0xb0302a;
const BROWN = 0x9c4632; // a second stage's
const GOLD = 0xc9962e;
const PANE_BLUE = 0x5f8fa8;
const LEAF = 0x47642b;
const BULB = 0xffd28a;
const LAMPRED = 0xff2a18;

type Point = [x: number, y: number, z: number];

/** A new shape, as big as these are: lamplight need not be cut so fine on it. */
const site = (fine = 2.6) => Object.assign(new Shape(), { fine });

/** `n` storeys, w by d m, standing `y` m up: its walls of `skin`, a parapet round the flat roof and what is kept up there; `ledge`: m the slab over each storey's windows stands out to shade them. */
function storeys(s: Shape, skin: number, w: number, n: number, d: number, hex: number, x: number, z: number, { y = 0, ledge = 0, trim = TRIM, kept = true } = {}) {
  const h = n * STOREY;
  s.box(w, h, d, hex, x, y, z, { skin });
  for (let k = 1; ledge && k <= n; k++) s.box(w + 2 * ledge, 0.2, d + 2 * ledge, trim, x, y + k * STOREY - 0.2, z);
  for (const side of [1, -1]) s.box(w + 0.5, 1.1, 0.3, trim, x, y + h, z + side * (d / 2 + 0.1)).box(0.3, 1.1, d + 0.5, trim, x + side * (w / 2 + 0.1), y + h, z);
  if (!kept) return s;
  // The lift's house, two black water tanks, and the cooling plant.
  const [a, b] = [x - w * 0.22, z - d * 0.12];
  s.box(4.6, 3.2, 4, trim, a, y + h, b).box(1, 2.1, 0.1, DARK, a + 1, y + h, b + 2.04);
  for (const k of [0, 1]) s.drum(0.9, 0.9, 1.5, 0x1d1f21, a + 4.4 + k * 2.1, y + h + 0.5, b - 1, { n: 10 });
  for (let k = 0; k < Math.floor(w / 16); k++) s.box(2.6, 1.2, 1.7, 0xb9bdbd, x + w * 0.06 + k * 4.2, y + h, b + 1.4).drum(0.6, 0.6, 0.12, DARK, x + w * 0.06 + k * 4.2, y + h + 1.2, b + 1.4, { n: 10 });
  return s;
}
/** A block of plain concrete, the joints between its pours every 6 m up. */
function concrete(s: Shape, w: number, h: number, d: number, hex: number, x: number, y: number, z: number) {
  s.box(w, h, d, hex, x, y, z);
  for (let k = 6; k < h - 2; k += 6) s.box(w + 0.14, 0.2, d + 0.14, 0x8f8b82, x, y + k, z);
  return s;
}
/** A way in: glass doors under a canopy on two posts, a lamp to find it by. */
function porch(s: Shape, x: number, z: number, w = 8, hex = WHITE, up = 3.5) {
  s.box(w * 0.7, 2.9, 0.16, 0x22303a, x, 0.12, z + 0.1, { skin: PANE });
  s.box(w, 0.35, 4.6, hex, x, up, z + 2.2).box(w + 1, 0.16, 5, CONCRETE, x, -0.02, z + 2.4);
  for (const side of [1, -1]) s.box(0.35, up, 0.35, hex, x + side * (w / 2 - 0.4), 0, z + 4);
  return s.box(w * 0.5, 0.06, 0.4, BULB, x, up - 0.07, z + 2.4, { glow: 4 }).lamp(x, up - 0.2, z + 2.6, 6);
}
/** A pipe or a tank lying along x, or along z, its middle at (x, y, z). */
const lying = (s: Shape, r: number, long: number, hex: number, x: number, y: number, z: number, way: 'x' | 'z' = 'x', look: Look = {}) =>
  s.add(new THREE.CylinderGeometry(r, r, long, look.n ?? 14), hex, x, y, z, { ...look, turn: way === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0] });
/** Half a barrel, w m wide and `rise` m high, `long` m along z or x: a hangar's roof, its ends shut. */
function vault(s: Shape, w: number, rise: number, long: number, hex: number, x: number, y: number, z: number, way: 'x' | 'z' = 'z', skin = CLAD) {
  const g = new THREE.CylinderGeometry(w / 2, w / 2, long, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, (2 * rise) / w, 1);
  return s.add(way === 'z' ? g.rotateY(Math.PI / 2) : g, hex, x, y, z, { skin });
}
/** An outline of [z, y] points drawn out `long` m along x. */
const drawn = (s: Shape, outline: [number, number][], long: number, hex: number, x: number, y: number, z: number, look?: Look) =>
  s.add(new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(-a, b))), { depth: long, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-long / 2, 0, 0), hex, x, y, z, look);
/** A lattice mast, w m wide at its foot and `top` at its head, h m tall. */
function lattice(s: Shape, w: number, top: number, h: number, hex: number, x: number, y: number, z: number, step = 4, thick = 0.16) {
  const n = Math.round(h / step);
  const at = (k: number, i: number): Point => {
    const r = (w + ((top - w) * k) / n) / 2;
    const [a, b] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][i % 4];
    return [x + a * r, y + (h * k) / n, z + b * r];
  };
  for (let i = 0; i < 4; i++) {
    s.bar(at(0, i), at(n, i), thick * 1.7, hex);
    for (let k = 0; k < n; k++) s.bar(at(k + 1, i), at(k + 1, i + 1), thick, hex).bar(at(k, i + (k % 2)), at(k + 1, i + 1 - (k % 2)), thick, hex);
  }
  return s;
}
const hedge = (s: Shape, w: number, d: number, x: number, z: number, h = 0.8) => s.box(w, h, d, LEAF, x, 0, z, { skin: MOSSY });
const shrub = (s: Shape, x: number, z: number, r: number) => leaves(s, 9, x, r * 0.9, z, r * 2, r * 1.7, r * 2, r * 0.55);
/** A flag on its pole, in bands. */
function flag(s: Shape, x: number, z: number, h: number, bands = [NAVY, WHITE, ORANGE]) {
  s.drum(0.05, 0.09, h, 0xd7dadb, x, 0, z, { n: 6 }).ball(0.13, GOLD, x, h, z, { n: 6 });
  bands.forEach((hex, k) => s.add(new THREE.PlaneGeometry(3.2, 2.1 / bands.length, 5, 1), hex, x + 1.65, h - 0.3 - (2.1 / bands.length) * (k + 0.5), z, { both: true, skin: FLUTTER, glow: (px) => Math.max(0, (px - x - 0.1) / 3.2) }));
}
/** A dish r m across its half, its middle at (x, y, z), tipped `lean` from straight up toward `yaw`. */
function bowl(s: Shape, r: number, x: number, y: number, z: number, yaw: number, lean: number, hex = 0xe4e6e4) {
  const deep = (k: number) => (k * k) / (3.4 * r);
  const at = (px: number, py: number, pz: number): Point => {
    const [up, out] = [py * Math.cos(lean) - pz * Math.sin(lean), py * Math.sin(lean) + pz * Math.cos(lean)];
    return [x + px * Math.cos(yaw) + out * Math.sin(yaw), y + up, z + out * Math.cos(yaw) - px * Math.sin(yaw)];
  };
  s.turned(Array.from({ length: 6 }, (_, k): [number, number] => [(k / 5) * r, deep((k / 5) * r)]), hex, x, y, z, { n: 22, both: true, turn: [lean, yaw, 0] });
  for (const a of [0.4, 2.5, 4.6]) s.bar(at(Math.sin(a) * r * 0.85, deep(r * 0.85), Math.cos(a) * r * 0.85), at(0, r * 0.86, 0), r * 0.018 + 0.03, 0xc3c8c8);
  return s.add(new THREE.CylinderGeometry(r * 0.07, r * 0.09, r * 0.14, 8), 0xc3c8c8, ...at(0, r * 0.86, 0), { turn: [lean, yaw, 0] });
}
/** One on a pedestal of its own, r m across its half. */
function dish(s: Shape, r: number, x: number, z: number, yaw: number, lean: number) {
  const up = r * 1.15 + 1;
  s.turned([[r * 0.34, -0.5], [r * 0.3, 0.3], [r * 0.19, 0.9], [r * 0.17, up - r * 0.3], [0, up - r * 0.3]], TRIM, x, 0, z, { n: 14 });
  s.box(r * 0.5, r * 0.34, r * 0.42, STEEL, x, up - r * 0.32, z, { turn: [0, yaw, 0] });
  return bowl(s, r, x, up, z, yaw, lean);
}
/** An engine's bell, its throat up. */
const bell = (s: Shape, r: number, x: number, y: number, z: number, hex = 0x4a4038) => s.turned([[r, 0], [r * 0.86, r * 0.55], [r * 0.6, r * 1.15], [r * 0.3, r * 1.6], [r * 0.3, r * 1.9]], hex, x, y, z, { n: 14, both: true });
type Stage = [r: number, h: number, hex: number];
/** A rocket standing on (x, y, z): its stages from the foot up, its nose, and `n` more strapped round it, `out` m from its middle. */
function rocket(s: Shape, x: number, y: number, z: number, stages: Stage[], [nr, nh]: [number, number], strapped?: { n: number; stage: Stage; out: number; from?: number }) {
  const nose = (r: number, h: number, nx: number, ny: number, nz: number) => s.turned([[r, 0], [r, h * 0.5], [r * 0.78, h * 0.75], [r * 0.4, h * 0.93], [0, h]], WHITE, nx, ny, nz, { n: 18 });
  let up = y;
  stages.forEach(([r, h, hex], k) => {
    const next = stages[k + 1]?.[0] ?? nr;
    s.drum(r, r, h, hex, x, up, z, { n: 18 }).drum(r * 1.012, r * 1.012, r * 0.22, DARK, x, up + h - r * 0.22, z, { n: 18 });
    if (r > 0.9) s.drum(r * 1.006, r * 1.006, r * 0.5, k ? WHITE : ORANGE, x, up + h * 0.7, z, { n: 18 });
    up += h;
    if (Math.abs(next - r) < 0.02) return;
    s.drum(next, r, r * 0.5, TRIM, x, up, z, { n: 18 });
    up += r * 0.5;
  });
  nose(nr, nh, x, up, z);
  bell(s, stages[0][0] * 0.6, x, y - stages[0][0] * 1.1, z);
  for (let k = 0; strapped && k < strapped.n; k++) {
    const { n, stage: [r, h, hex], out, from = 0 } = strapped;
    const a = from + (k / n) * Math.PI * 2;
    const [px, pz] = [x + Math.sin(a) * out, z + Math.cos(a) * out];
    s.drum(r, r, h, hex, px, y, pz, { n: 14 }).drum(r * 1.015, r * 1.015, r * 0.5, DARK, px, y + h * 0.8, pz, { n: 14 });
    nose(r, r * 2.6, px, y + h, pz);
    bell(s, r * 0.6, px, y - r * 1.1, pz);
  }
}
/** The one the older pad sends up: 44 m of it, six strapped round its foot. */
const POLAR: [Stage[], [number, number], { n: number; stage: Stage; out: number }] = [[[1.4, 20, WHITE], [1.4, 12.4, BROWN], [1.4, 3.6, WHITE]], [1.6, 8.3], { n: 6, stage: [0.5, 12, WHITE], out: 1.95 }];
/** A capsule, base down. */
const capsule = (s: Shape, r: number, x: number, y: number, z: number) => s.turned([[0, 0], [r * 0.7, r * 0.05], [r, r * 0.22], [r * 0.98, r * 0.34], [r * 0.36, r * 1.5], [0, r * 1.6]], 0x6b5442, x, y, z, { n: 20 }).drum(r * 0.62, r * 0.7, r * 0.1, WHITE, x, y + r * 0.86, z, { n: 20 });
/** A satellite with its wings out: its body `a` m across, gold foil and blue cells. */
function satellite(s: Shape, a: number, x: number, y: number, z: number, yaw = 0) {
  const o = new Shape();
  o.box(a, a * 1.25, a, GOLD, 0, -a * 0.6, 0).box(a * 0.7, a * 0.1, a * 0.7, STEEL, 0, a * 0.65, 0);
  for (const side of [1, -1]) o.box(a * 0.5, a * 0.05, a * 0.05, STEEL, side * a * 0.72, 0, 0).add(new THREE.BoxGeometry(a * 2.6, 0.06, a * 1.1), 0x27477a, side * a * 2.25, 0, 0, { skin: SOLAR, turn: [1.2, 0, 0] });
  bowl(o, a * 0.5, 0, a * 0.8, 0, 0, 0.3);
  return s.with(o, x, y, z, yaw);
}
/** Rocks about (x, z): `n` of them over w by d m. */
function rocks(s: Shape, n: number, x: number, z: number, w: number, d: number, hex: number) {
  for (let k = 0; k < n; k++) {
    const [a, b, r] = [((k * 0.618034) % 1) - 0.5, ((k * 0.7548777) % 1) - 0.5, 0.25 + ((k * 0.41421) % 1) ** 3 * 1.5];
    s.add(new THREE.IcosahedronGeometry(r, 0), hex, x + a * w, r * 0.3, z + b * d, { skin: STONE, turn: [k, k * 2, k * 3], scale: [1.2, 0.8, 1] });
  }
}
/** A bus or a van, `long` m, its nose toward +z. */
function van(s: Shape, long: number, h: number, hex: number, x: number, z: number, yaw = 0, band = NAVY) {
  const o = new Shape();
  o.box(2.4, h - 0.5, long, hex, 0, 0.45, 0).box(2.44, h * 0.3, long - 1.6, 0x1d262c, 0, h * 0.52, -0.3).box(2.2, h * 0.36, 0.1, 0x1d262c, 0, h * 0.48, long / 2).box(2.45, 0.28, long, band, 0, 0.8, 0);
  for (const a of [1, -1]) for (const b of [1, -1]) lying(o, 0.48, 0.34, 0x17181a, a * 1.06, 0.48, b * (long / 2 - 1.5), 'x', { n: 12 });
  return s.with(o, x, 0, z, yaw);
}
/** A steel sphere for what is kept cold or under pressure, on legs. */
function sphere(s: Shape, r: number, x: number, z: number, hex = WHITE) {
  s.ball(r, hex, x, r + 2, z, { n: 24 });
  for (let k = 0; k < 8; k++) s.bar([x + Math.sin(k * 0.785) * r * 0.86, 0, z + Math.cos(k * 0.785) * r * 0.86], [x + Math.sin(k * 0.785) * r * 0.92, r + 1.4, z + Math.cos(k * 0.785) * r * 0.92], 0.32, STEEL);
  return s.drum(0.9, 0.9, 0.5, STEEL, x, 2 * r + 1.9, z, { n: 10 });
}
/** A tank standing on end. */
const tank = (s: Shape, r: number, h: number, x: number, z: number, hex = WHITE) => s.drum(r, r, h, hex, x, 1.2, z, { n: 16 }).dome(r, 0.5, hex, x, h + 1.2, z, { n: 16 }).drum(r * 0.8, r * 0.9, 1.2, STEEL, x, 0, z, { n: 10 });
/** A clock's figures in lit strokes, h m high from (x, y): which of its seven strokes each figure has, from the top round by the right, the middle last. */
function figures(s: Shape, text: string, h: number, x: number, y: number, z: number) {
  const strokes = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
  const [w, t] = [h * 0.5, h * 0.11];
  for (const c of text) {
    if (c === ':') for (const up of [0.3, 0.7]) s.box(t, t, 0.06, BULB, x + w * 0.3, y + h * up, z, { glow: 5 });
    else [[w / 2, h, w, t], [w, h * 0.75, t, h / 2], [w, h * 0.25, t, h / 2], [w / 2, 0, w, t], [0, h * 0.25, t, h / 2], [0, h * 0.75, t, h / 2], [w / 2, h / 2, w, t]].forEach(([a, b, sw, sh], k) => strokes[+c][k] === '1' && s.box(sw, sh, 0.06, BULB, x + a, y + b - sh / 2, z, { glow: 5 }));
    x += c === ':' ? w * 0.7 : w * 1.6;
  }
}

export const LAUNCHSITE: Record<LaunchKind, () => Shape> = {
  // ---------- by the gate

  // Six rockets on their plinths, the oldest nearest the road, a crew's capsule, an engine, and a fountain with a planet in it.
  rocketgarden() {
    const s = site(4);
    for (const [w, d, x, z] of [[6, 48, 0, 36], [6, 34, 0, -37], [38, 6, -31, 0], [38, 6, 31, 0]]) s.box(w, 0.16, d, CONCRETE, x, -0.08, z, { skin: STONE });
    s.add(new THREE.RingGeometry(9.5, 14, 40).rotateX(-Math.PI / 2), CONCRETE, 0, 0.08, 0, { skin: STONE });
    s.drum(9.5, 9.7, 0.7, TRIM, 0, -0.1, 0, { n: 40 }).drum(9, 9, 0.62, 0x2f6272, 0, 0, 0, { n: 40, skin: WATER });
    s.ball(2.6, 0xd6b078, 0, 3.6, 0, { n: 24 }).add(new THREE.RingGeometry(3.3, 5.2, 48).rotateX(-Math.PI / 2), 0xcdb48c, 0, 3.6, 0, { both: true, turn: [0.35, 0, 0.2] }).drum(0.3, 0.6, 1.4, DARK, 0, 0, 0);
    const plinth = (x: number, z: number, r: number) => s.drum(r, r + 0.4, 0.9, TRIM, x, -0.1, z, { n: 24, skin: STONE });
    plinth(-28, -32, 6.4);
    rocket(s, -28, 3, -32, [[2, 21.4, WHITE], [2, 13.5, WHITE]], [2.5, 10.8], { n: 2, stage: [1.6, 26.2, WHITE], out: 3.75, from: Math.PI / 2 });
    plinth(28, -32, 5.4);
    rocket(s, 28, 2.6, -32, [[1.4, 20, WHITE], [1.4, 11.9, BROWN], [1.45, 8.7, WHITE]], [1.7, 8.6], { n: 4, stage: [1.05, 19.7, WHITE], out: 2.55, from: Math.PI / 4 });
    plinth(-34, 20, 4);
    rocket(s, -34, 2.6, 20, ...POLAR);
    plinth(34, 22, 3);
    rocket(s, 34, 1.7, 22, [[0.5, 10, WHITE], [0.4, 6.4, WHITE], [0.41, 2.3, BROWN]], [0.42, 2.4], { n: 2, stage: [0.5, 9, WHITE], out: 1.08, from: Math.PI / 2 });
    plinth(22, 42, 2.4);
    rocket(s, 22, 1.7, 42, [[0.5, 10, WHITE], [0.4, 6.4, WHITE], [0.41, 2.3, BROWN]], [0.42, 2.4]);
    // The first: a sounding rocket on its rail, no longer than a bus.
    plinth(-20, 44, 2);
    s.bar([-20, 0.8, 44.9], [-20, 9.4, 42.6], 0.3, STEEL).bar([-19.7, 1, 45.2], [-19.7, 8.6, 43.2], 0.3, WHITE).bar([-19.7, 8.6, 43.2], [-19.7, 9.5, 42.95], 0.2, ORANGE);
    plinth(-12, 26, 2.6);
    capsule(s, 1.9, -12, 0.85, 26);
    plinth(13, 26, 2);
    bell(s, 1.15, 13, 0.85, 26);
    for (const [x, z, p] of [[-28, -23, 18], [28, -23, 18], [-34, 27, 14], [34, 27, 8], [22, 47, 7], [0, 15, 9]]) s.box(0.5, 0.35, 0.5, BULB, x, 0, z, { glow: 5 }).lamp(x, 0.7, z, p, false);
    for (const [x, z] of [[-8, 52], [8, 52], [-42, -8], [42, -8], [-10, -46], [10, -46]]) shrub(s, x, z, 1.7);
    return s.beacon(-28, 52, -32, LAMPRED, 1.4);
  },

  // Where visitors leave their cars: bays in rows, hedges between, two coaches, a kiosk.
  carpark() {
    const s = site();
    for (const z of [-44.5, -22.5, -17.3, 4.7, 9.9, 31.9]) for (let k = 0; k <= 27; k++) s.box(0.12, 0.05, 5, WHITE, -37.8 + k * 2.8, 0, z);
    for (const z of [-19.9, 7.3]) for (const x of [-28, 0, 28]) hedge(s, 18, 0.5, x, z, 0.7);
    van(s, 11.5, 3.3, WHITE, -24, 46, 1.2);
    van(s, 11.5, 3.3, 0x2f6f78, -9, 47, 1.2, WHITE);
    s.box(5, 2.9, 3.6, WHITE, 26, 0, 47).box(4.4, 1.3, 0.1, 0x22303a, 26, 1.1, 48.84, { skin: PANE }).box(7.4, 0.3, 6.4, NAVY, 26, 2.9, 47.6);
    s.lamp(26, 2.7, 50, 4);
    for (const [x, z] of [[-20, -33.5], [20, -33.5], [-20, -6], [20, -6], [-20, 21], [20, 21]]) {
      s.drum(0.09, 0.14, 9, STEEL, x, 0, z, { n: 6 }).box(0.3, 0.12, 2.6, STEEL, x, 9, z).lamp(x, 8.6, z, 12);
      for (const e of [-1, 1]) s.box(0.5, 0.12, 0.8, BULB, x, 8.9, z + e * 1.4, { glow: 6 });
    }
    return s;
  },

  // The space museum: a planetarium under a white dome, a hall of glass beside it, the planets in a row before them.
  museum() {
    const s = site(3);
    s.drum(17, 17, 5.6, PANE_BLUE, -30, 0, -14, { skin: GLASS, n: 40 }).drum(18.4, 18.4, 0.7, WHITE, -30, 5.6, -14, { n: 40 }).dome(16.6, 0.95, WHITE, -30, 6.3, -14, { n: 36 });
    for (let k = 0; k < 12; k++) s.add(new THREE.TorusGeometry(16.66, 0.07, 4, 24, Math.PI / 2).rotateY((k * Math.PI) / 6), 0xb9bcbc, -30, 6.3, -14, { scale: [1, 0.95, 1] });
    s.box(54, 9.2, 34, PANE_BLUE, 16, 0, -7, { skin: GLASS }).box(62, 2.4, 40, WHITE, 16, 9.2, -7).box(58, 0.5, 36, TRIM, 16, 11.6, -7);
    for (const x of [-9, 1, 11, 21, 31, 41]) s.box(0.5, 9.2, 0.5, WHITE, x, 0, 12);
    porch(s, 16, 10.2, 14, NAVY);
    satellite(s, 2.4, 52, 8, 22, 0.5).drum(0.12, 0.2, 7, STEEL, 52, 0, 22, { n: 6 });
    // The sun's own family, the sun itself left to the imagination.
    const planets: [number, number][] = [[0.3, 0x8f8a82], [0.45, 0xd8b26a], [0.5, 0x3f78b0], [0.4, 0xb5532f], [1.7, 0xd0a274], [1.45, 0xd9bd84], [0.95, 0x8fc4cc], [0.95, 0x3b62b4]];
    planets.forEach(([r, hex], k) => {
      const x = -52 + k * 7.4;
      s.drum(0.09, 0.14, 2.2, STEEL, x, 0, 24, { n: 6 }).ball(r, hex, x, 2.2 + r, 24, { n: 16 });
      if (k === 5) s.add(new THREE.RingGeometry(1.9, 3, 32).rotateX(-Math.PI / 2), 0xcdb48c, x, 3.65, 24, { both: true, turn: [0.4, 0, 0.15] });
    });
    hedge(s, 60, 0.7, -26, 28);
    return s.lamp(-30, 3, 8, 14, false).lamp(-46, 3, 6, 10, false).lamp(-14, 3, 9, 8, false);
  },

  // Where it began: a white church by the sea, lent to the first engineers, and what they carried their rockets on.
  oldchurch() {
    const s = site(1.6);
    const nave = new Shape();
    nave.box(19, 6.6, 10, WHITE, 0, 0, 0, { skin: PLASTER });
    gable(nave, 19, 10, 4, CLAY, 0, 6.5, 0);
    ends(nave, 19, 10, 4, WHITE, 0, 6.5, 0, PLASTER);
    s.with(nave, 0, 0, -8, Math.PI / 2);
    s.slab([[-6.4, 0], [6.4, 0], [6.4, 7], [4.4, 7.6], [4.4, 9.6], [2.6, 10.2], [1.7, 12.4], [-1.7, 12.4], [-2.6, 10.2], [-4.4, 9.6], [-4.4, 7.6], [-6.4, 7]], 0.8, WHITE, 0, 0, 2.2, { skin: PLASTER });
    s.slab(arch(2.4, 4.2, false), 0.12, 0x5a3c25, 0, 0, 2.32, { skin: PLANK }).slab(arch(1.3, 2.2, false), 0.1, DARK, 0, 9.2, 2.3).drum(0.16, 0.42, 0.7, GOLD, 0, 9.7, 2.36, { n: 10 });
    for (const x of [-4.2, 4.2]) s.slab(arch(1.2, 2.6, false), 0.1, 0x2c3a42, x, 2.4, 2.3, { skin: PANE });
    for (const x of [-6.1, 6.1]) s.box(1.3, 9, 1.3, WHITE, x, 0, 1.9, { skin: PLASTER }).add(new THREE.ConeGeometry(0.95, 1.8, 8), WHITE, x, 9.9, 1.9);
    s.box(0.26, 1.9, 0.2, WHITE, 0, 12.4, 1.8).box(1.1, 0.26, 0.2, WHITE, 0, 13.4, 1.8);
    const side = new Shape();
    for (const x of [-4.6, 0, 4.6]) side.slab(arch(1.1, 2.6, false), 0.12, 0x2c3a42, x, 2, 5.08, { skin: PANE });
    s.with(side, 0, 0, -9.4, Math.PI / 2).with(side, 0, 0, -9.4, -Math.PI / 2);
    // A bicycle, and a rocket's nose cone tied on behind.
    s.box(5, 1.3, 3, SANDSTONE, 0, 0, 20, { skin: STONE }).box(5.4, 0.25, 3.4, TRIM, 0, 1.3, 20, { skin: STONE });
    const bike = new Shape();
    const bronze = 0x6d5032;
    for (const x of [-0.95, 0.95]) {
      bike.add(new THREE.TorusGeometry(0.62, 0.045, 6, 24), bronze, x, 0.64, 0);
      for (let k = 0; k < 4; k++) bike.box(0.02, 1.2, 0.02, bronze, x, 0.04, 0, { turn: [0, 0, (k * Math.PI) / 4] });
    }
    const [hub, seat, head, crank]: Point[] = [[-0.95, 0.64, 0], [-0.42, 1.5, 0], [0.62, 1.52, 0], [-0.12, 0.62, 0]];
    for (const [a, b] of [[hub, crank], [hub, seat], [crank, seat], [crank, head], [seat, head], [head, [0.95, 0.64, 0]]] as [Point, Point][]) bike.bar(a, b, 0.07, bronze);
    bike.bar([0.58, 1.75, -0.36], [0.58, 1.75, 0.36], 0.06, bronze).bar([0.62, 1.5, 0], [0.58, 1.76, 0], 0.06, bronze).box(0.42, 0.1, 0.22, bronze, -0.46, 1.52, 0).box(0.95, 0.05, 0.4, bronze, -1.15, 1.3, 0);
    bike.add(new THREE.ConeGeometry(0.34, 1.9, 14), bronze, -1.35, 1.68, 0, { turn: [0, 0, Math.PI / 2] });
    s.with(bike, 0, 1.55, 20, 0.15, 1.25);
    for (const x of [-20, 20]) s.box(16, 0.9, 0.5, WHITE, x, 0, 32, { skin: PLASTER });
    for (const [x, z] of [[-9, 12], [9, 12], [-22, 2], [22, -4]]) shrub(s, x, z, 1.4);
    return s.lamp(0, 5, 5.5, 9).lamp(0, 0.8, 23.5, 5, false);
  },

  // ---------- offices

  // The headquarters: eleven storeys of sandstone fins over a wide podium, a pool and a row of flags before it.
  headquarters() {
    const s = site(4);
    storeys(s, FINS, 66, 11, 15, 0xdcc096, 0, -16);
    for (let k = 0; k <= 20; k++) for (const side of [1, -1]) if (Math.abs(k - 10) > 1) s.box(0.35, 42.9, 1, 0xe9dcc0, -33 + k * 3.3, 0, -16 + side * 8);
    s.box(8, 46, 18, PANE_BLUE, 0, 0, -16, { skin: GLASS }).box(9, 0.6, 19, TRIM, 0, 46, -16);
    storeys(s, RIBBON, 104, 2, 26, WHITE, 0, -10, { ledge: 1, kept: false });
    s.box(30, 1.4, 9, WHITE, 0, 7.8, 2.8).box(31, 0.16, 11, CONCRETE, 0, 0, 5, { skin: STONE });
    for (const x of [-13.5, -8, -3, 3, 8, 13.5]) s.box(0.7, 7.8, 0.7, WHITE, x, 0, 6.4);
    s.box(20, 4.4, 0.2, 0x22303a, 0, 0.1, 3.1, { skin: PANE }).lamp(-8, 6.8, 5, 8).lamp(8, 6.8, 5, 8);
    // Its name along the top, over the street.
    s.box(46, 4.2, 0.5, NAVY, 0, 44, -6.2);
    for (const x of [-21, -10, 10, 21]) s.bar([x, 44, -9], [x, 45.4, -6.4], 0.24, STEEL).bar([x, 43.2, -8.6], [x, 44.2, -6.4], 0.24, STEEL);
    s.box(45, 0.8, 10, TRIM, 0, -0.2, 18, { skin: STONE }).box(43.6, 0.62, 8.6, 0x2f6272, 0, 0, 18, { skin: WATER });
    for (let k = -3; k <= 3; k++) flag(s, k * 5, 25.5, k ? 11 : 14, k ? undefined : [ORANGE, WHITE, 0x2f7a4a]);
    for (const x of [-40, 40]) hedge(s, 24, 0.8, x, 13).box(0.6, 0.4, 0.6, BULB, x * 0.7, 0, 9, { glow: 5 }).lamp(x * 0.7, 0.8, 9, 11, false);
    lattice(s, 1.4, 0.4, 14, STEEL, 24, 44, -16, 3.5, 0.08);
    return s.beacon(24, 58.4, -16, LAMPRED, 2.4);
  },

  // The programme office: six storeys of glass and a lower wing, a court between.
  programme() {
    const s = site();
    storeys(s, GLASS, 62, 6, 14, PANE_BLUE, -18, -16, { ledge: 0.5 });
    storeys(s, RIBBON, 14, 4, 38, WHITE, 38, -4, { ledge: 0.7 });
    s.box(18, 3.9, 10, WHITE, 22, 0, -16, { skin: RIBBON }).box(19, 0.4, 11, TRIM, 22, 3.9, -16);
    porch(s, -18, -9, 10, ORANGE);
    for (const [w, x, z] of [[30, -44, 21], [34, 9, 21]]) hedge(s, w, 0.8, x, z);
    for (const [x, z] of [[10, -4], [18, -2], [24, 6], [14, 12]]) shrub(s, x, z, 1.6);
    return s.beacon(-49, 25, -16, LAMPRED, 1.4);
  },

  // Engineering: two long blocks with a court between, bridges over it.
  engineering() {
    const s = site();
    storeys(s, RIBBON, 108, 5, 14, 0xe6dfd0, 0, -28, { ledge: 0.8 });
    storeys(s, RIBBON, 108, 4, 14, 0xe6dfd0, 0, 6, { ledge: 0.8, kept: false });
    for (const x of [-32, 32]) s.box(5, STOREY, 20, PANE_BLUE, x, 2 * STOREY, -11, { skin: GLASS }).box(5.6, 0.3, 20, WHITE, x, 3 * STOREY, -11).box(5.6, 0.4, 20, WHITE, x, 2 * STOREY - 0.4, -11);
    for (const x of [-54, 54]) s.box(3.6, 22, 15.4, CLAY, x, 0, -28, { skin: BRICK }).box(3.6, 18, 15.4, CLAY, x, 0, 6, { skin: BRICK });
    for (let k = 0; k < 9; k++) s.box(9, 0.1, 5, 0x27477a, -44 + k * 11, 17.2, 6, { skin: SOLAR, turn: [0.28, 0, 0] });
    porch(s, 0, 13, 12, NAVY);
    s.box(26, 0.5, 7, TRIM, 0, -0.1, -11, { skin: STONE }).box(24.8, 0.42, 5.8, 0x2f6272, 0, 0, -11, { skin: WATER });
    for (const x of [-46, -20, 20, 46]) shrub(s, x, -11, 2);
    hedge(s, 40, 0.8, -28, 19);
    return hedge(s, 40, 0.8, 28, 19);
  },

  // Flight dynamics: a crescent of glass round a model of the orbits its people work out.
  dynamics() {
    const s = site();
    const R = 57;
    for (let k = -4; k <= 4; k++) {
      const a = k * 0.235;
      const [x, z] = [Math.sin(a) * R, 30 - Math.cos(a) * R];
      s.box(14.6, 4 * STOREY, 13, PANE_BLUE, x, 0, z, { skin: GLASS, turn: [0, -a, 0] });
      for (let n = 1; n <= 4; n++) s.box(15.2, 0.3, 14.6, WHITE, x, n * STOREY - 0.3, z, { turn: [0, -a, 0] });
      s.box(14.8, 0.9, 13.4, TRIM, x, 4 * STOREY, z, { turn: [0, -a, 0] });
      if (k % 2 === 0) s.box(3, 1.5, 2, 0xb9bdbd, x, 4 * STOREY + 0.9, z, { turn: [0, -a, 0] });
    }
    porch(s, 0, -20.4, 10, WHITE);
    s.drum(9, 9.2, 0.5, TRIM, 0, -0.1, 6, { n: 40, skin: STONE }).drum(1.2, 2, 2, DARK, 0, 0.4, 6, { n: 16 }).ball(2.3, 0x3a6fa3, 0, 4.8, 6, { n: 24 });
    for (const [r, x, z, hex] of [[4, 0.3, 0.2, GOLD], [5.4, -0.5, 0.5, STEEL], [6.6, 1, -0.25, GOLD]] as const) s.add(new THREE.TorusGeometry(r, 0.07, 5, 64).rotateX(Math.PI / 2), hex, 0, 4.8, 6, { turn: [x, 0, z] }).ball(0.26, BULB, r * Math.cos(z), 4.8 + r * Math.sin(z), 6, { glow: 3, n: 8 });
    for (const x of [-24, 24]) hedge(s, 22, 0.8, x, 31);
    return s.lamp(0, 1.2, 12, 10, false);
  },

  // Where many of them live: four towers of flats with balconies, a green between.
  flats() {
    const s = site();
    const tints = [0xe8d9b8, 0xd9b48c, 0xe4dccb, 0xc98f6a];
    for (const [i, [x, z]] of [[-44, -22], [0, -30], [44, -22], [-4, 10]].entries()) {
      storeys(s, PANELS, 24, 8, 14, tints[i], x, z, { trim: WHITE });
      for (let k = 0; k < 8; k++) for (const bx of [-8, 0, 8]) s.box(5.4, 0.16, 1.7, TRIM, x + bx, k * STOREY + 0.1, z + 7.8).box(5.4, 0.95, 0.12, k % 2 ? WHITE : tints[(i + 1) % 4], x + bx, k * STOREY + 0.26, z + 8.6);
      s.box(3.4, 8 * STOREY + 3.4, 15.4, CLAY, x + 12.6, 0, z);
      porch(s, x + 4, z + 7.2, 5, CLAY, 3);
    }
    for (const [x, z] of [[-30, 14], [24, 10], [34, 16], [18, 22], [-46, 20]]) shrub(s, x, z, 1.8);
    hedge(s, 40, 0.7, -44, 38);
    return hedge(s, 48, 0.7, 40, 38);
  },

  // The cricket ground: mown in stripes, its pitch, its rope, a pavilion and two sight screens.
  cricket() {
    const s = site();
    for (let k = -7; k < 7; k++) {
      const x = (k + 0.5) * 8;
      s.box(8, 0.12, 2 * Math.sqrt(57 ** 2 - x * x) - 3, k % 2 ? 0x55762f : 0x65883a, x, -0.05, 0, { skin: MOSSY });
    }
    s.box(3.2, 0.05, 22, 0xc9b98a, 0, 0.07, 0).add(new THREE.TorusGeometry(50, 0.12, 5, 90).rotateX(Math.PI / 2), WHITE, 0, 0.16, 0);
    for (const z of [-9.9, 9.9]) for (const x of [-0.16, 0, 0.16]) s.box(0.05, 0.75, 0.05, WHITE, x, 0.1, z);
    s.box(26, 4, 6, WHITE, 0, 0, -56, { skin: PLASTER }).box(24, 2.6, 0.1, 0x22303a, 0, 1, -52.96, { skin: PANE });
    gable(s, 26, 6, 2.4, RED, 0, 4, -56, undefined, 0.9);
    for (const x of [-12, -6, 0, 6, 12]) s.box(0.16, 4, 0.16, WHITE, x, 0, -52.3);
    for (const side of [1, -1]) s.box(0.2, 5, 9, WHITE, side * 57.5, 0.4, 0);
    s.box(8, 3.4, 0.4, DARK, -32, 1.4, -48).box(7.2, 0.3, 0.1, WHITE, -32, 3.9, -47.76);
    return s.lamp(0, 3.4, -52, 6);
  },

  // ---------- laboratories

  // Avionics: four storeys behind pierced screens of clay, and a room with no echo beside it.
  avionics() {
    const s = site();
    storeys(s, JAALI, 86, 4, 16, 0xc77a55, 0, -22, { trim: 0xe6d8c4 });
    for (const x of [-46, 46]) s.box(8, 4 * STOREY + 3, 18, WHITE, x, 0, -22, { skin: PLASTER });
    porch(s, 0, -14, 12, WHITE);
    s.box(24, 15.6, 18, 0x2c4668, -36, 0, 8, { skin: CLAD }).box(24.6, 0.6, 18.6, WHITE, -36, 15.6, 8).box(6, 7, 0.4, DARK, -36, 0, 17.1);
    lattice(s, 3, 1.4, 20, 0xc8452e, 36, 0, 6);
    bowl(s, 2, 36, 21, 6, -1.2, 1.2);
    dish(s, 2.6, 20, 12, -1.5, 1.1);
    for (let k = 0; k < 5; k++) s.drum(0.04, 0.08, 7 + (k % 3) * 2, STEEL, 10 + k * 5, 4 * STOREY, -24, { n: 5 });
    return hedge(s, 48, 0.8, 38, 31).beacon(36, 23.6, 6, LAMPRED, 1.4);
  },

  // Life sciences: a white laboratory, glasshouses lit pink through the night, a garden under a dome.
  lifesciences() {
    const s = site();
    storeys(s, PANELS, 78, 3, 16, WHITE, 0, -30, { trim: 0x7fa386 });
    porch(s, 16, -22, 9, 0x7fa386);
    const house = new Shape();
    house.box(28, 2.6, 10, 0xbfe0d2, 0, 0, 0, { skin: GLASS });
    gable(house, 28, 10, 2.8, 0x9cc4bc, 0, 2.6, 0, WATER, 0.1);
    ends(house, 28, 10, 2.8, 0x9cc4bc, 0, 2.6, 0, WATER);
    for (let k = -6; k <= 6; k++) for (const side of [1, -1]) house.bar([k * 2.25, 2.7, side * 5.12], [k * 2.25, 5.52, 0], 0.08, WHITE);
    for (const z of [-5.06, 5.06]) house.box(27, 0.3, 0.1, 0xff66d2, 0, 2.2, z, { glow: 2.6 });
    house.box(28.4, 0.18, 0.3, WHITE, 0, 5.4, 0);
    for (const x of [-38, -24, -10]) s.with(house, x, 0, 4, Math.PI / 2);
    s.dome(13, 0.86, 0x86b8a4, 32, 0.6, 4, { n: 24, skin: WATER, glow: 0.12 }).drum(13.3, 13.5, 0.8, TRIM, 32, -0.1, 4, { n: 24 });
    for (let k = 0; k < 6; k++) s.add(new THREE.TorusGeometry(13.05, 0.12, 4, 24, Math.PI).rotateY((k * Math.PI) / 6), WHITE, 32, 0.6, 4, { scale: [1, 0.86, 1] });
    for (const y of [4.2, 8]) s.add(new THREE.TorusGeometry(Math.sqrt(169 - (y / 0.86) ** 2) + 0.05, 0.1, 4, 36).rotateX(Math.PI / 2), WHITE, 32, 0.6 + y, 4);
    for (const [x, z] of [[8, 14], [14, 22], [50, 20], [-50, 26]]) shrub(s, x, z, 1.7);
    return hedge(s, 70, 0.8, -28, 36).lamp(32, 3, 20, 8, false);
  },

  // Materials: brick, with great round openings and arches, and its furnaces' chimneys.
  materials() {
    const s = site();
    s.box(92, 13.6, 18, 0x9c5a40, 0, 0, -20, { skin: BRICK }).box(93, 0.7, 19, TRIM, 0, 13.6, -20);
    for (let k = -3; k <= 3; k++) {
      if (!k) continue;
      s.add(new THREE.CylinderGeometry(2.7, 2.7, 0.3, 32), 0x26323a, k * 12.6, 9.2, -10.9, { turn: [Math.PI / 2, 0, 0], skin: PANE }).add(new THREE.TorusGeometry(2.8, 0.22, 5, 36), 0xc48a6a, k * 12.6, 9.2, -10.86);
      for (const e of [-3.2, 0, 3.2]) s.slab(arch(2.3, 4.6, false), 0.16, 0x26323a, k * 12.6 + e, 0.5, -10.9, { skin: PANE });
    }
    s.slab(arch(7, 10, false), 0.2, 0x1d262c, 0, 0, -10.9, { skin: PANE });
    porch(s, 0, -10.8, 7, WHITE);
    for (const x of [-36, -28, 34]) s.turned([[1.7, 0], [1.2, 12], [1, 26], [1.2, 26.3], [1.2, 27], [0.8, 27]], 0x8d5a45, x, 0, -32, { skin: BRICK, n: 14 }).vent(x, 27.2, -32, x > 0 ? 1.6 : 0.9);
    // Its yard: billets under a travelling crane.
    for (const x of [-42, -24]) for (const z of [4, 18]) s.box(0.5, 7, 0.5, YELLOW, x, 0, z);
    s.box(0.5, 0.7, 15, YELLOW, -42, 7, 11).box(0.5, 0.7, 15, YELLOW, -24, 7, 11).box(18.6, 0.8, 0.9, YELLOW, -33, 7.5, 9).box(1.4, 1, 1.4, DARK, -30, 6.6, 9).bar([-30, 6.6, 9], [-30, 3, 9], 0.08, DARK);
    for (let k = 0; k < 8; k++) lying(s, 0.55, 9, k % 3 ? 0x7b8084 : 0xa86a42, -33, 0.55 + Math.floor(k / 5) * 0.98, 7 + (k % 5) * 1.2 + Math.floor(k / 5) * 0.6, 'x', { n: 10 });
    return hedge(s, 52, 0.8, 36, 31).beacon(34, 28, -31, LAMPRED, 1.4);
  },

  // Where astronauts train: a great centrifuge in its drum, a pool as deep as a house is high under a vault, classrooms.
  astronauts() {
    const s = site();
    s.drum(16, 16, 9.6, WHITE, -40, 0, -12, { n: 40, skin: CLAD }).drum(16.6, 16.6, 1.8, NAVY, -40, 7.8, -12, { n: 40 }).drum(4, 16, 2.6, 0xc9ccca, -40, 9.6, -12, { n: 40 }).drum(3, 3, 1.6, NAVY, -40, 12.2, -12, { n: 16 });
    s.box(46, 7.8, 26, PANE_BLUE, 6, 0, -16, { skin: GLASS });
    vault(s, 27, 5.6, 48, WHITE, 6, 7.8, -16, 'x');
    storeys(s, RIBBON, 20, 4, 16, WHITE, 48, -16, { ledge: 0.6 });
    s.box(14, 4, 6, WHITE, -21, 0, -12, { skin: RIBBON });
    porch(s, 6, -3, 12, ORANGE);
    s.drum(3.4, 3.6, 0.6, TRIM, -14, 0, 14, { n: 20, skin: STONE });
    capsule(s, 2.1, -14, 0.6, 14);
    for (const k of [0, 1, 2]) flag(s, 22 + k * 5, 16, 9, k === 1 ? [ORANGE, WHITE, 0x2f7a4a] : undefined);
    for (const [x, z] of [[-50, 14], [-34, 16], [46, 6]]) shrub(s, x, z, 1.8);
    return s.lamp(-40, 3, 7, 9, false).lamp(-14, 1.2, 18, 5, false);
  },

  // Robotics: a laboratory of glass, a workshop, and a yard of red ground where rovers are tried.
  robotics() {
    const s = site(4);
    storeys(s, GLASS, 64, 3, 16, PANE_BLUE, -28, -32, { ledge: 0.7 });
    s.box(40, 9, 20, 0xd6d9d8, 36, 0, -30, { skin: CLAD }).box(40.6, 1.2, 20.6, ORANGE, 36, 7.8, -30);
    for (const x of [22, 31, 40, 49]) s.box(6, 5.4, 0.2, DARK, x, 0, -19.9, { skin: CLAD });
    porch(s, -28, -24, 10, ORANGE);
    // The yard, with craters and rocks as they lie on Mars.
    s.box(104, 0.24, 40, 0xb2582f, -4, -0.12, 6, { skin: EARTH });
    for (const z of [-14, 26]) s.box(105, 1, 0.4, WHITE, -4, 0, z);
    for (const x of [-56.4, 48.4]) s.box(0.4, 1, 40, WHITE, x, 0, 6);
    for (const [x, z, r] of [[-38, 12, 6], [-14, 0, 4], [24, 14, 7.4], [36, -4, 3.4]]) s.add(new THREE.TorusGeometry(r, r * 0.24, 7, 30).rotateX(Math.PI / 2).scale(1, 0.55, 1), 0xa34f2a, x, 0, z, { skin: EARTH }).add(new THREE.CircleGeometry(r * 0.9, 26).rotateX(-Math.PI / 2), 0x8a3f22, x, 0.14, z, { skin: EARTH });
    rocks(s, 90, -4, 6, 98, 34, 0x9a4b2b);
    const rover = new Shape();
    rover.box(1.6, 0.5, 2.4, WHITE, 0, 0.9, 0).box(2.4, 0.06, 2.6, 0x27477a, 0, 1.42, -0.1, { skin: SOLAR }).drum(0.06, 0.06, 1.1, STEEL, 0.4, 1.4, 1, { n: 6 }).box(0.6, 0.26, 0.26, WHITE, 0.4, 2.5, 1).ball(0.07, DARK, 0.24, 2.62, 1.14, { n: 6 }).ball(0.07, DARK, 0.56, 2.62, 1.14, { n: 6 });
    for (const x of [-1.05, 1.05]) for (const z of [-1.2, 0, 1.2]) lying(rover, 0.34, 0.3, 0x55585b, x, 0.34, z, 'x', { n: 12 }).bar([x * 0.8, 0.95, 0], [x, 0.5, z], 0.07, STEEL);
    s.with(rover, 4, 0.1, 8, 0.7).with(rover, -24, 0.1, 16, -1.9, 0.6);
    // What brought it down there.
    s.drum(1.9, 1.9, 0.7, GOLD, 12, 1.7, -4, { n: 8 }).drum(0.9, 1.4, 0.6, WHITE, 12, 2.4, -4, { n: 8 });
    for (let k = 0; k < 4; k++) s.bar([12 + Math.sin(k * 1.571 + 0.8) * 1.6, 1.9, -4 + Math.cos(k * 1.571 + 0.8) * 1.6], [12 + Math.sin(k * 1.571 + 0.8) * 2.9, 0.2, -4 + Math.cos(k * 1.571 + 0.8) * 2.9], 0.12, STEEL);
    for (const [x, z] of [[-54, -12], [46, -12], [-54, 24], [46, 24]]) s.drum(0.09, 0.13, 8, STEEL, x, 0, z, { n: 6 }).box(1.2, 0.5, 0.3, BULB, x, 8, z, { glow: 6 }).lamp(x, 7.6, z, 26);
    return s;
  },

  // Where satellites meet the cold and the emptiness first: a steel ball of a chamber, its tanks and its cooling towers.
  vacuum() {
    const s = site();
    s.box(52, 22, 24, 0xd9dcdb, -18, 0, -26, { skin: CLAD }).box(52.6, 2, 24.6, NAVY, -18, 19, -26);
    s.ball(12.4, 0xb9bfc2, -18, 13, 0, { n: 32 });
    for (const a of [0, 0.7, -0.7]) s.add(new THREE.TorusGeometry(12.45, 0.3, 6, 48), STEEL, -18, 13, 0, { turn: [0, a, 0] });
    s.add(new THREE.TorusGeometry(12.45, 0.4, 6, 48).rotateX(Math.PI / 2), STEEL, -18, 13, 0).drum(4.4, 4.4, 1.8, 0x7e878c, -18, 12.1, 11.8, { n: 28, turn: [Math.PI / 2, 0, 0] }).drum(4.9, 4.9, 0.5, STEEL, -18, 12.75, 12.2, { n: 28, turn: [Math.PI / 2, 0, 0] });
    for (let k = 0; k < 10; k++) s.bar([-18 + Math.sin(k * 0.628) * 10.4, 0, Math.cos(k * 0.628) * 10.4], [-18 + Math.sin(k * 0.628) * 11.4, 8.4, Math.cos(k * 0.628) * 11.4], 0.6, STEEL);
    for (const x of [25, 32, 39]) tank(s, 2.3, 13, x, -28);
    lying(s, 0.3, 36, STEEL, 20, 3, -23).add(new THREE.CylinderGeometry(0.3, 0.3, 16, 8), STEEL, 4, 3, -15, { turn: [Math.PI / 2, 0, 0] });
    for (const z of [-13, -3]) s.box(8, 5, 8, 0x9aa19f, 47, 0, z, { skin: CLAD }).drum(2.8, 3, 1.2, TRIM, 47, 5, z, { n: 18 }).vent(47, 6.4, z, 2.6);
    storeys(s, PANELS, 30, 3, 12, WHITE, 36, 12, { trim: NAVY });
    porch(s, 36, 18, 8, NAVY);
    return hedge(s, 70, 0.8, -26, 46).lamp(-18, 2, 18, 18, false).lamp(-34, 2, 8, 10, false);
  },

  // The wind tunnel: a ring of ducts the size of houses, a hall where the wind goes past the model, bottles of air.
  windtunnel() {
    const s = site();
    const duct = (r0: number, r1: number, long: number, x: number, z: number, way: 'x' | 'z') => s.add(new THREE.CylinderGeometry(r1, r0, long, 24), 0xe4e6e2, x, 6, z, { turn: way === 'x' ? [0, 0, -Math.PI / 2] : [Math.PI / 2, 0, 0] });
    duct(5, 5, 100, 0, -28, 'x');
    duct(5, 2.6, 34, -32, 4, 'x');
    duct(2.6, 5, 34, 32, 4, 'x');
    for (const x of [-52, 52]) {
      duct(5, 5, 24, x, -12, 'z');
      for (const z of [-28, 4]) s.box(10.4, 10.4, 10.4, 0xd2d6d2, x, 0.8, z, { turn: [0, Math.PI / 4, 0] });
    }
    for (const [x, z] of [[-40, -28], [-20, -28], [0, -28], [20, -28], [40, -28]]) s.add(new THREE.TorusGeometry(5.1, 0.3, 6, 28), NAVY, x, 6, z, { turn: [0, Math.PI / 2, 0] }).box(1.2, 3, 7, CONCRETE, x, 0, z);
    for (const [x, r] of [[-44, 4.6], [-30, 3.7], [30, 3.7], [44, 4.6]]) s.add(new THREE.TorusGeometry(r, 0.24, 6, 28), NAVY, x, 6, 4, { turn: [0, Math.PI / 2, 0] }).box(1, 3.4, 5, CONCRETE, x, 0, 4);
    s.drum(6.4, 6.4, 8, 0xc9572f, 16, 2, -28, { n: 28, turn: [0, 0, Math.PI / 2] }).box(9, 3, 9, CONCRETE, 16, 0, -28);
    storeys(s, PANELS, 30, 3, 16, WHITE, 0, 4, { trim: ORANGE });
    porch(s, 0, 12, 9, ORANGE);
    for (const x of [-50, -37, -24]) sphere(s, 4.6, x, 27);
    storeys(s, RIBBON, 26, 2, 10, WHITE, 40, 28, { ledge: 0.6, kept: false });
    return s.lamp(-37, 1, 34, 14, false).lamp(-30, 1, 12, 9, false).lamp(30, 1, 12, 9, false);
  },

  // Guidance and navigation: white fins round a glass hall, a gyroscope as tall as a house before it.
  guidance() {
    const s = site();
    storeys(s, FINS, 92, 4, 16, WHITE, 0, -22, { trim: 0xc9c4b8 });
    for (let k = 0; k <= 28; k++) if (Math.abs(k - 14) > 2) s.box(0.3, 15.6, 0.9, 0xf2f0ea, -46.2 + k * 3.3, 0, -13.7);
    s.box(16, 19.5, 10, PANE_BLUE, 0, 0, -11, { skin: GLASS }).box(17, 0.6, 11, TRIM, 0, 19.5, -11);
    porch(s, 0, -6, 10, NAVY);
    s.drum(4.4, 4.6, 0.7, TRIM, 26, -0.1, 12, { n: 28, skin: STONE }).drum(0.4, 0.9, 1.4, DARK, 26, 0.6, 12, { n: 12 });
    for (const [r, hex, x, z] of [[3.7, GOLD, 0, 0], [3.1, STEEL, 0.9, 0], [2.5, ORANGE, 0.4, 1]] as const) s.add(new THREE.TorusGeometry(r, 0.14, 8, 48), hex, 26, 5.6, 12, { turn: [x, 0.5, z] });
    s.drum(1.5, 1.5, 0.5, GOLD, 26, 5.35, 12, { n: 24 }).drum(0.1, 0.1, 5, STEEL, 26, 3.1, 12, { n: 8 });
    return hedge(s, 44, 0.8, -34, 29).lamp(26, 1.4, 17, 8, false);
  },

  // Propulsion: offices, and three cells walled in concrete where engines are fired, a flare that burns off what is left.
  propulsion() {
    const s = site();
    storeys(s, PANELS, 44, 3, 14, WHITE, -32, 8, { trim: RED });
    porch(s, -32, 15, 9, RED);
    for (const x of [-6, 18, 42]) {
      concrete(s, 16, 11.7, 14, 0xb8b3a7, x, 0, -20).box(17, 0.7, 15, 0x8f8b82, x, 11.7, -20).box(8, 8, 0.4, YELLOW, x, 0, -12.9).box(7, 7, 0.5, DARK, x, 0.4, -12.8, { skin: CLAD });
      lying(s, 2.5, 13, 0x7b7f80, x, 4, -33, 'z', { n: 18 }).turned([[2.4, 0], [2, 8], [2, 15], [1.5, 15]], 0x8d8f8c, x, 0, -39, { n: 16 }).vent(x, 15.4, -39, 1.8);
      s.box(1.4, 5, 16, 0xb8b3a7, x + 11.8, 0, -20);
    }
    lattice(s, 2.4, 1, 26, RED, -50, 0, -34);
    s.drum(0.4, 0.4, 28, STEEL, -50, 0, -34, { n: 8 }).add(new THREE.ConeGeometry(0.9, 3.4, 10), 0xffa03c, -50, 29.8, -34, { glow: 7 }).lamp(-50, 29, -34, 30, false);
    for (const [x, z] of [[4, 6], [12, 6], [20, 6]]) tank(s, 1.5, 7, x, z);
    s.drum(2.2, 2.4, 0.8, TRIM, 38, -0.1, 14, { n: 20, skin: STONE });
    bell(s, 1.7, 38, 0.7, 14);
    return s;
  },

  // The space physics laboratory: a telescope in its dome, aerials in a field for what the high air says.
  physics() {
    const s = site();
    storeys(s, RIBBON, 70, 3, 16, WHITE, -8, -28, { ledge: 0.8 });
    porch(s, -8, -20, 9, NAVY);
    s.drum(6.6, 7, 17, WHITE, 38, 0, -20, { n: 28, skin: PLASTER }).drum(8, 8, 0.6, TRIM, 38, 16.6, -20, { n: 28 }).dome(7.4, 0.98, 0xd3d9dc, 38, 17.6, -20, { n: 28 });
    s.add(new THREE.SphereGeometry(7.5, 5, 14, 1.1, 0.34, 0.05, 1.35), 0x2a221a, 38, 17.6, -20, { glow: 0.45 });
    for (const side of [-0.05, 0.39]) s.add(new THREE.SphereGeometry(7.62, 1, 14, 1.1 + side - 0.03, 0.06, 0, 1.42), 0xaab1b5, 38, 17.6, -20, { both: true });
    dish(s, 3.4, -40, 6, 0.4, 0.7);
    bowl(s, 1.6, -22, 13.6, -28, 0.6, 0.8);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const [x, z] = [-20 + i * 9, 2 + j * 9];
      s.drum(0.05, 0.07, 3.2, STEEL, x, 0, z, { n: 5 }).box(4, 0.06, 0.06, STEEL, x, 3.2, z).box(0.06, 0.06, 4, STEEL, x, 3.2, z);
    }
    return hedge(s, 52, 0.8, 28, 36).lamp(38, 1, -8, 12, false).beacon(38, 25.2, -20, LAMPRED, 1.4);
  },

  // ---------- those who fly it, and those who follow it

  // Mission control: a round house under a wide white brim, its aerials over it. Its lights are never all out.
  mission() {
    const s = site(3);
    s.drum(27, 27, 2 * STOREY, PANE_BLUE, 0, 0, 0, { n: 44, skin: GLASS }).drum(32, 30.6, 1.4, WHITE, 0, 7.8, 0, { n: 56 }).drum(31.4, 31.4, 0.3, 0x8f8b82, 0, 9.2, 0, { n: 56 });
    s.drum(18, 18, STOREY, PANE_BLUE, 0, 9.4, 0, { n: 36, skin: GLASS }).drum(21, 20, 1, WHITE, 0, 13.3, 0, { n: 44 }).drum(20.4, 20.4, 0.2, 0x8f8b82, 0, 14.3, 0, { n: 44 });
    s.add(new THREE.TorusGeometry(31.4, 0.16, 5, 80).rotateX(Math.PI / 2), 0xffc27a, 0, 7.7, 0, { glow: 2.2 });
    for (let k = 0; k < 22; k++) s.bar([Math.sin(k * 0.2856) * 28.4, 0, Math.cos(k * 0.2856) * 28.4], [Math.sin(k * 0.2856) * 31, 7.9, Math.cos(k * 0.2856) * 31], 0.42, WHITE);
    lattice(s, 3, 0.8, 24, 0xd8d9d6, 0, 14.4, 0, 4, 0.12);
    for (const [y, a, r] of [[20, 0.4, 1.6], [24, 2.6, 1.3], [28, 4.4, 1.1]]) bowl(s, r, Math.sin(a) * 1.9, y + 0.4, Math.cos(a) * 1.9, a, 1.3);
    bowl(s, 3, -11, 17.4, -4, 0.6, 0.7).drum(0.4, 0.8, 3, STEEL, -11, 14.5, -4);
    porch(s, 0, 26.6, 14, WHITE, 3.8);
    s.box(24, 2.4, 0.6, NAVY, 0, 4, 33).box(0.5, 4, 0.5, WHITE, -11, 0, 33).box(0.5, 4, 0.5, WHITE, 11, 0, 33);
    s.drum(4, 4.2, 0.6, TRIM, 26, -0.1, 31, { n: 28, skin: STONE }).ball(2.6, 0x3a6fa3, 26, 3.9, 31, { n: 24 }).add(new THREE.TorusGeometry(3.6, 0.09, 5, 56).rotateX(Math.PI / 2), GOLD, 26, 3.9, 31, { turn: [0.4, 0, 0.3] });
    for (const [x, z] of [[-34, 26], [-28, 32], [38, 20]]) shrub(s, x, z, 1.6);
    return s.lamp(0, 6.4, 30, 14).lamp(26, 1, 35, 6, false).beacon(0, 39, 0, LAMPRED, 2.4);
  },

  // The tracking station: dishes that follow what flies over, two more under white balls, the hut that listens. The great dish stands by itself.
  tracking() {
    const s = site();
    dish(s, 7.4, 10, -30, 0.5, 0.75);
    dish(s, 5.4, 40, -30, -0.6, 0.95);
    for (const [r, x, z] of [[8, -12, 26], [5.4, 14, 14]]) s.drum(r * 0.66, r * 0.7, 2.4, WHITE, x, 0, z, { n: 20, skin: PLASTER }).add(new THREE.IcosahedronGeometry(r, 2), 0xeef0ee, x, 2 + r * 0.86, z).box(1, 2, 0.2, STEEL, x, 0, z + r * 0.7);
    storeys(s, PANELS, 24, 2, 10, WHITE, 40, 40, { trim: NAVY });
    porch(s, 40, 45, 7, NAVY, 3.2);
    for (const [x, z] of [[-50, 40], [-30, 46], [58, -6]]) shrub(s, x, z, 2);
    lattice(s, 2, 0.7, 24, 0xc8452e, 58, 0, 28);
    return s.lamp(-12, 1, 36, 12, false).lamp(10, 1, -20, 12, false).beacon(58, 24.4, 28, LAMPRED, 1.6);
  },

  // Launch control: its firing room's windows lean out toward the pads, a wall of louvres to drop over them.
  launchcontrol() {
    const s = site(4);
    storeys(s, RIBBON, 70, 3, 22, WHITE, 0, -12, { ledge: 0.7, kept: false });
    drawn(s, [[-11, 0], [11, 0], [15.4, 7.4], [-11, 7.4]], 66, PANE_BLUE, 0, 3 * STOREY + 0.3, -12, { skin: GLASS });
    drawn(s, [[-12, 0], [17, 0], [17, 0.9], [-12, 1.4]], 70, WHITE, 0, 3 * STOREY + 7.7, -12);
    for (let k = -4; k <= 4; k++) drawn(s, [[10.6, 0], [12.4, 0], [16.8, 7.6], [15, 7.6]], 0.6, WHITE, k * 8.1, 3 * STOREY + 0.2, -12);
    s.box(44, 3, 0.4, SANDSTONE, 0, 0, -0.1, { skin: STONE }).box(0.3, 2.6, 19, WHITE, 35.1, 9, -12);
    s.box(10, 24, 9, 0xd9c7a4, -30, 0, -20, { skin: STONE });
    bowl(s, 2.2, -18, 22.4, -18, 0.3, 0.8);
    bowl(s, 1.6, -8, 22, -18, -0.8, 0.9);
    lattice(s, 1.6, 0.5, 18, STEEL, 24, 20.4, -18, 3, 0.09);
    const door = new Shape();
    porch(door, 0, 0, 9, NAVY);
    s.with(door, 35.2, 0, -12, Math.PI / 2).lamp(37.8, 3.2, -12, 6);
    for (const x of [-26, 26]) hedge(s, 40, 0.8, x, 32);
    return s.lamp(0, 1.5, 9, 7, false).lamp(-24, 1.5, 8, 6, false).lamp(24, 1.5, 8, 6, false).beacon(24, 38.8, -18, LAMPRED, 2);
  },

  // The weather station: a radar in its ball on a tower, a mast, white boxes of thermometers, a balloon about to go up.
  weather() {
    const s = site();
    storeys(s, PANELS, 24, 2, 10, WHITE, -20, -20, { trim: 0x4f8f9c });
    porch(s, -20, -15, 7, 0x4f8f9c, 3.2);
    s.drum(2, 2.6, 21, TRIM, 14, 0, -18, { n: 18, skin: PLASTER }).drum(4, 2.4, 1, WHITE, 14, 20.4, -18, { n: 20 }).add(new THREE.IcosahedronGeometry(4.2, 2), 0xeef0ee, 14, 24.6, -18);
    lattice(s, 2.4, 0.7, 40, 0xd8d9d6, 32, 0, 4, 4, 0.1);
    for (const y of [10, 20, 30, 39]) s.box(4, 0.08, 0.08, STEEL, 33, y, 4).ball(0.16, DARK, 34.9, y + 0.3, 4, { n: 6 });
    for (const [x, z] of [[-8, 14], [-2, 20], [6, 13]]) s.box(1, 1, 0.8, WHITE, x, 1.2, z).box(1.3, 0.12, 1.1, WHITE, x, 2.2, z).box(0.08, 1.2, 0.08, WHITE, x - 0.4, 0, z).box(0.08, 1.2, 0.08, WHITE, x + 0.4, 0, z);
    for (const [x, z, w, d] of [[0, 8, 24, 0.08], [0, 26, 24, 0.08], [-12, 17, 0.08, 18], [12, 17, 0.08, 18]]) s.box(w, 0.08, d, WHITE, x, 1, z).box(w, 0.08, d, WHITE, x, 0.5, z);
    s.drum(3, 3, 3, WHITE, -30, 0, 14, { n: 20, skin: PLASTER }).dome(3.1, 0.9, 0xc9ccca, -30, 3, 14, { n: 20 });
    s.ball(1.5, 0xf4f1e8, -24, 13, 20, { n: 18, scale: [1, 1.15, 1] }).bar([-24, 11.4, 20], [-24, 0, 20], 0.03, DARK).box(0.4, 0.4, 0.4, ORANGE, -24, 8, 20);
    return s.beacon(32, 40.4, 4, LAMPRED, 2).beacon(14, 29, -18, LAMPRED, 1.4);
  },

  // ---------- what it is built in

  // Where satellites are put together: a white hall as clean as a theatre, its great door, one of them out on show.
  satellites() {
    const s = site(4);
    s.box(56, 25, 30, 0xf0f0ec, -16, 0, -18, { skin: CLAD }).box(56.6, 3.6, 30.6, NAVY, -16, 19.8, -18).box(57, 0.8, 31, WHITE, -16, 25, -18);
    for (let k = 0; k < 4; k++) s.box(4, 17, 0.3 + (k % 2) * 0.2, k % 2 ? 0xc3c8c8 : 0xd4d8d6, -22 + k * 4, 0, -2.9);
    storeys(s, GLASS, 30, 4, 14, PANE_BLUE, 34, -20, { ledge: 0.6 });
    s.box(8, 7, 10, WHITE, 15, 0, -20, { skin: RIBBON });
    porch(s, 34, -13, 9, NAVY);
    s.drum(0.3, 0.6, 5, STEEL, 20, 0, 14, { n: 10 }).drum(3.4, 3.6, 0.5, TRIM, 20, -0.1, 14, { n: 24, skin: STONE });
    satellite(s, 2.8, 20, 7, 14, 0.35);
    return hedge(s, 24, 0.8, -44, 30).lamp(-16, 2, 6, 20, false).lamp(20, 1, 19, 7, false).lamp(-36, 14, 2, 10, false);
  },

  // Where the boosters' segments are stacked: thick walls, a door as high as they are.
  solids() {
    const s = site(4);
    concrete(s, 40, 36, 30, 0xc3beb2, -14, 0, -18).box(41, 1.2, 31, TRIM, -14, 36, -18);
    for (let k = 0; k < 4; k++) s.box(3.4, 29, 0.4 + (k % 2) * 0.25, k % 2 ? 0x5f676c : 0x6f777b, -19.2 + k * 3.4, 0, -2.8, { skin: CLAD });
    concrete(s, 16, 22, 16, 0xc3beb2, 22, 0, -20).box(17, 0.8, 17, TRIM, 22, 22, -20);
    for (let k = 0; k < 5; k++) s.box(3, 1.4, 0.2, 0x26323a, 22, 3 + k * 3.9, -11.9, { skin: PANE });
    for (const x of [-21, -7]) s.box(0.5, 0.12, 34, STEEL, x, 0, 14);
    for (let k = 0; k < 4; k++) lying(s, 1.6, 3.6, k === 3 ? WHITE : 0xdcdad2, 16 + k * 5, 2.4, 8, 'z', { n: 20 }).box(3.4, 0.9, 3, YELLOW, 16 + k * 5, 0, 8);
    s.box(2.6, 0.5, 1, BULB, -14, 30.4, -2.4, { glow: 4 });
    return s.lamp(-14, 3, 5, 18, false).beacon(-14, 38, -18, LAMPRED, 2.4);
  },

  // Stores and workshops: four sheds under barrel roofs, and what comes and goes.
  stores() {
    const s = site(3);
    for (const [k, x] of [-39, -13, 13, 39].entries()) {
      s.box(22, 5.4, 40, 0xd2d0c6, x, 0, -20, { skin: CLAD });
      vault(s, 23, 4.6, 41, [0xb9bfc0, 0x9fb0b6, 0xb9bfc0, 0xc7b79a][k], x, 5.4, -20);
      s.box(9, 5, 0.3, k % 2 ? NAVY : 0x5f676c, x, 0, 0.1, { skin: CLAD }).box(5, 1.2, 0.2, 0x26323a, x, 6.4, 0.55, { skin: PANE }).box(1.4, 0.3, 0.5, BULB, x, 5.7, 0.5, { glow: 5 }).lamp(x, 5.3, 2.4, 9);
    }
    return s;
  },

  // The booster works: saw-toothed roofs to the north light, a finished one on its carrier outside.
  booster() {
    const s = site(4);
    s.box(70, 19.5, 26, 0xdadcd8, 0, 0, -20, { skin: CLAD }).box(70.6, 3.4, 26.6, NAVY, 0, 15.6, -20);
    for (let k = 0; k < 7; k++) s.slab([[0, 0], [10, 0], [0, 4.4]], 26, 0xc4c8c4, -35 + k * 10, 19.5, -7, { skin: CLAD }).box(0.12, 4, 24.6, 0x24323b, -35.06 + k * 10, 19.6, -20);
    for (const x of [-24, 0, 24]) s.box(11, 13, 0.3, x ? 0x5f676c : 0x6f777b, x, 0, -6.9, { skin: CLAD });
    lying(s, 1.6, 26, WHITE, 0, 3.6, 14, 'x', { n: 20 }).add(new THREE.ConeGeometry(1.6, 4, 20), WHITE, 15, 3.6, 14, { turn: [0, 0, -Math.PI / 2] });
    for (const x of [-8, 0, 8]) lying(s, 1.63, 0.5, DARK, x, 3.6, 14, 'x', { n: 20 }).box(1.2, 1.2, 3.4, YELLOW, x, 1.2, 14);
    s.box(29, 0.5, 3.4, 0x3a3d41, 0, 1, 14);
    for (let k = 0; k < 9; k++) for (const z of [12.6, 15.4]) lying(s, 0.5, 0.6, 0x17181a, -12.8 + k * 3.2, 0.5, z, 'z', { n: 10 });
    s.box(3, 2.8, 3, ORANGE, -17.6, 0.5, 14).box(0.1, 1.1, 2.6, 0x1d262c, -19.12, 1.9, 14);
    for (const x of [-24, 24]) s.box(3, 0.5, 1, BULB, x, 14, -6.4, { glow: 4 }).lamp(x, 12, -3, 16, false);
    return s.lamp(0, 1, 22, 9, false);
  },

  // The parachute hall: tables as long as the ropes, a tower to hang them in; one is spread on the grass to dry.
  parachutes() {
    const s = site(4);
    storeys(s, RIBBON, 84, 2, 14, 0xe6d6b8, 0, -30, { ledge: 0.7, kept: false });
    s.box(10, 33, 10, 0xc98a5c, 30, 0, -14, { skin: BRICK }).box(11, 0.7, 11, TRIM, 30, 33, -14).box(5, 27, 0.3, WHITE, 30, 2, -8.9, { skin: CLAD });
    porch(s, -10, -23, 9, ORANGE);
    const gore = (x: number, _y: number, z: number) => (Math.floor(((Math.atan2(x + 18, z - 10) + Math.PI) / (Math.PI * 2)) * 24 + 0.001) % 2 ? ORANGE : WHITE);
    s.dome(13, 0.24, ORANGE, -18, 0, 10, { n: 24, hue: gore });
    for (let k = 0; k < 12; k++) s.bar([-18 + Math.sin(k * 0.5236) * 13, 0.1, 10 + Math.cos(k * 0.5236) * 13], [8, 0.3, 14], 0.04, WHITE);
    capsule(s, 1.7, 10, 0, 14);
    for (const [x, z] of [[-44, -6], [44, 6], [26, 24]]) shrub(s, x, z, 1.7);
    return s.beacon(30, 34.6, -14, LAMPRED, 1.4).lamp(30, 2, -4, 14, false);
  },

  // The cryogenic plant: oxygen, hydrogen and nitrogen made cold enough to pour, and kept so.
  cryogenics() {
    const s = site(4);
    for (const x of [-34, -12]) sphere(s, 7, x, -20);
    for (let k = 0; k < 6; k++) tank(s, 2.2, 15, 10 + k * 5.2, -25);
    lattice(s, 6, 6, 32, STEEL, 45, 0, -24, 4, 0.18);
    s.box(4.4, 28, 4.4, 0xe4e6e2, 45, 0, -24, { skin: CLAD });
    for (const y of [3.4, 4.2, 5]) lying(s, 0.22, 88, y > 4.5 ? 0xb8c4c8 : STEEL, 0, y, -10, 'x', { n: 8 });
    for (let k = -4; k <= 4; k++) s.box(0.3, 5.4, 0.3, STEEL, k * 11, 0, -10.6).box(0.3, 0.3, 1.8, STEEL, k * 11, 3, -10);
    for (const x of [-34, -12]) s.bar([x, 4, -13], [x, 3.6, -10], 0.4, STEEL);
    storeys(s, PANELS, 22, 1, 10, WHITE, 30, 16, { trim: 0x4f8f9c });
    porch(s, 30, 21, 6, 0x4f8f9c, 3);
    van(s, 12, 3.2, WHITE, -20, 8, 1.571, 0x4f8f9c);
    for (const x of [-6, 4]) lying(s, 1.6, 12, WHITE, x, 2.6, 20, 'z', { n: 16 }).box(2.2, 1, 9, STEEL, x, 0, 20);
    return s.vent(45, 29, -24, 1.6).vent(20, 17.6, -25, 0.8).lamp(-23, 1, -8, 14, false).lamp(22, 1, -14, 12, false).beacon(45, 33, -24, LAMPRED, 1.8);
  },

  // The crawler: a floor as big as a playing field on eight tracks, that carries a rocket to its pad at a walking pace.
  crawler() {
    const s = site();
    const grey = 0x8d9294;
    s.box(38, 2, 32, grey, 0, 5.6, 0).box(30, 1.6, 24, 0x74797c, 0, 4, 0).box(40, 0.5, 34, 0xa6abab, 0, 7.6, 0);
    for (const [x, z] of [[-13, -12], [13, -12], [-13, 12], [13, 12]]) {
      s.drum(1.8, 2.4, 2, 0x5c6063, x, 3, z, { n: 14 });
      for (const e of [-2.8, 2.8]) {
        s.box(2.2, 2.2, 9, 0x3b3f42, x + e, 0.6, z).box(2.5, 0.5, 10.4, 0x2a2c2e, x + e, 2.7, z).box(2.5, 0.5, 10.4, 0x2a2c2e, x + e, 0, z);
        for (const f of [-5, 5]) lying(s, 1.55, 2.5, 0x2a2c2e, x + e, 1.6, z + f, 'x', { n: 14 });
      }
      s.box(6.6, 1, 4, YELLOW, x, 3, z);
    }
    for (const side of [1, -1]) s.box(40, 1, 0.16, YELLOW, 0, 8.4, side * 16.9).box(0.16, 1, 34, YELLOW, side * 19.9, 8.4, 0).box(3.4, 2.8, 3.4, WHITE, side * 20.6, 4.4, side * 15).box(3.5, 1.1, 2.8, 0x1d262c, side * 20.6, 5.6, side * 15);
    for (let k = 0; k < 10; k++) s.box(2, 0.16, 0.6, STEEL, 21, k * 0.78, -8 + k * 0.7);
    for (const x of [-8, 0, 8]) s.box(3, 1.6, 0.3, DARK, x, 5.8, 16.1).drum(0.3, 0.3, 1.8, DARK, x, 8, -14, { n: 8 });
    return s.lamp(0, 3, 20, 14).lamp(0, 3, -20, 10);
  },

  // Where the older pad's rockets are stacked: as tall as they are, its doors open on the rails that lead there.
  integration() {
    const s = site(6);
    for (const side of [1, -1]) s.box(8.6, 58, 34, 0xe6e8e4, side * 11.7, 0, 0, { skin: CLAD }).box(0.4, 58, 33, NAVY, side * 7.3, 0, 0.3);
    s.box(15, 58, 6, 0xe6e8e4, 0, 0, -14, { skin: CLAD }).box(15, 9, 34, 0xe6e8e4, 0, 49, 0, { skin: CLAD }).box(33, 1.4, 35, NAVY, 0, 58, 0).box(32.6, 3, 34.6, ORANGE, 0, 45.6, 0);
    for (let y = 7; y < 46; y += 7) s.box(14.4, 0.4, 20, STEEL, 0, y, -2).box(14.4, 0.2, 0.2, BULB, 0, y - 0.3, 6, { glow: 3 });
    for (const side of [1, -1]) s.box(1, 46, 7.4, 0xc8ccc8, side * 7.6, 0, 20.4, { skin: CLAD });
    storeys(s, PANELS, 10, 4, 16, WHITE, 21, -6, { trim: NAVY });
    for (const x of [-7, 7]) s.box(0.6, 0.12, 20, STEEL, x, 0, 26);
    return s.lamp(0, 3, 22, 20, false).lamp(0, 20, 8, 20, false).beacon(-14, 60, -15, LAMPRED, 2.4).beacon(14, 60, 15, LAMPRED, 2.4);
  },

  // Where the solid propellant is mixed and cast: six small houses, a bank of earth round each in case.
  plant() {
    const s = site(3);
    const bank: [number, number][] = [[-6, -0.5], [6, -0.5], [1.4, 6.4], [-1.4, 6.4]];
    for (const x of [-70, 0, 70]) for (const z of [-34, 26]) {
      s.box(16, 6.4, 12, 0xb8b3a7, x, 0, z).box(17, 0.6, 13, TRIM, x, 6.4, z).box(5, 4.6, 0.3, YELLOW, x, 0, z + 6.1, { skin: CLAD }).box(1.4, 0.3, 0.4, BULB, x, 5.4, z + 6.2, { glow: 5 }).lamp(x, 4.8, z + 8.4, 8);
      // The bank, open to the front.
      drawn(s, bank, 42, 0x55702f, x, 0, z - 15, { skin: MOSSY });
      for (const side of [1, -1]) s.slab(bank, 30, 0x55702f, x + side * 17, 0, z + 9, { skin: MOSSY });
      s.drum(0.08, 0.3, 26, STEEL, x + 9.6, 0, z - 8.6, { n: 6 });
    }
    s.box(200, 0.12, 5, 0x6d6a63, 0, -0.04, 48, { skin: STONE });
    for (const x of [-70, 0, 70]) s.box(5, 0.12, 80, 0x6d6a63, x, -0.05, 10, { skin: STONE });
    return s;
  },

  // ---------- those who keep it going, and those who watch

  // The canteen: a roof wide enough to eat under, tables out in the sun.
  canteen() {
    const s = site();
    s.box(36, 5, 16, PANE_BLUE, 0, 0, -8, { skin: GLASS }).box(46, 1.1, 24, CLAY, 0, 5, -8).box(40, 0.5, 20, 0xd9c7a4, 0, 6.1, -8);
    for (const x of [-21, -14, -7, 0, 7, 14, 21]) s.box(0.35, 5, 0.35, WHITE, x, 0, 3.4);
    for (let k = 0; k < 6; k++) {
      const [x, z] = [-20 + k * 8, 8.4 + (k % 2) * 3.4];
      s.drum(0.05, 0.05, 2.5, STEEL, x, 0, z, { n: 5 }).add(new THREE.ConeGeometry(1.9, 0.7, 8), k % 2 ? ORANGE : WHITE, x, 2.7, z).drum(0.75, 0.75, 0.08, WHITE, x, 0.72, z, { n: 12 });
      for (const a of [0.8, 2.4, 3.9, 5.5]) s.box(0.42, 0.45, 0.42, CLAY, x + Math.sin(a) * 1.25, 0, z + Math.cos(a) * 1.25);
    }
    s.box(24, 0.1, 0.3, BULB, 0, 4.86, 2, { glow: 3 });
    return s.lamp(-10, 4.4, 5, 9).lamp(10, 4.4, 5, 9).vent(14, 7, -12, 0.8);
  },

  medical() {
    const s = site();
    storeys(s, PANELS, 30, 2, 10, WHITE, 0, -2, { trim: 0x2f8a5c });
    s.box(3.4, 3.4, 0.2, 0x2f8a5c, -11, 4.2, 3.2, { glow: 0.8 }).box(0.8, 2.6, 0.1, WHITE, -11, 4.6, 3.36, { glow: 1.6 }).box(2.6, 0.8, 0.1, WHITE, -11, 5.5, 3.36, { glow: 1.6 });
    porch(s, 0, 3, 7, 0x2f8a5c, 3.1);
    return van(s, 5.6, 2.6, WHITE, 11, 7, 1.4, 0x2f8a5c);
  },

  // The fire station: four red doors, a tower to dry the hoses in, two engines out in front.
  fire() {
    const s = site();
    s.box(40, 7.2, 16, WHITE, 0, 0, -8, { skin: PLASTER }).box(40.6, 1.9, 16.4, RED, 0, 5.3, -8).box(41, 0.5, 17, TRIM, 0, 7.2, -8);
    for (const x of [-15, -5, 5, 15]) s.box(7, 4.8, 0.2, RED, x, 0, 0.05, { skin: CLAD }).box(6, 0.8, 0.1, 0x26323a, x, 3, 0.18, { skin: PANE });
    s.box(5, 17, 5, WHITE, 24, 0, -8, { skin: PLASTER }).box(5.8, 0.6, 5.8, RED, 24, 17, -8).box(2.4, 11, 0.1, 0x26323a, 24, 4, -5.44, { skin: PANE });
    const e = new Shape();
    e.box(2.5, 2.3, 7.4, RED, 0, 0.6, 0).box(2.54, 0.5, 7.4, WHITE, 0, 1.2, 0).box(2.4, 1, 0.1, 0x1d262c, 0, 1.8, 3.72).box(0.7, 0.24, 6.6, 0xc9ccca, 0.4, 2.95, -0.4).box(1.9, 0.24, 0.4, 0x3a62d8, 0, 2.9, 3, { glow: 1.4 });
    for (const a of [1, -1]) for (const z of [-2.3, 2.5]) lying(e, 0.52, 0.36, 0x17181a, a * 1.08, 0.52, z, 'x', { n: 12 });
    for (const x of [-5, 5]) s.with(e, x, 0, 9);
    return s.lamp(-10, 4.6, 3, 9).lamp(10, 4.6, 3, 9);
  },

  // A field of cells: part of what the place runs on.
  solarfield() {
    const s = site();
    for (let k = 0; k < 12; k++) {
      const z = -58 + k * 10;
      for (const x of [-37.5, 37.5]) s.box(70, 0.12, 4.6, 0x27477a, x, 1.7, z, { skin: SOLAR, turn: [0.36, 0, 0] });
      for (let x = -70; x <= 70; x += 14) s.box(0.14, 1.6, 0.14, STEEL, x, 0, z);
    }
    return s.box(6, 3, 3, TRIM, 0, 0, 62).box(1.4, 2.2, 0.1, DARK, 0, 0, 63.54);
  },

  // The power station: engines in a hall, transformers in a yard, wires going off.
  power() {
    const s = site(4);
    s.box(36, 10, 16, 0xd6d2c4, -28, 0, -22, { skin: CLAD }).box(36.6, 1.4, 16.6, YELLOW, -28, 8.6, -22);
    for (const x of [-40, -32]) s.drum(1, 1.3, 24, 0xb9bfc0, x, 0, -34, { n: 14 }).vent(x, 24.2, -34, 1.1).drum(1.34, 1.34, 1.4, RED, x, 18, -34, { n: 14 });
    for (const x of [-30, -10, 10, 30]) {
      s.box(4.6, 3.6, 3, 0x7d8b84, x, 0.4, 14).box(5.4, 0.5, 4, CONCRETE, x, 0, 14);
      for (const e of [-1.4, 0, 1.4]) s.drum(0.12, 0.2, 1.3, 0x7a3b22, x + e, 4, 14, { n: 6 });
      for (const z of [12, 16]) s.box(4.4, 2.6, 0.5, 0x6c7a74, x, 0.8, z);
    }
    for (const z of [-4, 26]) {
      for (const x of [-42, -14, 14, 42]) lattice(s, 1.1, 0.8, 12, STEEL, x, 0, z, 3, 0.07);
      s.box(85, 0.8, 0.8, STEEL, 0, 12, z);
    }
    for (let k = 0; k < 9; k++) {
      s.line([-36 + k * 9, 11.8, -4], [-36 + k * 9, 11.8, 26], 1.6, 0.05, DARK, 8);
      s.drum(0.12, 0.12, 1, 0x7a3b22, -36 + k * 9, 11, -4, { n: 6 });
    }
    storeys(s, PANELS, 18, 2, 10, WHITE, 38, -24, { trim: YELLOW });
    return s.lamp(0, 2, 30, 14, false).lamp(-28, 6, -10, 12, false).beacon(-40, 25, -34, LAMPRED, 1.4);
  },

  // Where people sit to see one go: steps of benches under a great white wing, telescopes along the rail.
  gallery() {
    const s = site(6);
    for (let k = 0; k < 10; k++) s.box(90, 0.62, 1.2, k % 2 ? 0xb9b3a6 : 0xc7c1b4, 0, k * 0.52 - 0.1, 5.4 - k * 1.2, { skin: STONE }).box(88, 0.1, 0.5, k % 3 ? 0x2f6f9c : ORANGE, 0, k * 0.52 + 0.74, 5.1 - k * 1.2);
    s.box(90, 5.2, 3, 0xb9b3a6, 0, 0, -7.6, { skin: STONE });
    drawn(s, [[-11, 9.6], [9, 12.6], [9, 13], [-11, 10.4]], 96, WHITE, 0, 0, 0);
    for (let x = -42; x <= 42; x += 12) s.box(0.5, 10, 0.5, WHITE, x, 0, -8.4).bar([x, 5.4, -8.4], [x, 11.7, 3], 0.26, WHITE);
    s.box(38, 2, 0.4, NAVY, 0, 10.5, -9.2);
    s.box(92, 0.08, 0.08, STEEL, 0, 1.1, 14).box(92, 0.08, 0.08, STEEL, 0, 0.6, 14);
    for (let x = -44; x <= 44; x += 8) s.box(0.08, 1.1, 0.08, STEEL, x, 0, 14).drum(0.05, 0.07, 1.2, STEEL, x + 4, 0, 12.6, { n: 6 }).add(new THREE.CylinderGeometry(0.09, 0.13, 0.7, 8), NAVY, x + 4, 1.35, 12.7, { turn: [1.4, 0, 0] });
    for (const x of [-30, 0, 30]) s.box(8, 0.1, 0.5, BULB, x, 11.2, 0.4, { glow: 3 }).lamp(x, 10.8, 1, 24);
    return s.lamp(-20, 8, -13, 9).lamp(20, 8, -13, 9);
  },

  // The press: a low house, tripods along the rope, three vans with their dishes up, and the clock, held at ten minutes.
  press() {
    const s = site();
    storeys(s, GLASS, 30, 1, 10, PANE_BLUE, -14, -8, { ledge: 1.2, kept: false });
    for (const [k, x] of [10, 21, 32].entries()) {
      van(s, 6.4, 2.9, [WHITE, 0x3a6fa3, 0xd9a83e][k], x, -8, 0.15 - k * 0.1, k ? WHITE : RED);
      bowl(s, 1.1, x, 4.1, -9.4, Math.PI + 0.4 * k, 0.9).drum(0.06, 0.08, 1.4, STEEL, x, 2.8, -9.4, { n: 6 });
    }
    for (let x = -34; x <= 34; x += 6.5) s.bar([x, 0, -17], [x + 0.2, 1.5, -17.4], 0.06, DARK).bar([x + 0.7, 0, -17.3], [x + 0.2, 1.5, -17.4], 0.06, DARK).box(0.3, 0.3, 0.7, DARK, x + 0.2, 1.5, -17.5);
    s.box(9, 2.2, 0.5, 0x14171a, 12, 1, -20).box(9.6, 1, 1.2, TRIM, 12, -0.1, -20, { skin: STONE });
    figures(s, '00:10:00', 1.2, 8.55, 1.5, -19.72);
    return s.lamp(-14, 3.4, -1, 7).lamp(20, 3, -2, 5, false);
  },

  // The helipad, one of its helicopters in.
  helipad() {
    const s = site();
    s.add(new THREE.RingGeometry(13, 14, 48).rotateX(-Math.PI / 2), WHITE, 0, 0.06, 0).box(1.2, 0.05, 8, WHITE, -2.6, 0.02, 0).box(1.2, 0.05, 8, WHITE, 2.6, 0.02, 0).box(4, 0.05, 1.2, WHITE, 0, 0.02, 0);
    for (let k = 0; k < 12; k++) s.box(0.35, 0.16, 0.35, YELLOW, Math.sin(k * 0.5236) * 15, 0, Math.cos(k * 0.5236) * 15, { glow: 5 });
    s.add(new THREE.SphereGeometry(1.35, 18, 12), WHITE, 0, 1.9, 0.6, { scale: [0.95, 1, 1.9] }).add(new THREE.SphereGeometry(1.2, 16, 10), 0x1d262c, 0, 2.05, 1.55, { scale: [0.9, 0.86, 1.2] });
    s.bar([0, 2.3, -1.6], [0, 2.7, -7.4], 0.5, WHITE).box(0.16, 1.9, 1, NAVY, 0, 2.4, -7.6).box(1.9, 0.1, 0.6, NAVY, 0, 2.6, -6.6).box(0.1, 0.14, 2, DARK, 0.2, 3.2, -7.6).box(1.7, 0.7, 2.2, WHITE, 0, 2.9, -0.2).drum(0.12, 0.12, 0.7, DARK, 0, 3.5, 0, { n: 6 });
    for (const a of [0.5, 2.07]) s.box(10.6, 0.06, 0.34, DARK, 0, 4.15, 0, { turn: [0, a, 0] });
    for (const x of [-1.1, 1.1]) s.box(0.1, 0.1, 3.8, DARK, x, 0.08, 0.4).bar([x, 0.1, 1.4], [x * 0.7, 1.1, 1.2], 0.08, DARK).bar([x, 0.1, -0.7], [x * 0.7, 1.1, -0.6], 0.08, DARK);
    s.box(8, 3.2, 6, WHITE, 24, 0, -24).box(8.6, 0.3, 6.6, ORANGE, 24, 3.2, -24).box(5, 1.2, 0.1, 0x26323a, 24, 1.2, -20.96, { skin: PANE });
    s.drum(0.06, 0.08, 7, WHITE, -26, 0, 22, { n: 6 }).add(new THREE.CylinderGeometry(0.22, 0.5, 3, 10, 1, true), ORANGE, -24.5, 6.6, 22, { turn: [0, 0, Math.PI / 2 - 0.2], both: true, skin: FLUTTER, glow: 0.4 });
    return s.lamp(24, 3, -19, 5);
  },

  // ---------- by the sea

  // The engine test stand: a tower that holds an engine down while it does its best to leave, a steel chute to turn the fire out to sea.
  teststand() {
    const s = site(4);
    for (const x of [-8.6, 8.6]) concrete(s, 4.8, 30, 14, 0xc3beb2, x, 0, -8);
    s.box(22, 5, 15, 0xc3beb2, 0, 25, -8).box(23, 0.6, 16, TRIM, 0, 30, -8).box(12.4, 14, 1, 0xb4aea2, 0, 11, -14.4);
    for (let y = 6; y < 30; y += 6) for (const side of [1, -1]) s.box(1.8, 0.2, 14, YELLOW, side * 11.9, y, -8).box(0.08, 1, 14, YELLOW, side * 12.7, y + 0.2, -8);
    lying(s, 1.7, 6, WHITE, 0, 22, -8, 'z', { n: 18 }).drum(1.7, 1.7, 5, WHITE, 0, 19.6, -8, { n: 18 });
    bell(s, 1.5, 0, 16.4, -8, 0x54463a);
    drawn(s, [[-7, 0], [16, 0], [16, 1.6], [6, 2.2], [0, 4.6], [-3.4, 9], [-5, 13], [-7, 13]], 10.4, 0x6f6257, 0, 0, -8);
    s.box(18, 0.3, 24, 0x5a5148, 0, -0.1, 20, { skin: STONE });
    lattice(s, 4, 3, 28, STEEL, -24, 0, -14, 4, 0.14);
    s.drum(4.4, 4.4, 6, WHITE, -24, 28, -14, { n: 20 }).add(new THREE.ConeGeometry(4.7, 2, 20), WHITE, -24, 35, -14);
    for (const x of [22, 28]) tank(s, 2, 9, x, -18);
    for (const x of [-14, 14]) s.drum(0.1, 0.15, 12, STEEL, x, 0, 14, { n: 6 }).box(1.6, 0.8, 0.4, BULB, x, 12, 14, { glow: 6 }).lamp(x, 11, 13, 26);
    return s.vent(0, 2, 10, 2.4).beacon(0, 32, -8, LAMPRED, 2).beacon(-24, 36.6, -14, LAMPRED, 1.4);
  },

  // The sounding rockets' rails, one of them loaded, and the thick little house people wait in.
  sounding() {
    const s = site();
    for (const [k, x] of [-4, 12, 28].entries()) {
      const lean = 0.16 + k * 0.05;
      const at = (l: number, o = 0): Point => [x + o, 1.4 + Math.cos(lean) * l, 6 + Math.sin(lean) * l];
      s.drum(3, 3.2, 0.5, CONCRETE, x, -0.1, 6, { n: 20, skin: STONE }).box(1.6, 1.2, 1.6, 0x4f6470, x, 0.3, 6).bar(at(0), at(11), 0.42, 0x4f6470).bar(at(3), [x, 0.6, 9.6], 0.22, 0x4f6470);
      if (k === 1) {
        s.bar(at(0.6, 0.5), at(8.6, 0.5), 0.4, WHITE).bar(at(8.6, 0.5), at(10, 0.5), 0.26, ORANGE);
        for (const a of [-0.4, 0.4]) s.bar(at(0.5, 0.5), at(1.5, 0.5 + a), 0.12, ORANGE);
      }
    }
    s.box(14, 3.4, 10, 0xb8b3a7, -28, 0, -16).box(15, 1, 11, 0x8f8b82, -28, 3.4, -16).box(8, 0.5, 0.1, 0x26323a, -28, 2, -10.94, { skin: PANE });
    drawn(s, [[-8, -0.4], [8, -0.4], [3, 3.6], [-3, 3.6]], 20, 0x55702f, -28, 0, -26, { skin: MOSSY });
    return s.lamp(-28, 3, -8, 6).lamp(12, 1, 12, 9, false);
  },

  // Where what comes home on wings is kept, one of them out on the tarmac.
  glider() {
    const s = site(4);
    s.box(44, 6, 34, 0xd9dcda, 0, 0, -8, { skin: CLAD });
    vault(s, 45, 11, 35, 0xc4cacb, 0, 6, -8);
    for (const x of [-15.6, 15.6]) s.box(9.6, 11.4, 0.4, NAVY, x, 0, 9.4, { skin: CLAD });
    s.box(21, 11.4, 0.3, 0x15191c, 0, 0, 9.5).box(26, 2.2, 0.5, NAVY, 0, 13.5, 9.7).box(20, 0.2, 0.2, BULB, 0, 11, 9.8, { glow: 3 });
    const ship = new Shape();
    ship.add(new THREE.CylinderGeometry(1.15, 1.25, 9, 14).rotateX(Math.PI / 2), WHITE, 0, 1.9, -0.6).add(new THREE.SphereGeometry(1.15, 14, 10), WHITE, 0, 1.9, 3.9, { scale: [1, 0.92, 2.1] }).box(2, 0.7, 10, DARK, 0, 0.75, -0.2);
    ship.add(new THREE.ExtrudeGeometry(new THREE.Shape([[-5, -5], [5, -5], [4.8, -3.4], [1, 3.4], [-1, 3.4], [-4.8, -3.4]].map(([x, z]) => new THREE.Vector2(x, z))), { depth: 0.3, bevelEnabled: false }).rotateX(Math.PI / 2), DARK, 0, 1.35, 0);
    ship.box(1.3, 0.5, 1, 0x1d262c, 0, 2.5, 4.1);
    for (const side of [1, -1]) ship.add(new THREE.BoxGeometry(0.16, 2.8, 2.2), WHITE, side * 1.7, 3.3, -4.2, { turn: [0, 0, -side * 0.4] });
    lying(ship, 0.85, 1.2, 0x3a3d41, 0, 1.9, -5.6, 'z', { n: 14 });
    for (const [x, z] of [[0, 3.6], [-1.6, -2.4], [1.6, -2.4]]) lying(ship, 0.34, 0.26, 0x17181a, x, 0.34, z, 'x', { n: 10 }).box(0.12, 0.8, 0.12, STEEL, x, 0.4, z);
    s.with(ship, 4, 0, 20, 0.35);
    return s.lamp(0, 10, 13, 20).beacon(0, 17.8, 8, LAMPRED, 1.4);
  },

  // ---------- pieces that are no hall

  // The older pad: a rocket stands on it, its tower that rolls back on rails, the one that stays, masts for the lightning.
  oldpad() {
    const s = site(6);
    s.drum(34, 34.6, 0.6, 0x9a968d, 0, -0.52, 0, { n: 56, skin: STONE }).add(new THREE.RingGeometry(31, 31.6, 72).rotateX(-Math.PI / 2), YELLOW, 0, 0.1, 0);
    s.drum(3.6, 4.2, 3.2, DARK, 0, 0, 0, { n: 20 }).box(9, 0.5, 14, 0x57504a, 0, 0, 0);
    rocket(s, 0, 4.4, 0, ...POLAR);
    lattice(s, 5, 5, 48, RED, 0, 0, -13, 4, 0.2);
    for (const y of [16, 28, 38]) s.box(1.6, 0.5, 9.4, STEEL, 0, y, -6.6);
    s.box(1.6, 48, 1.6, 0x5f676c, 0, 0, -13);
    // The rolling tower, drawn back: a frame with floors, its upper half walled.
    lattice(s, 16, 16, 52, 0xb9bfc2, 0, 0, 25, 6.5, 0.4);
    for (const x of [-8, 8]) s.box(1, 30, 16, 0xe4e6e2, x, 22, 25, { skin: CLAD });
    s.box(16, 30, 1, 0xe4e6e2, 0, 22, 33, { skin: CLAD }).box(18, 1.2, 18, NAVY, 0, 52, 25).box(17.4, 2.4, 17.4, ORANGE, 0, 46, 25);
    for (let y = 6.5; y < 50; y += 6.5) s.box(5, 0.3, 15, STEEL, -5.4, y, 25).box(5, 0.3, 15, STEEL, 5.4, y, 25);
    for (const [x, z] of [[-7, 18], [7, 18], [-7, 32], [7, 32]]) s.box(2, 1.6, 4, YELLOW, x, 0.1, z);
    for (const x of [-7, 7]) s.box(0.6, 0.12, 252, STEEL, x, 0, 142);
    for (const [x, z] of [[-26, -14], [26, -14], [0, 48]]) lattice(s, 2.2, 0.5, 66, 0xd8d9d6, x, 0, z, 6, 0.12).beacon(x, 66.6, z, LAMPRED, 2.2);
    for (const [x, z] of [[-24, 14], [24, 14], [-20, -26], [20, -26]]) s.drum(0.12, 0.2, 14, STEEL, x, 0, z, { n: 6 }).box(2, 1.2, 0.4, BULB, x, 14, z, { glow: 7, turn: [0, Math.atan2(-x, -z), 0] }).lamp(x * 0.8, 12, z * 0.8, 40, false);
    return s;
  },

  // A gate: two piers of sandstone, a beam with the centre's name, a planet and its ring over it, a guard's house, its bar up.
  launchgate() {
    const s = site();
    for (const side of [1, -1]) {
      s.box(3, 9.6, 3, SANDSTONE, side * 13.6, 0, 0, { skin: STONE }).box(3.6, 0.8, 3.6, 0xb58c5c, side * 13.6, -0.1, 0, { skin: STONE }).box(3.5, 0.4, 3.5, 0xe0c79c, side * 13.6, 9.6, 0, { skin: STONE });
      s.box(28, 1.3, 0.6, SANDSTONE, side * 29.4, 0, 0, { skin: STONE }).box(28.4, 0.24, 0.9, TRIM, side * 29.4, 1.3, 0);
      s.bar([side * 7.6, 1, 2.6], [side * 8.8, 7.6, 2.6], 0.16, WHITE).bar([side * 7.8, 2.2, 2.6], [side * 8.04, 3.4, 2.6], 0.18, RED).bar([side * 8.3, 4.8, 2.6], [side * 8.52, 6, 2.6], 0.18, RED).box(0.5, 1.2, 0.5, YELLOW, side * 7.6, 0, 2.6);
      s.box(0.8, 0.3, 0.8, BULB, side * 10.6, 6.5, 0, { glow: 5 }).lamp(side * 9, 6, 0, 12).lamp(side * 14, 1, 5, 6, false);
    }
    s.box(30.4, 2.7, 3.1, NAVY, 0, 6.7, 0).box(33, 0.45, 5, WHITE, 0, 9.5, 0);
    s.ball(1.5, 0x3a6fa3, 0, 12.4, 0, { n: 22 }).add(new THREE.TorusGeometry(2.5, 0.12, 6, 56).rotateX(Math.PI / 2), ORANGE, 0, 12.4, 0, { turn: [0.35, 0, 0.35] }).drum(0.16, 0.5, 1.2, WHITE, 0, 9.9, 0, { n: 10 }).ball(0.22, BULB, 2.36, 13.2, 0.3, { glow: 4, n: 8 });
    s.box(4.6, 3.1, 4.2, WHITE, -19, 0, -1).box(4.7, 1.3, 4.3, 0x24313a, -19, 1.2, -1, { skin: PANE }).box(5.8, 0.4, 5.4, ORANGE, -19, 3.1, -1);
    return s;
  },

  // A board with a hall's name on it.
  signboard: () => site().box(8, 1.5, 0.5, 0x2e3a45, 0, 0.3, 0).box(8.6, 0.5, 0.9, TRIM, 0, -0.1, 0, { skin: STONE }).box(0.14, 1.5, 0.54, ORANGE, -3.86, 0.3, 0),

  // A street lamp, its arm out over the road in front.
  streetlamp: () => site().drum(0.07, 0.13, 8.6, 0x9aa1a5, 0, 0, 0, { n: 7 }).bar([0, 8.5, 0], [0, 8.95, 2], 0.1, 0x9aa1a5).box(0.34, 0.12, 0.9, BULB, 0, 8.86, 2.2, { glow: 6 }).lamp(0, 8.6, 2.2, 15),

  parkedcar() {
    const s = site();
    s.box(1.76, 0.5, 4.3, 0xffffff, 0, 0.32, 0, { skin: CAR });
    drawn(s, [[-1.95, 0], [1.05, 0], [0.3, 0.52], [-1.4, 0.52]], 1.5, 0x161c21, 0, 0.8, 0);
    drawn(s, [[-1.45, 0], [0.34, 0], [0.2, 0.06], [-1.3, 0.06]], 1.44, 0xffffff, 0, 1.31, 0, { skin: CAR });
    drawn(s, [[1, 0], [2.14, 0], [2.1, 0.12], [1.05, 0.2]], 1.7, 0xffffff, 0, 0.8, 0, { skin: CAR });
    for (const x of [-0.8, 0.8]) for (const z of [-1.32, 1.34]) lying(s, 0.32, 0.22, 0x151617, x, 0.32, z, 'x', { n: 10 });
    for (const x of [-0.62, 0.62]) s.box(0.36, 0.13, 0.04, 0xdfe6ea, x, 0.6, 2.15).box(0.32, 0.13, 0.04, 0x8c1f1a, x, 0.62, -2.15);
    return s;
  },

  // Ten metres of clipped hedge.
  hedge: () => site().box(10, 1, 1.1, LEAF, 0, -0.1, 0, { skin: MOSSY }),
};
