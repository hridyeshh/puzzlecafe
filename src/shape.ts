// Building the shapes of the country's pieces (pieces.ts): simple solids in flat colours, merged into one geometry whose
// vertices say what each face is made of. The one shader that draws them all is in things.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** What a face is made of (`skin.y`): 0 plain paint or plaster; n + 1 the ground texture n (groundmaps.ts); or one of these. */
export const PLAIN = 0;
export const TIN = 20; // corrugated sheet
export const PLANK = 21;
export const BRICK = 22;
export const PANE = 23; // window glass, some of it lit at night
export const WEAVE = 24; // a rope bed's webbing
export const SCREEN = 25; // a cinema screen, a film on it at night
export const SOLAR = 26; // a solar panel's cells
export const WATER = 27; // still water
export const SUNLIT = 28; // shining by day, with sunlight sent to it
/** The walls of a big building, storeys of 3.9 m from the piece's foot and bays of 3.3 m from its middle: windows, their
 * blinds and the rooms lit at night, and a flat roof on top. */
export const GLASS = 40; // glass from floor to ceiling, a panel at each floor's edge
export const RIBBON = 41; // a strip of windows along each floor
export const FINS = 42; // tall narrow ones between fins
export const JAALI = 43; // a pierced screen
export const CLAD = 44; // ribbed metal sheet, no windows
export const PANELS = 45; // panels, a window in each
export const STOREY = 3.9;
/** Colours picked by the piece's own number from a set of six (COLOURS). */
export const PAINT = 30; // a lorry's, a shutter's
export const CLOTH = 31; // awnings, washing
export const HIDE = 32; // cattle
export const CAR = 33; // a parked car's
/** Added to a skin: how the vertex moves. */
export const FLUTTER = 100; // blown about, by its `glow`
export const SPIN = 200; // turning about the piece's own z
export const WIRE = 300; // stretched along z by the piece's size, and leaning up or down with it
export const SOME = 400; // only on a piece whose number is under 0.2 (as are its lamps, if they light `only` the ground)
export const SHY = 500; // a bird: it takes wing when the camera comes near (`glow` 1: a wing, folded until then)
export const RIDE = 600; // to and fro along a cable's span (WIRE), starting the way of its `glow` (1 or -1)
export const DRIFT = 700; // in the air, slowly round over its place
export const VAST = 800; // a rock as big as a hill: its texture ten times as large
export const AFLOAT = 900; // a boat on the sea: it heaves and rolls, and goes round its course (things.ts)

export const COLOURS: number[][] = [
  [0xc8662b, 0x2f5f8c, 0x3c6f4a, 0x9c3128, 0xd0a03a, 0x3a7f86],
  [0xb8483a, 0x2f6f9c, 0xd9a83e, 0xe6e0d2, 0x4d8a63, 0xa84f7c],
  [0xddd5c6, 0xa9825c, 0x5a4433, 0xc6b8a2, 0x3b332d, 0xb9977a],
  [0xe8e6e0, 0xb4b8ba, 0x5b6066, 0x8c2f2a, 0x2b4a73, 0x2a2c2f],
];

export interface Look {
  hue?: (x: number, y: number, z: number, up: number) => number; // its colour from place to place, in place of the one given; `up`: 1 where it faces the sky
  skin?: number;
  glow?: number | ((x: number, y: number, z: number) => number); // how brightly it shines at night; for what flutters, how freely (0–1)
  turn?: [x: number, y: number, z: number]; // radians, about its own middle, before it is put in place
  scale?: [number, number, number];
  both?: boolean; // seen from both sides
  n?: number; // sides of what is round
}

const V = THREE.Vector3;

/** A lamp: where it hangs, how strong it is (1: a bare bulb over a table), and whether it lights the ground under it, or `only` that. */
export type Lamp = [x: number, y: number, z: number, power: number, pool?: boolean | 'only'];
/** A light seen from miles off at night: where, its colour, its size (m), and whether it sweeps round (a lighthouse) or goes with a boat; it blinks if neither. */
export type Beacon = [x: number, y: number, z: number, hex: number, size: number, sweep?: boolean | 'afloat'];
/** Where smoke or steam comes out, and how wide (m). */
export type Vent = [x: number, y: number, z: number, size: number];

