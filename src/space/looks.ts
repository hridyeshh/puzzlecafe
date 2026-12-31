// The two ships that stand on the station (station.ts), either to be taken. The third look there was, the wheel, became the
// station itself. In the ship's own frame: +z forward, metres, its skids 2.3 m under its middle, about 18 m long and 14 wide.
import * as THREE from 'three/webgpu';

/** Where a hull is cut across, nose to tail: z, half its width, its top, its bottom, and how far out the top stays high. */
export type Section = [z: number, half: number, top: number, low: number, shoulder: number];
export interface Paint {
  skin: THREE.Material;
  metal: THREE.Material;
  dark: THREE.Material;
  trim: THREE.Material;
  glass: THREE.Material;
}
export interface Look {
  name: string;
  note: string;
  /** What meets the air first: the glow of coming in is laid round it. */
  shell: Section[];
  /** Its sides are black too, not only its belly. */
  edge: boolean;
  /** Main engines: the middle of each slot, its width and its height. */
  engines: [x: number, y: number, z: number, wide: number, high: number][];
  /** The thrusters it lands on. */
  lifts: [x: number, y: number, z: number][];
  skids: [x: number, z: number][];
  build(add: (m: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number) => void, m: Paint): void;
}
type Point = [number, number, number];

/** A skin over sections: flat-bottomed with a sharp edge, or `square`, a box with its corners taken off. */
export function loft(sections: Section[], square = false): THREE.BufferGeometry {
  // Round each section: the bottom's middle, its corner, the edge, the top's shoulder, the top's middle, and back down the other side.
  const ring = ([z, w, top, low, s]: Section) => {
    const half: [number, number][] = square
      ? [[0, low], [w * 0.8, low], [w, low * 0.62], [w, top * 0.6], [w * s, top], [0, top]]
      : [[0, low], [w * 0.7, low * 0.92], [w, low * 0.12], [w * 0.985, top * 0.14], [w * s, top * 0.93], [0, top]];
    return [...half, ...half.slice(1, -1).reverse().map(([x, y]): [number, number] => [-x, y])].map(([x, y]) => new THREE.Vector3(x, y, z));
  };
  const rings = sections.map(ring);
  const out: number[] = [];
  const tri = (...p: THREE.Vector3[]) => p.forEach((v) => out.push(v.x, v.y, v.z));
  const n = rings[0].length;
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [rings[k][i], rings[k][(i + 1) % n], rings[k + 1][(i + 1) % n], rings[k + 1][i]];
    tri(a, c, b);
    tri(a, d, c);
  }
  for (const [r, flip] of [[rings[0], false], [rings.at(-1)!, true]] as const) for (let i = 1; i + 1 < n; i++) tri(...(flip ? [r[0], r[i + 1], r[i]] : [r[0], r[i], r[i + 1]]));
  return flat(out);
}
function flat(at: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  return g;
}
/** A flat pane through its corners, `out` m proud of them, on this side or (x < 0) its mirror on the other. */
function pane(p: Point[], side: number, out = 0.02): THREE.BufferGeometry {
  const v = (side > 0 ? p : p.map(([a, b, c]): Point => [-a, b, c]).reverse()).map((q) => new THREE.Vector3(...q));
  const normal = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
  v.forEach((q) => q.addScaledVector(normal, out));
  return flat((v.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]).flatMap((i) => v[i].toArray()));
}
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

