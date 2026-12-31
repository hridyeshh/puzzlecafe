// Chakra, drawn (its numbers are in chakra.ts): eight rooms in a wheel that turns, four lifts and twenty spokes to its hub, and
// on the hub, which does not turn, the deck of the two ships and wings that catch the light. In its own frame: +y its axis.
import * as THREE from 'three/webgpu';
import { float, floor, fract, fwidth, max, mix, mx_noise_float, normalLocal, positionLocal, smoothstep, step, uv, vec2, vec3 } from 'three/tsl';
import { kit } from '../props.ts';
import { DECK, PADS } from './chakra.ts';

type Cut = [r: number, y: number][];
const TURN = Math.PI * 2;
const [LONG, HIGH] = [4.2, 2.9]; // m: a plate of its skin

/** A cut (its corners as r from the axis and y, inside on the left) carried round the axis: `stops` say how far round, and how
 * wide it is there. `soft`: rounded from side to side. `open`: a line of corners, not a loop. Its coat is in metres, near
 * enough: a whole number of plates goes on each side and all the way round. */
function sweep(cut: Cut, stops: [angle: number, wide: number][], soft = false, open = false): THREE.BufferGeometry {
  const [at, normal, coat]: number[][] = [[], [], []];
  const n = cut.length;
  const sides = open ? n - 1 : n;
  const mid = [0, 1].map((k) => (Math.min(...cut.map((p) => p[k])) + Math.max(...cut.map((p) => p[k]))) / 2);
  const wide = Math.max(1, Math.round((TURN * Math.max(...cut.map((p) => p[0]))) / LONG)) * (LONG / TURN);
  const out: [number, number][] = [];
  const far = [0];
  for (let i = 0; i < sides; i++) {
    const [p, q] = [cut[i], cut[(i + 1) % n]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    out.push([(q[1] - p[1]) / l, (p[0] - q[0]) / l]);
    far.push(far[i] + Math.max(1, Math.round(l / HIGH)) * HIGH);
  }
  const corner = (i: number): [number, number] => {
    const [a, b] = [out[open ? Math.max(0, i - 1) : (i - 1 + n) % n], out[open ? Math.min(sides - 1, i) : i % n]];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  const turned = (r: number, y: number, a: number) => new THREE.Vector3(r * Math.sin(a), y, r * Math.cos(a));
  const point = (i: number, [a, s]: [number, number]) => turned(mid[0] + (cut[i % n][0] - mid[0]) * s, mid[1] + (cut[i % n][1] - mid[1]) * s, a);
  const put = (p: THREE.Vector3[], m: THREE.Vector3[], c: [number, number][]) => {
    for (const v of p) at.push(v.x, v.y, v.z);
    for (const v of m) normal.push(v.x, v.y, v.z);
    for (const v of c) coat.push(...v);
  };
  const flat = (p: THREE.Vector3[]) => Array<THREE.Vector3>(3).fill(p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize());
  for (let k = 0; k + 1 < stops.length; k++) {
    const [s, t] = [stops[k], stops[k + 1]];
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [point(i, s), point(i, t), point(i + 1, t), point(i + 1, s)];
      const [u, v] = [s[0] * wide, t[0] * wide];
      const [n0, n1] = soft ? [corner(i), corner(i + 1)] : [out[i], out[i]];
      const tilt = (m: [number, number], x: number) => turned(m[0], m[1], x);
      const even = s[1] === t[1];
      if (a.distanceToSquared(d) + b.distanceToSquared(c) < 1e-9) continue;
      put([a, b, c], even ? [tilt(n0, s[0]), tilt(n0, t[0]), tilt(n1, t[0])] : flat([a, b, c]), [[u, far[i]], [v, far[i]], [v, far[i + 1]]]);
      put([a, c, d], even ? [tilt(n0, s[0]), tilt(n1, t[0]), tilt(n1, s[0])] : flat([a, c, d]), [[u, far[i]], [v, far[i + 1]], [u, far[i + 1]]]);
    }
  }
  if (!open && stops.at(-1)![0] - stops[0][0] < TURN - 1e-6)
    for (const [stop, last] of [[stops[0], false], [stops.at(-1)!, true]] as const)
      for (let i = 1; i + 1 < n; i++) {
        const order = last ? [0, i + 1, i] : [0, i, i + 1];
        const p = order.map((j) => point(j, stop));
        put(p, flat(p), order.map((j) => cut[j]));
      }
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', at, 3], ['normal', normal, 3], ['uv', coat, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  return g;
}
const all = (steps: number): [number, number][] => Array.from({ length: steps + 1 }, (_, i) => [(i * TURN) / steps, 1]);
const from = (a: number, b: number, steps: number, wide = 1): [number, number][] => Array.from({ length: steps + 1 }, (_, i) => [a + ((b - a) * i) / steps, wide]);
const disc = (r: number, y: number, wide: number, n: number): Cut => Array.from({ length: n }, (_, i) => [r + wide * Math.cos((i * TURN) / n), y + wide * Math.sin((i * TURN) / n)]);
/** The same on the other side of the wheel. */
const under = (cut: Cut): Cut => cut.map(([r, y]): [number, number] => [r, -y]).reverse();
/** A pipe along +z, its coat in metres. */
function pipe(r0: number, r1: number, a: number, b: number, n = 16) {
  const g = new THREE.CylinderGeometry(r1, r0, b - a, n, 1).rotateX(Math.PI / 2).translate(0, 0, (a + b) / 2);
  const c = g.getAttribute('uv');
  for (let i = 0; i < c.count; i++) c.setXY(i, c.getX(i) * TURN * r1, c.getY(i) * (b - a));
  return g;
}
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

const luckOf = (id: THREE.Node<'vec2'>) => fract(id.x.mul(12.9898).add(id.y.mul(78.233)).sin().mul(43758.5453));
/** White plates, each a little different, some of them in halves: their joints are lost in the distance before they can shimmer. */
function plates() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.05 });
  const c = uv().div(vec2(LONG, HIGH)).toVar();
  const px = fwidth(c).toVar();
  const id = floor(c).toVar();
  const luck = luckOf(id).toVar();
  const q = fract(c).toVar();
  const e = q.sub(0.5).abs().toVar();
  const joint = (d: THREE.Node<'float'>, w: THREE.Node<'float'>, wide: number) => smoothstep(w.add(wide), float(wide * 0.6), d);
  const halved = max(joint(e.x, px.x, 0.003).mul(step(0.62, luck)), joint(q.y.sub(0.36).abs(), px.y, 0.004).mul(step(luck, 0.3))).mul(0.6);
  const seams = max(max(joint(float(0.5).sub(e.x), px.x, 0.0045), joint(float(0.5).sub(e.y), px.y, 0.0065)), halved).mul(smoothstep(0.4, 0.08, max(px.x, px.y)));
  const wear = mx_noise_float(vec3(uv().x.mul(0.06), uv().y.mul(0.3), 3)).mul(0.5).add(0.5);
  const tint = mix(vec3(0.79, 0.79, 0.785), vec3(0.8, 0.775, 0.73), step(0.8, luckOf(id.add(7))));
  m.colorNode = mix(tint.mul(luck.mul(0.07).add(0.93)).mul(wear.mul(0.16).add(0.85)).mul(mix(float(1), float(0.72), step(0.94, luck))), vec3(0.07), seams.mul(0.62));
  m.roughnessNode = luck.mul(0.16).add(0.46);
  return m;
}
/** Where heat goes out: fins across a dark sheet. */
function fins() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.3 });
  const c = uv().x.div(0.62).toVar();
  const w = fwidth(c).toVar();
  const fin = smoothstep(w.add(0.17), 0.14, fract(c).sub(0.5).abs());
  m.colorNode = mix(vec3(0.02, 0.021, 0.024), vec3(0.3, 0.31, 0.32), mix(fin, float(0.3), smoothstep(0.25, 0.7, w)));
  return m;
}
/** Windows: each has its number in its coat (u), and most have somebody at home. */
function windows() {
  const m = new THREE.MeshStandardNodeMaterial({ color: 0x06080b });
  const id = floor(uv().x).toVar();
  const q = vec2(fract(uv().x), uv().y).sub(0.5).abs().toVar();
  const pane = smoothstep(0.43, 0.4, q.x).mul(smoothstep(0.41, 0.37, q.y)).toVar();
  const luck = luckOf(vec2(id, 3)).toVar();
  const warm = mix(vec3(1, 0.7, 0.4), vec3(0.75, 0.88, 1), step(0.82, luckOf(vec2(id, 8))));
  m.emissiveNode = warm.mul(step(0.26, luck)).mul(luck.mul(0.7).add(0.4)).mul(uv().y.mul(0.5).add(0.6)).mul(pane).mul(1.25);
  m.roughnessNode = mix(float(0.55), float(0.08), pane);
  return m;
}
/** The deck: dark, rough, burnt under the engines, with what a pilot needs painted on it. */
function decking() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.86 });
  const p = positionLocal.xz.toVar();
  const side = step(0, p.x).toVar(); // 1: the second pad
  const q = vec2(p.x.sub(mix(float(PADS[0]), float(PADS[1]), side)), p.y).toVar();
  const r = q.length().toVar();
  const soft = max(fwidth(r), 0.02).toVar();
  const line = (d: THREE.Node<'float'>, wide: number) => smoothstep(soft.add(wide), float(wide), d.abs());
  const round = line(r.sub(7.7), 0.13);
  const cross = line(q.x, 0.1).mul(step(2.4, r)).mul(step(r, 7.7)).add(line(q.y, 0.1).mul(step(5.9, r)).mul(step(r, 7.7)));
  // As many bars before it as its number.
  const bars = line(q.x.abs().sub(side.mul(0.42)), 0.16).mul(step(8, q.y)).mul(step(q.y, 9.05));
  const plate = max(smoothstep(0.482, 0.496, fract(p.x.div(1.6)).sub(0.5).abs()), smoothstep(0.482, 0.496, fract(p.y.div(1.6)).sub(0.5).abs())).mul(smoothstep(0.12, 0.03, soft));
  const burn = smoothstep(6.6, 1, r.add(mx_noise_float(vec3(q.mul(0.9), side)).mul(2.4)));
  const grain = mx_noise_float(vec3(p.mul(0.7), 1)).mul(0.5).add(0.5);
  const floorColor = vec3(0.17, 0.18, 0.195).mul(grain.mul(0.35).add(0.8)).mul(plate.mul(0.6).oneMinus()).mul(burn.mul(0.55).oneMinus());
  const top = step(0.5, normalLocal.y);
  const paint = vec3(0.82, 0.8, 0.74).mul(grain.mul(0.3).add(0.7));
  m.colorNode = mix(mix(floorColor, paint, max(round, max(cross, bars)).min(1).mul(top).mul(step(r, 9.3)).mul(0.9)), vec3(0.85, 0.52, 0.08), line(r.sub(9.1), 0.1).mul(top));
  return m;
}
/** Cells that turn light into power; their backs are white. */
function cells() {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.25 });
  const c = uv().mul(vec2(6, 8)).toVar();
  const px = fwidth(c);
  const e = fract(c).sub(0.5).abs();
  const wire = max(smoothstep(0.465, 0.49, e.x), smoothstep(0.465, 0.49, e.y)).mul(smoothstep(0.5, 0.12, max(px.x, px.y)));
  const edge = uv().sub(0.5).abs();
  const rim = max(step(0.485, edge.x), step(0.49, edge.y));
  const blue = vec3(0.012, 0.028, 0.105).mul(luckOf(floor(c)).mul(0.5).add(0.75));
  const top = step(0.5, normalLocal.y);
  m.colorNode = mix(vec3(0.62, 0.6, 0.55), mix(blue, vec3(0.42, 0.44, 0.47), max(wire.mul(0.6), rim)), top);
  m.roughnessNode = mix(float(0.7), float(0.24), top);
  return m;
}