export class Shape {
  parts: THREE.BufferGeometry[] = [];
  lamps: Lamp[] = [];
  beacons: Beacon[] = [];
  vents: Vent[] = [];
  fine = 1.3; // m: the longest edge of a face near a lamp, so the light can fall off across it; further than 5 m off, longer in proportion
  /** Light falls from here on the rest of the shape after dark, and in a pool on the ground (things.ts). */
  lamp(...l: Lamp): this {
    this.lamps.push(l);
    return this;
  }
  beacon(...b: Beacon): this {
    this.beacons.push(b);
    return this;
  }
  vent(...v: Vent): this {
    this.vents.push(v);
    return this;
  }
  /** Any geometry, its middle (as it was made) put at (x, y, z). */
  add(geometry: THREE.BufferGeometry, hex: number, x: number, y: number, z: number, { skin = PLAIN, glow = 0, turn, scale, both, hue }: Look = {}): this {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (scale) g.scale(...scale);
    if (turn) g.rotateX(turn[0]).rotateZ(turn[2]).rotateY(turn[1]);
    g.translate(x, y, z);
    if (both) {
      const back = g.clone();
      for (const name of ['position', 'normal']) {
        const a = back.getAttribute(name) as THREE.BufferAttribute;
        for (let i = 0; i < a.count; i += 3) {
          const [p, q] = [new V().fromBufferAttribute(a, i + 1), new V().fromBufferAttribute(a, i + 2)];
          a.setXYZ(i + 1, q.x, q.y, q.z);
          a.setXYZ(i + 2, p.x, p.y, p.z);
        }
        if (name === 'normal') for (let i = 0; i < a.array.length; i++) a.array[i] *= -1;
      }
      for (const o of [g, back]) o.deleteAttribute('uv');
      g = mergeGeometries([g, back]);
    }
    const p = g.getAttribute('position');
    const up = g.getAttribute('normal');
    const c = new THREE.Color(hex);
    const colour = new Float32Array(p.count * 3);
    const made = new Float32Array(p.count * 2);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    for (let i = 0; i < p.count; i++) {
      const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
      const shade = 0.82 + (0.18 * (py - min.y)) / Math.max(0.4, max.y - min.y); // a little darker toward its foot
      if (hue) c.set(hue(px, py, pz, up.getY(i)));
      colour.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
      made.set([typeof glow === 'number' ? glow : glow(px, py, pz), skin], i * 2);
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    g.setAttribute('skin', new THREE.BufferAttribute(made, 2));
    this.parts.push(g);
    return this;
  }
  /** A box standing on (x, y, z). */
  box(w: number, h: number, d: number, hex: number, x: number, y: number, z: number, look?: Look) {
    return this.add(new THREE.BoxGeometry(w, h, d), hex, x, y + h / 2, z, look);
  }
  /** A post or a drum standing on (x, y, z), `top` and `foot` its radii. */
  drum(top: number, foot: number, h: number, hex: number, x: number, y: number, z: number, look: Look = {}) {
    return this.add(new THREE.CylinderGeometry(top, foot, h, look.n ?? 8), hex, x, y + h / 2, z, look);
  }
  ball(r: number, hex: number, x: number, y: number, z: number, look: Look = {}) {
    const n = look.n ?? 10;
    return this.add(new THREE.SphereGeometry(r, n, Math.max(4, n >> 1)), hex, x, y, z, look);
  }
  /** The upper half of a ball: a dome standing on (x, y, z), `tall` times as high as it is wide across its half. */
  dome(r: number, tall: number, hex: number, x: number, y: number, z: number, look: Look = {}) {
    const n = look.n ?? 14;
    return this.add(new THREE.SphereGeometry(r, n, Math.max(4, n >> 1), 0, Math.PI * 2, 0, Math.PI / 2).scale(1, tall, 1), hex, x, y, z, look);
  }
  /** Turned on a wheel from [radius, height] points, standing on (x, y, z). */
  turned(profile: [number, number][], hex: number, x: number, y: number, z: number, look: Look = {}) {
    return this.add(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), look.n ?? 12), hex, x, y, z, look);
  }
  /** A square bar from a to b, `w` thick. */
  bar(a: [number, number, number], b: [number, number, number], w: number, hex: number, look: Look = {}) {
    const [p, q] = [new V(...a), new V(...b)];
    const g = new THREE.BoxGeometry(w, w, p.distanceTo(q));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 0, 1), q.clone().sub(p).normalize()));
    return this.add(g, hex, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, look);
  }
  /** A line hung from a to b, sagging `sag` m in the middle. */
  line(a: [number, number, number], b: [number, number, number], sag: number, w: number, hex: number, n = 8, look?: Look) {
    const at = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) this.bar(at(i / n), at((i + 1) / n), w, hex, look);
    return at;
  }
  /** Cloth or sheet, w by d, its middle at (x, y, z), sagging `sag` m there; seen from both sides. */
  sheet(w: number, d: number, sag: number, hex: number, x: number, y: number, z: number, look: Look = {}) {
    const g = new THREE.PlaneGeometry(w, d, sag ? 6 : 1, sag ? 4 : 1).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; sag && i < p.count; i++) p.setY(i, -sag * (1 - (2 * p.getX(i)) ** 2 / w ** 2) * (1 - (2 * p.getZ(i)) ** 2 / d ** 2));
    g.computeVertexNormals();
    return this.add(g, hex, x, y, z, { ...look, both: true });
  }
  /** A flat outline (x, y points, counter-clockwise), `deep` m thick, its front toward +z at z. */
  slab(outline: [number, number][], deep: number, hex: number, x: number, y: number, z: number, look?: Look) {
    const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
    return this.add(new THREE.ExtrudeGeometry(shape, { depth: deep, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -deep), hex, x, y, z, look);
  }
  /** Another shape's parts, turned by `yaw` and put at (x, y, z). */
  with(other: Shape, x: number, y: number, z: number, yaw = 0, size = 1) {
    for (const g of other.parts) this.parts.push(g.clone().scale(size, size, size).rotateY(yaw).translate(x, y, z));
    return this;
  }
  geometry(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts);
    const lamps = this.lamps.filter((l) => l[4] !== 'only');
    return lamps.length ? lamplit(g, lamps, this.fine) : g;
  }
}