const HAMSA: Section[] = [
  [9.3, 0.7, 0.12, -0.2, 0.5], [7.6, 1.95, 0.72, -0.42, 0.5], [5.2, 3.1, 1.32, -0.66, 0.46], [2, 4.3, 1.78, -0.86, 0.5], [-2, 5.5, 1.9, -0.95, 0.52], [-5.6, 6.5, 1.78, -0.9, 0.55], [-7.6, 6.7, 1.52, -0.72, 0.56], [-8.7, 5.5, 1.2, -0.5, 0.58],
];
/** The canopy over the nose: five panes and the hood behind them, `wide` across and moved by (y, z). */
function canopy(add: Parameters<Look['build']>[0], m: Paint, wide = 1, y = 0, z = 0) {
  const [f, s, r] = [6.7 + z, 4.75 + z, 3.7 + z]; // z of the screen's foot, its top, and the hood's end
  const p = (x: number, h: number, d: number): Point => [x * wide, h + y, d];
  for (const side of [-1, 1]) {
    add(m.glass, pane([p(0, 0.98, f), p(0.95, 0.9, f - 0.12), p(0.72, 1.82, s), p(0, 1.88, s)], side), 0, 0, 0);
    add(m.glass, pane([p(0.95, 0.9, f - 0.12), p(1.7, 0.98, s - 0.5), p(1.16, 1.78, s - 0.55), p(0.72, 1.82, s)], side), 0, 0, 0);
    add(m.trim, pane([p(0, 1.88, s), p(0.72, 1.82, s), p(1.16, 1.78, s - 0.55), p(1.2, 1.76, r)], side, 0.01), 0, 0, 0);
    add(m.trim, pane([p(0, 1.88, s), p(1.2, 1.76, r), p(0, 1.86, r)], side, 0.01), 0, 0, 0);
    add(m.glass, pane([p(1.7, 0.98, s - 0.5), p(1.75, 1.2, r), p(1.2, 1.76, r), p(1.16, 1.78, s - 0.55)], side), 0, 0, 0);
  }
}