export function createStation() {
  const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color, roughness, metalness });
  const lamp = (r: number, g: number, b: number) => {
    const m = std(0x222222, 0.6);
    m.emissiveNode = vec3(r, g, b);
    return m;
  };
  const [skin, glass, deck, sheet, fin] = [plates(), windows(), decking(), cells(), fins()];
  const [dark, metal, navy, foil, dome] = [std(0x17191d, 0.62, 0.3), std(0x7d8288, 0.42, 0.6), std(0x1b2a66, 0.46, 0.35), std(0xc08a3c, 0.34, 0.55), std(0x07090c, 0.07, 0.1)];
  dome.emissiveNode = vec3(1, 0.72, 0.42).mul(smoothstep(DECK + 5, DECK + 3.2, positionLocal.y).mul(0.4).add(0.03));
  const [light, red, green] = [lamp(3.4, 3.1, 2.5), lamp(5, 0.25, 0.15), lamp(0.2, 4, 0.9)];
  const [w, s] = [kit(), kit()]; // what turns, and what stands still
  let panes = 0;
  /** A window `wide` by `high`, lying flat with its outside up. */
  const pane = (wide: number, high: number) => {
    const g = new THREE.PlaneGeometry(wide, high).rotateX(-Math.PI / 2);
    const c = g.getAttribute('uv');
    const id = panes++;
    for (let i = 0; i < c.count; i++) c.setX(i, id + 0.001 + c.getX(i) * 0.998);
    return g;
  };

  // ---------- the wheel

  const [IN, OUT, HALF, CUT] = [59.4, 68, 7.5, 1.5];
  const room: Cut = [[IN + CUT, -HALF], [OUT - CUT, -HALF], [OUT, CUT - HALF], [OUT, HALF - CUT], [OUT - CUT, HALF], [IN + CUT, HALF], [IN, HALF - CUT], [IN, CUT - HALF]];
  const parts: [THREE.Material, THREE.BufferGeometry][] = [[skin, sweep(room, [[-0.3, 0.8], ...from(-0.274, 0.274, 12), [0.3, 0.8]])]];
  for (const a of [-0.268, -0.09, 0.09, 0.268]) parts.push([metal, sweep(room, from(a - 0.0035, a + 0.0035, 1, 1.022))]);
  const [sink, strip, rail]: Cut[] = [[[62.35, HALF - 0.2], [65.05, HALF - 0.2], [65.05, HALF + 0.1], [62.35, HALF + 0.1]], [[OUT - 0.1, 3.4], [OUT + 0.25, 3.4], [OUT + 0.25, 5.2], [OUT - 0.1, 5.2]], [[IN - 0.3, 5], [IN + 0.1, 5], [IN + 0.1, 5.5], [IN - 0.3, 5.5]]];
  for (const side of [1, -1]) {
    const on = (c: Cut) => (side > 0 ? c : under(c));
    for (const [a, b] of [[-0.25, -0.105], [-0.075, 0.075], [0.105, 0.25]]) parts.push([fin, sweep(on(sink), from(a, b, 4))]);
    parts.push([dark, sweep(on(strip), from(-0.26, 0.26, 10))], [metal, sweep(on(rail), from(-0.26, 0.26, 10))]);
  }
  for (let k = 0; k < 8; k++) {
    const turn = (k * TURN) / 8;
    for (const [m, g] of parts) w.add(m, g, 0, 0, 0, turn);
    // Windows along both its walls, and in the ceiling: from there you look up at the hub.
    for (const side of [1, -1]) for (const [row, r] of [61.6, 65.8, IN].entries()) for (let i = 0; i < 16; i++) {
      if (i % 6 === 5 - row) continue;
      const g = pane(1.05, 0.72);
      if (row === 2) g.rotateX(-Math.PI / 2).translate(0, side * 3.9, IN - 0.03);
      else (side < 0 ? g.rotateX(Math.PI) : g).translate(0, side * (HALF + 0.03), r);
      w.add(glass, g, 0, 0, 0, turn + (i - 7.5) * 0.0315);
    }
    // The way from this one to the next.
    for (const x of [-0.055, -0.0185, 0.0185, 0.055]) w.add(metal, new THREE.TorusGeometry(2.42, 0.2, 6, 22).rotateY(Math.PI / 2).translate(0, 0, 64), 0, 0, 0, turn + TURN / 16 + x);
  }
  w.add(dark, sweep(disc(64, 0, 2.3, 14), all(112), true), 0, 0, 0);
  // Lifts and spokes: twenty-four together, as in the wheel on the flag.
  for (let k = 0; k < 24; k++) {
    const turn = (k * TURN) / 24;
    if (k % 6) {
      w.add(navy, pipe(0.34, 0.15, 8.4, IN + 0.2, 7), 0, 0, 0, turn);
      w.add(metal, box(0.9, 0.9, 0.8), Math.sin(turn) * (IN - 0.3), 0, Math.cos(turn) * (IN - 0.3), turn);
      continue;
    }
    w.add(skin, pipe(1.6, 1.6, 8, IN + 0.5, 18), 0, 0, 0, turn);
    for (let r = 14; r < 56; r += 8.2) w.add(metal, pipe(1.76, 1.76, r, r + 0.5, 18), 0, 0, 0, turn);
    w.add(skin, box(4.4, 4.4, 2.2).translate(0, 0, IN - 1), 0, 0, 0, turn);
    w.add(dark, box(3.7, 3.7, 0.7).translate(0, 0, IN - 2.4), 0, 0, 0, turn);
    w.add(skin, box(3.9, 3.9, 2.4).translate(0, 0, 9.2), 0, 0, 0, turn);
    for (const side of [1, -1]) w.add(dark, box(0.7, 0.12, 44).translate(0, side * 1.62, 34), 0, 0, 0, turn); // its rail
  }
  w.add(skin, sweep([[5.8, -5], [7.8, -4.4], [8.9, -3], [8.9, 3], [7.8, 4.4], [5.8, 5]], all(64)), 0, 0, 0);
  for (const y of [-3.4, 0, 3.4]) w.add(y ? metal : dark, sweep([[8.2, y - 0.3], [9.05, y - 0.3], [9.05, y + 0.3], [8.2, y + 0.3]], all(64)), 0, 0, 0);
  for (let k = 0; k < 20; k++) if (k % 5) w.add(glass, pane(1.3, 0.8).rotateX(Math.PI / 2).translate(0, 1.7, 8.93), 0, 0, 0, (k * TURN) / 20); // (a pane that stands)

  // ---------- the hub

  s.add(skin, sweep([[0, -26], [2.3, -26], [2.7, -25.6], [2.7, -24], [4.7, -22.4], [5.3, -21.6], [5.3, -10], [4.9, -9.4], [4.9, -5.4], [5.5, -5.2], [5.5, 5.2], [5, 5.6], [5, 6], [5.3, 6.5], [5.3, 9.4], [3.9, 11.4], [3.9, 12.3]], all(48), false, true), 0, 0, 0);
  for (const [y, r] of [[-22.2, 5.05], [-19, 5.42], [-15, 5.42], [-9.9, 5.42], [6.4, 5.42], [9.3, 5.42]]) s.add(metal, sweep([[r - 0.4, y - 0.2], [r, y - 0.2], [r, y + 0.2], [r - 0.4, y + 0.2]], all(48)), 0, 0, 0);
  for (let k = 0; k < 14; k++) s.add(glass, pane(1.25, 0.95).rotateX(Math.PI / 2).translate(0, 7.9, 5.33), 0, 0, 0, (k * TURN) / 14);
  for (let k = 0; k < 6; k++) {
    const a = ((k + 0.5) * TURN) / 6;
    s.add(foil, new THREE.SphereGeometry(1.75, 22, 16), Math.sin(a) * 6.9, -12.4, Math.cos(a) * 6.9);
    s.add(metal, pipe(0.12, 0.12, 5, 7, 6), 0, -12.4, 0, a);
  }
  s.add(metal, new THREE.TorusGeometry(1.7, 0.24, 8, 32).rotateX(Math.PI / 2), 0, -26.1, 0); // where whoever comes from below docks
  s.add(dark, new THREE.CylinderGeometry(1.5, 1.5, 0.2, 28), 0, -26.05, 0);
  const bar = (m: THREE.Material, a: [number, number, number], b: [number, number, number], r: number) => {
    const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const way = q.clone().sub(p);
    s.add(m, new THREE.CylinderGeometry(r, r, way.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize())), ...p.add(q).divideScalar(2).toArray());
  };
  // Wings, below the wheel: ten sheets a side on a mast.
  for (const z of [-1, 1]) {
    for (const x of [-0.45, 0.45]) bar(metal, [x, -17, z * 5], [x, -17, z * 52], 0.13);
    for (let k = 0; k <= 16; k++) bar(metal, [k % 2 ? 0.45 : -0.45, -17, z * (6.4 + k * 2.85)], [k % 2 ? -0.45 : 0.45, -17, z * (6.4 + (k + 1) * 2.85 - (k === 16 ? 2.85 : 0))], 0.07);
    for (let k = 0; k < 5; k++) for (const x of [-1, 1]) s.add(sheet, box(5.4, 0.1, 8.3), x * 3.5, -17, z * (12.6 + k * 8.75));
    // A dish each side, to talk with home.
    bar(metal, [z * 5, -20.6, 0], [z * 12, -23, 0], 0.16);
    const bowl = sweep([[0.02, 0], [0.8, -0.12], [1.6, -0.46], [2.3, -0.98], [2.8, -1.5], [2.7, -1.5], [2.2, -0.86], [1.5, -0.34], [0.8, -0.02], [0.02, 0.14]].reverse() as Cut, all(28), true);
    s.add(skin, bowl, z * 12, -23.2, 0);
    bar(metal, [z * 12, -23.2, 0], [z * 12, -25.4, 0], 0.06);
    s.add(dark, new THREE.SphereGeometry(0.22, 10, 8), z * 12, -25.4, 0);
  }

  // ---------- the deck

  for (const [k, x] of PADS.entries()) {
    s.add(deck, sweep([[0, DECK - 1.8], [8.4, DECK - 1.8], [9.5, DECK - 0.9], [9.5, DECK], [0, DECK]], all(64)), x, 0, 0);
    s.add(metal, sweep([[9.4, DECK - 0.62], [9.72, DECK - 0.62], [9.72, DECK - 0.3], [9.4, DECK - 0.3]], all(64)), x, 0, 0);
    for (let i = 0; i < 24; i++) s.add(light, box(0.3, 0.1, 0.3), x + Math.sin((i * TURN) / 24) * 8.55, DECK + 0.04, Math.cos((i * TURN) / 24) * 8.55);
    const out = Math.sign(x);
    for (const z of [-3.4, 3.4]) bar(metal, [out * 4.4, 7, z * 0.7], [x - out * 1.5, DECK - 1.7, z], 0.24);
    bar(metal, [out * 5, 8.8, 0], [x + out * 4, DECK - 1.7, 0], 0.24);
    s.add(k ? red : green, box(0.4, 0.4, 0.4), x + out * 9.85, DECK - 0.45, 0); // to port and to starboard, as at sea
    // The way aboard: a passage from the middle to the ship's side.
    s.add(skin, box(5.6, 2.1, 2.1), out * 5.4, DECK + 1.7, 0);
    for (const e of [3.4, 7.9]) s.add(metal, box(0.3, 2.3, 2.3), out * e, DECK + 1.7, 0);
    for (let i = 0; i < 4; i++) s.add(dark, box(0.22, 2.2 - (i % 2) * 0.24, 2.2 - (i % 2) * 0.24), out * (8.2 + i * 0.24), DECK + 1.7, 0);
    for (const z of [-1, 1]) {
      s.add(glass, pane(3.4, 0.7).rotateX((z * Math.PI) / 2).translate(0, 0, z * 1.07), out * 5.5, DECK + 2, 0);
      bar(metal, [out * 5.4, DECK - 0.1, z * 0.8], [out * 5.4, DECK + 0.8, z * 0.8], 0.09);
      // Lamps on masts, for the night half of each time round.
      bar(metal, [out * 5.9, DECK - 0.1, z * 7.3], [out * 5.9, DECK + 6.4, z * 7.3], 0.09);
      s.add(dark, box(0.36, 0.6, 1.3), out * 6, DECK + 6.5, z * 7.3);
      s.add(light, box(0.08, 0.42, 1.1), out * 6.2, DECK + 6.46, z * 7.3);
    }
  }
  s.add(deck, box(14.4, 1.6, 15.4), 0, DECK - 0.86, 0);
  for (const z of [-7.5, 7.5]) {
    for (const h of [0.55, 1.1]) bar(metal, [-5.4, DECK + h, z], [5.4, DECK + h, z], 0.035);
    for (let x = -5.4; x < 5.5; x += 1.8) bar(metal, [x, DECK - 0.1, z], [x, DECK + 1.1, z], 0.045);
  }
  // In the middle of it, where they see the ships in from.
  s.add(skin, sweep([[3.1, DECK - 0.1], [3.1, DECK + 2.9], [2.7, DECK + 3.2]], all(40), false, true), 0, 0, 0);
  s.add(dome, sweep(Array.from({ length: 9 }, (_, i): [number, number] => [2.7 * Math.cos((i * Math.PI) / 16), DECK + 3.2 + 1.9 * Math.sin((i * Math.PI) / 16)]), all(40), true, true), 0, 0, 0);
  for (let k = 0; k < 4; k++) s.add(metal, new THREE.TorusGeometry(2.74, 0.07, 6, 28, Math.PI).scale(1, 0.71, 1), 0, DECK + 3.2, 0, (k * Math.PI) / 4 + 0.2);
  for (const [r, y] of [[2.76, 3.2], [2.05, 4.5]]) s.add(metal, new THREE.TorusGeometry(r, 0.08, 6, 40).rotateX(Math.PI / 2), 0, DECK + y, 0);

  const group = new THREE.Group();
  const wheel = w.into(new THREE.Group());
  group.add(s.into(new THREE.Group()), wheel);
  return {
    group,
    /** How far round the wheel is, radians. */
    turn: (a: number) => (wheel.rotation.y = a),
  };
}
