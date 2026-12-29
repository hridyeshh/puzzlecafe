// The skyway as it is seen and met (world/skyway.ts): its slab on piers and on arms out from the two towers it winds
// round, the building it runs through, and the light along its edges. The asphalt, its surface and its guardrails come
// with the tiles.
import * as THREE from 'three/webgpu';
import { color, float, floor, fract, hash, mix, step, uv } from 'three/tsl';
import { night } from './daylight.ts';
import { Faces, deckwork } from './deckwork.ts';
import { RAPIER } from './physics.ts';
import { BLOCK, type City, cityGround, plan } from './world/cities.ts';
import { ROAD_HALF } from './world/roads.ts';
import { BODY, COIL, GATE, type Skyway } from './world/skyway.ts';

const FLOOR = 3.6; // m
const HOLE = { half: 6.6, under: 3.6, over: 9 }; // the way through the gate: half its width, and from the road down and up

/** Glass and floors, by uv in metres; at night some of its windows are lit. */
function curtain(tint: number, lit: number) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.55 });
  const [u, v] = [uv().x.div(2.4), uv().y.div(FLOOR)];
  const frame = step(0.93, fract(u)).max(step(0.8, fract(v)));
  const cell = hash(floor(u).mul(12.9898).add(floor(v).mul(78.233)));
  m.colorNode = mix(color(tint).mul(cell.mul(0.35).add(0.8)), color(0xd6dde2), frame.mul(0.75));
  m.roughnessNode = mix(float(0.1), float(0.55), frame);
  m.emissiveNode = mix(color(0xffd9a0), color(0x9fd8ff), step(0.7, hash(floor(v)))).mul(step(0.62, cell)).mul(frame.oneMinus()).mul(night.mul(lit));
  return m;
}
/** Light the colour `hex`: strong at night, still seen by day. */
function neon(hex: number, strength = 4) {
  const m = new THREE.MeshStandardNodeMaterial({ color: 0x20262c, roughness: 0.5 });
  m.emissiveNode = color(hex).mul(night.mul(strength).add(0.7));
  return m;
}