/** What `lamps` throw on each vertex that has no light of its own, as a glow below 0; faces near them are cut to `fine` m, those further off less. */
function lamplit(g: THREE.BufferGeometry, lamps: Lamp[], fine: number): THREE.BufferGeometry {
  const names = ['position', 'normal', 'color', 'skin'];
  const from = names.map((n) => g.getAttribute(n) as THREE.BufferAttribute);
  const sizes = from.map((a) => a.itemSize);
  const out: number[][] = names.map(() => []);
  type Vertex = number[][]; // per attribute
  const reach = (v: Vertex) => Math.min(...lamps.map(([x, y, z, p]) => Math.hypot(v[0][0] - x, v[0][1] - y, v[0][2] - z) / Math.sqrt(p)));
  const off = (v: Vertex) => Math.min(...lamps.map(([x, y, z]) => Math.hypot(v[0][0] - x, v[0][1] - y, v[0][2] - z)));
  const cut = (t: Vertex[]) => {
    const long = (i: number) => Math.hypot(...[0, 1, 2].map((k) => t[i][0][k] - t[(i + 1) % 3][0][k]));
    const [a, b, c] = [long(0), long(1), long(2)];
    const i = a >= b && a >= c ? 0 : b >= c ? 1 : 2;
    const plain = t.every((v) => v[3][0] === 0 && v[3][1] < 100);
    if (plain && Math.max(a, b, c) > fine * Math.max(1, Math.min(...t.map(off)) / 5) && Math.min(...t.map(reach)) < 6 + Math.max(a, b, c) / 2) {
      const [p, q, r] = [t[i], t[(i + 1) % 3], t[(i + 2) % 3]];
      const m = p.map((v, n) => v.map((x, k) => (x + q[n][k]) / 2));
      cut([p, m, r]);
      cut([m, q, r]);
      return;
    }
    for (const v of t) {
      let light = 0;
      for (const [x, y, z, p] of plain ? lamps : []) {
        const to = [x - v[0][0], y - v[0][1], z - v[0][2]];
        const d = Math.hypot(...to) || 1;
        light += (p * Math.max(0.12, (to[0] * v[1][0] + to[1] * v[1][1] + to[2] * v[1][2]) / d)) / (1 + d * d * 0.3);
      }
      v.forEach((x, n) => out[n].push(...(n === 3 && plain ? [-light, x[1]] : x)));
    }
  };
  for (let i = 0; i < from[0].count; i += 3) cut([0, 1, 2].map((k) => from.map((a, n) => Array.from({ length: sizes[n] }, (_, c) => a.getComponent(i + k, c)))));
  const lit = new THREE.BufferGeometry();
  names.forEach((n, i) => lit.setAttribute(n, new THREE.Float32BufferAttribute(out[i], sizes[i])));
  return lit;
}

/** The outline of an arch w wide and h high: straight up to its springing, then a pointed or a round head. */
export function arch(w: number, h: number, pointed = true): [number, number][] {
  const out: [number, number][] = [[-w / 2, 0], [w / 2, 0]];
  const spring = h - w * (pointed ? 0.62 : 0.5);
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    if (pointed) {
      // Two arcs meeting in a point.
      const s = t <= 0.5 ? 1 : -1;
      const u = t <= 0.5 ? t * 2 : (1 - t) * 2;
      out.push([s * (w / 2) * Math.cos((u * Math.PI) / 2) ** 0.8, spring + (h - spring) * Math.sin((u * Math.PI) / 2) ** 0.92]);
    } else out.push([(w / 2) * Math.cos(t * Math.PI), spring + (w / 2) * Math.sin(t * Math.PI)]);
  }
  return out;
}

/** A small domed pavilion on four posts: r m from its middle to its posts. */
export function pavilion(r: number, hex: number, skin: number): Shape {
  const s = new Shape();
  s.box(r * 2.7, r * 0.22, r * 2.7, hex, 0, 0, 0, { skin });
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.drum(r * 0.12, r * 0.15, r * 1.7, hex, x * r, r * 0.22, z * r, { skin });
  s.box(r * 2.9, r * 0.16, r * 2.9, hex, 0, r * 1.92, 0, { skin });
  s.dome(r * 1.15, 0.95, hex, 0, r * 2.08, 0, { skin });
  return s.drum(0.02, r * 0.09, r * 0.55, 0xc9962e, 0, r * 3.1, 0, { n: 6 });
}
