// What stands on, beside and between the islands (world/isles.ts): their bridges and the tunnels' cuttings and glass, made
// when the car comes within sight of an island, as a city's set pieces are (city.ts). The roads themselves, and the land,
// come with the tiles. After real ones: the Seven Mile Bridge, Norway's Atlantic Road and the Golden Gate; the Øresund's
// ramp down into the sea; the Twelve Apostles, the Maldives' huts and Hawaii's craters.
import * as THREE from 'three/webgpu';
import { attribute, color, float, mix, normalLocal, normalView, positionLocal, positionViewDirection, positionWorld, sin, smoothstep, texture, time, uv, vec2, vec3 } from 'three/tsl';
import { night } from './daylight.ts';
import { Faces, deckwork } from './deckwork.ts';
import { noise2 } from './noise.ts';
import { RAPIER, addFixed } from './physics.ts';
import { canvasTexture, kit } from './props.ts';
import { mulberry32 } from './world/hash.ts';
import { type Isle, type Link, ROOFED, TUBE, inland } from './world/isles.ts';
import { ROAD_HALF } from './world/roads.ts';
import type { World } from './world/world.ts';

const QUAY = 2.6; // m over the sea the walls of a tunnel's cutting stand
const APRON = 14; // m from the road's middle to the quay's edge
const PORTAL = 60; // m of concrete between the open cutting and the glass
export const SIGHT = 5200; // m from an island within which its view is made

const std = (hex: number, roughness = 0.85, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness, metalness });
/** Concrete that has stood outdoors: blotched, and streaked down its faces. */
const weathered = (hex: number) => {
  const across = positionWorld.x.add(positionWorld.z);
  const blotch = noise2(vec2(across.mul(0.11), positionWorld.y.mul(0.16))).add(noise2(positionWorld.xz.mul(0.31)).mul(0.6));
  const streak = noise2(vec2(across.mul(1.7), positionWorld.y.mul(0.05)));
  return color(hex).mul(blotch.mul(0.1).add(streak.mul(0.07)).add(0.93));
};
/** Something that glows `strength` at night and `day` by day. */
function lamp(hex: number, strength: number, day = 0.05) {
  const m = std(0x333333, 0.5);
  m.emissiveNode = color(hex).mul(night.mul(strength).add(day));
  return m;
}

/** A line of points with the way across them, as a road has. */
const line = (l: Link) => {
  const last = l.x.length - 1;
  const nx: number[] = [];
  const nz: number[] = [];
  for (let k = 0; k <= last; k++) {
    const [a, b] = [Math.max(0, k - 1), Math.min(last, k + 1)];
    const d = Math.hypot(l.x[b] - l.x[a], l.z[b] - l.z[a]) || 1;
    nx.push(-(l.z[b] - l.z[a]) / d);
    nz.push((l.x[b] - l.x[a]) / d);
  }
  return { x: l.x, z: l.z, h: l.h, nx, nz, half: ROAD_HALF };
};

/** Where tunnel l's walls start, its roof does and its glass does (points of it), at its end `end` (0 or 1), and which way is on. */
export function mouth(l: Link, end: 0 | 1) {
  const [first, on] = end ? [l.x.length - 1, -1] : [0, 1];
  let k = first;
  while (l.h[k] > QUAY - 0.4) k += on;
  const wall = k;
  while (l.h[k] > ROOFED) k += on;
  return { wall, roof: k, glass: k + on * Math.round(PORTAL / (l.s[1] - l.s[0])), on };
}

/** The point s m along tunnel l, kept to its glass: local x, the road's height, z, and which way the road goes there. */
export function along(l: Link, s: number, origin: { x: number; z: number }): [number, number, number, number, number] {
  const step = l.s[1];
  const j = Math.max(mouth(l, 0).glass, Math.min(mouth(l, 1).glass - 1, Math.floor(s / step)));
  const t = Math.min(1, Math.max(0, s / step - j));
  const [dx, dz] = [l.x[j + 1] - l.x[j], l.z[j + 1] - l.z[j]];
  return [l.x[j] + dx * t - origin.x, l.h[j] + (l.h[j + 1] - l.h[j]) * t, l.z[j] + dz * t - origin.z, dx / step, dz / step];
}

/** Where the sea is to be left out, down the open cutting at each end of the tunnels `links`: world x, z, ... (ocean.ts, `leave`). */
export const cuttings = (links: Link[]) =>
  links.flatMap((l) =>
    l.kind !== 'tunnel' ? [] : ([0, 1] as const).map((end) => {
      const m = mouth(l, end);
      const [a, b] = [m.wall, m.roof];
      const long = Math.hypot(l.x[b] - l.x[a], l.z[b] - l.z[a]);
      return { x: (l.x[a] + l.x[b]) / 2, z: (l.z[a] + l.z[b]) / 2, dx: (l.x[b] - l.x[a]) / long, dz: (l.z[b] - l.z[a]) / long, long: long / 2, wide: TUBE.half + 0.15 };
    }),
  );