export function addSkyway(c: City, s: Skyway, add: (g: THREE.BufferGeometry, m: THREE.Material, shadows?: boolean) => unknown, solid: (d: RAPIER.ColliderDesc) => unknown) {
  const n = s.x.length;
  const line = { x: s.x, z: s.z, h: s.h.map((h) => c.level + h), nx: [] as number[], nz: [] as number[], half: ROAD_HALF };
  for (let k = 0; k < n; k++) {
    const [a, b] = [Math.max(0, k - 1), Math.min(n - 1, k + 1)];
    const l = Math.hypot(s.x[b] - s.x[a], s.z[b] - s.z[a]) || 1;
    line.nx.push(-(s.z[b] - s.z[a]) / l);
    line.nz.push((s.x[b] - s.x[a]) / l);
  }
  const { rho0, gap } = plan(c);
  const near = (v: number, every: number) => Math.abs(v - Math.round(v / every) * every);
  /** m from (x, z) to the middle of the nearest avenue or lane. */
  const street = (x: number, z: number) => {
    const [rho, a] = [Math.hypot(x - c.ox, z - c.oz), Math.atan2(z - c.oz, x - c.ox) - c.beta];
    return Math.min(near(rho - rho0, BLOCK), near(Math.atan2(Math.sin(a), Math.cos(a)), gap) * rho);
  };
  const winding = (k: number) => s.towers.some((t) => k >= t.from && k < t.to);
  const work = deckwork(line, c.x, c.z, (x, z) => cityGround(c, x, z, c.level), {
    deep: () => 1.7,
    every: 34,
    at: (k) => !winding(k) && street(s.x[k], s.z[k]) > 9 && !(s.gate && Math.hypot(s.gate.x - s.x[k], s.gate.z - s.z[k]) < 24),
    pier: 1.5,
    lamps: 40,
  });
  const concrete = new THREE.MeshStandardNodeMaterial({ color: 0xc9ccd0, roughness: 0.6 });
  const asphalt = new THREE.MeshStandardNodeMaterial({ color: 0x47474a, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const steel = new THREE.MeshStandardNodeMaterial({ color: 0x59636c, roughness: 0.4, metalness: 0.6 });
  const lamps = neon(0xffe6c0, 14);
  add(work.slab, concrete);
  add(work.top, asphalt);
  add(work.posts, steel);
  add(work.heads, lamps, false);
  for (const g of work.legs) add(g, concrete);
  for (const f of work.feet) solid(RAPIER.ColliderDesc.cuboid(2.2, (f.to - f.from) / 2, 1.5).setTranslation(f.x, (f.to + f.from) / 2, f.z).setRotation({ x: 0, y: Math.sin(f.yaw / 2), z: 0, w: Math.cos(f.yaw / 2) }));

  // A line of light along each edge: one colour going up, another coming down.
  for (const [side, hex] of [[-1, 0x22e4ff], [1, 0xff3fae]] as const) {
    const f = new Faces();
    const d = side * (ROAD_HALF + 0.58);
    const p = (k: number, y: number) => [s.x[k] - c.x + line.nx[k] * d, line.h[k] + y, s.z[k] - c.z + line.nz[k] * d];
    for (let k = 0; k + 1 < n; k++) {
      const q = [p(k, -0.3), p(k + 1, -0.3), p(k + 1, -0.08), p(k, -0.08)];
      if (side < 0) q.reverse();
      f.quad(q[0], q[1], q[2], q[3]);
    }
    add(f.geometry(), neon(hex), false);
  }

  // The towers: three-sided, softly, and turning as they rise; arms out from them carry the road.
  const [arms, ribbon] = [new Faces(), new Faces()];
  s.towers.forEach((t, which) => {
    const [x, z] = [t.x - c.x, t.z - c.z];
    const tall = which ? 172 : 214;
    const skin = new Faces();
    const twist = (which ? -1 : 1) * 0.0125; // radians a metre
    const radius = (y: number, a: number) => BODY * (1 - 0.42 * smooth(80, tall, y)) * (0.9 + 0.1 * Math.cos(3 * (a - twist * y)));
    const at = (y: number, a: number) => [x + Math.cos(a) * radius(y, a), c.level + y, z + Math.sin(a) * radius(y, a)];
    const SIDES = 42;
    for (let y = 0; y < tall; y += 2 * FLOOR) {
      const y1 = Math.min(tall, y + 2 * FLOOR);
      for (let q = 0; q < SIDES; q++) {
        const [a, b] = [(q * 2 * Math.PI) / SIDES, ((q + 1) * 2 * Math.PI) / SIDES];
        const [u0, u1] = [a * BODY, b * BODY];
        skin.quad(at(y, b), at(y, a), at(y1, a), at(y1, b), [[u1, y], [u0, y], [u0, y1], [u1, y1]]);
        if (y1 === tall) skin.quad(at(tall, a), at(tall, b), [x, c.level + tall + 3, z], [x, c.level + tall + 3, z]);
      }
      // A ribbon of light up each of the three edges.
      for (let e = 0; e < 3; e++) {
        const edge = (h: number) => {
          const p = at(h, (e * 2 * Math.PI) / 3 + twist * h);
          return new THREE.Vector3(p[0] + (p[0] - x) * 0.006, p[1], p[2] + (p[2] - z) * 0.006);
        };
        ribbon.beam(edge(y), edge(y1), 0.45);
      }
    }
    add(skin.geometry(), curtain(which ? 0x2f6f78 : 0x31567c, 0.55));
    add(new THREE.CylinderGeometry(0.25, 1.1, 34, 8).translate(x, c.level + tall + 18, z), steel);
    solid(RAPIER.ColliderDesc.cylinder(tall / 2, BODY).setTranslation(x, c.level + tall / 2, z));
    for (let k = t.from + 3; k < t.to - 2; k += 6) {
      const a = Math.atan2(s.z[k] - t.z, s.x[k] - t.x);
      const h = line.h[k] - 1.7;
      const inner = (y: number) => new THREE.Vector3(...(at(Math.max(0.5, y - c.level), a) as [number, number, number]));
      const outer = (r: number, y: number) => new THREE.Vector3(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      arms.beam(inner(h - 0.6), outer(COIL + 3.4, h - 0.5), 1.1);
      if (h - 9 > c.level) arms.beam(inner(h - 9), outer(COIL - 1.5, h - 0.9), 0.7);
    }
  });
  add(arms.geometry(), concrete);
  add(ribbon.geometry(), neon(0x7ff0ff, 1.6), false); // a car winds round within 20 m of it

  // The gate: a building with the road through the middle of it.
  if (s.gate) {
    const g = s.gate;
    const y0 = Math.max(...line.h);
    const [cos, sin] = [Math.cos(g.yaw), Math.sin(g.yaw)];
    const at = (u: number, y: number, v: number) => [g.x - c.x + u * cos + v * sin, y, g.z - c.z - u * sin + v * cos]; // u across the road, v along it
    const skin = new Faces();
    const frame = new Faces();
    const box = (u0: number, u1: number, lo: number, hi: number, v0: number, v1: number) => {
      const wall = (a: [number, number], b: [number, number]) => {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        skin.quad(at(a[0], lo, a[1]), at(b[0], lo, b[1]), at(b[0], hi, b[1]), at(a[0], hi, a[1]), [[0, lo], [l, lo], [l, hi], [0, hi]]);
      };
      wall([u0, v1], [u1, v1]);
      wall([u1, v1], [u1, v0]);
      wall([u1, v0], [u0, v0]);
      wall([u0, v0], [u0, v1]);
      for (const [y, flip] of [[hi, false], [lo, true]] as const) {
        const q = [at(u0, y, v1), at(u1, y, v1), at(u1, y, v0), at(u0, y, v0)];
        if (flip) q.reverse();
        skin.quad(q[0], q[1], q[2], q[3]);
      }
      const turn = { x: 0, y: Math.sin(g.yaw / 2), z: 0, w: Math.cos(g.yaw / 2) };
      const m = at((u0 + u1) / 2, (lo + hi) / 2, (v0 + v1) / 2);
      solid(RAPIER.ColliderDesc.cuboid((u1 - u0) / 2, (hi - lo) / 2, (v1 - v0) / 2).setTranslation(m[0], m[1], m[2]).setRotation(turn));
    };
    const { across: A, along: V, over } = GATE;
    const [lo, hi] = [y0 - HOLE.under, y0 + HOLE.over];
    box(-A, A, c.level - 1, lo, -V, V);
    box(-A, -HOLE.half, lo, hi, -V, V);
    box(HOLE.half, A, lo, hi, -V, V);
    box(-A, A, hi, y0 + over, -V, V);
    for (const v of [-V - 0.15, V + 0.15]) {
      const corners = [[-HOLE.half, lo], [-HOLE.half, hi], [HOLE.half, hi], [HOLE.half, lo]].map(([u, y]) => new THREE.Vector3(...(at(u, y, v) as [number, number, number])));
      for (let k = 0; k < 3; k++) frame.beam(corners[k], corners[k + 1], 0.5);
    }
    add(skin.geometry(), curtain(0x55606e, 0.6));
    add(frame.geometry(), neon(0xffb020, 5), false);
  }
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