export const LOOKS: Look[] = [
  {
    // The swan: one broad flat wedge, all of it wing. White above, black below.
    name: 'Hamsa',
    note: 'The swan: one flat wedge, all of it wing.',
    shell: HAMSA,
    edge: true,
    engines: [[2.35, 0.35, -9.22, 3, 0.82], [-2.35, 0.35, -9.22, 3, 0.82]],
    lifts: [[1.7, -0.78, 3.1], [-1.7, -0.78, 3.1], [3.9, -0.86, -4.6], [-3.9, -0.86, -4.6]],
    skids: [[0, 5.4], [-3.3, -3.6], [3.3, -3.6]],
    build(add, m) {
      add(m.skin, loft(HAMSA), 0, 0, 0);
      canopy(add, m);
      for (const x of [-1, 1]) {
        const fin = new THREE.Shape().moveTo(-7.9, 0).lineTo(-3.6, 0).lineTo(-6.3, 2.5).lineTo(-8.5, 2.5); // canted out
        add(m.skin, new THREE.ExtrudeGeometry(fin, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }).rotateY(-Math.PI / 2).rotateZ(-0.42 * x), 5.25 * x, 0.42, 0);
        for (const [px, py, pz] of [[1.72, 0.42, 7.5], [6.35, 0.5, -6.4]]) add(m.dark, box(0.24, 0.24, 0.62), px * x, py, pz); // steering jets
      }
      add(m.dark, box(1.5, 0.2, 7.4), 0, 1.86, -2.2); // the spine
      for (let z = -5.4; z < 1.2; z += 0.95) add(m.metal, box(1.1, 0.1, 0.34), 0, 2, z);
    },
  },
  {
    // The carrier: a blunt box of a hull between four engines on arms, with its load strapped to its sides.
    name: 'Garuda',
    note: 'The carrier: four engines on arms, and its load strapped to its sides.',
    shell: [[8, 1.8, 0.9, -0.9, 0.6], [6.6, 5.6, 1.5, -1, 0.7], [3, 6.7, 1.7, -1.1, 0.7], [-5, 6.7, 1.7, -1.1, 0.7], [-7.8, 5.9, 1.4, -0.9, 0.7]],
    edge: false,
    engines: [[5.4, 0.35, -8.05, 1.5, 1.2], [-5.4, 0.35, -8.05, 1.5, 1.2], [1.15, 0.7, -8.3, 1.6, 1.3], [-1.15, 0.7, -8.3, 1.6, 1.3]],
    lifts: [[5.4, -0.86, 3.6], [-5.4, -0.86, 3.6], [5.4, -0.86, -4.9], [-5.4, -0.86, -4.9]],
    skids: [[5.4, 5.2], [-5.4, 5.2], [5.4, -3.2], [-5.4, -3.2]],
    build(add, m) {
      add(m.skin, loft([[8.3, 1.5, 0.35, -0.85, 0.8], [7.7, 2.05, 0.8, -1.05, 0.8], [5.7, 2.45, 2.25, -1.15, 0.74], [4.7, 2.55, 2.55, -1.15, 0.74], [-6.4, 2.55, 2.55, -1.15, 0.74], [-7.9, 2.1, 1.9, -0.8, 0.74]], true), 0, 0, 0);
      for (const x of [-1, 1]) {
        // Its face: a high windscreen in two rows, and a pane in each cheek.
        add(m.glass, pane([[0.08, 1.02, 7.44], [1.52, 1.02, 7.44], [1.62, 1.6, 6.63], [0.08, 1.6, 6.63]], x, 0.04), 0, 0, 0);
        add(m.glass, pane([[0.08, 1.72, 6.46], [1.64, 1.72, 6.46], [1.72, 2.16, 5.84], [0.08, 2.16, 5.84]], x, 0.04), 0, 0, 0);
        add(m.glass, pane([[2.52, 0.5, 6], [2.56, 0.5, 4.9], [2.56, 1.3, 4.9], [2.48, 1.2, 5.75]], x, 0.03), 0, 0, 0);
        // The arms: a thick stub to each engine, a strut under it, and a walkway between the engines.
        for (const z of [3.4, -5]) {
          add(m.skin, box(2.4, 0.5, 2.5), 3.5 * x, 0.75, z);
          add(m.metal, new THREE.CylinderGeometry(0.1, 0.1, 2.3, 8).rotateZ(1.2 * x), 3.4 * x, 0.1, z + 0.9);
          add(m.metal, new THREE.CylinderGeometry(0.1, 0.1, 2.3, 8).rotateZ(1.2 * x), 3.4 * x, 0.1, z - 0.9);
        }
        add(m.metal, box(0.34, 0.3, 5), 5.4 * x, 0.55, -0.7);
        // The engines' housings, with a cooling grille on each.
        for (const z of [3.6, -5]) {
          add(m.skin, loft([[2.9, 0.75, 0.5, -0.5, 0.8], [2.2, 1.2, 1.1, -1.1, 0.8], [-2, 1.2, 1.1, -1.1, 0.8], [-2.6, 0.95, 0.85, -0.85, 0.8]], true), 5.4 * x, 0.35, z);
          for (let i = 0; i < 5; i++) add(m.dark, box(1.3, 0.08, 0.16), 5.4 * x, 1.48, z - 1.3 + i * 0.36);
          add(m.dark, box(0.1, 0.5, 1.7), 6.62 * x, 0.4, z + 0.2);
        }
        // What it carries: three boxes a side, strapped on.
        for (const [i, z] of [1.15, -0.8, -2.75].entries()) {
          add(i === 1 ? m.trim : m.skin, loft([[0.9, 0.72, 0.85, -0.85, 0.86], [-0.9, 0.72, 0.85, -0.85, 0.86]], true), 3.36 * x, 1.05, z);
          add(m.dark, box(0.06, 1.74, 0.12), 4.1 * x, 1.05, z);
        }
        for (const z of [-7.2, 6.8]) add(m.dark, box(0.3, 0.3, 0.5), 2.3 * x, 0.1, z); // steering jets
      }
      // On its back: the ring it docks by, ribs, a dish.
      add(m.metal, new THREE.TorusGeometry(0.95, 0.16, 8, 28).rotateX(Math.PI / 2), 0, 2.74, 2.7);
      add(m.dark, new THREE.CylinderGeometry(0.9, 0.98, 0.26, 28), 0, 2.64, 2.7);
      for (let z = -5.9; z < 1; z += 1.15) add(m.metal, box(3.3, 0.12, 0.22), 0, 2.6, z);
      add(m.dark, box(0.5, 0.2, 6.6), 0, 2.64, -2.6);
    },
  },
];