const BLUE = 330; // m seen through the water

export function createIsleView(physics: RAPIER.World, i: Isle, world: World, origin: { x: number; z: number }) {
  const group = new THREE.Group();
  group.name = 'isle';
  const body = physics.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(i.x - origin.x, 0, i.z - origin.z));
  const placed = { x: origin.x, z: origin.z };
  const k = kit();
  const random = mulberry32(Math.round(i.x * 3 + i.z));
  const loose: THREE.Mesh[] = []; // drawn apart from the kit
  const textures: THREE.Texture[] = [];
  const concrete = std(0xb7b2a8, 0.92);
  concrete.colorNode = weathered(0xb7b2a8);
  const asphalt = std(0x47474a, 0.95);
  Object.assign(asphalt, { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }); // under the tiles' own road
  const post = std(0x5a6067, 0.5, 0.5);
  const bulb = lamp(0xffe2b0, 16);

  // ---------- bridges

  function bridge(l: Link) {
    const r = line(l);
    const total = l.s[l.s.length - 1];
    const step = l.s[1];
    /** The point `d` m across and `y` m over the road, s m along. */
    const P = (s: number, d: number, y: number) => {
      const j = Math.max(0, Math.min(l.x.length - 2, Math.floor(s / step)));
      const t = Math.min(1, s / step - j);
      const f = (a: number[]) => a[j] + (a[j + 1] - a[j]) * t;
      return new THREE.Vector3(f(r.x) + f(r.nx) * d - i.x, f(r.h) + y, f(r.z) + f(r.nz) * d - i.z);
    };
    const paint = l.kind === 'red' ? std(0xb5402c, 0.55, 0.15) : l.kind === 'causeway' ? std(0xf0eee8, 0.6) : concrete;
    const iron = new Faces();
    const side = r.half + 1.15; // m from the middle to where cables and arches meet the deck
    let work: Parameters<typeof deckwork>[4];
    if (l.kind === 'red') {
      // Two towers, the cables over them down to the deck's ends, and hangers.
      const [t0, t1] = [total * 0.24, total * 0.76];
      const high = 48;
      const cable = (s: number) => {
        if (s < t0) return high - (high - 1) * (1 - (s - 12) / (t0 - 12)) ** 0.9;
        if (s > t1) return high - (high - 1) * ((s - t1) / (total - 12 - t1)) ** 0.9;
        return 3.5 + (high - 3.5) * ((2 * s - t0 - t1) / (t1 - t0)) ** 2;
      };
      const y = (s: number) => cable(Math.max(12, Math.min(total - 12, s)));
      for (const e of [-1, 1]) {
        for (let s = 12; s < total - 12; s += 12) iron.beam(P(s, e * side, y(s)), P(Math.min(total - 12, s + 12), e * side, y(s + 12)), 0.6);
        for (let s = 24; s < total - 20; s += 12) if (Math.abs(s - t0) > 5 && Math.abs(s - t1) > 5) iron.beam(P(s, e * side, y(s)), P(s, e * side, -0.3), 0.14);
      }
      for (const s of [t0, t1]) {
        const mid = P(s, 0, 0);
        const yaw = Math.atan2(P(s + 4, 0, 0).x - mid.x, P(s + 4, 0, 0).z - mid.z);
        const foot = Math.min(-3, world.fields.smooth(mid.x + i.x, mid.z + i.z)) - 3;
        const block = (w: number, h: number, d: number, off: number, y0: number) => k.add(paint, new THREE.BoxGeometry(w, h, d).translate(off, y0 + h / 2, 0), mid.x, 0, mid.z, yaw);
        for (const e of [-1, 1]) {
          block(2.6, mid.y + 24 - foot, 3.6, e * (side + 1.3), foot);
          block(2.0, 26, 2.8, e * (side + 1.3), mid.y + 24);
        }
        for (const [y0, h] of [[-5, 3], [9, 2.4], [24, 2.6], [36, 2.2], [47, 2.6]]) block(2 * side + 1, h, 2, 0, mid.y + y0);
        k.add(concrete, new THREE.CylinderGeometry(9, 10, 5, 20).scale(1, 1, 0.7), mid.x, 0.5, mid.z, yaw);
        k.add(lamp(0xff3a22, 20, 0.6), new THREE.SphereGeometry(0.5, 8, 6), mid.x, mid.y + 51, mid.z);
      }
      work = { deep: () => 3.6, lamps: 48 };
    } else if (l.kind === 'causeway') {
      // Low on many piers; a pair of white arches over the one high span.
      const [mid, reach, rise] = [total * 0.45, 72, 21];
      const y = (s: number) => rise * (1 - ((s - mid) / reach) ** 2);
      for (const e of [-1, 1]) {
        const lean = (s: number) => e * (side - (1.6 * y(s)) / rise);
        for (let s = mid - reach; s < mid + reach - 1; s += 6) iron.beam(P(s, lean(s), y(s) - 0.4), P(s + 6, lean(s + 6), y(s + 6) - 0.4), 1);
        for (let s = mid - reach + 12; s < mid + reach - 6; s += 9) iron.beam(P(s, lean(s), y(s)), P(s, e * side, 0), 0.12);
      }
      for (const s of [-30, -15, 0, 15, 30]) iron.beam(P(mid + s, -(side - 1.4), y(mid + s) - 0.4), P(mid + s, side - 1.4, y(mid + s) - 0.4), 0.55);
      work = { deep: () => 1.7, every: 36, at: (j) => Math.abs(l.s[j] - mid) > 60, lamps: 48 };
    } else {
      // Norway's: haunches leaping from pier to pier.
      const every = total / Math.round(total / 105);
      const near = (s: number) => Math.abs((((s - every / 2) % every) + every) % every);
      const off = (s: number) => Math.min(near(s), every - near(s)) / (every / 2); // 0 at a pier, 1 between two
      work = { deep: (j) => 1.5 + 5 * (1 - off(l.s[j])) ** 2.2, every: every * 0.9, at: (j) => off(l.s[j]) * (every / 2) < step * 0.75, pier: 1.7, lamps: 60 };
    }
    const made = deckwork(r, i.x, i.z, world.fields.smooth, work);
    k.add(l.kind === 'red' ? paint : concrete, made.slab, 0, 0, 0);
    k.add(asphalt, made.top, 0, 0, 0);
    for (const g of made.legs) k.add(concrete, g, 0, 0, 0);
    k.add(post, made.posts, 0, 0, 0);
    k.add(bulb, made.heads, 0, 0, 0);
    if (iron.pos.length) k.add(paint, iron.geometry(), 0, 0, 0);
  }

  // ---------- tunnels

  const tiled = std(0xd9dcd8, 0.35);
  tiled.colorNode = weathered(0xd9dcd8);
  const rib = std(0x2c3c44, 0.45, 0.5);
  const strip = std(0x223338, 0.5);
  strip.emissiveNode = mix(color(0x9ff2ff), color(0xe8fbff), 0.5).mul(2.2);
  const guide = std(0x223338, 0.5);
  guide.emissiveNode = color(0x37e6d8).mul(1.6);
  const stone = std(0x8b8578, 0.95);
  const glass = new THREE.MeshStandardNodeMaterial({ color: 0xbfeeff, roughness: 0.08, metalness: 0, transparent: true, depthWrite: false });
  // Clear looked through, a sheen looked along.
  glass.opacityNode = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(3).mul(0.32).add(0.05);

  function tunnel(l: Link) {
    const r = line(l);
    const step = l.s[1];
    const P = (j: number, d: number, y: number) => [r.x[j] - i.x + r.nx[j] * d, y, r.z[j] - i.z + r.nz[j] * d];
    const V = (j: number, d: number, y: number) => new THREE.Vector3(...(P(j, d, y) as [number, number, number]));
    const [wall, quay, inner, led, side] = [new Faces(), new Faces(), new Faces(), new Faces(), new Faces()];
    const T = QUAY;
    /** Quad a, b, c, d facing the way `f` says, whichever way round the points run. */
    const face = (to: Faces, a: number[], b: number[], c: number[], d: number[], f: number[]) => {
      const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (n[0] * f[0] + n[1] * f[1] + n[2] * f[2] >= 0) to.quad(a, b, c, d);
      else to.quad(d, c, b, a);
    };
    const UP = [0, 1, 0];
    const out = (j: number, e: number) => [r.nx[j] * e, 0, r.nz[j] * e];
    const ends = [mouth(l, 0), mouth(l, 1)];
    for (const m of ends) {
      const way = [(r.x[m.roof + m.on] - r.x[m.roof]) / step, 0, (r.z[m.roof + m.on] - r.z[m.roof]) / step]; // into the tunnel
      const back = way.map((v) => -v);
      for (let j = m.wall; j !== m.glass; j += m.on) {
        const n = j + m.on;
        const open = m.on * (m.roof - j) > 0;
        const cap = !open && m.on * (j - m.roof) < 2; // the quay goes on over the first of the roof
        for (const e of [-1, 1]) {
          const w = e * TUBE.half;
          const [y0, y1] = open ? [T, T] : [l.h[j] + 6, l.h[n] + 6];
          face(open ? wall : inner, P(j, w, l.h[j] - 0.6), P(n, w, l.h[n] - 0.6), P(n, w, y1), P(j, w, y0), out(j, -e));
          face(led, P(j, w - e * 0.04, l.h[j] + 0.9), P(n, w - e * 0.04, l.h[n] + 0.9), P(n, w - e * 0.04, l.h[n] + 1.02), P(j, w - e * 0.04, l.h[j] + 1.02), out(j, -e));
          if (open || cap) {
            face(quay, P(j, w, T), P(n, w, T), P(n, e * APRON, T), P(j, e * APRON, T), UP);
            face(side, P(j, e * APRON, T), P(n, e * APRON, T), P(n, e * (APRON + 9), -7), P(j, e * (APRON + 9), -7), [r.nx[j] * e, 1, r.nz[j] * e]);
            if (open) face(wall, P(j, w + e * 0.3, T + 0.9), P(n, w + e * 0.3, T + 0.9), P(n, w, T + 0.9), P(j, w, T + 0.9), UP);
            for (const [d, f] of [[w, -e], [w + e * 0.3, e]]) if (open) face(wall, P(j, d, T), P(n, d, T), P(n, d, T + 0.9), P(j, d, T + 0.9), out(j, f)); // a parapet
          }
        }
        if (!open) {
          face(inner, P(j, -TUBE.half, l.h[j] + 6), P(j, TUBE.half, l.h[j] + 6), P(n, TUBE.half, l.h[n] + 6), P(n, -TUBE.half, l.h[n] + 6), [0, -1, 0]);
          for (const d of [-2.2, 2.2]) face(led, P(j, d - 0.14, l.h[j] + 5.95), P(j, d + 0.14, l.h[j] + 5.95), P(n, d + 0.14, l.h[n] + 5.95), P(n, d - 0.14, l.h[n] + 5.95), [0, -1, 0]);
          // Outside, for the glass's view back at it.
          for (const e of [-1, 1]) face(wall, P(j, e * 7.4, l.h[j] - 2), P(n, e * 7.4, l.h[n] - 2), P(n, e * 7.4, l.h[n] + 7), P(j, e * 7.4, l.h[j] + 7), out(j, e));
          if (!cap) face(wall, P(j, -7.4, l.h[j] + 7), P(j, 7.4, l.h[j] + 7), P(n, 7.4, l.h[n] + 7), P(n, -7.4, l.h[n] + 7), UP);
        }
        if (cap) face(quay, P(j, -TUBE.half, T), P(j, TUBE.half, T), P(n, TUBE.half, T), P(n, -TUBE.half, T), UP);
      }
      // The front over the way in, with the tunnel's name; the quay's end, sloping into the sea.
      const f = m.roof;
      const e = f + 2 * m.on;
      face(wall, P(f, -TUBE.half, l.h[f] + 6), P(f, TUBE.half, l.h[f] + 6), P(f, TUBE.half, T + 1.6), P(f, -TUBE.half, T + 1.6), back);
      face(wall, P(f, -TUBE.half, T + 1.6), P(f, TUBE.half, T + 1.6), P(f, TUBE.half, T), P(f, -TUBE.half, T), way);
      const foot = (d: number, y: number) => {
        const p = P(e, d, y);
        return [p[0] + way[0] * 9, y, p[2] + way[2] * 9];
      };
      face(side, P(e, -APRON, T), P(e, APRON, T), foot(APRON + 9, -7), foot(-APRON - 9, -7), [way[0], 1, way[2]]);
      const start = m.wall;
      for (const s of [-1, 1]) face(wall, P(start, s * TUBE.half, l.h[start] - 1), P(start, s * APRON, l.h[start] - 1), P(start, s * APRON, T), P(start, s * TUBE.half, T), back);
      // The glass meets the concrete: its end wall, round the opening.
      const g = m.glass;
      for (let q = 0; q < 12; q++) {
        const [a0, a1] = [(q * Math.PI) / 12, ((q + 1) * Math.PI) / 12];
        const arc = (a: number) => P(g, TUBE.half * Math.cos(a), l.h[g] + TUBE.high * Math.sin(a));
        const box = (a: number) => {
          const [c, s] = [Math.cos(a), Math.sin(a)];
          const t = Math.min(7.4 / Math.abs(c || 1e-6), 7.4 / Math.max(s, 1e-6));
          return P(g, c * t, l.h[g] + s * t);
        };
        face(wall, arc(a0), arc(a1), box(a1), box(a0), way);
      }
      const map = canvasTexture(1024, 160, (c) => {
        c.fillStyle = '#123a44';
        c.fillRect(0, 0, 1024, 160);
        c.fillStyle = '#eafcff';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = '700 74px "Helvetica Neue", Helvetica, Arial, sans-serif';
        c.fillText(`${i.name.toUpperCase()} UNDERSEA TUNNEL`, 512, 62, 960);
        c.font = '500 40px "Helvetica Neue", Helvetica, Arial, sans-serif';
        c.fillText(`${(l.s[l.s.length - 1] / 1000).toFixed(1)} km · ${Math.round(-Math.min(...l.h))} m under the sea · lights on`, 512, 124, 960);
      });
      textures.push(map);
      const board = new THREE.MeshStandardNodeMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.6 });
      const [w, h] = [11, 1.72];
      k.add(board, new THREE.PlaneGeometry(w, h), P(f, 0, 0)[0] + back[0] * 0.08, T + 0.3, P(f, 0, 0)[2] + back[2] * 0.08, Math.atan2(back[0], back[2]));
      for (const s of [-1, 1]) {
        const p = V(f, s * (TUBE.half + 1.6), T);
        k.add(concrete, new THREE.CylinderGeometry(0.5, 0.8, 13, 12), p.x, T + 6.5, p.z);
        k.add(lamp(0x7ff0ff, 14, 0.5), new THREE.SphereGeometry(0.9, 14, 10), p.x, T + 13.4, p.z);
      }
    }
    // The glass: an arch over the road from one end's concrete to the other's, on low kerbs, with a rib every 8 m.
    const [from, to] = [ends[0].glass, ends[1].glass];
    const ARC = 14;
    const pos: number[] = [];
    const nor: number[] = [];
    const index: number[] = [];
    const ribs = new Faces();
    const glow = new Faces();
    const kerb = new Faces();
    const arc = (j: number, q: number, k0 = 1) => {
      const a = (q * Math.PI) / ARC;
      return V(j, TUBE.half * k0 * Math.cos(a), l.h[j] + TUBE.high * k0 * Math.sin(a));
    };
    for (let j = from; j <= to; j++) {
      for (let q = 0; q <= ARC; q++) {
        const a = (q * Math.PI) / ARC;
        pos.push(...arc(j, q).toArray());
        nor.push(-r.nx[j] * Math.cos(a), -Math.sin(a), -r.nz[j] * Math.cos(a));
        if (j < to && q < ARC) {
          const v = (j - from) * (ARC + 1) + q;
          index.push(v, v + ARC + 1, v + 1, v + 1, v + ARC + 1, v + ARC + 2);
        }
      }
      const lit = (j - from) % 4 === 0;
      for (let q = 0; q < ARC; q++) {
        ribs.beam(arc(j, q), arc(j, q + 1), lit ? 0.34 : 0.16);
        if (lit && q > 1 && q < ARC - 2) glow.beam(arc(j, q, 0.965), arc(j, q + 1, 0.965), 0.1);
      }
      if (j === to) break;
      for (const q of [3, 7, 11]) ribs.beam(arc(j, q), arc(j + 1, q), 0.12);
      for (const e of [-1, 1]) {
        const [d0, d1] = [e * (ROAD_HALF + 0.9), e * TUBE.half];
        face(kerb, P(j, d0, l.h[j] - 0.3), P(j + 1, d0, l.h[j + 1] - 0.3), P(j + 1, d0, l.h[j + 1] + 0.35), P(j, d0, l.h[j] + 0.35), out(j, -e));
        face(kerb, P(j, d0, l.h[j] + 0.35), P(j + 1, d0, l.h[j + 1] + 0.35), P(j + 1, d1, l.h[j + 1] + 0.35), P(j, d1, l.h[j] + 0.35), UP);
        face(kerb, P(j, d1 + e * 0.3, l.h[j] - 1.5), P(j + 1, d1 + e * 0.3, l.h[j + 1] - 1.5), P(j + 1, d1 + e * 0.3, l.h[j + 1] + 0.4), P(j, d1 + e * 0.3, l.h[j] + 0.4), out(j, e));
        face(led, P(j, d0 - e * 0.02, l.h[j] + 0.18), P(j + 1, d0 - e * 0.02, l.h[j + 1] + 0.18), P(j + 1, d0 - e * 0.02, l.h[j + 1] + 0.28), P(j, d0 - e * 0.02, l.h[j] + 0.28), out(j, -e));
      }
    }
    const pane = new THREE.BufferGeometry();
    pane.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pane.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    pane.setIndex(index);
    const panes = new THREE.Mesh(pane, glass);
    panes.renderOrder = 1;
    loose.push(panes);
    for (const [m, f] of [[concrete, wall], [concrete, quay], [tiled, inner], [guide, led], [stone, side], [rib, ribs], [strip, glow], [concrete, kerb]] as const) k.add(m, f.geometry(), 0, 0, 0);
    // The walls the car meets, the length of it: along the glass at the kerb, else at the concrete.
    const [a, b] = [ends[0].wall, ends[1].wall];
    for (let j = a; j < b; j += 2) {
      const n = Math.min(b, j + 2);
      const glassy = j >= from && n <= to;
      for (const e of [-1, 1]) {
        const d = e * ((glassy ? ROAD_HALF + 0.9 : TUBE.half) + 0.3);
        const [p, q] = [V(j, d, l.h[j]), V(n, d, l.h[n])];
        const [dx, dy, dz] = [q.x - p.x, q.y - p.y, q.z - p.z];
        const flat = Math.hypot(dx, dz);
        const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(dy, flat), Math.atan2(dx, dz), 0, 'YXZ'));
        addFixed(physics, RAPIER.ColliderDesc.cuboid(0.3, 2.6, Math.hypot(flat, dy) / 2 + 0.1).setTranslation((p.x + q.x) / 2, (p.y + q.y) / 2 + 2, (p.z + q.z) / 2).setRotation(turn), body);
      }
    }
    reef(l, r, from, to);
  }

  /** Coral, rocks and kelp on the seabed either side of the glass. */
  function reef(l: Link, r: ReturnType<typeof line>, from: number, to: number) {
    const branch = new THREE.BufferGeometry();
    {
      const f = new Faces();
      const rnd = mulberry32(5);
      const grow = (p: THREE.Vector3, d: THREE.Vector3, len: number, w: number, deep: number) => {
        const q = p.clone().addScaledVector(d, len);
        f.beam(p, q, w);
        if (deep) for (let n = 0; n < 3; n++) grow(q, d.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.5, rnd() - 0.5).multiplyScalar(1.7)).normalize(), len * 0.72, w * 0.7, deep - 1);
      };
      for (let n = 0; n < 5; n++) grow(new THREE.Vector3(), new THREE.Vector3(rnd() - 0.5, 0.7, rnd() - 0.5).normalize(), 0.36, 0.09, 2);
      const g = f.geometry();
      for (const n of ['position', 'normal']) branch.setAttribute(n, g.getAttribute(n));
    }
    const boulder = crag(new THREE.IcosahedronGeometry(0.6, 2), 0.22, 3).scale(1.4, 0.8, 1.1);
    const blade = new THREE.PlaneGeometry(0.5, 1, 1, 8).translate(0, 0.5, 0);
    const kelp = new THREE.MeshStandardNodeMaterial({ color: 0x4f7d35, roughness: 0.8, side: THREE.DoubleSide });
    const sway = sin(time.mul(0.9).add(positionLocal.y.mul(0.8)).add(positionLocal.x)).mul(uv().y.pow(1.5)).mul(0.9);
    kelp.positionNode = positionLocal.add(vec3(sway, 0, sway.mul(0.5)));
    const sets: [THREE.BufferGeometry, THREE.Material, number, number[], number, number][] = [
      [branch, std(0xffffff, 0.8), 2, [0xe8606a, 0xf09a4a, 0xd86bb8, 0xf2d26b, 0x6f8fe0], 0.9, 2.2],
      [boulder, std(0xffffff, 0.95), 5, [0x6d7468, 0x7d7a6a, 0x5c6a68], 0.8, 3.6],
      [blade, kelp, 4, [0xffffff, 0xd8e8b0], 3.5, 6],
    ];
    const [m, q, p, s] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
    // In stretches, so that what is behind the car or lost in the blue is left out.
    const stretch = Math.round(240 / l.s[1]);
    for (let a = from; a < to; a += stretch) for (const [g, material, gap, tints, small, big] of sets) {
      const b = Math.min(to, a + stretch);
      const n = Math.round(((b - a) * l.s[1]) / gap);
      const mesh = new THREE.InstancedMesh(g, material, n);
      for (let c = 0; c < n; c++) {
        const j = a + Math.floor(random() * (b - a));
        const size = small + (big - small) * random() ** 2;
        const d = (random() < 0.5 ? -1 : 1) * (TUBE.half + 1 + (material === kelp ? 1 : size) + 38 * random() ** 1.8);
        const [x, z] = [r.x[j] + r.nx[j] * d, r.z[j] + r.nz[j] * d];
        const h = world.heightAt(x, z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * 6.28);
        p.set(x - i.x, h - 0.1, z - i.z);
        if (material === kelp) s.set(1, Math.min(size, -h - 2), 1);
        else s.setScalar(size);
        mesh.setMatrixAt(c, m.compose(p, q, h < -4 ? s : s.setScalar(0)));
        mesh.setColorAt(c, new THREE.Color(tints[Math.floor(random() * tints.length)]).multiplyScalar(0.75 + random() * 0.4));
      }
      mesh.computeBoundingSphere();
      loose.push(mesh);
    }
  }

  for (const l of i.links) (l.kind === 'tunnel' ? tunnel : bridge)(l);

  // ---------- what makes each island itself

  /** Is (x, z) well clear of its bridge and its tunnel? */
  const clear = (x: number, z: number, m: number) => i.links.every((l) => l.x.every((lx, j) => Math.hypot(lx - x, l.z[j] - z) > m));
  /** A point `off` m out from the shore, the way `a` from its middle. */
  const offshore = (a: number, off: number): [number, number] => {
    let d = i.r * 1.4;
    while (inland(i, i.x + Math.cos(a) * d, i.z + Math.sin(a) * d) < -off) d -= 4;
    return [i.x + Math.cos(a) * d, i.z + Math.sin(a) * d];
  };
  if (i.id === 'stambha' || i.id === 'agnidweep') {
    // Sea stacks: tall, layered, sheer, green on top where they are not lava; an arch or two among them.
    const black = i.id === 'agnidweep';
    const rock = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true });
    const bands = sin(positionLocal.y.mul(0.75).add(noise2(positionLocal.xz.mul(0.05).add(positionLocal.y.mul(0.03))).mul(5))).mul(0.5).add(0.5).mul(noise2(positionLocal.xy.mul(0.4)).add(noise2(positionLocal.zy.mul(0.4))).mul(0.4).add(0.6));
    const [dark, light] = black ? [0x26272a, 0x3c3b3a] : [0xa88a62, 0xd2b88f];
    const tide = smoothstep(3.2, 0.6, positionLocal.y);
    const top = smoothstep(0.55, 0.8, normalLocal.y).mul(attribute<'float'>('crown', 'float'));
    rock.colorNode = mix(mix(mix(color(dark), color(light), bands), color(0x3d3a33), tide.mul(0.7)), color(black ? 0x4b5a35 : 0x6f8a3f), top);
    const count = black ? 5 : 17;
    for (let n = 0, made = 0; n < 90 && made < count; n++) {
      const [x, z] = offshore(random() * 6.28, 55 + random() * 130);
      if (!clear(x, z, 55) || world.fields.continent(x, z) > -0.002) continue;
      const bed = Math.max(-16, world.fields.smooth(x, z)) - 3;
      const high = (black ? 14 : 20) + random() * 32;
      const wide = 7 + random() * 9;
      const g =
        !black && made % 6 === 2
          ? crag(new THREE.TorusGeometry(high * 0.55, wide * 0.55, 9, 18, Math.PI).toNonIndexed().scale(1, 1.25, 1.2), 3.4, made).translate(0, -4, 0)
          : crag(new THREE.CylinderGeometry(wide * 0.72, wide * 1.2, high - bed, 16, 10).toNonIndexed().scale(1, 1, 0.75 + random() * 0.4), 3, made * 7).translate(0, (high + bed) / 2, 0);
      g.setAttribute('crown', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(black ? 0.6 : 1), 1));
      k.add(rock, g, x - i.x, 0, z - i.z, random() * 6.28);
      made++;
    }
  }
  if (i.id === 'motidweep') {
    // A boardwalk out over the lagoon, with thatched huts on stilts.
    const wood = std(0x8a6a48, 0.9);
    const thatch = std(0xb79a63, 1);
    const window = lamp(0xffc978, 7, 0.1);
    for (let n = 0, made = 0; n < 60 && made < 2; n++) {
      const a = random() * 6.28;
      const [x0, z0] = offshore(a, -14);
      const [x1, z1] = offshore(a, 135);
      if (!clear(x0, z0, 150) || !clear(x1, z1, 150)) continue;
      made++;
      const long = Math.hypot(x1 - x0, z1 - z0);
      const [dx, dz] = [(x1 - x0) / long, (z1 - z0) / long];
      const yaw = Math.atan2(dx, dz);
      k.add(wood, new THREE.BoxGeometry(2.4, 0.18, long), (x0 + x1) / 2 - i.x, 1.7, (z0 + z1) / 2 - i.z, yaw);
      for (let s = 40; s < long; s += 17) {
        for (const e of [-1, 1]) {
          const at = (across: number, on = 0): [number, number] => [x0 + dx * (s + on) - dz * across * e - i.x, z0 + dz * (s + on) + dx * across * e - i.z];
          const [cx, cz] = at(8.4);
          k.add(wood, new THREE.BoxGeometry(5, 0.16, 1.4), at(3.4)[0], 1.7, at(3.4)[1], yaw);
          k.add(wood, new THREE.BoxGeometry(7.4, 0.2, 7.4), cx, 1.75, cz, yaw);
          k.add(std(0xe9dcc2, 0.9), new THREE.BoxGeometry(5.2, 2.5, 5.2), cx, 3.1, cz, yaw);
          k.add(window, new THREE.BoxGeometry(5.3, 1.1, 1.8), cx, 3.2, cz, yaw);
          k.add(thatch, new THREE.ConeGeometry(5.4, 3.4, 4).rotateY(Math.PI / 4), cx, 6, cz, yaw);
          for (const [px, pz] of [[5.4, -3], [11.4, -3], [5.4, 3], [11.4, 3]]) k.add(wood, new THREE.CylinderGeometry(0.16, 0.16, 7, 6), at(px, pz)[0], -1.6, at(px, pz)[1]);
        }
      }
      for (let s = 6; s < long; s += 12) for (const e of [-1, 1]) k.add(wood, new THREE.CylinderGeometry(0.12, 0.12, 6, 6), x0 + dx * s - dz * e - i.x, -1, z0 + dz * s + dx * e - i.z);
    }
  }
  const puffs: { sprite: THREE.Sprite; at: number }[] = [];
  if (i.cone) {
    // Lava down in the crater, and what rises from it.
    const lava = new THREE.MeshStandardNodeMaterial({ color: 0x1a0d08, roughness: 1 });
    const crack = noise2(positionWorld.xz.mul(0.35).add(time.mul(0.05))).add(noise2(positionWorld.xz.mul(0.13).sub(time.mul(0.03)))).abs().oneMinus().clamp(0, 1).pow(6);
    lava.emissiveNode = mix(color(0xff2a05), color(0xffc04a), crack).mul(crack.mul(9).add(0.5));
    const y = world.heightAt(i.x, i.z);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(i.r * 0.045, 40).rotateX(-Math.PI / 2).translate(0, y + 4, 0), lava);
    loose.push(pool);
    const soft = canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
      g.addColorStop(0, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    });
    textures.push(soft);
    const steam = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    steam.opacityNode = texture(soft).a.mul(0.6);
    steam.colorNode = mix(color(0xd9d5d0), color(0x5a3a30), night);
    for (let n = 0; n < 12; n++) {
      const sprite = new THREE.Sprite(steam);
      group.add(sprite);
      puffs.push({ sprite, at: n / 12 });
    }
  }
  const crater = i.cone ? world.heightAt(i.x, i.z) + 4 : 0;

  k.into(group);
  for (const m of loose) {
    m.receiveShadow = !(m.material as THREE.Material).transparent;
    group.add(m);
  }
  group.position.set(i.x - origin.x, 0, i.z - origin.z);
  // Seen from in the tunnel only: its glass and ribs, and the reef.
  const sunken = (group.children as THREE.Mesh[]).filter((m) => m instanceof THREE.InstancedMesh || [glass, rib, strip].includes(m.material as typeof glass));

  return {
    group,
    /** `dt` s on; keeps it in place as the origin moves. `inside`: where in the world the camera is, if in its tunnel or on the way down to it. */
    update(dt: number, inside: { x: number; z: number } | null) {
      for (const m of sunken) {
        const round = m instanceof THREE.InstancedMesh ? m.boundingSphere : null;
        m.visible = !!inside && (!round || Math.hypot(round.center.x + i.x - inside.x, round.center.z + i.z - inside.z) < round.radius + BLUE);
      }
      if (placed.x !== origin.x || placed.z !== origin.z) {
        [placed.x, placed.z] = [origin.x, origin.z];
        group.position.set(i.x - origin.x, 0, i.z - origin.z);
        body.setTranslation({ x: i.x - origin.x, y: 0, z: i.z - origin.z }, false);
      }
      for (const p of puffs) {
        p.at = (p.at + dt / 40) % 1;
        const up = p.at;
        p.sprite.position.set(up * up * 130, crater + up * 170, up * 40);
        p.sprite.scale.setScalar((30 + up * 120) * Math.min(1, up * 8, (1 - up) * 3));
      }
    },
    dispose() {
      physics.removeRigidBody(body);
      group.removeFromParent();
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      for (const t of textures) t.dispose();
    },
  };
}

/** `g` roughened into rock: every point moved by up to `m` by where it is, so what was joined stays joined. */
function crag(g: THREE.BufferGeometry, m: number, seed: number) {
  const p = g.getAttribute('position');
  const wave = (a: number, b: number, c: number) => Math.sin(a * 1.7 + seed) * Math.cos(b * 1.3 - seed * 0.7) * 0.6 + Math.sin(c * 2.3 + a * 0.9 + seed * 1.9) * 0.4;
  for (let v = 0; v < p.count; v++) {
    const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
    const [u, t, w] = [x / (m * 1.4), y / (m * 1.9), z / (m * 1.4)];
    p.setXYZ(v, x + m * 0.5 * wave(t, w, u), y + m * 0.25 * wave(u, w, t), z + m * 0.5 * wave(w, t, u + 2));
  }
  g.computeVertexNormals();
  return g;
}
